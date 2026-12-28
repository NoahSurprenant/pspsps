export interface Flat {
  x: number;
  z: number;
}

/** How quickly a cat on ice gets its speed up or down, per second: a grip of 1 would take about a second to turn. */
export const iceGrip = 1.5;

/** Slows a walk to a stop over the last stretch to its spot, per metre of distance. */
const brake = 2.2;

/** What a cat's walking speed (metres a second) becomes on ice in one frame: it speeds up, turns and stops slowly, so it slides. */
export function slide(velocity: Flat, from: Flat, to: Flat, speed: number, seconds: number): Flat {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  const pace = distance < 0.02 ? 0 : Math.min(speed, distance * brake);
  const wanted = distance < 0.02 ? { x: 0, z: 0 } : { x: (dx / distance) * pace, z: (dz / distance) * pace };
  const blend = Math.min(1, iceGrip * seconds);
  const x = velocity.x + (wanted.x - velocity.x) * blend;
  const z = velocity.z + (wanted.z - velocity.z) * blend;
  return Math.hypot(x, z) < 0.05 && pace === 0 ? { x: 0, z: 0 } : { x, z };
}

/** Whether a spot is on a room's floor (its middle and size, in world metres). */
export function onFloor(spot: Flat, room: { x: number; z: number; width: number; depth: number }): boolean {
  return Math.abs(spot.x - room.x) <= room.width / 2 && Math.abs(spot.z - room.z) <= room.depth / 2;
}

export interface Ball {
  kind: string;
  x: number;
  z: number;
  velocityX: number;
  velocityZ: number;
}

/** Where to draw a ball that was last told to be at (x, z) going (velocityX, velocityZ), <seconds> ago, easing from where it is drawn and never through the <boards>. */
export function followBall(drawn: Flat, told: Ball, seconds: number, frame: number, boards?: Boards): Flat {
  const straight = { x: told.x + told.velocityX * seconds, z: told.z + told.velocityZ * seconds };
  const ahead = boards ? insideBoards(straight, boards) : straight;
  const ease = Math.min(1, frame * 14);
  return { x: drawn.x + (ahead.x - drawn.x) * ease, z: drawn.z + (ahead.z - drawn.z) * ease };
}

/** A pitch's boards: its middle, how far the ball goes from it either way, and the arcs its corners are rounded in (0: square). */
export interface Boards extends Flat { halfWidth: number; halfDepth: number; corner: number }

/** How far inside the room's edge the ball stops, a rounded rink's arcs, and half a net's mouth: the server's (src/Pspsps.Domain/Rooms/PitchBall.cs). */
const margin = 1.2;
const rinkCorner = 5;
const goalHalfWidth = 1.05;

/** The boards of a pitch as its props say (PitchBall.Of): rounded where the rounded ones stand. */
export function boardsOf(room: { x: number; z: number; width: number; depth: number; props: readonly { kind: string }[] }): Boards {
  const rounded = room.props.some((prop) => prop.kind === "rink2-board-back");
  return { x: room.x, z: room.z, halfWidth: room.width / 2 - margin, halfDepth: room.depth / 2 - margin, corner: rounded ? rinkCorner : 0 };
}

/** A spot held inside the boards, as the server holds the ball (tests/Pspsps.Domain.Test/pitch-boards-cases.json); in front of a net it may go on in. */
export function insideBoards(spot: Flat, boards: Boards): Flat {
  const [dx, dz] = [spot.x - boards.x, spot.z - boards.z];
  const [straightX, straightZ] = [boards.halfWidth - boards.corner, boards.halfDepth - boards.corner];
  const [outX, outZ] = [Math.abs(dx) - straightX, Math.abs(dz) - straightZ];
  const out = Math.hypot(outX, outZ);
  if (boards.corner > 0 && outX > 0 && outZ > 0) {
    const share = Math.min(1, boards.corner / out);
    return { x: boards.x + Math.sign(dx) * (straightX + outX * share), z: boards.z + Math.sign(dz) * (straightZ + outZ * share) };
  }
  const x = Math.abs(dz) <= goalHalfWidth ? dx : Math.max(-boards.halfWidth, Math.min(boards.halfWidth, dx));
  return { x: boards.x + x, z: boards.z + Math.max(-boards.halfDepth, Math.min(boards.halfDepth, dz)) };
}
