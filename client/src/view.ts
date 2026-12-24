/** The camera's vertical field of view, in radians. */
export const fieldOfView = 0.7;

/** How tall a room's back wall stands, in metres. */
export const wallHeight = 4;

/**
 * How much of a room's width a phone held upright starts out showing at least, across its middle: most of it, so the
 * cats round the player's own (and a shop's catalogue from its door) are on screen to tap.
 */
const portraitWidth = 0.6;

/**
 * How tall the chat and emote bars along the bottom of the screen stand, with the gap under them, in CSS pixels (as
 * measured in the drawn page: the line a toast is said on, above them, is empty most of the time and left out).
 */
export const bottomBars = 120;

/**
 * Where a room's front edge sits while its whole depth shows but not its whole width, as a share of the screen's height
 * (<height> CSS pixels) up from the bottom: just over the chat and emote bars, so no empty ground shows under the room
 * and none of it is under them. A screen of no known height: about a phone's.
 */
export function frontEdgeLift(height: number | undefined): number {
  return height ? Math.min(0.3, bottomBars / height) : 0.15;
}

/** How far the camera tips from straight down, in radians. */
export const cameraPitch = 0.95;

/**
 * How far the room's camera stands back. Far enough for the room as on a wide screen; on a narrow (portrait) screen,
 * where the same view would cut the room's sides off, far enough that its whole width fits, with a little margin, at
 * the floor's front edge: nearer the camera than the room's middle, it is the widest part of the view.
 */
export function cameraRadius(aspect: number, roomWidth: number, roomDepth: number): number {
  const wide = Math.max(roomWidth, roomDepth) * 1.15;
  // The view's width at distance r is 2 r tan(fov / 2) * aspect; the front edge is (depth / 2) sin(pitch) nearer.
  const fitWidth = (roomWidth * 1.06) / (2 * Math.tan(fieldOfView / 2) * aspect)
    + (roomDepth / 2) * Math.sin(roomPitch(aspect));
  return Math.max(wide, fitWidth);
}

/** A more overhead view on narrow screens gives the playable floor more of the tall canvas. */
export function roomPitch(aspect: number): number {
  return cameraPitch - Math.min(0.22, Math.max(0, 0.8 - aspect));
}

/**
 * Portrait touch screens start closer. A room alone (<room>): as close as its floor and the wall behind it fill the
 * screen from just over the bottom bars (<lift>, frontEdgeLift) to the top, so no empty band shows above or below it,
 * but never so close that less than most of its width shows (portraitWidth). A room much wider than deep can't do both
 * on a phone held upright: it keeps the width, its front edge still over the bars, and the space left over stands above
 * its back wall. The camera pans across with the cat. Between a phone held upright (an
 * aspect of 0.6 or less) and a square screen it eases to the whole room. The open world, which has ground all round, a
 * little closer. The whole room is still one pinch away.
 */
export function startingZoom(aspect: number, touch: boolean, room?: { width: number; depth: number }, lift = frontEdgeLift(undefined)): number {
  const upright = Math.min(1, Math.max(0, (0.8 - aspect) / 0.2));
  if (!touch || upright === 0) {
    return 1;
  }
  if (!room) {
    return 1.4;
  }
  const showingWidth = (room.width * portraitWidth) / (2 * Math.tan(fieldOfView / 2) * aspect);
  const start = Math.max(fillingRadius(aspect, room.depth, lift), showingWidth);
  const fill = Math.max(1, cameraRadius(aspect, room.width, room.depth) / start);
  return fill ** upright;
}

/**
 * How far the floor straight ahead of the camera's aim reaches towards the camera before it is drawn <lift> up from the
 * screen's bottom, at <radius>: a share of the radius, as the view's lines are straight.
 */
function frontReach(aspect: number, radius: number, lift: number): number {
  const pitch = roomPitch(aspect);
  const below = Math.tan(fieldOfView / 2) * (1 - 2 * lift);
  return (below * radius) / (Math.cos(pitch) + below * Math.sin(pitch));
}

/** How far behind the camera's aim a wall stands whose top the camera, at <radius>, draws at the top of the screen. */
function backReach(aspect: number, radius: number): number {
  const pitch = roomPitch(aspect);
  const up = Math.tan(fieldOfView / 2);
  return (up * radius - wallHeight * (up * Math.cos(pitch) + Math.sin(pitch))) / (Math.cos(pitch) - up * Math.sin(pitch));
}

/**
 * The radius at which a room <depth> deep, its front edge <lift> up from the screen's bottom, has its back wall's top at
 * the screen's top: the front and back reaches (both a share of the radius, less a constant) add up to the depth.
 */
function fillingRadius(aspect: number, depth: number, lift: number): number {
  const front = frontReach(aspect, 1, lift);
  const back = backReach(aspect, 1) - backReach(aspect, 0);
  return (depth - backReach(aspect, 0)) / (front + back);
}

/** Keep the floor in front of the camera at the closest view, even in a deep room. */
export function zoomRadius(fitted: number, zoom: number): number {
  return Math.min(fitted, Math.max(9, fitted / zoom));
}

/**
 * Aim at the cat until moving the camera farther would show more space outside the room. Across, it stops panning at the
 * room's sides. Along, it keeps the room's front edge no higher than <lift> up the screen (frontEdgeLift: just over the
 * bottom bars) and its back wall's top no lower than the screen's top, between them following the cat; a room shorter
 * than the screen keeps its front edge on that line, any space left over above the back wall rather than as empty
 * ground under the room.
 */
export function cameraFocus(
  room: { width: number; depth: number },
  cat: { x: number; z: number } | undefined,
  aspect: number,
  radius: number,
  fitted: number,
  lift = frontEdgeLift(undefined),
): { x: number; z: number } {
  if (!cat || radius >= fitted) {
    return { x: 0, z: 0 };
  }
  const halfView = radius * Math.tan(fieldOfView / 2);
  const limitX = Math.max(0, room.width / 2 - halfView * aspect);
  const x = Math.max(-limitX, Math.min(cat.x, limitX));
  // The aim that puts the front edge on the line, and the one that puts the back wall's top at the top.
  const frontOnTheLine = frontReach(aspect, radius, lift) - room.depth / 2;
  const backAtTheTop = room.depth / 2 - backReach(aspect, radius);
  return { x, z: frontOnTheLine >= backAtTheTop ? frontOnTheLine : Math.max(frontOnTheLine, Math.min(cat.z, backAtTheTop)) };
}

/** How much floor the open world's camera fits at its furthest zoom, in metres: about one room, so a cat is as big on screen as in a room of its own. */
export const openView = { width: 28, depth: 18 };
