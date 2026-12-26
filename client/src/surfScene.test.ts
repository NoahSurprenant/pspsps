import { describe, expect, it } from "vitest";
import { curlAt, poseOf, sceneAt } from "./surfScene";

describe("the surfing picture", () => {
  it("draws a stage point a hundredth of a unit a pixel, up as up", () => {
    expect(sceneAt(48000, 24000)).toEqual({ x: 4.8, y: -2.4 });
  });

  it("puts the curl's edge 1510 pixels right of where the wave is kept: in sight on the left at the start, past the cat in the tube", () => {
    expect(curlAt({ waveX: -140000 })).toBe(110);
    expect(curlAt({ waveX: -100000 })).toBe(510);
  });

  it("poses the cat for its trick: a wave, lying back, upside down for a handstand, dancing, and flat out wiped out", () => {
    const pose = (trickType: string, phase: "riding" | "wipeout" = "riding") => poseOf({ trickType, phase, stabilizing: false, grinding: false });
    expect(pose("wave").clip).toBe("wave");
    expect(pose("lie").clip).toBe("sit");
    expect(pose("hand").upsideDown).toBe(true);
    expect(pose("dance").clip).toBe("dance");
    expect(pose("wave>pawwave").upsideDown).toBe(true);
    expect(pose("sundance^").clip).toBe("dance");
    expect(pose("none", "wipeout").clip).toBe("sleep");
    expect(pose("none")).toEqual({ clip: "idle", upsideDown: false });
  });
});
