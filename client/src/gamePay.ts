// How each arcade game pays, to say so before a round: the points one coin is paid for, as the server pays them
// (PointsPerCoin in src/Pspsps.Domain: CartRunPay, TubePay, CatnipPay, PizzaPay; its tests hold these to those).

export type PaidGame = "cartRun" | "tube" | "catnip" | "pizza";

export const pointsPerCoin: Readonly<Record<PaidGame, number>> = { cartRun: 25, tube: 10, catnip: 5, pizza: 4 };

/** What a game's start card says of its pay: a line a player reads once, before the first round. */
export function paysLine(game: PaidGame): string {
  return `Pays 1 coin for every ${pointsPerCoin[game]} points`;
}

/** What a game of Snow Forts pays, as the server pays it (FortsPay in src/Pspsps.Domain/Dojo; its tests hold these to those). */
export const fortsPay = { win: 45, draw: 20, loss: 10 } as const;

/** Snow Forts's pay, as its start card says it. */
export const fortsPayLine = `Pays ${fortsPay.win} coins for a win, ${fortsPay.draw} for a draw, ${fortsPay.loss} for a loss.`;
