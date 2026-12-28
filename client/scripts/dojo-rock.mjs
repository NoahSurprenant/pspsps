// What the scripts that make the element dojos' rock share: facets, numbers that look thrown but aren't, and the file they write.
import { writeFileSync } from "node:fs";
import { URL } from "node:url";

// Numbers that look thrown but are the same every run.
let seed = 77;
/** Starts the numbers again from <from>: each script's own, so one's rock never changes with another's. */
export const seeded = (from) => {
  seed = from;
};
export const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
export const between = (low, high) => low + (high - low) * random();
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));
export const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
export const hex = (colour) => `#${colour.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
export const minus = (a, b) => a.map((v, i) => v - b[i]);
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
export const unit = (a) => a.map((v) => v / (Math.hypot(...a) || 1));

export const mesh = () => ({ positions: [], indices: [], colours: [] });

/** One flat facet facing <out>, each corner in its own colour: a triangle, or a quad cut across from its first corner. */
export function facet(into, corners, out, colours) {
  const normal = cross(minus(corners[1], corners[0]), minus(corners[corners.length - 1], corners[0]));
  const first = into.positions.length / 3;
  corners.forEach((corner, i) => {
    into.positions.push(...corner.map((v) => Math.round(v * 1000) / 1000));
    into.colours.push(hex(colours[i]));
  });
  for (let i = 1; i + 1 < corners.length; i++) {
    into.indices.push(...(dot(normal, out) >= 0 ? [0, i, i + 1] : [0, i + 1, i]).map((at) => first + at));
  }
}

// The game mirrors every mesh front to back (they come from right-handed tools), so it is written mirrored: a corner at the
// back of the room is at -z in the file, and its triangles run the other way round.
const mirrored = ({ positions, indices, colours }) => ({
  positions: positions.map((v, i) => (i % 3 === 2 ? 0 - v : v)),
  indices: indices.map((_, i) => indices[i - (i % 3) + [0, 2, 1][i % 3]]),
  colours,
});

export const write = (name, made) => {
  const data = mirrored(made);
  writeFileSync(new URL(`../src/models/${name}.json`, import.meta.url), `${JSON.stringify(data)}\n`);
  console.log(`${name}: ${data.indices.length / 3} triangles`);
};

/** Where the light on the rock comes from: high on the left, in front. */
export const sun = unit([-0.45, 0.75, -0.6]);

/** How bright a facet of <corners> facing <out> is. */
export const lit = (corners, out) => {
  const normal = cross(minus(corners[1], corners[0]), minus(corners[corners.length - 1], corners[0]));
  const facing = dot(normal, out) < 0 ? -1 : 1;
  return 0.84 + 0.26 * Math.max(0, dot(unit(normal).map((v) => v * facing), sun));
};

/**
 * A rock standing at (x, z) from <foot> up to <top>, about <radius> across the foot, in <look>'s colours (side, dark, the
 * lit top, and a cap of moss or snow over it where <look> has one): a leaning, uneven prism.
 */
export function boulder(into, { x, z, foot, top, radius, narrow = 0.62, sides = 6, lean = 0.12, cap }, look) {
  const turn = random() * Math.PI;
  const [leanX, leanZ] = [between(-lean, lean) * (top - foot), between(-lean, lean) * (top - foot)];
  const ring = (y, size, share) => Array.from({ length: sides }, (_, i) => {
    const at = turn + (i / sides) * Math.PI * 2 + between(-0.16, 0.16);
    const reach = size * between(0.84, 1.14);
    return [x + leanX * share + Math.cos(at) * reach, y + (share === 1 ? between(-0.12, 0.12) * Math.min(1, top - foot) : 0), z + leanZ * share + Math.sin(at) * reach];
  });
  const capped = cap !== undefined && look.cap;
  const shoulder = top - (capped ? cap : 0);
  const low = ring(foot, radius, 0);
  const high = ring(shoulder, radius * (narrow + (capped ? 0.1 : 0)), 1);
  const middle = [x + leanX, top + 0.04, z + leanZ];
  // Out from between the two rings it joins: a tall rock leans well off its foot.
  const around = (points) => [0, 2].map((axis) => points.reduce((sum, point) => sum + point[axis], 0) / points.length);
  const band = (from, to, colours) => from.forEach((corner, i) => {
    const next = (i + 1) % sides;
    const corners = [corner, from[next], to[next], to[i]];
    const [midX, midZ] = around([...from, ...to]);
    const [ax, az] = around(corners);
    const out = [ax - midX, 0.02, az - midZ];
    const shade = lit(corners, out) + between(-0.04, 0.04);
    facet(into, corners, out, colours.map((colour) => colour.map((v) => v * shade)));
  });
  band(low, high, [look.dark, look.dark, look.side, look.side]);
  let crown = high;
  if (capped) {
    // Hanging a little over the rock, rounder than it.
    crown = high.map(([cx, , cz]) => [x + leanX + (cx - x - leanX) * 0.72, top, z + leanZ + (cz - z - leanZ) * 0.72]);
    const brim = high.map(([cx, cy, cz]) => [x + leanX + (cx - x - leanX) * 1.1, cy + between(-0.3, 0) * cap, z + leanZ + (cz - z - leanZ) * 1.1]);
    band(brim, crown, [look.capDark, look.capDark, look.cap, look.cap]);
  }
  crown.forEach((corner, i) => {
    const corners = [middle, corner, crown[(i + 1) % sides]];
    const shade = lit(corners, [0, 1, 0]);
    const colour = (capped ? look.cap : look.top).map((v) => v * shade);
    facet(into, corners, [0, 1, 0], [colour, colour, colour]);
  });
}

/** A strip of quads between two lines of points, each point with its own colour, facing <out>(i). */
export function strip(into, near, far, nearColours, farColours, out) {
  for (let i = 1; i < near.length; i++) {
    facet(into, [near[i - 1], near[i], far[i], far[i - 1]], out(i), [nearColours[i - 1], nearColours[i], farColours[i], farColours[i - 1]]);
  }
}
