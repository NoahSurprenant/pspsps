import { describe, expect, it } from "vitest";
import { signWords } from "./signWords";

describe("a sign's words", () => {
  it("are what it counts, how many, and of how many", () => {
    expect(signWords("Pizzas 3 of 40")).toEqual({ what: "Pizzas", count: "3", of: "40" });
    expect(signWords("Mistakes 0 of 5")).toEqual({ what: "Mistakes", count: "0", of: "5" });
    expect(signWords("Score 1240")).toEqual({ what: "Score", count: "1240" });
  });

  it("are left whole when they count nothing", () => {
    expect(signWords("")).toBeUndefined();
    expect(signWords("Out of time")).toBeUndefined();
  });
});
