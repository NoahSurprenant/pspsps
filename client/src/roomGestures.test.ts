import { describe, expect, it, vi } from "vitest";
import { roomGestures } from "./roomGestures";

/** A canvas as far as the gestures go: its listeners, and where it is. */
function canvas(): { element: HTMLCanvasElement; send(type: string, detail: Record<string, unknown>): Event } {
  const target = new EventTarget();
  Object.assign(target, { setPointerCapture: () => undefined, getBoundingClientRect: () => ({ left: 0, top: 0 }) });
  return {
    element: target as unknown as HTMLCanvasElement,
    send: (type, detail) => {
      const event = Object.assign(new Event(type, { cancelable: true }), { pointerType: "mouse", pointerId: 1, clientX: 0, clientY: 0, button: 1, buttons: 4 }, detail);
      target.dispatchEvent(event);
      return event;
    },
  };
}

function listening() {
  const page = canvas();
  const on = { tap: vi.fn(), zoom: vi.fn(), turn: vi.fn(), reset: vi.fn() };
  roomGestures(page.element, on.tap, on.zoom, { by: on.turn, reset: on.reset });
  return { ...page, ...on };
}

describe("the middle mouse button", () => {
  it("turns the camera by as far as it is dragged", () => {
    const { send, turn, reset, tap } = listening();

    send("pointerdown", { clientX: 100, clientY: 100 });
    send("pointermove", { clientX: 130, clientY: 90 });
    send("pointermove", { clientX: 135, clientY: 95 });
    send("pointerup", { clientX: 135, clientY: 95, buttons: 0 });

    expect(turn.mock.calls).toEqual([[30, -10], [5, 5]]);
    expect(reset).not.toHaveBeenCalled();
    expect(tap).not.toHaveBeenCalled();
  });

  it("puts the usual view back when clicked without dragging", () => {
    const { send, turn, reset } = listening();

    send("pointerdown", { clientX: 100, clientY: 100 });
    send("pointermove", { clientX: 102, clientY: 101 });
    send("pointerup", { clientX: 102, clientY: 101, buttons: 0 });

    expect(reset).toHaveBeenCalledOnce();
    expect(turn).not.toHaveBeenCalled();
  });

  it("stops the browser scrolling or pasting", () => {
    const { send } = listening();

    for (const type of ["pointerdown", "mousedown", "auxclick"]) expect(send(type, {}).defaultPrevented, type).toBe(true);
    for (const type of ["mousedown", "auxclick"]) expect(send(type, { button: 0 }).defaultPrevented, type).toBe(false);
  });

  it("lets go once the button is up, even where its release went unheard", () => {
    const { send, turn } = listening();

    send("pointerdown", { clientX: 100, clientY: 100 });
    send("pointermove", { clientX: 200, clientY: 100, buttons: 1 });
    send("pointermove", { clientX: 300, clientY: 100, buttons: 1 });

    expect(turn).not.toHaveBeenCalled();
  });

  it("is the only button that turns", () => {
    const { send, turn, reset } = listening();

    send("pointerdown", { button: 0, buttons: 1 });
    send("pointermove", { clientX: 50, buttons: 1 });
    send("pointerup", { button: 0, clientX: 50, buttons: 0 });

    expect(turn).not.toHaveBeenCalled();
    expect(reset).not.toHaveBeenCalled();
  });
});
