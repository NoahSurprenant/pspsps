import { describe, expect, it } from "vitest";
import { isPhone } from "./phone";

const device = (coarse: boolean, width: number, height: number) => ({
  matchMedia: (query: string) => ({ matches: coarse && query === "(pointer: coarse)" }),
  screen: { width, height },
});

describe("isPhone", () => {
  it("knows a phone, either way up", () => {
    expect(isPhone(device(true, 390, 844))).toBe(true);
    expect(isPhone(device(true, 844, 390))).toBe(true);
  });

  it("leaves a tablet and a computer as they are", () => {
    expect(isPhone(device(true, 820, 1180))).toBe(false);
    expect(isPhone(device(false, 390, 844))).toBe(false);
  });

  it("says no where there is nothing to ask", () => {
    expect(isPhone(undefined)).toBe(false);
    expect(isPhone({})).toBe(false);
  });
});
