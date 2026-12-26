import { describe, expect, it } from "vitest";
import { catAlong, faceAlong, faceDrop, facePoint, faceSlope, faceSpan, troughDepth, waveFor } from "./surfWave";

const fit = (catY: number, gap = 1400, onWater = true) => ({ catX: 480, catY, lipY: 240, gap, curlX: 1510 - gap, onWater });

describe("the wave the picture draws", () => {
  it("rises in a curve from the trough to the crest, steep under the crest and flat at the trough", () => {
    expect([faceDrop(0), faceDrop(1)]).toEqual([0, 1]);
    expect(faceSlope(0)).toBeGreaterThan(50);
    expect(faceSlope(1)).toBeCloseTo(0);
    expect(faceAlong(faceDrop(0.3))).toBeCloseTo(0.3);
  });

  it("puts the cat on its face wherever down it the cat is, so the board lies along the slope", () => {
    for (const depth of [0, 40, 150, 300, troughDepth]) {
      const wave = waveFor(fit(240 + depth));
      const on = facePoint(wave, catAlong(wave, 480));
      expect(on.x).toBeCloseTo(480);
      expect(on.y).toBeCloseTo(240 + depth);
    }
  });

  it("keeps the crest where it was while the cat is in the air", () => {
    const riding = waveFor(fit(300));
    expect(waveFor(fit(100, 1400, false), riding.crestX).crestX).toBe(riding.crestX);
  });

  it("curls its lip further over as the curl comes nearer, right over the cat in the barrel, its white water chasing the cat", () => {
    const far = waveFor(fit(400, 1500));
    const barrel = waveFor(fit(400, 950));
    expect(far.curl).toBe(60);
    expect(barrel.crestX + barrel.curl).toBeGreaterThan(480);
    expect(barrel.foamTo).toBeLessThan(480);
    expect(far.foamTo).toBeLessThan(barrel.foamTo);
    expect(faceSpan).toBeGreaterThan(troughDepth);
  });
});
