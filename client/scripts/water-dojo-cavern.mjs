// Makes the Cascade Hall's own meshes (our own work, no outside assets): the rock and falling water its round platform
// stands in, and a link of its chains.
//   node scripts/water-dojo-cavern.mjs     (from client/) writes src/models/waterDojoCavern.json and dojoChainLink.json
import { between, boulder, facet, lit, mesh, mix, rgb, seeded, strip, write } from "./dojo-rock.mjs";

seeded(4242);

/** The platform's oval floor: its middle and half its width and depth (the floor's outline in the room's look is the same oval). */
const platform = { z: -1, a: 8.3, b: 6.6 };
const oval = (degrees, grow = 1) => {
  const turn = (degrees * Math.PI) / 180;
  return [platform.a * grow * Math.cos(turn), platform.z + platform.b * grow * Math.sin(turn)];
};

const stone = { side: rgb("#4d6379"), dark: rgb("#2c3d52"), top: rgb("#7189a0"), cap: rgb("#6fae78"), capDark: rgb("#457d59") };
const far = { side: rgb("#33465c"), dark: rgb("#1a2739"), top: rgb("#4a6078"), cap: rgb("#4f8a66"), capDark: rgb("#33634c") };
const water = { deep: rgb("#2f86ad"), mid: rgb("#49a9c2"), light: rgb("#8adbe2"), foam: rgb("#e4f8fa"), bright: rgb("#2fc9ea") };

const cavern = mesh();
const rock = (x, z, foot, top, radius, more = {}, look = stone) => boulder(cavern, { x, z, foot, top, radius, ...more }, look);

/** The two stretches of the front the water spills over, either side of the bridge, in degrees round the oval. */
const spills = [[204, 243], [297, 336]];
const spilling = (at) => spills.some(([from, to]) => at >= from && at <= to);

/** The platform's side: its lip, then rock going down into the dark. */
function side() {
  const steps = 72;
  const rows = [[1.0, -0.02], [1.012, -0.3], [0.99, -1.1], [1.02, -2.6], [0.93, -5], [0.8, -9]];
  const jag = Array.from({ length: steps + 1 }, () => rows.map((_, row) => (row < 2 ? 0 : between(-0.03, 0.04))));
  for (let i = 0; i < steps; i++) {
    const at = (column, row) => {
      const [x, z] = oval((column / steps) * 360, rows[row][0] + jag[column % steps][row]);
      return [x, rows[row][1] + jag[column % steps][row] * 4, z];
    };
    for (let row = 1; row < rows.length; row++) {
      const corners = [at(i, row - 1), at(i + 1, row - 1), at(i + 1, row), at(i, row)];
      const [x, , z] = corners[0];
      const shade = lit(corners, [x, 0, z - platform.z]) + between(-0.05, 0.05);
      const colour = (y) => mix(row === 1 ? stone.top : stone.side, stone.dark, -y / 5).map((v) => v * shade);
      facet(cavern, corners, [x, 0, z - platform.z], corners.map(([, y]) => colour(y)));
    }
  }
}

/** Water over the front's edge: a curved sheet, pale where it turns over, that brightens as it falls. */
function spill([from, to]) {
  const columns = 14;
  const rows = [[0.985, 0.025, water.light], [1.03, 0.02, water.foam], [1.075, -0.16, water.light], [1.1, -0.7, water.mid], [1.115, -2.2, water.deep], [1.13, -5, water.bright], [1.15, -11, water.bright]];
  const line = ([grow, y]) => Array.from({ length: columns + 1 }, (_, i) => {
    const [x, z] = oval(from + ((to - from) * i) / columns, grow + (i % 2) * 0.006);
    return [x, y, z];
  });
  const tint = Array.from({ length: columns + 1 }, () => between(0.9, 1.06));
  for (let row = 1; row < rows.length; row++) {
    strip(cavern, line(rows[row - 1]), line(rows[row]),
      tint.map((v) => rows[row - 1][2].map((c) => c * v)), tint.map((v) => rows[row][2].map((c) => c * v)),
      () => [0, row < 3 ? 1 : 0.2, -1]);
  }
}

/**
 * Water coming down in steps along <path> (each spot its x, z, height and half width), foam where it drops, and rocks along
 * both banks. <mirror> is -1 on the left, 1 on the right.
 */
function cascade(path, mirror, bank) {
  const across = path.map(([x, z], i) => {
    const [px, pz] = path[Math.max(0, i - 1)];
    const [nx, nz] = path[Math.min(path.length - 1, i + 1)];
    const long = Math.hypot(nx - px, nz - pz) || 1;
    return [-(nz - pz) / long, (nx - px) / long, x, z];
  });
  const edge = (i, way, y) => {
    const [dx, dz, x, z] = across[i];
    return [(x + dx * path[i][3] * way) * mirror, y, z + dz * path[i][3] * way];
  };
  for (let i = 1; i < path.length; i++) {
    const y = path[i][2];
    // Flat from here on to the next drop, over the drop from the last.
    const pool = [edge(i - 1, -1, y), edge(i - 1, 1, y), edge(i, 1, y - 0.03), edge(i, -1, y - 0.03)];
    facet(cavern, pool, [0, 1, 0], [water.mid, water.mid, water.light, water.light]);
    const above = i === 1 ? path[0][2] : path[i - 1][2] - 0.03;
    const drop = [edge(i - 1, -1, above), edge(i - 1, 1, above), edge(i - 1, 1, y), edge(i - 1, -1, y)];
    const ahead = [pool[3][0] - pool[0][0], 0.2, pool[3][2] - pool[0][2]];
    facet(cavern, drop, ahead, [water.foam, water.foam, water.deep, water.deep]);
    const lip = edge(i - 1, -1, y + 0.012).map((v, k) => [v, edge(i - 1, 1, y + 0.012)[k]]);
    const [a, b] = [lip.map(([v]) => v), lip.map(([, v]) => v)];
    const way = Math.hypot(ahead[0], ahead[2]) || 1;
    const onward = ([x, h, z]) => [x + (ahead[0] / way) * 0.2, h, z + (ahead[2] / way) * 0.2];
    facet(cavern, [a, b, onward(b), onward(a)], [0, 1, 0], [water.foam, water.foam, water.light, water.light]);
  }
  for (let i = 0; i < path.length; i++) {
    for (const way of [-1, 1]) {
      if (!bank(i, way)) continue;
      const [x, , z] = edge(i, way * 1.12, 0);
      rock(x + between(-0.1, 0.1), z + between(-0.1, 0.1), -0.6, path[i][2] + between(0.35, 0.8), between(0.6, 0.85), { cap: random3() ? 0.2 : undefined });
    }
  }
}

let turnOf = 0;
/** One in three. */
const random3 = () => turnOf++ % 3 === 0;

side();
spills.forEach(spill);
for (const mirror of [-1, 1]) {
  // The wide cascade round the outside, down onto the platform; the narrow one between the statue and the stage.
  cascade([[8.6, 12.2, 4.3, 1.5], [9.7, 10.2, 3.5, 1.5], [10.1, 8.2, 2.8, 1.45], [9.8, 6.4, 2.1, 1.4], [9.1, 4.9, 1.4, 1.35], [8.0, 3.7, 0.7, 1.3], [6.6, 2.7, 0.05, 1.35]], mirror, (i, way) => i < 6 && (way > 0 || i > 1));
  cascade([[3.3, 9.6, 2.7, 0.6], [3.15, 8.3, 2.0, 0.55], [3.05, 7.1, 1.4, 0.5], [3.1, 6, 0.85, 0.5], [3.35, 4.9, 0.4, 0.55], [3.7, 3.9, 0.05, 0.7]], mirror, (i) => i < 5);
}

// The rim: boulders between the falls and the bridge and along the sides, with a few tall spikes; low toward the front.
for (let at = 176; at <= 364; at += 5.2) {
  const inSpill = spilling(at);
  const inBridge = at > 258 && at < 282;
  if (inBridge) continue;
  const [x, z] = oval(at, inSpill ? 1.05 : 1.07);
  if (inSpill) {
    // Only a few stones stand in the running water, at its edge.
    if (Math.round(at) % 4 === 0) rock(x, z, -0.5, 0.18, 0.3);
    continue;
  }
  const tall = at < 200 || at > 340 ? between(0.9, 1.7) : between(0.35, 0.8);
  rock(x, z, -1.6, tall, between(0.6, 0.85), { cap: random3() ? 0.22 : undefined });
  const [outX, outZ] = oval(at, 1.17);
  rock(outX, outZ, -3.4, tall - between(0.6, 1), between(0.8, 1.1));
}
for (const [x, z, top, radius] of [[-8.7, -4.0, 2.5, 0.75], [-6.4, -6.0, 1.5, 0.5], [8.7, -3.9, 2.1, 0.75], [6.3, -6.1, 1.6, 0.5]]) rock(x, z, -1.5, top, radius, { narrow: 0.12, sides: 5, lean: 0.1 });

// The side walls the scrolls hang on, and the shoulders of rock behind them.
for (const mirror of [-1, 1]) {
  for (const [x, z, top, radius] of [[10.3, 1.7, 3.1, 1.5], [10.6, -0.5, 2.6, 1.4], [11.8, 3.4, 4.0, 1.6], [12.3, 0.8, 3.2, 1.5], [12.6, -2.2, 2.2, 1.5], [11.2, -3.6, 1.2, 1.3], [12.2, 6.4, 4.6, 1.6], [12.4, 9, 5.4, 1.7]]) rock(x * mirror, z, -6, top, radius, { cap: 0.3, narrow: 0.72 });
  // Islands of rock round the statues' plinths.
  for (const [x, z, top] of [[7.5, 7.6, 1.6], [6.6, 8.9, 2.2], [4.7, 8.6, 2.0], [7.3, 5.6, 1.0], [6.3, 4.1, 0.6], [4.6, 4.0, 0.5]]) rock(x * mirror, z, -0.5, top, 0.8, { cap: random3() ? 0.2 : undefined });
}

// The cavern's back: a wall of dark rock with a wide gap in the middle, where daylight and water come in.
for (let x = -24; x <= 24; x += 2.1) {
  if (Math.abs(x) < 6.5) continue;
  rock(x, 15 + between(-0.6, 0.6), -14, between(5.5, 9) + Math.abs(x) * 0.12, between(1.7, 2.3), { cap: random3() ? 0.4 : undefined, narrow: 0.7 }, far);
}
for (const x of [-5.4, -3.2, -1, 1.2, 3.3, 5.5]) rock(x, 11.6, -2, between(2.9, 3.6), 1.4, { cap: 0.25, narrow: 0.75 }, stone);
for (const mirror of [-1, 1]) for (const [x, z] of [[17, 9], [19, 4], [18, -2], [21, -7]]) rock(x * mirror, z, -16, between(2, 6), 2.6, { narrow: 0.6 }, far);

/** One link of a chain, lying along x: a long ring, thick as a wrist to a cat. */
function link() {
  const into = mesh();
  const [segments, sides, thick] = [14, 6, 0.13];
  const metal = { light: rgb("#a8947c"), dark: rgb("#5e5048") };
  const ring = Array.from({ length: segments }, (_, i) => {
    const at = (i / segments) * Math.PI * 2;
    const middle = [Math.cos(at) * 0.34 + Math.sign(Math.cos(at)) * 0.2 * Math.min(1, Math.abs(Math.cos(at)) * 3), Math.sin(at) * 0.34, 0];
    const out = [Math.cos(at), Math.sin(at), 0];
    return Array.from({ length: sides }, (_, k) => {
      const round = (k / sides) * Math.PI * 2;
      const offset = [out[0] * Math.cos(round), out[1] * Math.cos(round), Math.sin(round)];
      return { spot: middle.map((v, n) => v + offset[n] * thick), out: offset };
    });
  });
  ring.forEach((here, i) => {
    const next = ring[(i + 1) % segments];
    here.forEach((corner, k) => {
      const beside = (k + 1) % sides;
      const corners = [corner.spot, next[k].spot, next[beside].spot, here[beside].spot];
      const out = corner.out.map((v, n) => v + here[beside].out[n]);
      const colour = mix(metal.dark, metal.light, (lit(corners, out) - 0.84) / 0.2);
      facet(into, corners, out, corners.map(() => colour));
    });
  });
  return into;
}

write("waterDojoCavern", cavern);
write("dojoChainLink", link());
