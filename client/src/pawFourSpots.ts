// Where things are in the Paw Four picture, as plain numbers: the 3D scene draws by them and the panel reads a pointer by
// them, so the panel loads no 3D.
import { columns, rows } from "./pawFourSession";

/** How far to each side of the middle is in the picture. */
export const halfWidth = 7.6;
/** How high the piece waiting to be dropped hangs. */
export const hangingHeight = rows + 1.15;

/** The middle of a board cell (row by row from the bottom, left to right). */
export function cellSpot(cell: number): { x: number; y: number } {
  return { x: (cell % columns) - (columns - 1) / 2, y: Math.floor(cell / columns) + 0.95 };
}

/** The column under a point <across> the picture (0 its left edge, 1 its right), if it is over the board. */
export function columnAt(across: number): number | undefined {
  const column = Math.floor((across * 2 - 1) * halfWidth + columns / 2);
  return column >= 0 && column < columns ? column : undefined;
}
