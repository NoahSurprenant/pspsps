import { describe, expect, it } from "vitest";
import { HatchOpening, hatchParts, openOnFocus, partsFrom, swingTowards, watchHover } from "./hatches";
import type { Part } from "./props";

const hole: Part = { shape: "box", width: 1, height: 0.02, depth: 0.8, at: [0, 0.01, 0], colour: "#000000" };
const body: Part = { shape: "box", width: 1.2, height: 1.9, depth: 0.9, at: [0, 0.95, 0], colour: "#1f1c26" };
const cone: Part = { shape: "cylinder", diameter: 0.4, height: 0.1, at: [0, 0.6, -0.5], colour: "#4a4458" };

describe("HatchOpening", () => {
  it("opens a hatch while the pointer is over it, while its button has the focus, or while the cat stands on it", () => {
    const opening = new HatchOpening();

    expect(opening.isOpen("down")).toBe(false);
    expect(opening.isOpen("down", true)).toBe(true);
    opening.point("down");
    expect(opening.isOpen("down")).toBe(true);
    expect(opening.isOpen("up")).toBe(false);
    opening.point(undefined);
    opening.focus("down");
    expect(opening.isOpen("down")).toBe(true);
    opening.focus(undefined);
    expect(opening.isOpen("down")).toBe(false);
  });

  it("forgets the last room's pointer and focus", () => {
    const opening = new HatchOpening();
    opening.point("down");
    opening.focus("up");

    opening.reset();

    expect([opening.isOpen("down"), opening.isOpen("up")]).toEqual([false, false]);
  });
});

describe("openOnFocus", () => {
  it("opens the hatch while its keyboard button has the focus, and shuts it when the focus leaves", () => {
    const opening = new HatchOpening();
    const button = new EventTarget();
    openOnFocus(button, "down", opening);

    button.dispatchEvent(new Event("focus"));
    expect(opening.isOpen("down")).toBe(true);
    button.dispatchEvent(new Event("blur"));
    expect(opening.isOpen("down")).toBe(false);
  });
});

describe("swingTowards", () => {
  it("swings open and shut a little each frame, and no further than all the way", () => {
    const half = swingTowards(0, true, 0.175);

    expect(half).toBeCloseTo(0.5, 5);
    expect(swingTowards(half, true, 1)).toBe(1);
    expect(swingTowards(1, false, 0.175)).toBeCloseTo(0.5, 5);
    expect(swingTowards(0.2, false, 1)).toBe(0);
    expect(swingTowards(0.3, true, -1)).toBeCloseTo(0.3, 9);
  });
});

describe("hatchParts", () => {
  it("takes the parts drawn only shut as the lid, hinged at the back left of its footprint", () => {
    const parts = hatchParts({ parts: [hole], growth: [{ until: 1, parts: [body, cone] }] });

    expect(parts.fixed).toEqual([hole]);
    expect(parts.lid).toEqual([body, cone]);
    expect(parts.hinge.x).toBeCloseTo(-0.6, 5);
    expect(parts.hinge.z).toBeCloseTo(0.45, 5);
  });

  it("keeps parts drawn only open, and gives a ladder with no lid nothing to swing", () => {
    const rung: Part = { ...hole, at: [0, 1, 0.3] };
    const ladder = hatchParts({ parts: [hole], growth: [{ from: 1, parts: [rung] }] });

    expect(ladder.fixed).toEqual([hole, rung]);
    expect(ladder.lid).toEqual([]);
  });

  it("measures a lid turned about the vertical by its turned footprint", () => {
    const turned: Part = { ...body, turn: [0, Math.PI / 2, 0] };

    expect(hatchParts({ parts: [], growth: [{ until: 1, parts: [turned] }] }).hinge.x).toBeCloseTo(-0.45, 5);
  });
});

describe("partsFrom", () => {
  it("moves parts to be measured from another middle", () => {
    expect(partsFrom([cone], { x: -0.6, z: 0.45 })[0]?.at).toEqual([0.6, 0.6, -0.95]);
  });
});

describe("watchHover", () => {
  const pointer = (type: string, pointerType: string): Event => Object.assign(new Event(type), { pointerType });

  it("opens the hatch a mouse is over, and shuts it when the pointer leaves the canvas, goes out or is cancelled", () => {
    const opening = new HatchOpening();
    const canvas = new EventTarget();
    let over: string | undefined = "down";
    watchHover(canvas, () => over, opening);

    canvas.dispatchEvent(pointer("pointermove", "mouse"));
    expect(opening.isOpen("down")).toBe(true);
    for (const type of ["pointerleave", "pointerout", "pointercancel"]) {
      canvas.dispatchEvent(pointer("pointermove", "mouse"));
      canvas.dispatchEvent(pointer(type, "mouse"));
      expect(opening.isOpen("down"), type).toBe(false);
    }
    canvas.dispatchEvent(pointer("pointermove", "mouse"));
    over = undefined;
    canvas.dispatchEvent(pointer("pointermove", "mouse"));
    expect(opening.isOpen("down")).toBe(false);
  });

  it("never leaves a hatch open after a finger: a pan or pinch over the manhole doesn't open it, and its end shuts it", () => {
    const opening = new HatchOpening();
    const canvas = new EventTarget();
    watchHover(canvas, () => "down", opening);

    canvas.dispatchEvent(pointer("pointermove", "touch"));
    expect(opening.isOpen("down")).toBe(false);
    canvas.dispatchEvent(pointer("pointermove", "mouse"));
    canvas.dispatchEvent(pointer("pointerup", "touch"));
    expect(opening.isOpen("down")).toBe(false);
  });

  it("stops watching when told", () => {
    const opening = new HatchOpening();
    const canvas = new EventTarget();
    const stop = watchHover(canvas, () => "down", opening);

    stop();
    canvas.dispatchEvent(pointer("pointermove", "mouse"));

    expect(opening.isOpen("down")).toBe(false);
  });
});
