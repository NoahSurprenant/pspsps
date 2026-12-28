// Makes the Ember Hall's own meshes (our own work, no outside assets): the volcano's rim its round arena stands in, and
// the flame that burns in its great bowls. A script and not a sculpted file, so the rock always meets the floor's edge.
//   node scripts/fire-dojo-crater.mjs      (from client/) writes src/models/fireDojoCrater.json and fireDojoFlame.json
import { writeFileSync } from "node:fs";
import { URL } from "node:url";

/** The arena's oval floor: its middle and half its width and depth (the floor's outline in the room's look is the same oval). */
const arena = { z: -1.9, a: 8.3, b: 6.1 };
/** The Sensei's stage, cut into the back of the rock: half its width, where the oval meets it, and its back. */
const stage = { half: 4.35, front: 3.35, back: 8.75 };
/** The gap in the rock on the right that the rope bridge goes out by, in degrees round the oval. */
const bridge = { from: 12, to: 41 };

// Numbers that look thrown but are the same every run.
let seed = 77;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const between = (low, high) => low + (high - low) * random();
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));
const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const hex = (colour) => `#${colour.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
const minus = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const unit = (a) => a.map((v) => v / (Math.hypot(...a) || 1));

const mesh = () => ({ positions: [], indices: [], colours: [] });

/** One flat facet facing <out>, each corner in its own colour: a triangle, or a quad cut across from its first corner. */
function facet(into, corners, out, colours) {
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

const rock = { glow: rgb("#a8502a"), warm: rgb("#7a4038"), cool: rgb("#51425a"), dark: rgb("#3b3044"), crest: rgb("#8b7c98"), crack: rgb("#2c2434") };
const sun = unit([-0.45, 0.75, -0.6]);

/** Rock inside the crater: lit red from the lava under the floor at its foot, cooling to mauve above. */
const inside = (y) => (y < 1.1 ? mix(rock.glow, rock.warm, y / 1.1) : mix(rock.warm, rock.cool, (y - 1.1) / 1.6));
/** Rock outside: mauve, lit again near the lava far below. */
const outside = (y) => (y > -3 ? rock.cool : mix(rock.cool, rock.glow, (-3 - y) / 4));

const oval = (degrees, grow = 1) => {
  const turn = (degrees * Math.PI) / 180;
  return [arena.a * grow * Math.cos(turn), arena.z + arena.b * grow * Math.sin(turn)];
};

/** The foot of the rock wall, once round from the front right, past the bridge and the stage, to the front left: each a spot, and how high the rock stands there. */
function wallPath() {
  const path = [];
  const heights = [[-64, -0.35], [-58, 0.15], [-48, 0.5], [-34, 0.35], [-26, 0.75], [-14, 0.6], [0, 1.0], [10, 1.35], [12.5, -0.45], [40.5, -0.45], [41, 2.1], [49, 2.5], [60, 3.3],
    [120, 3.3], [131, 2.7], [143, 2.9], [155, 2.1], [168, 2.25], [180, 1.5], [194, 1.2], [206, 0.75], [214, 0.95], [226, 0.4], [237, 0.5], [244, -0.35]];
  const heightAt = (at) => {
    const next = heights.findIndex(([angle]) => angle >= at);
    const [[a0, h0], [a1, h1]] = [heights[Math.max(0, next - 1)], heights[next]];
    return a0 === a1 ? h1 : h0 + ((h1 - h0) * (at - a0)) / (a1 - a0);
  };
  const round = (from, to, step) => {
    for (let at = from; at < to; at += step * between(0.7, 1.3)) {
      const [x, z] = oval(at, 1.045);
      path.push({ x, z, height: heightAt(at), calm: at > bridge.from && at < bridge.to });
    }
  };
  round(-64, bridge.from, 4.2);
  round(bridge.from + 0.5, bridge.to - 0.5, 7);
  round(bridge.to, 59, 4);
  const side = [[stage.half, stage.front + 0.35, 3.5], [stage.half + 0.1, 4.7, 3.7], [stage.half, 6, 4.3], [stage.half + 0.12, 7.2, 4.5], [stage.half - 0.1, stage.back - 0.2, 4.9]];
  const rear = [[3.1, 5.2], [1.9, 5.5], [0.9, 5.3], [0, 5.0], [-1.1, 5.35], [-2.2, 5.6], [-3.3, 5.15]];
  side.forEach(([x, z, height]) => path.push({ x, z, height }));
  rear.forEach(([x, height], i) => path.push({ x, z: stage.back + (i % 2) * 0.14, height }));
  [...side].reverse().forEach(([x, z, height]) => path.push({ x: -x, z, height: height + 0.15 }));
  round(121, 244, 4.2);
  return path;
}

/** The wall as a run of columns: foot, a bulging face, a crest that steps up and down, and the mountain falling away behind. */
function wall(into) {
  const path = wallPath();
  const columns = path.map((spot, i) => {
    const before = path[Math.max(0, i - 1)];
    const after = path[Math.min(path.length - 1, i + 1)];
    // Away from the arena: square to the way the wall runs (it runs round with the arena on its left).
    const [dx, , dz] = unit([after.z - before.z, 0, before.x - after.x]);
    const height = spot.calm ? spot.height : spot.height + between(-0.16, 0.16) * Math.min(1, Math.abs(spot.height));
    const out = (by, y) => [spot.x + dx * by, y, spot.z + dz * by];
    const tall = Math.max(0, height);
    return {
      outward: [dx, 0, dz], height,
      rows: [
        out(0, -0.6), out(0.02 + tall * 0.02, Math.min(-0.02, height - 0.05)), out(tall * between(0.05, 0.12), tall * 0.38), out(tall * between(0.08, 0.17), tall * 0.72), out(tall * 0.16 + 0.05, height),
        out(tall * 0.16 + between(0.55, 0.95), height + between(-0.08, 0.1)),
        out(tall * 0.2 + between(1.25, 1.7), height - between(1.1, 1.7)), out(tall * 0.2 + between(2.1, 2.8), height - 4.4), out(4.6, -8), out(6.4, -15),
      ],
    };
  });
  for (let i = 1; i < columns.length; i++) {
    const [left, right] = [columns[i - 1], columns[i]];
    const outward = unit(left.outward.map((v, at) => v + right.outward[at]));
    for (let row = 1; row < left.rows.length; row++) {
      const corners = [left.rows[row - 1], right.rows[row - 1], right.rows[row], left.rows[row]];
      const crest = row === 5;
      const facing = crest ? [0, 1, 0] : outward.map((v) => (row < 5 ? -v : v)).map((v, at) => (at === 1 && row > 5 ? 0.4 : v));
      const normal = cross(minus(corners[1], corners[0]), minus(corners[3], corners[0]));
      const shade = 0.86 + 0.24 * Math.max(0, dot(unit(normal.map((v) => v * Math.sign(dot(normal, facing) || 1))), sun)) + between(-0.05, 0.05);
      const lit = row < 5 ? inside : outside;
      const colours = corners.map(([, y]) => (crest ? rock.crest : lit(y)).map((v) => v * shade));
      facet(into, corners, facing, colours);
    }
  }
  // The two loose ends, by the front, and beside the stage: closed, so nothing shows through.
  for (const end of [columns[0], columns[columns.length - 1]]) {
    for (let row = 2; row < end.rows.length; row++) {
      facet(into, [end.rows[0], end.rows[row - 1], end.rows[row]], [0, 0, -1], [rock.dark, rock.cool, rock.cool]);
    }
  }
}

/** The arena's front: a bronze rail round the grate's edge, posts and bars under it with the lava's light behind them, and the rock it stands on. */
function front(into) {
  const steps = 60;
  const [from, to] = [176, 364];
  const at = (i, grow, y) => {
    const [x, z] = oval(from + ((to - from) * i) / steps, grow);
    return [x, y, z];
  };
  const bronze = { top: rgb("#a07c5c"), face: rgb("#6e5144"), lip: rgb("#4a3a40") };
  const strip = (i, [grow0, y0], [grow1, y1], colour, second = colour) => {
    const corners = [at(i, grow0, y0), at(i + 1, grow0, y0), at(i + 1, grow1, y1), at(i, grow1, y1)];
    const [x, , z] = corners[0];
    facet(into, corners, y0 === y1 ? [0, 1, 0] : [x, 0.2, z - arena.z], [colour, colour, second, second]);
  };
  const rowsBelow = [[1.0, -1.65], [1.06, -2.1], [1.12, -4.2], [1.3, -7], [1.6, -13]];
  const jag = Array.from({ length: steps + 1 }, () => rowsBelow.map(() => between(-0.03, 0.05)));
  for (let i = 0; i < steps; i++) {
    strip(i, [1.0, 0.16], [1.04, 0.16], bronze.top);
    strip(i, [1.0, -0.05], [1.0, 0.16], bronze.lip);
    strip(i, [1.04, 0.16], [1.04, -0.2], bronze.face, bronze.lip);
    const post = i % 5 === 0;
    strip(i, [post ? 1.025 : 1.0, -0.2], [post ? 1.025 : 1.0, -1.45], post ? rgb("#57474f") : rgb("#3a1c1c"), post ? rgb("#6a4640") : rgb("#d9541e"));
    strip(i, [1.045, -1.35], [1.045, -1.65], rgb("#5c4a50"), rgb("#4a3a40"));
    strip(i, [1.0, -1.35], [1.045, -1.35], rgb("#8a6a55"));
    for (let row = 1; row < rowsBelow.length; row++) {
      const corner = (column, r) => at(column, rowsBelow[r][0] + jag[column][r], rowsBelow[r][1] + jag[column][r] * 6);
      const corners = [corner(i, row - 1), corner(i + 1, row - 1), corner(i + 1, row), corner(i, row)];
      const shade = between(0.86, 1.08);
      const [x, , z] = corners[0];
      facet(into, corners, [x, 0.4, z - arena.z], corners.map(([, y]) => outside(y).map((v) => v * shade)));
    }
  }
  // Upright bars between the posts.
  for (let i = 0; i < steps * 2; i++) {
    if (Math.floor(i / 2) % 5 === 0) continue;
    const bar = (offset, y) => at(i / 2 + 0.25 + offset, 1.012, y);
    const corners = [bar(-0.06, -0.2), bar(0.06, -0.2), bar(0.06, -1.4), bar(-0.06, -1.4)];
    const [x, , z] = corners[0];
    facet(into, corners, [x, 0, z - arena.z], [bronze.lip, bronze.lip, bronze.lip, bronze.lip]);
  }
}

/** A tongue of fire, flat and thick like a cut-out, facing the camera: orange, with a yellow heart proud of its front. */
function flame() {
  const into = mesh();
  const slab = (outline, front, back, face, edge) => {
    const middle = [outline.reduce((s, [x]) => s + x, 0) / outline.length, 0.42];
    outline.forEach(([x, y], i) => {
      const [nextX, nextY] = outline[(i + 1) % outline.length];
      facet(into, [[middle[0], middle[1], front], [x, y, front], [nextX, nextY, front]], [0, 0, -1], [face, face, face]);
      const out = [y - nextY, nextX - x].map((v) => -v);
      facet(into, [[x, y, front], [nextX, nextY, front], [nextX, nextY, back], [x, y, back]], [out[0], out[1], 0], [edge, edge, edge, edge]);
    });
  };
  // Seen from its middle every corner is in plain sight, so a fan fills it.
  const outer = [[-0.5, 0.02], [-0.62, 0.3], [-0.55, 0.62], [-0.36, 0.95], [-0.3, 0.7], [-0.16, 0.98], [0.02, 1.62], [0.2, 1.1], [0.24, 0.8], [0.4, 1.12], [0.55, 0.72], [0.62, 0.34], [0.48, 0.02]];
  const heart = [[-0.3, 0.05], [-0.38, 0.28], [-0.27, 0.56], [-0.14, 0.44], [0.02, 0.98], [0.15, 0.5], [0.29, 0.62], [0.37, 0.28], [0.28, 0.05]];
  slab(outer, -0.12, 0.12, rgb("#ff8a1c"), rgb("#d9541e"));
  slab(heart, -0.18, -0.13, rgb("#ffd23c"), rgb("#ffb02e"));
  return into;
}

// The game mirrors every mesh front to back (they come from right-handed tools), so it is written mirrored: a corner at the
// back of the room is at -z in the file, and its triangles run the other way round.
const mirrored = ({ positions, indices, colours }) => ({
  positions: positions.map((v, i) => (i % 3 === 2 ? 0 - v : v)),
  indices: indices.map((_, i) => indices[i - (i % 3) + [0, 2, 1][i % 3]]),
  colours,
});

const write = (name, made) => {
  const data = mirrored(made);
  writeFileSync(new URL(`../src/models/${name}.json`, import.meta.url), `${JSON.stringify(data)}\n`);
  console.log(`${name}: ${data.indices.length / 3} triangles`);
};
const crater = mesh();
wall(crater);
front(crater);
write("fireDojoCrater", crater);
write("fireDojoFlame", flame());
