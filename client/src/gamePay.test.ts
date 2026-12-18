import { describe, expect, it } from "vitest";
import serverPay from "../../src/Pspsps.Domain/Dojo/FortsPay.cs?raw";
import { fortsPay, fortsPayLine, paysLine, pointsPerCoin } from "./gamePay";

describe("how the games pay", () => {
  it("says the points one coin is paid for", () => {
    expect(paysLine("cartRun")).toBe("Pays 1 coin for every 25 points");
    expect(paysLine("pizza")).toBe("Pays 1 coin for every 4 points");
  });

  it("has the rates the server pays at", () => {
    expect(pointsPerCoin).toEqual({ cartRun: 25, tube: 10, catnip: 5, pizza: 4 });
  });

  it("says what Snow Forts pays, as FortsPay.cs pays it", () => {
    const paid = (name: string) => Number(new RegExp(`public const int ${name} = (\\d+);`).exec(serverPay)?.[1]);
    expect(fortsPay).toEqual({ win: paid("Win"), draw: paid("Draw"), loss: paid("Loss") });
    expect(fortsPayLine).toBe("Pays 45 coins for a win, 20 for a draw, 10 for a loss.");
  });
});
