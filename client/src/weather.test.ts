import { describe, expect, it } from "vitest";
import { daylight, gradedColour, neutral } from "./daylight";
import {
  aboveSnow, clearSkies, isWater, liesLikeGround, flashAt, maxStrikes, WeatherBook, flashShape, holdsSnow, intensityAt, isWinter, maxParticles, particleCount, projectileKindFor, rainColour, snowColour,
  snowCover, snowCoverAlpha, snowy, strikesOf, weatherFor, withWeather, type SnowBrush, type WeatherView,
} from "./weather";

const since = "2027-06-01T12:00:00Z";
const start = Date.parse(since);
const storm: WeatherView = { kind: "storm", winter: false, since, until: "2027-06-01T12:06:00Z", seed: 1234 };
const endless: WeatherView = { ...clearSkies, climate: "sunny" };
const pouring: WeatherView = { ...clearSkies, kind: "rain", climate: "rainy" };
const snowing: WeatherView = { kind: "snow", winter: true, since, until: "2027-06-01T12:05:00Z", seed: 5 };

describe("the weather a page shows", () => {
  it("is the server's", () => {
    expect(weatherFor(storm, "", false)).toBe(storm);
    expect(weatherFor(null, "", false)).toBe(clearSkies);
  });

  it("is clear and not winter under automation, unless the page asks for the server's", () => {
    expect(weatherFor(snowing, "", true)).toBe(clearSkies);
    expect(weatherFor(snowing, "?weather=live", true)).toBe(snowing);
  });

  it("is what the page asks for, held on, snow with winter's ground", () => {
    const rain = weatherFor(storm, "?weather=rain", true);
    const snow = weatherFor(null, "?weather=snow", false);
    const winterClear = weatherFor(storm, "?weather=clear&winter=1", false);

    expect([rain.kind, rain.winter, intensityAt(rain, Date.now())]).toEqual(["rain", false, 1]);
    expect(Date.parse(weatherFor(null, "?weather=storm", false, start).since)).toBe(start - 60_000);
    expect([snow.kind, snow.winter]).toEqual(["snow", true]);
    expect([winterClear.kind, winterClear.winter]).toEqual(["clear", true]);
    expect(weatherFor(storm, "?winter=1", false)).toEqual({ ...storm, winter: true });
  });
});

describe("a world where the weather never changes", () => {
  it("has its one weather and never winter for every page, whatever it asks", () => {
    for (const asked of ["", "?weather=snow", "?weather=storm", "?winter=1", "?weather=live"]) {
      for (const lasting of [endless, pouring]) {
        expect(weatherFor(lasting, asked, false)).toBe(lasting);
        expect(weatherFor(lasting, asked, true)).toBe(lasting);
      }
    }
  });

  it("rains in full from the first moment and for years, without thunder", () => {
    for (const years of [0, 1, 10, 30]) expect(intensityAt(pouring, start + years * 365 * 86_400_000)).toBe(1);
    expect(strikesOf(pouring)).toEqual([]);
  });

  it("has its summer kept at once, whatever was told of it before", () => {
    const book = new WeatherBook();
    book.take("sunny", snowing);
    book.take("tabby", snowing);

    expect(book.take("sunny", endless)).toBe(endless);
    expect(book.take("sunny", null)).toBe(endless);
    expect(book.take("sunny", snowing), "told later by an older server").toBe(endless);
    expect(book.take("tabby", null)).toBe(snowing);
  });
});

describe("the season's projectile", () => {
  it("is a snowball in winter and a water balloon otherwise", () => {
    expect(projectileKindFor(true)).toBe("snowball");
    expect(projectileKindFor(false)).toBe("water-balloon");
    expect(projectileKindFor(isWinter(snowing))).toBe("snowball");
    expect(projectileKindFor(isWinter(storm))).toBe("water-balloon");
    expect(isWinter(undefined)).toBe(false);
  });
});

describe("how much of the weather shows", () => {
  it("comes in over its first seconds and clears before it ends; clear skies show nothing", () => {
    expect(intensityAt(storm, start)).toBe(0);
    expect(intensityAt(storm, start + 4000)).toBe(0.5);
    expect(intensityAt(storm, start + 60_000)).toBe(1);
    expect(intensityAt(storm, Date.parse(storm.until) - 2000)).toBe(0.25);
    expect(intensityAt(storm, Date.parse(storm.until) + 1000)).toBe(0);
    expect(intensityAt(clearSkies, start)).toBe(0);
  });
});

describe("the drops and flakes", () => {
  it("are capped on any screen, fewer on a phone, and fewer still with reduced motion", () => {
    const desktop = particleCount("storm", 1);
    const phone = particleCount("storm", 1, { phone: true });
    const still = particleCount("storm", 1, { phone: true, still: true });

    expect(desktop).toBeLessThanOrEqual(maxParticles);
    expect(phone).toBeLessThan(desktop);
    expect(still).toBeLessThan(phone);
    expect(still).toBeGreaterThan(0);
    expect(particleCount("rain", 50)).toBeLessThanOrEqual(maxParticles);
    expect(particleCount("clear", 1)).toBe(0);
    expect(particleCount("snow", 0.5)).toBe(Math.round(particleCount("snow", 1) / 2));
  });
});

describe("a storm's lightning", () => {
  it("strikes at the same moments in every browser, from its seed, only in a storm", () => {
    const strikes = strikesOf(storm);

    expect(strikes).toEqual(strikesOf({ ...storm }));
    expect(strikes.length).toBeGreaterThan(5);
    expect(strikes.every((s) => s.at > start && s.at < Date.parse(storm.until))).toBe(true);
    expect(strikes.every((s) => s.thunder >= 0.6 && s.thunder <= 2.6)).toBe(true);
    expect(strikesOf({ ...storm, seed: 99 })).not.toEqual(strikes);
    expect(strikesOf({ ...storm, kind: "rain" })).toEqual([]);
    expect(strikesOf({ ...storm, until: "2099-01-01T00:00:00Z" })).toHaveLength(maxStrikes);
  });

  it("flickers twice over half a second", () => {
    expect([flashShape(-0.1), flashShape(0), flashShape(0.1), flashShape(0.18), flashShape(0.6)]).toEqual([0, 1, 0.2, 0.75, 0]);
  });

  it("never flashes with reduced motion", () => {
    const strikes = strikesOf(storm);
    const [first] = strikes;
    if (!first) throw new Error("no strike");

    expect(flashAt(strikes, first.at + 10, false)).toBe(1);
    expect(flashAt(strikes, first.at + 10, true)).toBe(0);
    for (let t = start; t < Date.parse(storm.until); t += 50) {
      expect(flashAt(strikes, t, true)).toBe(0);
    }
  });
});

describe("the light under the weather", () => {
  it("is the hour's own under clear skies", () => {
    expect(withWeather(neutral, "clear", 1)).toBe(neutral);
    expect(withWeather(daylight(19), "rain", 0)).toEqual(daylight(19));
  });

  it("is dimmer and greyer in rain, darker still in a storm, the sky turned to its clouds", () => {
    const rain = withWeather(neutral, "rain", 1);
    const stormy = withWeather(neutral, "storm", 1);

    expect(rain.tint[0]).toBeLessThan(1);
    expect(stormy.tint[0]).toBeLessThan(rain.tint[0]);
    expect(stormy.saturation).toBeLessThan(rain.saturation);
    expect(rain.skyMix).toBeGreaterThan(0.5);
    expect(stormy.glow).toBeGreaterThan(rain.glow);
  });

  it("is laid over the hour's: a storm at night is darker than the night", () => {
    const night = daylight(23);
    const stormyNight = withWeather(night, "storm", 1);

    expect(stormyNight.tint[2]).toBeLessThan(night.tint[2]);
    expect(stormyNight.glow).toBe(1);
  });

  it("takes little more light from the night in rain, which may last for good: cats are still seen", () => {
    const night = daylight(23);
    const rainyNight = withWeather(night, "rain", 1);

    for (const i of [0, 1, 2] as const) {
      expect(rainyNight.tint[i]).toBeLessThan(night.tint[i]);
      expect(rainyNight.tint[i]).toBeGreaterThan(night.tint[i] * 0.9);
    }
  });

  it("is lit up by a flash", () => {
    const dark = withWeather(neutral, "storm", 1);
    const lit = withWeather(neutral, "storm", 1, 1);

    expect(lit.lift[0]).toBeGreaterThan(dark.lift[0] + 0.15);
    expect(lit.tint[0]).toBeGreaterThan(dark.tint[0]);
    expect(lit.skyMix).toBeCloseTo(1);
  });
});

describe("rain's colour", () => {
  const own: [number, number, number] = [0xd3 / 255, 0xe3 / 255, 0xf2 / 255];
  const under = (hour: number, kind: "rain" | "storm", flash = 0) => {
    const hourLight = daylight(hour);
    const light = withWeather(hourLight, kind, 1, flash);
    return { drawn: rainColour(light, hourLight.glow, flash), graded: gradedColour(own, light) };
  };

  it("is lit by day like everything else, in rain, in a storm and in its flash", () => {
    for (const { drawn, graded } of [under(12, "rain"), under(12, "storm"), under(12, "storm", 1)]) expect(drawn).toEqual(graded);
    expect(under(12, "storm", 1).drawn[0]).toBeGreaterThan(under(12, "storm").drawn[0]);
  });

  it("is its own light colour by night, whitened by a flash", () => {
    const night = under(23, "rain");

    night.drawn.forEach((channel, i) => { expect(channel).toBeCloseTo(own[i] ?? 0, 6); });
    expect(night.drawn[0]).toBeGreaterThan(night.graded[0] * 2);
    expect(under(23, "storm", 1).drawn[0]).toBeGreaterThan(under(23, "storm").drawn[0]);
  });

  it("goes from the one to the other with the dusk", () => {
    const { drawn, graded } = under(19.4, "rain");

    expect(drawn[0]).toBeGreaterThan(graded[0]);
    expect(drawn[0]).toBeLessThan(own[0]);
  });
});

describe("winter's snow on the ground", () => {
  it("never covers water painted on the ground: the sea, a river, a pool", () => {
    // Two pixels: the sea and a lawn. The cover paints both white; the sea is put back.
    let image = new Uint8ClampedArray([95, 179, 217, 255, 111, 174, 95, 255]);
    const brush: SnowBrush = {
      fillStyle: "", globalAlpha: 1,
      fillRect: () => { image = new Uint8ClampedArray([243, 247, 251, 255, 243, 247, 251, 255]); },
      beginPath: () => undefined, ellipse: () => undefined, fill: () => undefined,
      getImageData: () => ({ data: new Uint8ClampedArray(image) }),
      putImageData: (put) => { image = new Uint8ClampedArray(put.data); },
    };

    snowCover(brush, 2, 1, 1, 1, { width: 2, height: 1 });

    expect([...image]).toEqual([95, 179, 217, 255, 243, 247, 251, 255]);
    expect([isWater(95, 179, 217), isWater(111, 174, 95), isWater(217, 241, 251)]).toEqual([true, false, false]);
  });

  it("lies on tops, roofs and the upper part of a crown, never on walls", () => {
    expect(holdsSnow(1)).toBe(true);
    expect(holdsSnow(0.8)).toBe(true);
    expect(holdsSnow(0.3)).toBe(false);
    expect(holdsSnow(0)).toBe(false);
    expect(holdsSnow(-1)).toBe(false);
  });

  it("lies on the sides of what lies like ground: banks and low walls, not houses or crates", () => {
    expect(liesLikeGround({ shape: "box", width: 2.7, height: 1.9, depth: 9.6 })).toBe(true);
    expect(liesLikeGround({ shape: "box", width: 12, height: 6, depth: 1 })).toBe(false);
    expect(liesLikeGround({ shape: "box", width: 1, height: 1, depth: 1 })).toBe(false);
    expect(liesLikeGround({ shape: "ball" })).toBe(false);
  });

  it("counts a big half-buried ball, a hill or a mound, as ground, but not a tree crown or a small bush", () => {
    expect(liesLikeGround({ shape: "ball", diameter: 30, height: 16, at: [16, 0, 38.3] })).toBe(true);
    expect(liesLikeGround({ shape: "ball", diameter: 9, at: [0, 0.5, 0] })).toBe(true);
    expect(liesLikeGround({ shape: "ball", diameter: 6.05, at: [0, 6.05, 0] })).toBe(false);
    expect(liesLikeGround({ shape: "ball", diameter: 8.9, at: [0, 10.2, 0] })).toBe(false);
    expect(liesLikeGround({ shape: "ball", diameter: 6, height: 1.5, at: [-4, 0, -11.2] })).toBe(true);
    expect(liesLikeGround({ shape: "ball", diameter: 2, at: [0, 0, 0] })).toBe(false);
    expect(liesLikeGround({ shape: "ball", diameter: 3.4, at: [0, 1.3, 0] })).toBe(false);
  });

  it("turns a flat colour most of the way to snow, so the ground still shows through", () => {
    expect(snowy("#6fae5f")).not.toBe(snowColour);
    expect(snowy("#6fae5f", 1)).toBe(snowColour);
    expect(snowy("#000000", 0)).toBe("#000000");
    expect(snowy("#5fb3d9")).toBe("#5fb3d9");
  });

  it("covers a painting with snow and drifts on it, the same every time", () => {
    const calls = (seed: number) => {
      const made: string[] = [];
      const brush: SnowBrush = {
        fillStyle: "",
        globalAlpha: 1,
        fillRect: (...a) => made.push(`rect ${a.join(",")} ${String(brush.fillStyle)} ${brush.globalAlpha}`),
        beginPath: () => undefined,
        ellipse: (...a) => made.push(`drift ${a.map((n) => n.toFixed(2)).join(",")}`),
        fill: () => undefined,
        getImageData: () => ({ data: new Uint8ClampedArray(4) }),
        putImageData: () => undefined,
      };
      snowCover(brush, 200, 100, 10, seed);
      return { made, brush };
    };
    const { made, brush } = calls(3);

    expect(made[0]).toBe(`rect 0,0,200,100 ${snowColour} ${snowCoverAlpha}`);
    expect(made.filter((call) => call.startsWith("drift"))).toHaveLength(Math.round((20 * 10) / 6));
    expect(calls(3).made).toEqual(made);
    expect(brush.globalAlpha).toBe(1);
  });
});

describe("the newest weather of each world", () => {
  const later: WeatherView = { ...storm, kind: "rain", since: "2027-06-01T12:06:00Z", until: "2027-06-01T12:10:00Z" };

  it("is kept: a room's snapshot taken before a change already told never undoes it", () => {
    const book = new WeatherBook();

    expect(book.take("tabby", later)).toBe(later);
    expect(book.take("tabby", storm)).toBe(later);
    expect(book.take("tabby", null)).toBe(later);
    expect(book.take("calico", storm)).toBe(storm);
  });

  it("takes a turn of the season told for the same spell", () => {
    const book = new WeatherBook();
    book.take("tabby", storm);
    const winterNow = { ...storm, winter: true };

    expect(book.take("tabby", winterNow)).toBe(winterNow);
    expect(book.take("siamese", undefined)).toBeUndefined();
  });
});

describe("what lies under the snow", () => {
  const [flower, wall] = [{ shape: "ball" }, { shape: "box" }];

  it("is the mountaintop's tufts of grass, and the flowers on its hut's roof but not the hut", () => {
    expect(aboveSnow("peaks3-tuft", [flower, wall])).toEqual([]);
    expect(aboveSnow("peaks-hut", [flower, wall])).toEqual([wall]);
  });

  it("is nothing of any other prop", () => {
    expect(aboveSnow("bench", [flower, wall])).toEqual([flower, wall]);
  });
});
