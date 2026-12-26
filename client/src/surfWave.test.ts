import { describe, expect, it } from "vitest";
import { backY, catAlong, faceAlong, faceDrop, facePoint, faceSlope, faceSpan, faceY, iceSign, iceY, troughDepth, waveFor } from "./surfWave";
import { boardHalf, iceHalf } from "./surf";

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

describe("a block of ice on the wave", () => {
  const wave = { crestX: 400, lipY: 240, curl: 60, foamTo: 300 };
  const catX = 480;
  const waveWith = (catY: number) => waveFor(fit(catY), undefined);

  it("is drawn at its own height where it can touch the cat, whatever the wave under it", () => {
    for (const dx of [0, 40, 84.9, -84.9]) {
      for (const catY of [150, 250, 400]) {
        const w = waveWith(catY);
        expect(iceY(w, catX + dx, catY - 20, catX)).toBeCloseTo(catY - 20);
      }
    }
  });

  it("overlaps the drawn board at the first frame the run counts a hit, on any wave", () => {
    const [blockW, blockH] = iceHalf;
    const [boardW, boardH] = boardHalf;
    for (const catY of [120, 200, 300]) {
      const w = waveWith(catY);
      const hitX = catX + (blockW + boardW) / 100 - 0.01;
      const hitY = catY + (blockH + boardH) / 100 - 0.01;
      const drawn = iceY(w, hitX, hitY, catX);
      expect(Math.abs(drawn - catY)).toBeLessThan((blockH + boardH) / 100);
    }
  });

  it("does not move when only the cat's height changes, out ahead of it", () => {
    const ahead = catX + 600;
    const a = iceY(waveWith(150), ahead, 320, catX);
    const b = iceY(waveWith(250), ahead, 320, catX);
    expect(Math.abs(a - b)).toBeLessThan(1);
  });

  it("is drawn lower on the screen (a bigger y) further down the face: the same block is lower out on the flat sea than up the face", () => {
    const onFace = iceY(wave, wave.crestX + 250, 400, 0);
    const onSea = iceY(wave, wave.crestX + faceSpan + 900, 400, 0);
    expect(onSea).toBeGreaterThan(onFace);
  });

  it("follows the drawn back of the wave once it has passed the cat", () => {
    const behind = wave.crestX - 200;
    expect(faceY(wave, behind)).toBeCloseTo(backY(wave, behind));
    expect(backY(wave, behind)).toBeGreaterThan(wave.lipY + 40);
    expect(backY(wave, wave.crestX)).toBeCloseTo(wave.lipY);
    expect(faceY(wave, wave.crestX + faceSpan * 3)).toBe(wave.lipY + troughDepth);
  });
});

describe("the warning sign for ice", () => {
  const shown = { x: 0, y: 100, width: 360, height: 400 };

  it("is pinned inside the visible strip, at its right edge when the stage is wider", () => {
    expect(iceSign(shown, 700, 300).x).toBeLessThan(shown.x + shown.width);
    expect(iceSign({ ...shown, width: 2000 }, 700, 300).x).toBe(700);
  });

  it("is kept inside the picture's height", () => {
    expect(iceSign(shown, 700, 9000).y).toBeLessThanOrEqual(shown.y + shown.height - 30);
    expect(iceSign(shown, 700, -9000).y).toBeGreaterThanOrEqual(shown.y + 30);
    expect(iceSign(shown, 700, 300).y).toBe(300);
  });
});
