/** How high a ground patch lies (just under the floors): the world's below every room's own, which each lie above the one drawn before, so no fade covers a neighbour's ground. */
export function groundPatchHeight(wholeWorld: boolean, drawnBefore: number): number {
  return wholeWorld ? -0.03 : -0.029 + drawnBefore * 0.0004;
}
