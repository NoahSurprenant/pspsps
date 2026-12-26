import { describe, expect, it } from "vitest";
import { hold, keyA, keyD, keyS, keyW } from "./surf";
import { pads } from "./surfDialog";

describe("the surfing panel on a phone", () => {
  it("has a pad for each trick key and one to hold, as the keyboard has", () => {
    expect(pads.map((pad) => pad.button)).toEqual([keyA, keyW, keyS, keyD, hold]);
    expect(pads.every((pad) => pad.label.length <= 4)).toBe(true);
    expect(new Set(pads.map((pad) => pad.name)).size).toBe(pads.length);
  });
});
