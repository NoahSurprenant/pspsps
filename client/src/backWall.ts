// The back wall of a room as it is drawn: by the room (scene.ts), and by the check that nothing flickers (drawnFights.ts).
import type { Part } from "./props";
import { wallHeight } from "./view";

/**
 * A room's back wall, on the far edge of a floor <width> by <depth> metres round (x, z). It ends 7 mm short of the floor each side: the ink round it, which draws
 * the line of the room's corner, then stands clear in front of a side wall 5 cm outside the floor rather than in its face, where the line would come and go.
 */
export function backWall({ width, depth, x = 0, z = 0 }: { width: number; depth: number; x?: number; z?: number }, colour: string): Part {
  return { shape: "box", width: width - 0.014, height: wallHeight, depth: 0.3, at: [x, wallHeight / 2, z + depth / 2 + 0.15], colour };
}
