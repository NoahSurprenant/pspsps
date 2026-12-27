import { describe, expect, it, vi } from "vitest";
import {
  aimedTap, arcHeight, arcPoint, catHit, throwReach, flightSeconds, isThrowKey, maxProjectiles, projectileLooks, soapyAt, splashOpacity,
  splashSeconds, targetHit, targetKinds, ThrowAim, ThrowPace, Volley, wobbleAngle, wobbleSeconds,
} from "./throwing";
import { projectileKindFor } from "./weather";

const onPage = { tagName: "BODY", isContentEditable: false } as unknown as EventTarget;
const chatBox = { tagName: "INPUT", isContentEditable: false } as unknown as EventTarget;

function press(key: string, more: Partial<Parameters<typeof isThrowKey>[0]> = {}) {
  return isThrowKey({ key, altKey: false, ctrlKey: false, metaKey: false, repeat: false, target: onPage, ...more });
}

describe("what is thrown", () => {
  it("is a water balloon, and a snowball in winter", () => {
    expect(projectileKindFor(false)).toBe("water-balloon");
    expect(projectileKindFor(true)).toBe("snowball");
    expect(Object.keys(projectileLooks).sort()).toEqual(["snowball", "soap-bubble", "water-balloon"]);
  });

  it("comes in bright colours as a balloon, and white as a snowball", () => {
    expect(new Set(projectileLooks["water-balloon"].colours).size).toBeGreaterThanOrEqual(4);
    expect(projectileLooks["water-balloon"].knot).toBe(true);
    expect(projectileLooks.snowball.colours).toEqual(["#f6f9fc"]);
    expect(projectileLooks.snowball.knot).toBe(false);
  });

  it("is a soap bubble from the washing side of the Hotel's spa, and from nowhere else", () => {
    expect(soapyAt("hotel-spa", { x: 5, z: -2 })).toBe(true);
    expect(soapyAt("hotel-spa", { x: 0, z: -2 }), "the aisle").toBe(false);
    expect(soapyAt("hotel-spa", { x: -5, z: -2 }), "the gym").toBe(false);
    expect(soapyAt("hotel", { x: 5, z: -2 })).toBe(false);
    expect(soapyAt("constructor", { x: 5, z: -2 })).toBe(false);
    expect(projectileLooks["soap-bubble"].suds).toBe(true);
  });

  it("knows the Fort's target", () => {
    expect(targetKinds.has("fort-balloon-target")).toBe(true);
  });
});

describe("arcPoint", () => {
  const from = { x: 0, y: 0.7, z: 0 };
  const to = { x: 8, y: 0, z: 6 };

  it("starts at the paw and ends on the spot", () => {
    expect(arcPoint(from, to, 0)).toEqual(from);
    expect(arcPoint(from, to, 1)).toEqual(to);
  });

  it("rises over the straight line at the middle, by the throw's height", () => {
    const top = arcPoint(from, to, 0.5);
    expect(top.x).toBeCloseTo(4);
    expect(top.z).toBeCloseTo(3);
    expect(top.y).toBeCloseTo(0.35 + arcHeight(10));
  });

  it("writes into the point it is given, so a frame makes no new one", () => {
    const out = { x: 0, y: 0, z: 0 };
    expect(arcPoint(from, to, 1, out)).toBe(out);
    expect(out).toEqual(to);
  });

  it("stays at its ends before and after the flight", () => {
    expect(arcPoint(from, to, -1)).toEqual(from);
    expect(arcPoint(from, to, 2)).toEqual(to);
  });

  it("flies a long throw higher and a little longer than a short one, under a second and a half", () => {
    expect(arcHeight(10)).toBeGreaterThan(arcHeight(2));
    expect(flightSeconds(10)).toBeGreaterThan(flightSeconds(2));
    expect(flightSeconds(10)).toBeLessThan(1.5);
    expect(flightSeconds(0)).toBeGreaterThan(0);
  });
});

describe("splashOpacity", () => {
  it("is whole at first, fades at the end, and is gone after a few seconds", () => {
    expect(splashOpacity(0)).toBe(1);
    expect(splashOpacity(1.5)).toBe(1);
    const fading = splashOpacity(splashSeconds - 0.5);
    expect(fading).toBeGreaterThan(0);
    expect(fading).toBeLessThan(1);
    expect(splashOpacity(splashSeconds)).toBe(0);
    expect(splashSeconds).toBeGreaterThanOrEqual(2);
    expect(splashSeconds).toBeLessThanOrEqual(5);
  });
});

describe("wobbleAngle", () => {
  it("rocks both ways after a hit, then settles", () => {
    const angles = Array.from({ length: 40 }, (_, step) => wobbleAngle(step * 0.05));
    expect(Math.max(...angles)).toBeGreaterThan(0.1);
    expect(Math.min(...angles)).toBeLessThan(-0.1);
    expect(wobbleAngle(wobbleSeconds)).toBe(0);
    expect(wobbleAngle(-0.1)).toBe(0);
    expect(Math.abs(wobbleAngle(wobbleSeconds - 0.3))).toBeLessThan(0.05);
  });
});

describe("targetHit", () => {
  const near = { id: "near", x: 2, z: 0, radius: 0.8 };
  const far = { id: "far", x: 2.5, z: 0, radius: 1.2 };

  it("is the target the throw lands on, the nearest of two", () => {
    expect(targetHit([far, near], { x: 2.1, z: 0.1 })?.id).toBe("near");
  });

  it("is none for a throw beside every target", () => {
    expect(targetHit([near], { x: 3, z: 0 })).toBeUndefined();
    expect(targetHit([], { x: 0, z: 0 })).toBeUndefined();
  });

  it("asks a target that isn't round whether the spot is on it: a long bed takes a throw near its end", () => {
    const bed = { id: "bed", x: 0, z: 0, radius: 1, contains: (at: { x: number; z: number }) => Math.abs(at.x) <= 1.5 && Math.abs(at.z) <= 0.5 };
    expect(targetHit([bed], { x: 1.4, z: 0.2 })?.id).toBe("bed");
    expect(targetHit([bed], { x: 0, z: 0.8 })).toBeUndefined();
  });
});

describe("catHit", () => {
  const cats = [
    { playerId: "tom", x: 0, z: 0 },
    { playerId: "felix", x: 1, z: 0 },
    { playerId: "luna", x: 1.3, z: 0 },
  ];

  it("splashes the nearest cat where the throw lands", () => {
    expect(catHit(cats, { x: 1.2, z: 0.1 }, "tom")).toBe("luna");
    expect(catHit(cats, { x: 0.9, z: 0 }, "tom")).toBe("felix");
  });

  it("never splashes the cat that threw it, nor a cat out of reach", () => {
    expect(catHit(cats, { x: 0, z: 0 }, "tom")).toBeUndefined();
    expect(catHit(cats, { x: 5, z: 5 }, "tom")).toBeUndefined();
  });
});

describe("Volley", () => {
  it("shows ten at most, pushing out the oldest first", () => {
    const volley = new Volley<number>();
    const pushedOut = Array.from({ length: maxProjectiles + 2 }, (_, n) => volley.add(n)).flat();
    expect(maxProjectiles).toBe(10);
    expect(pushedOut).toEqual([0, 1]);
    expect(volley.items).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it("forgets a throw whose splash is gone", () => {
    const volley = new Volley<string>(3);
    volley.add("a");
    volley.add("b");
    volley.remove("a");
    volley.remove("never shown");
    expect(volley.items).toEqual(["b"]);
  });
});

describe("isThrowKey", () => {
  it("is T, either case, with no modifier or held key", () => {
    expect(press("t")).toBe(true);
    expect(press("T")).toBe(true);
    expect(press("y")).toBe(false);
    expect(press("t", { ctrlKey: true })).toBe(false);
    expect(press("t", { repeat: true })).toBe(false);
  });

  it("leaves a T typed in the chat box alone", () => {
    expect(press("t", { target: chatBox })).toBe(false);
  });
});

describe("ThrowAim", () => {
  it("starts with the key, and the next tap throws and ends it", () => {
    const changed = vi.fn();
    const aim = new ThrowAim(changed);
    expect(aim.take()).toBe(false);
    aim.toggle();
    expect(aim.on).toBe(true);
    expect(aim.take()).toBe(true);
    expect(aim.on).toBe(false);
    expect(aim.take()).toBe(false);
    expect(changed.mock.calls).toEqual([[true], [false]]);
  });

  it("is called off by the key again, or by Escape", () => {
    const aim = new ThrowAim();
    aim.toggle();
    aim.toggle();
    expect(aim.on).toBe(false);
    aim.toggle();
    aim.cancel();
    expect(aim.on).toBe(false);
  });
});

describe("aimedTap", () => {
  it("throws and ends aiming when the pace allows", () => {
    const aim = new ThrowAim();
    aim.toggle();
    expect(aimedTap(aim, new ThrowPace(), 1000)).toBe(true);
    expect(aim.on).toBe(false);
  });

  it("keeps aiming, throwing nothing, for a tap too soon after the last throw", () => {
    const aim = new ThrowAim();
    const pace = new ThrowPace();
    pace.tryThrow(1000);
    aim.toggle();
    expect(aimedTap(aim, pace, 1300)).toBe(false);
    expect(aim.on).toBe(true);
    expect(aimedTap(aim, pace, 1800)).toBe(true);
    expect(aim.on).toBe(false);
  });
});

describe("throwReach", () => {
  it("is the server's ten metres (Throwing.MaxDistance)", () => {
    expect(throwReach).toBe(10);
  });
});

describe("ThrowPace", () => {
  it("lets a throw go at most every 800 ms", () => {
    const pace = new ThrowPace();
    expect(pace.tryThrow(1000)).toBe(true);
    expect(pace.tryThrow(1799)).toBe(false);
    expect(pace.tryThrow(1800)).toBe(true);
  });
});
