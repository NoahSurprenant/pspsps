// Doors drawn as hatches in the floor (a speaker over a ladder down, a manhole cover) or as a ladder up: a prop design of
// their own instead of a doorway. A hatch's lid (the design's parts drawn only at stage 0) swings open, about a
// hinge at its back left corner, while the pointer is over the hatch, while its keyboard button has the focus, or while the
// player's cat stands on it; and shuts again after. It swings back, behind the hole, so the way down shows in front of it.
import type { Part, PropDesign } from "./props";

/** How far a lid swings when it is open, in radians about the vertical: back, away from the camera. */
export const hatchSwing = -1.6;

/** How long a lid takes to swing all the way open or shut, in seconds. */
const swingTime = 0.35;

/** Which hatch the pointer is over and which one's keyboard button has the focus: those stand open. */
export class HatchOpening {
  private pointed: string | undefined;
  private focused: string | undefined;

  /** The pointer is over the hatch through door <doorId> (undefined: over none). */
  point(doorId: string | undefined): void {
    this.pointed = doorId;
  }

  /** The keyboard's button for door <doorId> has the focus (undefined: none has). */
  focus(doorId: string | undefined): void {
    this.focused = doorId;
  }

  /** A new room: nothing is pointed at or focused there yet. */
  reset(): void {
    this.pointed = undefined;
    this.focused = undefined;
  }

  /** Whether the hatch through door <doorId> stands open; <catOnIt> says the player's own cat stands on it. */
  isOpen(doorId: string, catOnIt = false): boolean {
    return catOnIt || this.pointed === doorId || this.focused === doorId;
  }
}

/** The page's one: the room's scene draws from it, the keyboard's door buttons tell it. */
export const hatchOpening = new HatchOpening();

/** Opens the hatch through door <doorId> while <button> (its keyboard button) has the focus. */
export function openOnFocus(button: EventTarget, doorId: string, opening = hatchOpening): void {
  button.addEventListener("focus", () => opening.focus(doorId));
  button.addEventListener("blur", () => opening.focus(undefined));
}

/**
 * Opens the hatch a mouse or pen is over on <canvas> (<pick> says which, given where on it in CSS pixels: undefined, none), and shuts it again once the
 * pointer leaves the canvas, goes out of it or is cancelled. A finger has no hover: a pan or pinch over a hatch never
 * opens it, and lifting the finger shuts any left open. Returns what stops the watching.
 */
export function watchHover(canvas: EventTarget, pick: (x: number, y: number) => string | undefined, opening = hatchOpening): () => void {
  const moved = (event: Event): void => {
    const { offsetX = 0, offsetY = 0 } = event as Partial<PointerEvent>;
    opening.point(isTouch(event) ? undefined : pick(offsetX, offsetY));
  };
  const gone = (): void => opening.point(undefined);
  const lifted = (event: Event): void => {
    if (isTouch(event)) gone();
  };
  const ends = ["pointerleave", "pointerout", "pointercancel"];
  canvas.addEventListener("pointermove", moved);
  canvas.addEventListener("pointerup", lifted);
  for (const type of ends) canvas.addEventListener(type, gone);
  return () => {
    canvas.removeEventListener("pointermove", moved);
    canvas.removeEventListener("pointerup", lifted);
    for (const type of ends) canvas.removeEventListener(type, gone);
  };
}

function isTouch(event: Event): boolean {
  return (event as Partial<PointerEvent>).pointerType === "touch";
}

/** How open a lid, or a door (doorwayScene.ts), is (0 shut, 1 open) after <seconds> more of swinging towards <open>. */
export function swingTowards(openness: number, open: boolean, seconds: number): number {
  const step = Math.max(0, seconds) / swingTime;
  return open ? Math.min(1, openness + step) : Math.max(0, openness - step);
}

/** How wide and deep a part is, before it is turned. */
function sizeOf(part: Part): [number, number] {
  switch (part.shape) {
    case "box": return [part.width, part.depth];
    case "model": return [0, 0];
    default: return [part.diameter, part.diameter];
  }
}

/** How far a part reaches either way along x and z from its middle, turned about the vertical or not. */
function footprint(part: Part): { x: number; z: number } {
  const [width, depth] = sizeOf(part);
  const turn = part.turn?.[1] ?? 0;
  const [cos, sin] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
  return { x: (cos * width + sin * depth) / 2, z: (sin * width + cos * depth) / 2 };
}

/**
 * A hatch's design split into its lid (the parts drawn only shut: growth until stage 1) and the rest, which stays put;
 * and the hinge the lid swings about, at the back left corner of its footprint, in the design's own space.
 */
export function hatchParts(design: Pick<PropDesign, "parts" | "growth">): { fixed: Part[]; lid: Part[]; hinge: { x: number; z: number } } {
  const lidSteps = (design.growth ?? []).filter((step) => (step.from ?? 0) === 0 && step.until === 1);
  const lid = lidSteps.flatMap((step) => step.parts);
  const fixed = [...design.parts, ...(design.growth ?? []).filter((step) => !lidSteps.includes(step)).flatMap((step) => step.parts)];
  if (lid.length === 0) {
    return { fixed, lid, hinge: { x: 0, z: 0 } };
  }
  const x = Math.min(...lid.map((part) => part.at[0] - footprint(part).x));
  const z = Math.max(...lid.map((part) => part.at[2] + footprint(part).z));
  return { fixed, lid, hinge: { x, z } };
}

/** <parts> moved so that <origin> is their middle. */
export function partsFrom(parts: readonly Part[], origin: { x: number; z: number }): Part[] {
  return parts.map((part) => ({ ...part, at: [part.at[0] - origin.x, part.at[1], part.at[2] - origin.z] }));
}
