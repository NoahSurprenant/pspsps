import { el } from "./dom";
import { propProblems, propsInTheWay } from "./roomClearance";
import {
  addOutline, groundProblems, insertCorner, isGround, moveCorner, outlinesOf, pickCorner, pickEdge, removeCorner, removeOutline, setBlock,
  type OutlineList, type PickedCorner,
} from "./roomOutlines";

export interface Spot { x: number; z: number }
export interface CanvasProp {
  kind: string;
  spot: Spot;
  radius: number;
  facing?: number;
  /** How far round its spot no cat may stand; none when cats walk through it. */
  block?: number;
}
export interface CanvasDoor {
  id: string; edge: "North" | "East" | "South" | "West"; offset: number; toRoom: string; toDoor: string;
  /** A hatch out on the floor: how far in from its edge it stands (one metre when left out), and what it is drawn as. */
  inset?: number | null;
  /** How wide it is; the usual 1.6 m when left out. */
  width?: number | null; hatch?: { kind: string; facing?: number } | null;
  /** A flight of stairs (drawn by the room, or as its hatch); left out for any other door. */
  stairs?: boolean | null;
  /** What the door asks of a cat before it lets it through ("Ninja": only those who beat the Sensei); left out for any other door. */
  requires?: string | null;
}
export interface CanvasPond { center: Spot; radius: number }
export interface CanvasLayout {
  name: string;
  width: number;
  depth: number;
  spawn: Spot;
  capacity: number;
  props: CanvasProp[];
  doors: CanvasDoor[];
  /** The paths out of its edges, which a cat walks too, and a gate past the floor's edge may stand on. */
  paths?: { edge: CanvasDoor["edge"]; offset: number; width: number; length: number }[] | null;
  pond?: CanvasPond | null;
  [other: string]: unknown;
}

export type Picked = { kind: "prop"; index: number } | { kind: "door"; index: number } | { kind: "spawn" } | { kind: "pond" };

/** Pixels per metre that fits the floor in the canvas. */
export function scaleFor(layout: Pick<CanvasLayout, "width" | "depth">, pixelsWide: number, pixelsHigh: number): number {
  return Math.min(pixelsWide / layout.width, pixelsHigh / layout.depth);
}

/** Floor position to canvas pixel: north (the back of the room) at the top, east on the right. */
export function toPixel(layout: Pick<CanvasLayout, "width" | "depth">, scale: number, spot: Spot): { px: number; py: number } {
  return { px: (spot.x + layout.width / 2) * scale, py: (layout.depth / 2 - spot.z) * scale };
}

export function fromPixel(layout: Pick<CanvasLayout, "width" | "depth">, scale: number, px: number, py: number): Spot {
  return { x: px / scale - layout.width / 2, z: layout.depth / 2 - py / scale };
}

/** Where a door stands on the floor edge it is on. */
export function doorSpot(layout: Pick<CanvasLayout, "width" | "depth">, door: Pick<CanvasDoor, "edge" | "offset">): Spot {
  switch (door.edge) {
    case "North": return { x: door.offset, z: layout.depth / 2 };
    case "South": return { x: door.offset, z: -layout.depth / 2 };
    case "East": return { x: layout.width / 2, z: door.offset };
    default: return { x: -layout.width / 2, z: door.offset };
  }
}

/** The nearest floor edge to a spot, and the offset along it: where a dragged door lands. */
export function doorAtEdge(layout: Pick<CanvasLayout, "width" | "depth">, spot: Spot): Pick<CanvasDoor, "edge" | "offset"> {
  const gaps: [CanvasDoor["edge"], number][] = [
    ["North", layout.depth / 2 - spot.z],
    ["South", spot.z + layout.depth / 2],
    ["East", layout.width / 2 - spot.x],
    ["West", spot.x + layout.width / 2],
  ];
  const [edge] = gaps.reduce((best, gap) => (gap[1] < best[1] ? gap : best), ["North", Infinity] as [CanvasDoor["edge"], number]);
  const along = edge === "North" || edge === "South" ? spot.x : spot.z;
  const half = (edge === "North" || edge === "South" ? layout.width : layout.depth) / 2;
  return { edge, offset: round(Math.max(-half, Math.min(half, along))) };
}

const round = (value: number): number => Math.round(value * 100) / 100;

/** What is under a floor spot: doors and the spawn first (they are small), then the nearest prop whose circle holds it. */
export function pick(layout: CanvasLayout, spot: Spot, reach = 0.6): Picked | null {
  const near = (a: Spot, b: Spot, within: number): boolean => Math.hypot(a.x - b.x, a.z - b.z) <= within;
  const door = layout.doors.findIndex((d) => near(doorSpot(layout, d), spot, reach));
  if (door >= 0) return { kind: "door", index: door };
  if (near(layout.spawn, spot, reach)) return { kind: "spawn" };
  if (layout.pond && near(layout.pond.center, spot, Math.max(layout.pond.radius, 0.3))) return { kind: "pond" };
  let best = -1;
  let bestGap = Infinity;
  layout.props.forEach((prop, index) => {
    const gap = Math.hypot(prop.spot.x - spot.x, prop.spot.z - spot.z);
    if (gap <= Math.max(prop.radius, 0.3) && gap < bestGap) { best = index; bestGap = gap; }
  });
  return best >= 0 ? { kind: "prop", index: best } : null;
}

/** The layout with what was picked moved to a spot (a door slides to the nearest edge); the layout itself is not changed. */
export function moveTo(layout: CanvasLayout, picked: Picked, spot: Spot): CanvasLayout {
  const clamp = (value: number, half: number): number => round(Math.max(-half, Math.min(half, value)));
  const inside = { x: clamp(spot.x, layout.width / 2), z: clamp(spot.z, layout.depth / 2) };
  switch (picked.kind) {
    case "spawn": return { ...layout, spawn: inside };
    case "prop": return { ...layout, props: layout.props.map((p, i) => (i === picked.index ? { ...p, spot: inside } : p)) };
    case "pond": return layout.pond ? { ...layout, pond: { ...layout.pond, center: inside } } : layout;
    case "door": return { ...layout, doors: layout.doors.map((d, i) => (i === picked.index ? { ...d, ...doorAtEdge(layout, spot) } : d)) };
  }
}

export function addProp(layout: CanvasLayout, kind: string, spot: Spot, radius = 1): CanvasLayout {
  return { ...layout, props: [...layout.props, { kind, spot: { x: round(spot.x), z: round(spot.z) }, radius }] };
}

export function removePicked(layout: CanvasLayout, picked: Picked): CanvasLayout {
  if (picked.kind === "prop") return { ...layout, props: layout.props.filter((_, i) => i !== picked.index) };
  if (picked.kind === "door") return { ...layout, doors: layout.doors.filter((_, i) => i !== picked.index) };
  return layout;
}

/** A starting layout for a new room: an empty floor with a spawn in the middle, for doors and props to be added to. */
export function newRoomTemplate(name: string): CanvasLayout {
  return { name, width: 12, depth: 10, spawn: { x: 0, z: 0 }, capacity: 12, props: [], doors: [] };
}

export function isLayout(value: unknown): value is CanvasLayout {
  const v = value as Partial<CanvasLayout> | null;
  return !!v && typeof v.width === "number" && typeof v.depth === "number" && Array.isArray(v.props) && Array.isArray(v.doors)
    && !!v.spawn && typeof v.spawn.x === "number";
}

const COLOURS: Record<Picked["kind"], string> = { prop: "#6b8e5a", door: "#c0762b", spawn: "#3b6fb6", pond: "#4aa3c8" };

const OPPOSITE: Record<CanvasDoor["edge"], CanvasDoor["edge"]> = { North: "South", South: "North", East: "West", West: "East" };

/** The door that leads back through a new one: on the opposite edge of the other room, at the same offset, pointing here. */
export function backDoor(door: CanvasDoor, thisRoom: string): CanvasDoor {
  return { id: thisRoom, edge: OPPOSITE[door.edge], offset: door.offset, toRoom: thisRoom, toDoor: door.id };
}

/** A new door on an edge leading to a door of another room (its ID is that room's), to be added with its back door. */
export function newDoor(layout: CanvasLayout, edge: CanvasDoor["edge"], toRoom: string, thisRoom: string): CanvasDoor {
  const id = layout.doors.some((d) => d.id === toRoom) ? `${toRoom}-${layout.doors.length + 1}` : toRoom;
  return { id, edge, offset: 0, toRoom, toDoor: thisRoom };
}

/** Keeps what was done and undone: each change is pushed, and undo and redo walk back and forth along them. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];

  constructor(private current: T) {}

  get value(): T { return this.current; }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }

  /** A change; the very value it has already is no change (a press and release that moved nothing). */
  push(next: T): void {
    if (next === this.current) return;
    this.past.push(this.current);
    this.current = next;
    this.future = [];
  }

  undo(): T {
    const back = this.past.pop();
    if (back !== undefined) { this.future.push(this.current); this.current = back; }
    return this.current;
  }

  redo(): T {
    const forward = this.future.pop();
    if (forward !== undefined) { this.past.push(this.current); this.current = forward; }
    return this.current;
  }
}

/** The layout with a prop's size or facing changed. A prop made smaller blocks no further out than it is now drawn (the server refuses one that does). */
export function setProp(layout: CanvasLayout, index: number, change: Partial<Pick<CanvasProp, "radius" | "facing">>): CanvasLayout {
  return {
    ...layout,
    props: layout.props.map((p, i) => {
      if (i !== index) return p;
      const next = { ...p, ...change };
      if (next.block !== undefined && next.block > next.radius) next.block = Math.max(0, next.radius);
      return next;
    }),
  };
}

/** Puts a pond in the room (in the middle, or where given), changes its size, or takes it away with null. */
export function setPond(layout: CanvasLayout, pond: CanvasPond | null): CanvasLayout {
  return { ...layout, pond };
}

export interface CanvasOptions {
  /** Called to add a door and, with it, the door back in the other room; the canvas adds this room's door itself when it resolves. */
  addDoorPair?: (door: CanvasDoor, back: CanvasDoor) => Promise<void>;
  /** Rooms a door may lead to. */
  rooms?: readonly string[];
  roomId?: string;
  /** What the picture edits to begin with, and where it says so when that is changed: kept by whoever makes the picture again. */
  mode?: CanvasMode;
  onMode?: (mode: CanvasMode) => void;
}

const number = (label: string, value: number, step: number, apply: (value: number) => void): HTMLLabelElement => {
  const input = el("input", {});
  input.type = "number";
  input.step = String(step);
  input.value = String(value);
  input.style.width = "5em";
  input.addEventListener("change", () => { const n = Number(input.value); if (Number.isFinite(n)) apply(n); });
  return el("label", { text: `${label} ` }, input);
};

/** What the picture edits: the props, doors, pond and spawn; the ground a cat walks on; or what stands in its way. */
export type CanvasMode = "props" | OutlineList;


const MODES: readonly { id: CanvasMode; label: string; hint: string }[] = [
  { id: "props", label: "Props and doors", hint: "Click empty floor to add a prop, drag to move, Delete to remove." },
  { id: "walkable", label: "Ground a cat walks on", hint: "Drag a corner to move it, click an edge to add one, Delete to take one out (three stay). With no outline, the whole floor is ground." },
  { id: "blocked", label: "Ground in the way", hint: "Drag a corner to move it, click an edge to add one, Delete to take one out (three stay). No cat stands inside these." },
];

const OUTLINE_COLOURS: Record<OutlineList, { line: string; fill: string }> = {
  walkable: { line: "#2e7d4f", fill: "#ffffffaa" },
  blocked: { line: "#d2691e", fill: "#d2691e55" },
};

/**
 * A top-down view of a room's layout on a canvas: drag a prop, a door, the pond or the spawn to move it, click empty floor
 * to add the chosen kind of prop, press Delete to remove what is selected, Ctrl+Z and Ctrl+Y to undo and redo. Props that
 * would stop the room being published are red, and say why when selected. Its "Edit" choice turns to the outlines of
 * where a cat walks: the ground, and what stands in the way, each shaped by its corners. Every change goes out through
 * onChange.
 */
export function roomCanvas(
  initial: CanvasLayout,
  kinds: readonly string[],
  onChange: (layout: CanvasLayout) => void,
  options: CanvasOptions = {},
): HTMLElement {
  const history = new History(initial);
  let layout = initial;
  let selected: Picked | null = null;
  let dragging = false;
  let mode: CanvasMode = options.mode ?? "props";
  let corner: PickedCorner | null = null;
  const canvas = el("canvas", {});
  canvas.width = 640;
  canvas.height = 480;
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Top-down view of the room");
  canvas.style.maxWidth = "100%";
  canvas.style.touchAction = "none";
  const kind = el("select", {});
  kind.setAttribute("aria-label", "Kind of prop to add");
  for (const name of kinds) kind.append(el("option", { text: name }));
  const info = el("p", { className: "quiet", text: MODES.find(({ id }) => id === mode)?.hint ?? "" });
  const controls = el("div", {});
  const warnings = el("ul", { className: "list" });
  const ground = el("ul", { className: "list" });
  ground.setAttribute("aria-label", "Problems with where a cat can walk");
  const editing = el("select", {});
  editing.setAttribute("aria-label", "What the picture edits");
  for (const { id, label } of MODES) {
    const option = el("option", { text: label });
    option.value = id;
    option.selected = id === mode;
    editing.append(option);
  }
  editing.addEventListener("change", () => {
    mode = MODES.find(({ id }) => id === editing.value)?.id ?? "props";
    selected = null;
    corner = null;
    info.textContent = MODES.find(({ id }) => id === mode)?.hint ?? "";
    options.onMode?.(mode);
    draw();
    refreshControls();
  });

  const geometry = (): number => scaleFor(layout, canvas.width, canvas.height);
  const spotOf = (event: PointerEvent): Spot => {
    const box = canvas.getBoundingClientRect();
    const ratio = canvas.width / box.width;
    return fromPixel(layout, geometry(), (event.clientX - box.left) * ratio, (event.clientY - box.top) * ratio);
  };

  function draw(): void {
    const context = canvas.getContext("2d");
    if (!context) return;
    const scale = geometry();
    const blocked = new Set(propsInTheWay(layout, (spot) => isGround(layout, spot)));
    context.clearRect(0, 0, canvas.width, canvas.height);
    // The floor: darker where a room with outlines of its ground has none.
    context.fillStyle = outlinesOf(layout, "walkable").length > 0 ? "#cfc4ac" : "#efe6d2";
    context.fillRect(0, 0, layout.width * scale, layout.depth * scale);
    drawOutlines(context, scale, "walkable");
    drawOutlines(context, scale, "blocked");
    const mark = (spot: Spot, radius: number, kindOf: Picked["kind"], label: string, chosen: boolean, bad = false): void => {
      const { px, py } = toPixel(layout, scale, spot);
      const colour = bad ? "#c0392b" : COLOURS[kindOf];
      context.beginPath();
      context.arc(px, py, Math.max(radius * scale, 6), 0, Math.PI * 2);
      context.fillStyle = colour + "99";
      context.fill();
      context.lineWidth = chosen ? 3 : 1;
      context.strokeStyle = chosen ? "#000" : colour;
      context.stroke();
      context.fillStyle = "#222";
      context.font = "11px sans-serif";
      context.fillText(label, px + 4, py - 4);
    };
    // How much of a prop no cat may stand in: a dashed ring inside it.
    for (const prop of layout.props) {
      if (!prop.block) continue;
      const { px, py } = toPixel(layout, scale, prop.spot);
      context.beginPath();
      context.setLineDash([4, 3]);
      context.arc(px, py, prop.block * scale, 0, Math.PI * 2);
      context.lineWidth = 2;
      context.strokeStyle = OUTLINE_COLOURS.blocked.line;
      context.stroke();
      context.setLineDash([]);
    }
    if (layout.pond) mark(layout.pond.center, layout.pond.radius, "pond", "pond", selected?.kind === "pond");
    layout.props.forEach((p, i) => mark(p.spot, p.radius, "prop", p.kind, selected?.kind === "prop" && selected.index === i, blocked.has(i)));
    layout.doors.forEach((d, i) => mark(doorSpot(layout, d), 0.4, "door", `${d.id} → ${d.toRoom}`, selected?.kind === "door" && selected.index === i));
    mark(layout.spawn, 0.3, "spawn", "spawn", selected?.kind === "spawn");
  }

  /** The outlines of a kind: filled, edged, and (while they are what the picture edits) a square on each corner. */
  function drawOutlines(context: CanvasRenderingContext2D, scale: number, list: OutlineList): void {
    const colours = OUTLINE_COLOURS[list];
    outlinesOf(layout, list).forEach((corners, outline) => {
      context.beginPath();
      corners.forEach((at, index) => {
        const { px, py } = toPixel(layout, scale, at);
        if (index === 0) {
          context.moveTo(px, py);
        } else {
          context.lineTo(px, py);
        }
      });
      context.closePath();
      context.fillStyle = colours.fill;
      // As the server judges what is inside an outline that crosses itself.
      context.fill("evenodd");
      context.lineWidth = mode === list ? 2 : 1;
      context.strokeStyle = colours.line;
      context.stroke();
      if (mode !== list) return;
      corners.forEach((at, index) => {
        const { px, py } = toPixel(layout, scale, at);
        const chosen = corner?.list === list && corner.outline === outline && corner.corner === index;
        context.fillStyle = chosen ? "#000" : colours.line;
        context.fillRect(px - 4, py - 4, 8, 8);
      });
    });
  }

  /** The outline buttons, while outlines are what the picture edits. */
  function outlineControls(list: OutlineList): HTMLElement[] {
    const add = button("Add an outline", () => {
      const next = addOutline(layout, list);
      if (next) change(next);
    });
    const picked = corner;
    if (!picked) return [add];
    return [add, button("Remove this outline", () => {
      corner = null;
      change(removeOutline(layout, list, picked.outline));
    })];
  }

  /** A press on the picture while outlines are what it edits: a corner to drag, or a new one on the edge pressed. */
  function pressOutline(list: OutlineList, spot: Spot, pointerId: number): void {
    // Within a few pixels, whatever the room's size: the corners are drawn 8 pixels wide.
    const reach = 10 / geometry();
    corner = pickCorner(layout, list, spot, reach);
    if (!corner) {
      const edge = pickEdge(layout, list, spot, reach);
      const made = edge && insertCorner(layout, list, edge.outline, edge.after, edge.spot);
      if (made) {
        layout = made.layout;
        corner = made.picked;
      }
    }
    if (corner) {
      dragging = true;
      canvas.setPointerCapture(pointerId);
    }
    draw();
    refreshControls();
  }

  const undo = el("button", { text: "Undo" });
  const redo = el("button", { text: "Redo" });
  const refreshControls = (): void => {
    undo.disabled = !history.canUndo;
    redo.disabled = !history.canRedo;
    const parts: HTMLElement[] = [];
    ground.replaceChildren(...groundProblems(layout).map((text) => el("li", { className: "quiet", text })));
    if (mode !== "props") {
      warnings.replaceChildren();
      controls.replaceChildren(...outlineControls(mode));
      return;
    }
    if (selected?.kind === "prop") {
      const index = selected.index;
      const prop = layout.props[index];
      if (prop) {
        parts.push(
          number("Radius", prop.radius, 0.1, (radius) => change(setProp(layout, index, { radius }))),
          number("Facing (turns)", prop.facing ?? 0, 0.05, (facing) => change(setProp(layout, index, { facing }))),
          number("Blocks (m, 0 to walk through)", prop.block ?? 0, 0.05, (block) => change(setBlock(layout, index, block))));
        warnings.replaceChildren(...propProblems(layout, index, (spot) => isGround(layout, spot)).map((text) => el("li", { className: "quiet", text: `The ${prop.kind} ${text}.` })));
      }
    } else {
      warnings.replaceChildren();
    }
    const pond = layout.pond;
    parts.push(pond
      ? el("div", { className: "group" }, el("strong", { text: "Pond" }), number("Pond radius", pond.radius, 0.25, (radius) => change(setPond(layout, { ...pond, radius }))), button("Remove pond", () => change(setPond(layout, null))))
      : el("div", { className: "group" }, el("strong", { text: "Pond" }), button("Add pond", () => change(setPond(layout, { center: { x: 0, z: 0 }, radius: 2 })))));
    if (options.addDoorPair && options.rooms && options.roomId) parts.push(doorPairForm(options.addDoorPair, options.rooms, options.roomId));
    controls.replaceChildren(...parts);
  };

  function doorPairForm(add: NonNullable<CanvasOptions["addDoorPair"]>, rooms: readonly string[], roomId: string): HTMLElement {
    const target = el("select", {});
    target.setAttribute("aria-label", "Room the new door leads to");
    for (const name of rooms.filter((r) => r !== roomId)) target.append(el("option", { text: name }));
    const edge = el("select", {});
    edge.setAttribute("aria-label", "Edge of this room for the new door");
    for (const name of ["North", "East", "South", "West"]) edge.append(el("option", { text: name }));
    return el("div", { className: "group" }, el("strong", { text: "Doors" }), el("label", { text: "New door to " }, target), el("label", { text: " on " }, edge),
      button("Add door with its way back", () => {
        if (!target.value) return;
        const door = newDoor(layout, edge.value as CanvasDoor["edge"], target.value, roomId);
        void add(door, backDoor(door, roomId)).then(() => change({ ...layout, doors: [...layout.doors, door] }));
      }));
  }

  function button(text: string, click: () => void): HTMLButtonElement {
    const b = el("button", { text });
    b.addEventListener("click", click);
    return b;
  }

  const show = (next: CanvasLayout): void => { layout = next; selected = null; corner = null; draw(); refreshControls(); onChange(layout); };
  function change(next: CanvasLayout): void { history.push(next); layout = next; draw(); refreshControls(); onChange(layout); }
  undo.addEventListener("click", () => show(history.undo()));
  redo.addEventListener("click", () => show(history.redo()));

  canvas.addEventListener("pointerdown", (event) => {
    const spot = spotOf(event);
    if (mode !== "props") {
      pressOutline(mode, spot, event.pointerId);
      return;
    }
    const hit = pick(layout, spot);
    if (hit) {
      selected = hit;
      dragging = true;
      canvas.setPointerCapture(event.pointerId);
      info.textContent = hit.kind === "prop" ? `${layout.props[hit.index]?.kind ?? ""} selected.` : `${hit.kind} selected.`;
      draw();
      refreshControls();
    } else {
      selected = null;
      change(addProp(layout, kind.value, spot));
    }
  });
  canvas.addEventListener("pointermove", (event) => {
    if (dragging && corner) { layout = moveCorner(layout, corner, spotOf(event)); draw(); }
    else if (dragging && selected) { layout = moveTo(layout, selected, spotOf(event)); draw(); }
  });
  canvas.addEventListener("pointerup", () => {
    if (!dragging) return;
    dragging = false;
    // A press and release that moved nothing is no change: nothing to undo, nothing to report.
    if (layout === history.value) return;
    history.push(layout);
    refreshControls();
    onChange(layout);
  });
  canvas.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && (key === "z" || key === "y")) {
      event.preventDefault();
      show(key === "y" || event.shiftKey ? history.redo() : history.undo());
    } else if ((key === "delete" || key === "backspace") && (corner || selected)) {
      event.preventDefault();
      removeChosen();
    }
  });

  /** Delete: the chosen corner goes (not one of an outline's last three), or the chosen prop or door. */
  function removeChosen(): void {
    const [goneCorner, gone] = [corner, selected];
    corner = null;
    selected = null;
    if (goneCorner) {
      const next = removeCorner(layout, goneCorner);
      if (next === layout) {
        info.textContent = "An outline keeps three corners: Remove this outline takes the whole of it.";
        corner = goneCorner;
        return;
      }
      change(next);
    } else if (gone) {
      change(removePicked(layout, gone));
    }
  }

  draw();
  refreshControls();
  return el("div", {}, canvas, el("label", { text: "Edit: " }, editing), el("label", { text: " Add: " }, kind), undo, redo, info, ground, warnings, controls);
}
