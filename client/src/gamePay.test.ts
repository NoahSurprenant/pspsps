import { describe, expect, it } from "vitest";
import { paysLine, pointsPerCoin } from "./gamePay";

describe("how the games pay", () => {
  it("says the points one coin is paid for", () => {
    expect(paysLine("cartRun")).toBe("Pays 1 coin for every 25 points");
    expect(paysLine("pizza")).toBe("Pays 1 coin for every 4 points");
  });

  it("has the rates the server pays at", () => {
    expect(pointsPerCoin).toEqual({ cartRun: 25, tube: 10, catnip: 5, pizza: 4, mix: 10, surf: 10, herd: 10, flight: 2 });
  });
});
