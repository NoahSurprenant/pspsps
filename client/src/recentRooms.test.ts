import { describe, expect, it, vi } from "vitest";
import { RecentRooms } from "./recentRooms";

/** Shows each room in turn, each making the things named after it and any of <shared>; how many things were made. */
function walk(kept: RecentRooms<string>, rooms: string[], shared: string[] = []): number {
  const make = vi.fn((key: string) => key);
  for (const room of rooms) {
    kept.room(room);
    for (const key of [`${room}/floor`, ...shared]) {
      kept.get(key, () => make(key));
    }
  }
  return make.mock.calls.length;
}

describe("RecentRooms", () => {
  it("makes a thing once while it is kept", () => {
    const kept = new RecentRooms<string>(2);
    const paint = vi.fn(() => "floor");
    kept.room("cafe");

    expect(kept.get("cafe/floor", paint)).toBe("floor");
    expect(kept.get("cafe/floor", paint)).toBe("floor");
    expect(paint).toHaveBeenCalledOnce();
  });

  // Out through a door and back in: the room left is still drawn.
  it("keeps what the rooms shown lately made", () => {
    expect(walk(new RecentRooms<string>(2), ["square", "cafe", "square"])).toBe(2);
  });

  // However far a cat wanders, only the last few rooms' things take memory.
  it("lets go of what no room shown lately made", () => {
    const kept = new RecentRooms<string>(2);

    expect(walk(kept, ["square", "cafe", "shop", "square"])).toBe(4);
    expect(kept.size).toBe(2);
  });

  // In and out of the café over and over is two rooms, not many: the square is still kept.
  it("counts a room shown again as one room", () => {
    expect(walk(new RecentRooms<string>(2), ["square", "cafe", "cafe", "cafe", "square"])).toBe(2);
  });

  // The ground every outdoor room shares, made long ago, stays while any recent room shows it.
  it("keeps a thing a recent room used, however long ago it was made", () => {
    const kept = new RecentRooms<string>(2);

    expect(walk(kept, ["meadow", "square", "dock"], ["grass"])).toBe(4);
    expect(kept.size).toBe(3);
  });
});
