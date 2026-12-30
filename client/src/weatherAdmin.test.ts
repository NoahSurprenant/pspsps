import { describe, expect, it } from "vitest";
import { mayStart, seasonChoices, seasonLine, weatherChoices, weatherLine } from "./weatherAdmin";

describe("the admin app's weather page", () => {
  it("offers the calendar, always winter and never winter", () => {
    expect(seasonChoices.map((choice) => choice.holding)).toEqual(["Automatic", "Winter", "NotWinter"]);
  });

  it("offers only the season's weather to start: snow in winter, showers and storms outside it", () => {
    const allowed = (winter: boolean) => weatherChoices.filter((choice) => mayStart(choice.kind, winter)).map((choice) => choice.kind);

    expect(allowed(true)).toEqual(["clear", "snow"]);
    expect(allowed(false)).toEqual(["clear", "rain", "storm"]);
  });

  it("offers nothing to start where it is always summer, and says it is so", () => {
    const summer = { kind: "clear" as const, winter: false, since: "2000-01-01T00:00:00Z", until: "2100-01-01T00:00:00Z", seed: 0, alwaysSummer: true };

    expect(weatherChoices.filter((choice) => mayStart(choice.kind, true, summer) || mayStart(choice.kind, false, summer))).toEqual([]);
    expect(weatherLine(summer)).toBe("always summer, under clear skies");
    expect(mayStart("rain", false, { ...summer, alwaysSummer: false })).toBe(true);
  });

  it("says what the season is and why", () => {
    expect(seasonLine({ holding: "Automatic", winter: true, timeZone: "America/New_York" }))
      .toBe("It is winter, by the calendar (December 1 to the end of February, America/New_York).");
    expect(seasonLine({ holding: "NotWinter", winter: false, timeZone: "America/New_York" })).toBe("It is not winter: held so by an admin, whatever the date.");
  });

  it("says a world's weather and until when", () => {
    const weather = { kind: "storm" as const, winter: false, since: "2027-06-01T12:00:00Z", until: "2027-06-01T12:05:00Z", seed: 1 };

    expect(weatherLine(weather, "en-US", "UTC")).toBe("a thunderstorm until 12:05 PM");
  });
});
