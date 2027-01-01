interface Point {
  x: number;
  y: number;
}

/** What the middle mouse button does: dragged, turns the camera; clicked, puts the usual view back. */
export interface Turning {
  by(dx: number, dy: number): void;
  reset(): void;
}

const middleButton = 1;
/** PointerEvent.buttons counts the left as 1, the right as 2, the middle as 4. */
const middleHeld = 4;

/** Turns a single tap into a room action, a two-finger gesture into camera zoom, and the middle button into camera turns. */
export function roomGestures(canvas: HTMLCanvasElement, tap: (x: number, y: number) => void, zoom: (factor: number) => void, turning?: Turning): void {
  const fingers = new Map<number, Point>();
  let tapStart: Point | undefined;
  let distance = 0;
  const point = (event: PointerEvent): Point => ({ x: event.clientX, y: event.clientY });
  const gap = (): number => {
    const [first, second] = fingers.values();
    return fingers.size === 2 && first && second ? Math.hypot(first.x - second.x, first.y - second.y) : 0;
  };
  const nearStart = (position: Point): boolean =>
    tapStart !== undefined && Math.hypot(position.x - tapStart.x, position.y - tapStart.y) <= 8;

  if (turning) {
    middleTurns(canvas, turning);
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch") {
      return;
    }
    const start = point(event);
    fingers.set(event.pointerId, start);
    tapStart = fingers.size === 1 ? start : undefined;
    distance = gap();
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!fingers.has(event.pointerId)) {
      return;
    }
    const position = point(event);
    fingers.set(event.pointerId, position);
    if (!nearStart(position)) {
      tapStart = undefined;
    }
    const next = gap();
    if (next >= 8 && distance >= 8) {
      zoom(next / distance);
    }
    distance = next;
  });

  const finish = (event: PointerEvent): void => {
    if (!fingers.delete(event.pointerId)) {
      return;
    }
    const position = point(event);
    if (event.type === "pointerup" && nearStart(position)) {
      const bounds = canvas.getBoundingClientRect();
      tap(position.x - bounds.left, position.y - bounds.top);
    }
    tapStart = undefined;
    distance = gap();
  };
  canvas.addEventListener("pointerup", finish);
  canvas.addEventListener("pointercancel", finish);
  canvas.addEventListener("lostpointercapture", finish);

  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    let unit = 1;
    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) unit = 16;
    else if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) unit = canvas.clientHeight;
    const delta = Math.max(-250, Math.min(250, event.deltaY * unit));
    zoom(Math.exp(-delta * 0.004));
  }, { passive: false });
}

/** How far the held middle button may stray and still be a click, in CSS pixels. */
const clickSlack = 5;

function middleTurns(canvas: HTMLCanvasElement, turning: Turning): void {
  // The middle button held: where it went down, where it was last, and whether it has been dragged.
  let held: { start: Point; last: Point; dragged: boolean } | undefined;
  // The browser's own middle click: scrolling by the mouse, and pasting.
  for (const type of ["mousedown", "auxclick"] as const) {
    canvas.addEventListener(type, (event) => {
      if (event.button === middleButton) event.preventDefault();
    });
  }
  canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch" || event.button !== middleButton) return;
    event.preventDefault();
    const start = { x: event.clientX, y: event.clientY };
    held = { start, last: start, dragged: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!held || event.pointerType === "touch") return;
    // Let go where it went unheard (another window took the pointer).
    if (event.buttons % (middleHeld * 2) < middleHeld) {
      held = undefined;
      return;
    }
    const { start, last } = held;
    held.dragged ||= Math.hypot(event.clientX - start.x, event.clientY - start.y) > clickSlack;
    if (!held.dragged) return;
    held.last = { x: event.clientX, y: event.clientY };
    turning.by(event.clientX - last.x, event.clientY - last.y);
  });
  canvas.addEventListener("pointerup", (event) => {
    if (!held || event.button !== middleButton) return;
    if (!held.dragged) turning.reset();
    held = undefined;
  });
  canvas.addEventListener("pointercancel", () => (held = undefined));
}
