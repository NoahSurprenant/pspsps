import { describe, expect, it } from "vitest";
import { startSled } from "./slide";
import { tagOf } from "./slideDialog";
import type { SledNow } from "./slideSession";

function now(more: Partial<SledNow["cat"]> = {}, you = false, down = 0): SledNow {
  return {
    cat: { playerId: "bo", name: "Bo", seat: 1, steers: [], finishTick: -1, place: 0, coins: 0, left: false, ...more },
    sled: { ...startSled(1, 2), down }, colour: "#3f6fb5", you,
  };
}

describe("the tags across the top of the slide", () => {
  it("name each cat (You for the player), with its place once final, a mark while it sits out a fall, and say so", () => {
    expect(tagOf(now())).toEqual({ text: "Bo", label: "Bo" });
    expect(tagOf(now({}, true))).toEqual({ text: "You", label: "Bo" });
    expect(tagOf(now({}, false, 12))).toEqual({ text: "Bo 💫", label: "Bo, fell off" });
    expect(tagOf(now({ place: 2 }, true))).toEqual({ text: "2nd You", label: "Bo, 2nd" });
    expect(tagOf(now({ left: true }))).toEqual({ text: "Bo", label: "Bo, left the race" });
  });
});
