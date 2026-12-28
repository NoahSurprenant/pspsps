// Makes the Ice Cave's own mesh (our own work, no outside assets): the ring of ice its oval floor lies in. High at the back, in
// two tiers with icicles hanging from the upper one, lower round the sides, and falling away in front into the dark.
//   node scripts/tusk-cave-ring.mjs      (from client/) writes src/models/tuskCaveRing.json
import { between, boulder, facet, lit, mesh, mix, rgb, seeded, write } from "./dojo-rock.mjs";

seeded(4177);

/** The arena's oval floor: its middle and half its width and depth (the floor's outline in the room's look is the same oval). */
const arena = { z: -0.7, a: 9, b: 5.6 };
/** The way out on the right, in degrees round the oval: no ice stands there. */
const mouth = { from: -34, to: -5 };

/** Where the ice of the left side ends, and the open front begins. */
const leftEnd = 216;

const snow = { light: rgb("#e9f4fc"), shade: rgb("#a9c6de") };
const ice = { foot: rgb("#8fd0ea"), low: rgb("#5fa9cf"), middle: rgb("#3f7ba6"), high: rgb("#27507a"), top: rgb("#1a3355") };
const deep = { side: rgb("#22406a"), dark: rgb("#0f1b33"), top: rgb("#3f6f9c"), cap: rgb("#8fb6d4"), capDark: rgb("#4f7fa8") };

const oval = (degrees, grow = 1) => {
  const turn = (degrees * Math.PI) / 180;
  return [arena.a * grow * Math.cos(turn), arena.z + arena.b * grow * Math.sin(turn)];
};

/** How high the ice stands, by degrees from the back (0) round to the front of either side. */
const heights = [[0, 6.6], [30, 6.3], [52, 5.5], [72, 4.4], [90, 3.4], [104, 2.3], [116, 1.2], [126, 0.35]];
function heightAt(degrees) {
  const from = Math.abs(((degrees - 90 + 540) % 360) - 180);
  const next = heights.findIndex(([angle]) => angle >= from);
  if (next <= 0) return next === 0 ? heights[0][1] : heights.at(-1)[1];
  const [[a0, h0], [a1, h1]] = [heights[next - 1], heights[next]];
  return h0 + ((h1 - h0) * (from - a0)) / (a1 - a0);
}

const colourAt = (y, tall) => {
  const share = y / Math.max(3, tall);
  if (share < 0.12) return mix(ice.foot, ice.low, share / 0.12);
  if (share < 0.45) return mix(ice.low, ice.middle, (share - 0.12) / 0.33);
  return share < 0.8 ? mix(ice.middle, ice.high, (share - 0.45) / 0.35) : mix(ice.high, ice.top, (share - 0.8) / 0.2);
};

/** One stretch of the ring, from one bearing to another: columns of ice, each a bank of snow, a face, a ledge, a second face leaning in, and the dark behind. */
function wall(into, from, to) {
  const count = Math.round((to - from) / 4.6);
  const columns = Array.from({ length: count + 1 }, (_, i) => {
    const degrees = from + ((to - from) * i) / count;
    const tall = heightAt(degrees) * between(0.9, 1.1);
    const [x, z] = oval(degrees);
    const [ox, oz] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
    // In and out by turns, so each column has a lit side and a dark one.
    const jut = (i % 2 === 0 ? 0.24 : -0.16) + between(-0.1, 0.1);
    const at = (out, y) => [x + ox * out, y, z + oz * out];
    const ledge = tall * 0.44;
    const bank = Math.min(0.42, tall * 0.3) * between(0.7, 1.2);
    return {
      out: [ox, 0, oz], tall,
      rows: [
        [at(-0.02, -0.06), "snow"], [at(0.1, bank * 0.8), "snow"], [at(0.62 + jut * 0.3, bank), "snow"],
        [at(0.68 + jut, ledge * 0.55), "ice"], [at(0.74 + jut, ledge), "ice"],
        [at(1.75 + jut * 0.4, ledge + 0.1), "ledge"],
        [at(1.8 + jut, tall * 0.68), "ice"], [at(1.42 + jut, tall * 0.8), "ice"], [at(1.5 + jut, tall * 0.88), "cap"], [at(2.1 + jut, tall), "ice"], [at(3.6, tall + 0.35), "ice"], [at(4.4, -3), "ice"],
      ],
    };
  });
  for (let i = 1; i < columns.length; i++) {
    const [left, right] = [columns[i - 1], columns[i]];
    const inward = left.out.map((v, at) => -(v + right.out[at]) / 2);
    for (let row = 1; row < left.rows.length; row++) {
      const kind = left.rows[row][1];
      const corners = [left.rows[row - 1][0], right.rows[row - 1][0], right.rows[row][0], left.rows[row][0]];
      const lies = kind === "ledge" || kind === "cap" || (kind === "snow" && row < 3);
      const facing = row === left.rows.length - 1 ? left.out : [inward[0], lies ? 2 : 0.1, inward[2]];
      const shade = lit(corners, facing) + between(-0.05, 0.05);
      const tall = (left.tall + right.tall) / 2;
      const colours = corners.map(([, y]) => {
        if (kind === "snow") return (y < 0.02 ? snow.shade : snow.light).map((v) => v * Math.min(1.02, shade + 0.06));
        if (kind === "ledge" || kind === "cap") return mix(snow.shade, colourAt(y, tall), kind === "cap" ? 0.45 : 0.15).map((v) => v * shade);
        return colourAt(y, tall).map((v) => v * shade);
      });
      facet(into, corners, facing, colours);
    }
  }
  // A loose end is closed, so nothing shows through.
  for (const end of [columns[0], columns.at(-1)]) {
    for (let row = 2; row < end.rows.length; row++) {
      const corners = [end.rows[0][0], end.rows[row - 1][0], end.rows[row][0]];
      facet(into, corners, [0, 0, -1], corners.map(([, y]) => colourAt(Math.max(0, y), end.tall).map((v) => v * 0.8)));
    }
  }
}

/** An icicle hanging at (x, z) from <y>: four sides to a point. */
function icicle(into, x, y, z, long, wide) {
  const ring = Array.from({ length: 4 }, (_, i) => [x + Math.cos((i + 0.5) * (Math.PI / 2)) * wide, y, z + Math.sin((i + 0.5) * (Math.PI / 2)) * wide]);
  ring.forEach((corner, i) => {
    const corners = [corner, ring[(i + 1) % 4], [x, y - long, z]];
    const out = [(corner[0] + corners[1][0]) / 2 - x, 0.1, (corner[2] + corners[1][2]) / 2 - z];
    const shade = lit(corners, out);
    facet(into, corners, out, [ice.middle, ice.middle, rgb("#d9f3fc")].map((colour) => colour.map((v) => v * shade)));
  });
}

function icicles(into) {
  for (let degrees = 2; degrees <= 178; degrees += between(2.6, 5)) {
    const tall = heightAt(degrees);
    const [x, z] = oval(degrees);
    const out = 1.32;
    icicle(into, x + Math.cos((degrees * Math.PI) / 180) * out, tall * 0.81, z + Math.sin((degrees * Math.PI) / 180) * out, between(0.35, 1.15) * (tall / 6), between(0.09, 0.17));
  }
}

/** The floor's front edge: a lip of snow, and blue ice going down into the dark. */
function front(into) {
  const rows = [[-0.02, 0.0], [0.14, 0.1], [0.42, 0.02], [0.4, -0.5], [0.1, -1.7], [-0.2, -3.4], [-0.6, -7]];
  const colours = [snow.light, snow.light, snow.shade, ice.low, ice.middle, ice.high, deep.dark];
  const count = 40;
  const [start, end] = [leftEnd, 360 + mouth.from];
  const columns = Array.from({ length: count + 1 }, (_, i) => {
    const degrees = start + ((end - start) * i) / count;
    const [x, z] = oval(degrees);
    const [ox, oz] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
    const jut = i % 2 === 0 ? 0.14 : -0.1;
    return { out: [ox, 0, oz], rows: rows.map(([by, y], row) => {
      // The lip is smooth; below it the ice goes in and out.
      const o = row > 2 ? by + jut + between(-0.08, 0.08) : by;
      return [x + ox * o, row > 2 ? y + between(-0.15, 0.15) : y, z + oz * o];
    }) };
  });
  for (let i = 1; i < columns.length; i++) {
    for (let row = 1; row < rows.length; row++) {
      const corners = [columns[i - 1].rows[row - 1], columns[i].rows[row - 1], columns[i].rows[row], columns[i - 1].rows[row]];
      const facing = [columns[i].out[0], row < 3 ? 2 : 0.1, columns[i].out[2]];
      const shade = row < 3 ? 1 : lit(corners, facing) + between(-0.05, 0.05);
      facet(into, corners, facing, [row - 1, row - 1, row, row].map((at) => colours[at].map((v) => v * shade)));
    }
  }
}

/** Dark ice standing up out of the drop in the two front corners, nearer than the floor: the mouth of the cave as it is looked in at. */
function corners(into) {
  const blocks = [[-8.6, -6.6, 1.5, 1.25], [-10.6, -5.4, 2.6, 1.5], [-6.9, -7.7, 0.5, 1.1], [-12.4, -4.0, 3.6, 1.6], [-9.9, -8.2, 0.9, 1.5], [8.8, -6.7, 1.4, 1.3], [10.9, -5.9, 2.4, 1.5], [7.0, -7.8, 0.4, 1.1], [12.7, -5.0, 3.4, 1.6], [10.0, -8.3, 0.8, 1.5]];
  for (const [x, z, top, radius] of blocks) boulder(into, { x, z, foot: -6, top, radius, narrow: 0.5, sides: 6, lean: 0.05, cap: 0.22 }, deep);
  // Fangs of ice between them, leaning in.
  for (const [x, z, top] of [[-7.7, -7.0, 1.7], [-9.6, -6.2, 2.7], [-11.4, -4.7, 3.7], [7.8, -7.1, 1.6], [9.8, -6.4, 2.5], [11.8, -5.6, 3.5]]) boulder(into, { x, z, foot: -3, top, radius: 0.55, narrow: 0.05, sides: 5, lean: 0.06 }, { side: ice.high, dark: deep.dark, top: ice.low });
}

/** The way out: a great block of ice at the end of it, a rock either side; the hole in it is dark (the room's scenery). */
function gate(into) {
  const look = { side: ice.middle, dark: ice.high, top: ice.foot, cap: snow.light, capDark: snow.shade };
  boulder(into, { x: 12.4, z: -2.35, foot: -2, top: 3.7, radius: 2.3, narrow: 0.72, sides: 9, lean: 0, cap: 0.4 }, look);
  boulder(into, { x: 10.5, z: -0.35, foot: -0.6, top: 2.7, radius: 0.95, narrow: 0.7, sides: 7, lean: 0.04, cap: 0.3 }, look);
  boulder(into, { x: 10.35, z: -4.5, foot: -0.6, top: 1.2, radius: 0.8, narrow: 0.7, sides: 7, lean: 0.04, cap: 0.26 }, look);
}

const ring = mesh();
wall(ring, mouth.to, leftEnd);
icicles(ring);
front(ring);
corners(ring);
gate(ring);
write("tuskCaveRing", ring);
