import { describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import type { WildlifeMotion } from "./recipes";
import { motionOf } from "./wildlife";

type Part = { shape: string; at: [number, number, number]; height?: number; diameter?: number; width?: number; depth?: number };
type Draft = {
  rooms: { id: string; layout: { props: { kind: string; spot: { x: number; z: number }; radius: number }[] }; look: { wildlife?: string } }[];
  wildlife: { id: string; parts: Part[]; motion: WildlifeMotion }[];
  propDesigns: { kind: string; parts: Part[] }[];
};
const file = JSON.parse(drafts) as Draft;
const must = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error(`missing: ${what}`);
  return value;
};
const halfHeight = (part: Part): number => (part.shape === "ball" ? (part.height ?? part.diameter ?? 0) : (part.height ?? 0)) / 2;

describe("the Beacon's gulls", () => {
  it("never fly into the lantern room or its cap, over ten minutes of wheeling round it", () => {
    const deck = must(file.rooms.find((room) => room.id === "lighthouse-beacon"), "the Beacon");
    const gulls = must(file.wildlife.find((w) => w.id === deck.look.wildlife), "its gulls");
    const lantern = must(deck.layout.props.find((prop) => prop.kind === "beacon-lantern-room"), "the lantern room");
    const design = must(file.propDesigns.find((d) => d.kind === "beacon-lantern-room"), "its design");
    // Its top: the highest part (the weather vane), drawn at its own size (placed at the radius it is designed for).
    const top = Math.max(...design.parts.map((part) => part.at[1] + Math.max(halfHeight(part), (part.width ?? 0) / 2, (part.depth ?? 0) / 2)));
    const path = must(motionOf(gulls.motion, { pond: null, props: [] }), "a path");
    const reach = lantern.radius + 0.3;
    let closest = Infinity;
    for (let t = 0; t < 600; t += 0.05) {
      const [x, y, z] = path(t);
      const [aheadX, , aheadZ] = path(t + 0.05);
      const heading = Math.atan2(aheadX - x, aheadZ - z);
      for (const part of gulls.parts) {
        const [px, py, pz] = part.at;
        // The mesh turns about the vertical to its heading, as wildlife() turns it.
        const wx = x + px * Math.cos(heading) + pz * Math.sin(heading);
        const wz = z - px * Math.sin(heading) + pz * Math.cos(heading);
        const low = y + py - halfHeight(part) - 0.05;
        if (Math.hypot(wx - lantern.spot.x, wz - lantern.spot.z) < reach) closest = Math.min(closest, low - top);
      }
    }
    expect(closest).toBeGreaterThan(0.1);
  });
});
