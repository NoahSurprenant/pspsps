import { describe, expect, it, vi } from "vitest";
import { RecentRooms, shortKey } from "./recentRooms";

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

  // A home decorated and entered again, an overlay starting: only the room's latest showing is kept, not every version.
  it("keeps only what a room's latest showing used", () => {
    const kept = new RecentRooms<string>(4);
    kept.room("home");
    kept.get("home/sofa-by-the-door", () => "old");
    kept.room("home");
    kept.get("home/sofa-by-the-window", () => "new");
    kept.room("square");

    expect(kept.size).toBe(1);
    expect(kept.get("home/sofa-by-the-window", () => "made again")).toBe("new");
  });

  // Shown again, a room still finds what its last showing made, before it is let go.
  it("lets a room shown again use what it made last time", () => {
    const kept = new RecentRooms<string>(4);
    const paint = vi.fn(() => "floor");
    kept.room("cafe");
    kept.get("cafe/floor", paint);
    kept.room("cafe");
    kept.get("cafe/floor", paint);
    kept.room("square");

    expect(paint).toHaveBeenCalledOnce();
    expect(kept.size).toBe(1);
  });
});

describe("RecentRooms cleared", () => {
  it("says what it lets go of, and makes it anew when asked again", () => {
    const drop = vi.fn();
    const kept = new RecentRooms<string>(2);
    kept.room("square");
    kept.get("square/floor", () => "grass");

    kept.clear(drop);

    expect(drop.mock.calls.map(([thing]) => thing)).toEqual(["grass"]);
    expect(kept.size).toBe(0);
    expect(kept.get("square/floor", () => "snow")).toBe("snow");
  });
});

describe("shortKey", () => {
  it("is the same for the same text and short however long the text", () => {
    const text = JSON.stringify(Array.from({ length: 5000 }, (_, i) => ({ shape: "box", at: [i, 0, 1] })));

    expect(shortKey(text)).toBe(shortKey(`${text}`));
    expect(shortKey(text).length).toBeLessThan(40);
  });

  // Room shapes differ by a digit somewhere in a long list of parts: none of thousands of such texts share a key.
  it("tells apart texts that differ by little", () => {
    const base = JSON.stringify(Array.from({ length: 200 }, (_, i) => ({ shape: "box", at: [i, 0, 1] })));
    const texts = new Set<string>();
    for (let i = 0; i < 20000; i++) {
      texts.add(base.replace(`[${i % 200},`, `[${i},`) + String(i));
    }

    expect(new Set([...texts].map(shortKey)).size).toBe(texts.size);
  });

  it("tells apart texts of different lengths and of the same letters in another order", () => {
    expect(shortKey("ab")).not.toBe(shortKey("ba"));
    expect(shortKey("a")).not.toBe(shortKey("a\u0000"));
  });
});
