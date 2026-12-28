// Makes the Frost Pavilion's own meshes (our own work, no outside assets): the snowy cliff top it stands on with the
// mountain rising at its left, and the ice that juts out of it, apart so winter's snow never whitens the ice.
//   node scripts/snow-dojo-cliff.mjs      (from client/) writes src/models/snowDojoCliff.json, snowDojoIce.json and snowDojoBrim.json
import { between, boulder, facet, lit, mesh, mix, rgb, seeded, write } from "./dojo-rock.mjs";

seeded(9091);

/** The cliff top's edge, round from the front left (the floor's outline in the room's look is the same). */
const edge = [
  [-7.7, -5.5], [-7.4, -7.3], [-3.9, -7.3], [-3.7, -6.0], [-2.1, -7.0], [0.4, -6.7], [2.8, -7.6], [5.3, -6.9], [7.7, -7.2], [9.3, -5.4], [9.1, -3.3], [9.9, -1.5], [9.2, 0.6],
  [9.6, 2.1], [9.6, 4.4], [8.5, 5.8], [6.9, 6.7], [4.4, 7.8], [1.7, 7.2], [-1.2, 7.9], [-4.1, 7.2], [-6.3, 7.8], [-8.5, 6.5], [-9.4, 4.6], [-10.6, 4.0], [-10.9, 1.2], [-9.5, -0.4], [-8.9, -2.2], [-8.6, -4.0],
];
const isStair = (i) => i === 1;

const snow = { bright: rgb("#fdfdff"), mid: rgb("#e6e6f3"), shade: rgb("#bfc2dc") };
const rock = { side: rgb("#5a6485"), dark: rgb("#343c58"), top: rgb("#7f89a8"), cap: snow.bright, capDark: snow.shade };
const dark = { side: rgb("#454e6e"), dark: rgb("#262d45"), top: rgb("#6a7494"), cap: snow.mid, capDark: snow.shade };
const ice = { side: rgb("#6fc0cc"), dark: rgb("#2f8296"), top: rgb("#d9f5f6") };

const cliff = mesh();
const crystal = mesh();
/** The snow's lip, apart: drawn with no outline, whose far side would fold up through it where the edge turns inward. */
const brim = mesh();
const stone = (x, z, foot, top, radius, more = {}, look = rock) => boulder(cliff, { x, z, foot, top, radius, ...more }, look);
const shard = (x, z, foot, top, radius, lean = 0.12) => boulder(crystal, { x, z, foot, top, radius, narrow: 0.06, sides: 5, lean }, ice);

/** The edge, cut finer: each spot with which side it is on and the way out from the room there. */
const line = edge.flatMap(([x, z], i) => {
  const [nx, nz] = edge[(i + 1) % edge.length];
  const long = Math.hypot(nx - x, nz - z);
  const count = isStair(i) ? 1 : Math.max(2, Math.round(long / 0.8));
  return Array.from({ length: count }, (_, k) => ({ x: x + ((nx - x) * k) / count, z: z + ((nz - z) * k) / count, side: i, out: [(nz - z) / long, -(nx - x) / long] }));
});

/** The snow's rounded lip hanging over the edge, and the rock under it, drawing in as it goes down. */
function face() {
  const lip = [[0, 0], [0.16, 0.07], [0.42, 0], [0.52, -0.22], [0.36, -0.5]];
  const below = [[0.1, -0.55], [0.0, -1.7], [-0.35, -3.2], [-0.9, -6], [-2.4, -13]];
  const column = line.map((spot, i) => {
    const before = line[(i + line.length - 1) % line.length];
    const out = [spot.out[0] + before.out[0], spot.out[1] + before.out[1]];
    const long = Math.hypot(...out) || 1;
    const away = (by, y) => [spot.x + (out[0] / long) * by, y, spot.z + (out[1] / long) * by];
    const plain = isStair(spot.side) || isStair(before.side);
    const swell = plain ? 0.1 : between(0.7, 1.35);
    const drip = plain ? 0 : between(0, 0.35);
    return {
      lip: lip.map(([by, y], row) => away(by * swell, y * (plain ? 0.2 : 1) - (row > 2 ? drip : 0))),
      below: below.map(([by, y]) => away(by + between(-0.25, 0.25), y + between(-0.2, 0.2))),
    };
  });
  const run = (key, colourOf) => column.forEach((here, i) => {
    const next = column[(i + 1) % column.length];
    const { out } = line[i];
    for (let row = 1; row < here[key].length; row++) {
      const corners = [here[key][row - 1], next[key][row - 1], next[key][row], here[key][row]];
      const facing = [out[0], key === "lip" && row < 3 ? 1.5 : 0.15, out[1]];
      const shade = key === "lip" ? 1 : lit(corners, facing) + between(-0.06, 0.06);
      facet(key === "lip" ? brim : cliff, corners, facing, [row - 1, row - 1, row, row].map((at) => colourOf(at).map((v) => v * shade)));
    }
  });
  run("below", (row) => mix(rock.side, rock.dark, row / 4));
  run("lip", (row) => [snow.bright, snow.bright, snow.mid, snow.shade, snow.shade][row]);
}

/** Frozen steps going down from the front left, each a slab a little askew, with rock either side. */
function steps() {
  for (let i = 0; i < 7; i++) {
    const [z0, z1] = [-7.32 - i * 0.62, -7.32 - (i + 1) * 0.62];
    const top = -0.22 - i * 0.3;
    const [left, right] = [-7.45 + between(-0.1, 0.1), -3.85 + between(-0.1, 0.1)];
    const cuts = [left, left + (right - left) * between(0.3, 0.45), left + (right - left) * between(0.6, 0.75), right];
    for (let k = 1; k < cuts.length; k++) {
      const [x0, x1] = [cuts[k - 1] + 0.02, cuts[k] - 0.02];
      const y = top + between(-0.03, 0.03);
      const tone = between(0.92, 1.08);
      const [up, front] = [rgb("#8793b2").map((v) => v * tone), rgb("#4d5877").map((v) => v * tone)];
      facet(cliff, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, 1, 0], [up, up, up, up]);
      facet(cliff, [[x0, y, z1], [x1, y, z1], [x1, y - 0.42, z1], [x0, y - 0.42, z1]], [0, 0, -1], [front, front, front, front]);
    }
  }
  for (const [x, z, top, radius] of [[-8.3, -7.9, 0.5, 0.75], [-8.4, -9.4, -0.3, 0.8], [-3.2, -7.9, 0.45, 0.6], [-3.0, -9.2, -0.4, 0.7]]) stone(x, z, -8, top, radius, { cap: 0.22 });
}

/** The mountain at the left: great snow-capped rocks climbing round the cave's mouth, ice standing out of them. */
function mountain() {
  const rocks = [
    [-12.9, 5.0, 4.6, 1.7], [-13.3, -0.2, 4.0, 1.6], [-14.6, 2.6, 6.4, 2.3], [-11.9, 7.2, 3.9, 1.7], [-14.2, 6.6, 6.6, 2.2], [-10.3, 8.4, 2.6, 1.3], [-12.6, 9.8, 5.2, 2.0], [-16.6, 4.4, 8.6, 2.6],
    [-16.8, 0.6, 6.8, 2.4], [-15.4, 9.6, 8.0, 2.4], [-12.4, -2.8, 2.6, 1.5], [-14.6, -3.2, 4.4, 1.9], [-17.4, -3.4, 5.4, 2.3], [-11.0, -5.0, 1.3, 1.2], [-13.2, -6.0, 2.2, 1.6], [-16, -7, 3, 2.1], [-8.2, 8.9, 1.5, 0.95],
  ];
  for (const [x, z, top, radius] of rocks) stone(x, z, -9, top, radius, { cap: Math.min(1, 0.3 + top * 0.1), narrow: 0.66, sides: 7, lean: 0.06 }, top > 6 ? dark : rock);
  // Great slabs of it round and over the cave's mouth.
  for (const [x, z, top, radius, narrow] of [[-12.3, 4.0, 6.2, 1.25, 0.3], [-11.0, 4.6, 4.7, 0.9, 0.24], [-12.6, 0.9, 5.6, 1.1, 0.28], [-13.6, 3.0, 7.4, 1.2, 0.3], [-10.8, 5.7, 3.4, 0.7, 0.22]]) boulder(crystal, { x, z, foot: -1, top, radius, narrow, sides: 5, lean: 0.1 }, ice);
  for (const [x, z, top, radius] of [[-11.4, 6.0, 4.3, 0.55], [-10.7, 6.9, 2.7, 0.4], [-12.0, 0.2, 3.6, 0.5], [-11.2, -1.4, 2.3, 0.42], [-13.0, 7.9, 6.0, 0.6], [-13.8, -1.9, 4.4, 0.55], [-10.6, -3.5, 1.7, 0.36], [-11.7, -4.0, 2.4, 0.42], [-14.9, 0.6, 7.2, 0.6]]) shard(x, z, -1, top, radius);
}

/** Rocks and ice along the edge: low at the front, where they must hide no cat, standing up behind. */
function rim() {
  for (const [x, z, top, radius] of [[8.9, 6.4, 1.2, 0.75], [7.6, 7.6, 0.9, 0.7], [3.0, 8.3, 0.8, 0.7], [-2.7, 8.6, 1.0, 0.8], [0.2, 8.4, 0.55, 0.55], [-5.4, 8.6, 1.3, 0.8], [10.2, -0.7, 0.7, 0.6], [9.9, -4.4, 0.55, 0.6], [6.6, -7.9, 0.1, 0.6], [1.5, -7.9, 0.05, 0.6], [-9.7, -3.2, 0.9, 0.7], [-8.9, -5.4, 0.6, 0.6]]) stone(x, z, -2.6, top, radius, { cap: 0.2 });
  for (const [x, z, top, radius] of [[1.0, -8.3, 0.9, 0.5], [0.3, -8.5, 0.35, 0.36], [8.8, -7.3, 0.7, 0.42], [4.2, -8.6, 0.2, 0.4], [10.4, 5.4, 1.6, 0.4], [-3.9, 8.6, 1.9, 0.4], [5.8, 8.2, 1.5, 0.38]]) shard(x, z, -3.4, top, radius, 0.08);
  // Icicles under the lip, points down.
  for (let i = 0; i < line.length; i += 2) {
    const spot = line[i];
    // Only where the edge faces the front: elsewhere they are hidden, or poke up through the lip.
    if (spot.out[1] > -0.4 || spot.x < -8 || isStair(spot.side)) continue;
    const [x, z] = [spot.x + spot.out[0] * 0.3, spot.z + spot.out[1] * 0.3];
    boulder(crystal, { x, z, foot: -0.45, top: -0.45 - between(0.6, 1.9), radius: between(0.16, 0.3), narrow: 0.05, sides: 5, lean: 0.03 }, ice);
  }
}

face();
steps();
mountain();
rim();
write("snowDojoCliff", cliff);
write("snowDojoIce", crystal);
write("snowDojoBrim", brim);
