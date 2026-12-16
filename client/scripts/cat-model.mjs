// Makes client/src/models/cat.glb from Kenney's Cube Pets cat (CC0; see client/src/models/README.md), from client/:
//
//   node scripts/cat-model.mjs "<Cube Pets>/Models/GLB format/animal-cat.glb" src/models/cat.glb
//
// Run it again only to change the model; the game loads the result, never the original. What it does:
// - Drops the colour-map texture, UVs and tangents (the game draws flat colours) and splits every part into one mesh
//   per colour, named "<part>.<colour>" (coat, accent, eyes, pupils, dark), so the game can paint each cat's fur on
//   them.
// - Rounds the cube of the body off into a soft block, the ears and the face carried with its surface.
// - Keeps the idle and walk clips, and adds sit, sleep, wave, meow and dance, keyed on the same nodes.
import { readFileSync, writeFileSync } from "node:fs";

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  throw new Error("usage: node scripts/cat-model.mjs <animal-cat.glb> <cat.glb>");
}

const source = readGlb(readFileSync(input));
const gltf = source.json;

// The colour map's cells (16 across, 4 down) the cat's faces use, by what they are on the cat.
const cellRoles = { "13,3": "coat", "1,2": "accent", "15,2": "eyes", "15,3": "dark" };
// Parts painted in the accent colour all over, apart from their dark soles: the tail and the legs (the coat's "paws").
const accentParts = new Set(["tail", "leg-back-left", "leg-back-right", "leg-front-left", "leg-front-right"]);
// Kenney's "Group" is the mouth.
const partName = (name) => (name === "Group" ? "mouth" : name);

const out = { nodes: [], meshes: [], accessors: [], bufferViews: [], animations: [] };
const chunks = [];
let byteLength = 0;

function addView(typed, target) {
  const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
  const padding = (4 - (byteLength % 4)) % 4;
  if (padding > 0) {
    chunks.push(new Uint8Array(padding));
    byteLength += padding;
  }
  out.bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: bytes.byteLength, ...(target ? { target } : {}) });
  chunks.push(bytes);
  byteLength += bytes.byteLength;
  return out.bufferViews.length - 1;
}

// Accessors by their contents: the clips share their key times and their held values.
const accessorsSeen = new Map();

function addAccessor(typed, type, target, withBounds) {
  const seenKey = `${type} ${target} ${withBounds} ${typed.constructor.name} ${typed.join(",")}`;
  if (accessorsSeen.has(seenKey)) {
    return accessorsSeen.get(seenKey);
  }
  accessorsSeen.set(seenKey, out.accessors.length);
  const size = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
  const componentType = typed instanceof Float32Array ? 5126 : 5123;
  const accessor = { bufferView: addView(typed, target), componentType, count: typed.length / size, type };
  if (withBounds) {
    accessor.min = [...Array(size)].map((_, k) => Math.min(...typed.filter((_, i) => i % size === k)));
    accessor.max = [...Array(size)].map((_, k) => Math.max(...typed.filter((_, i) => i % size === k)));
  }
  out.accessors.push(accessor);
  return out.accessors.length - 1;
}

// The cat's body is Kenney's cube, 1.25 a side, standing on y = 0 (its ears stand up past that). It is rounded off: every
// point of its surface is put on a rounder solid of the same width, height and depth (the one whose points have
// |x|^n + |y|^n + |z|^n = 1, for a cube of 2 a side), the face and the ears moving with the surface they are on.
const bodyHalf = 0.625;
const bodyCentre = [0, bodyHalf, 0];
// 2 would be a ball, and the higher the squarer: 4 is a soft block.
const roundness = 4;
// The body's flat faces are cut into pieces no longer than this, so they can curve.
const longestEdge = 0.17;
// The cube's shell, cut fine: where each of its points was, and where it went. What stands on the shell is moved by it.
let shellBefore;
let shellAfter;
// The ears: rounded off, the body stands higher at its corners than the bevelled cube did, and the ears on them stood
// that much less proud. Each grows from its foot by this much (across, up, along) to stand as proud as it did: taller
// only, as the hats on the head are fitted between the ears as they are.
const earGrowth = [1, 1.4, 1];
// How each ear (the left one at x > 0) was moved and where its foot is, for its inside (another colour) to follow.
const ears = new Map();

// The face (eyes, pupils, mouth) and the insides of the ears lie on the front of the head, nearer than the dark
// outline the game draws around the coat (renderOutline: the coat pushed out along its normals by about 0.033 here,
// whose depth hides what's behind it): they come forward to clear it.
const faceForward = 0.045;
function forward(part, role) {
  return (part === "body" && role !== "coat") || part === "mouth" ? faceForward : 0;
}

// The meshes, one per part and colour.
const oldToNew = new Map();
const firstPass = gltf.nodes.map((node) => ({ ...node, name: partName(node.name) }));
for (const [index, node] of firstPass.entries()) {
  const copy = { name: node.name };
  for (const key of ["translation", "rotation", "scale"]) {
    if (node[key]) {
      copy[key] = node[key];
    }
  }
  out.nodes.push(copy);
  oldToNew.set(index, out.nodes.length - 1);
}
for (const [index, node] of firstPass.entries()) {
  const copy = out.nodes[oldToNew.get(index)];
  const children = (node.children ?? []).map((child) => oldToNew.get(child));
  if (node.mesh !== undefined) {
    for (const [role, primitive] of splitByRole(gltf.meshes[node.mesh], node.name, node.translation ?? [0, 0, 0])) {
      out.meshes.push({ name: `${node.name}.${role}`, primitives: [primitive] });
      out.nodes.push({ name: `${node.name}.${role}`, mesh: out.meshes.length - 1 });
      children.push(out.nodes.length - 1);
    }
  }
  if (children.length > 0) {
    copy.children = children;
  }
}

/** Where a point of the cube's own shell (its faces and its bevels) goes when the body is rounded off: onto the rounded solid, straight out from the middle. */
function roundedOff(point) {
  const q = point.map((value, k) => (value - bodyCentre[k]) / bodyHalf);
  const ball = q.reduce((sum, value) => sum + Math.abs(value) ** roundness, 0) ** (1 / roundness);
  return ball > 0 ? q.map((value, k) => (value / ball) * bodyHalf + bodyCentre[k]) : point;
}

/** How far the spot of the cube's own surface straight out from the middle through <point> moves when it is rounded off. */
function moveOfCubeAt(point) {
  const q = point.map((value, k) => (value - bodyCentre[k]) / bodyHalf);
  const cube = Math.max(...q.map(Math.abs));
  const on = q.map((value) => (value / cube) * bodyHalf);
  const to = roundedOff(on.map((value, k) => value + bodyCentre[k]));
  return on.map((value, k) => to[k] - value - bodyCentre[k]);
}

/** Each point's group: the points its triangles join it to, however far. */
function groupsOf(positions, indices) {
  const count = positions.length / 3;
  const group = Array.from({ length: count }, (_, i) => i);
  const find = (i) => {
    while (group[i] !== i) {
      group[i] = group[group[i]];
      i = group[i];
    }
    return i;
  };
  for (let t = 0; t < indices.length; t += 3) {
    group[find(indices[t + 1])] = find(indices[t]);
    group[find(indices[t + 2])] = find(indices[t]);
  }
  return Array.from({ length: count }, (_, i) => find(i));
}

/** How far the shell moved under a spot: the move of its point nearest it. */
function moveOfShellAt(spot) {
  if (!shellBefore) {
    throw new Error("the body's coat must be rounded off before what stands on it");
  }
  let nearest = 0;
  let least = Infinity;
  for (let i = 0; i < shellBefore.length; i += 3) {
    const gap = (shellBefore[i] - spot[0]) ** 2 + (shellBefore[i + 1] - spot[1]) ** 2 + (shellBefore[i + 2] - spot[2]) ** 2;
    if (gap < least) {
      least = gap;
      nearest = i;
    }
  }
  return [0, 1, 2].map((k) => shellAfter[nearest + k] - shellBefore[nearest + k]);
}

/**
 * A triangle cut at the middles of its long edges (<ab>, <bc>, <ca>: the point in the middle of each, or -1 for an edge
 * left whole), into triangles turned the same way round as it was.
 */
function cutTriangle([a, b, c], [ab, bc, ca]) {
  const cuts = [ab, bc, ca].filter((point) => point >= 0).length;
  if (cuts === 3) {
    return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
  }
  if (cuts === 2) {
    // The corner between the two cut edges keeps a small triangle; the rest is a four-sided piece, cut in two.
    if (ab < 0) return [[c, ca, bc], [ca, a, b], [ca, b, bc]];
    if (bc < 0) return [[a, ab, ca], [ab, b, c], [ab, c, ca]];
    return [[b, bc, ab], [bc, c, a], [bc, a, ab]];
  }
  if (ab >= 0) return [[a, ab, c], [ab, b, c]];
  if (bc >= 0) return [[a, b, bc], [a, bc, c]];
  return ca >= 0 ? [[a, b, ca], [ca, b, c]] : [[a, b, c]];
}

/** A mesh with every edge longer than <longest> cut at its middle, again and again; points at one spot are one point. */
function cutFine(positions, indices, longest) {
  const points = [];
  const byKey = new Map();
  const pointAt = (x, y, z) => {
    const key = `${x.toFixed(5)},${y.toFixed(5)},${z.toFixed(5)}`;
    if (!byKey.has(key)) {
      byKey.set(key, points.length);
      points.push([x, y, z]);
    }
    return byKey.get(key);
  };
  let triangles = [];
  for (let t = 0; t < indices.length; t += 3) {
    triangles.push([0, 1, 2].map((c) => pointAt(...[0, 1, 2].map((k) => positions[indices[t + c] * 3 + k]))));
  }
  // The point in the middle of an edge that is too long, or -1. Each edge is cut or not by its own length alone, so the
  // triangle on its other side cuts it the same.
  const middle = (a, b) => (Math.hypot(...points[a].map((value, k) => value - points[b][k])) > longest
    ? pointAt(...points[a].map((value, k) => (value + points[b][k]) / 2))
    : -1);
  for (let round = 0; round < 12; round++) {
    const next = triangles.flatMap(([a, b, c]) => cutTriangle([a, b, c], [middle(a, b), middle(b, c), middle(c, a)]));
    const whole = next.length === triangles.length;
    triangles = next;
    if (whole) break;
  }
  return { positions: points.flat(), indices: triangles.flat() };
}

/** A normal for every point: the average of its faces', weighted by their size. */
function smoothNormals(positions, indices) {
  const normals = new Array(positions.length).fill(0);
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((corner) => [0, 1, 2].map((k) => positions[indices[t + corner] * 3 + k]));
    const [u, v] = [b.map((value, k) => value - a[k]), c.map((value, k) => value - a[k])];
    const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (let corner = 0; corner < 3; corner++) {
      for (let k = 0; k < 3; k++) normals[indices[t + corner] * 3 + k] += face[k];
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    for (let k = 0; k < 3; k++) normals[i + k] /= length;
  }
  return normals;
}

/** The points of a mesh in each of <groups>' groups, by group. */
function membersOf(groups) {
  const members = new Map();
  groups.forEach((group, i) => members.set(group, [...(members.get(group) ?? []), i]));
  return members;
}

/** Puts the cube's shell (the points <onShell> of <points>) onto the rounded solid, and keeps where each was and went. */
function landShell(points, onShell, inBody, offset) {
  shellBefore = onShell.flatMap((i) => inBody(i));
  shellAfter = onShell.flatMap((i) => roundedOff(inBody(i)));
  onShell.forEach((i, n) => {
    for (let k = 0; k < 3; k++) points[i * 3 + k] = shellAfter[n * 3 + k] - offset[k];
  });
}

/**
 * Moves a piece that stands on the shell (its points <members>) whole, by as much as the shell moved under its middle.
 * An ear (a piece of the coat above the cube's top) is then grown from its foot; its inside, another colour and so
 * another mesh, follows the ear it is in.
 */
function carryPiece(points, members, inBody, offset, role) {
  const middle = [0, 1, 2].map((k) => members.reduce((sum, i) => sum + inBody(i)[k], 0) / members.length);
  const side = middle[1] > 2 * bodyHalf - 0.2 ? Math.sign(middle[0]) : 0;
  if (side !== 0 && role === "coat") {
    const foot = Math.min(...members.map((i) => inBody(i)[1]));
    const move = moveOfShellAt(middle);
    ears.set(side, { move, foot: [middle[0] + move[0], foot + move[1], middle[2] + move[2]] });
  }
  const ear = ears.get(side);
  if (side !== 0 && !ear) {
    throw new Error("an ear's inside came before the ear");
  }
  if (!ear) {
    // A piece of the face lies flat on the front of the head: each of its points goes as the spot of the cube's face
    // behind it goes, so the piece bends round the head, as far off it all over as it was.
    for (const i of members) {
      const move = moveOfCubeAt(inBody(i));
      for (let k = 0; k < 3; k++) points[i * 3 + k] += move[k];
    }
    return;
  }
  // An ear keeps its shape: moved whole, then grown from its foot (in the body's own space). (Set any lower, to meet the
  // head where it falls away under the ear's outer corner, its inside would be lost in the head.)
  for (const i of members) {
    for (let k = 0; k < 3; k++) {
      const moved = points[i * 3 + k] + ear.move[k] + offset[k];
      points[i * 3 + k] = ear.foot[k] + (moved - ear.foot[k]) * earGrowth[k] - offset[k];
    }
  }
}

/**
 * A part of the body (or the mouth, which is on it, <offset> from the body's own space) rounded off with the body. The
 * coat's shell (what its lowest point is joined to) goes onto the rounded solid. Every other piece (each ear, each eye,
 * the mouth) is moved whole, by as much as the shell moved under its middle: it keeps its shape, and its place on the
 * cat.
 */
function roundedPart(positions, indices, role, offset) {
  // Only the coat has faces big enough to need cutting; everything is welded, so a piece is one group.
  const fine = cutFine(positions, indices, role === "coat" ? longestEdge : Infinity);
  const points = fine.positions;
  const groups = groupsOf(points, fine.indices);
  const inBody = (i) => [0, 1, 2].map((k) => points[i * 3 + k] + offset[k]);
  const pieces = membersOf(groups);
  let shell = -1;
  if (role === "coat") {
    const lowest = groups.reduce((low, _, i) => (points[i * 3 + 1] < points[low * 3 + 1] ? i : low), 0);
    shell = groups[lowest];
    landShell(points, pieces.get(shell), inBody, offset);
  }
  for (const [group, members] of pieces) {
    if (group !== shell) carryPiece(points, members, inBody, offset, role);
  }
  return { ...fine, normals: smoothNormals(points, fine.indices) };
}

function splitByRole(mesh, part, offset) {
  if (mesh.primitives.length !== 1) {
    throw new Error(`${part}: ${mesh.primitives.length} primitives; this script reads one per part`);
  }
  const primitive = mesh.primitives[0];
  const position = source.read(primitive.attributes.POSITION);
  const normal = source.read(primitive.attributes.NORMAL);
  const uv = source.read(primitive.attributes.TEXCOORD_0);
  const indices = source.read(primitive.indices);
  const byRole = new Map();
  for (let t = 0; t < indices.length; t += 3) {
    const corners = [indices[t], indices[t + 1], indices[t + 2]];
    const u = corners.reduce((sum, i) => sum + uv[i * 2], 0) / 3;
    const v = corners.reduce((sum, i) => sum + uv[i * 2 + 1], 0) / 3;
    const cell = `${Math.floor(u * 16)},${Math.floor(v * 4)}`;
    let role = cellRoles[cell];
    if (role === undefined) {
      throw new Error(`${part}: a face on an unknown colour cell ${cell}`);
    }
    if (role === "coat" && accentParts.has(part)) {
      role = "accent";
    }
    // The dark on the body is the eyes' pupils (shut with the eyes when the cat sleeps); elsewhere it is the mouth and
    // the soles of the paws.
    if (role === "dark" && part === "body") {
      role = "pupils";
    }
    if (!byRole.has(role)) {
      byRole.set(role, []);
    }
    byRole.get(role).push(...corners);
  }
  // The coat first: what stands on it is moved by it.
  return [...byRole].sort(([a], [b]) => (b === "coat") - (a === "coat")).map(([role, used]) => {
    const remap = new Map();
    const positions = [];
    const normals = [];
    const newIndices = used.map((i) => {
      if (!remap.has(i)) {
        remap.set(i, remap.size);
        positions.push(position[i * 3], position[i * 3 + 1], position[i * 3 + 2] + forward(part, role));
        normals.push(normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]);
      }
      return remap.get(i);
    });
    // The body, and the mouth on its face, are rounded off; the legs and the tail are as they came.
    // (The mouth's points are in its own space, <offset> from the body's.)
    const fromBody = part === "mouth" ? offset : [0, 0, 0];
    const made = part === "body" || part === "mouth"
      ? roundedPart(positions, newIndices, role, fromBody)
      : { positions, normals, indices: newIndices };
    return [role, {
      attributes: {
        POSITION: addAccessor(new Float32Array(made.positions), "VEC3", 34962, true),
        NORMAL: addAccessor(new Float32Array(made.normals), "VEC3", 34962, false),
      },
      indices: addAccessor(new Uint16Array(made.indices), "SCALAR", 34963, false),
    }];
  });
}

// The animated nodes and where they rest.
const animated = ["root", "body", "mouth", "tail", "leg-back-left", "leg-back-right", "leg-front-left", "leg-front-right"];
const nodeIndex = (name) => out.nodes.findIndex((node) => node.name === name);
const rest = Object.fromEntries(animated.map((name) => {
  const node = out.nodes[nodeIndex(name)];
  return [name, { translation: node.translation ?? [0, 0, 0], rotation: node.rotation ?? [0, 0, 0, 1], scale: node.scale ?? [1, 1, 1] }];
}));

// Kenney's clips, as they are.
const keep = { idle: "idle", walk: "walk" };
for (const animation of gltf.animations) {
  const name = keep[animation.name];
  if (!name) {
    continue;
  }
  const samplers = [];
  const channels = [];
  for (const channel of animation.channels) {
    const sampler = animation.samplers[channel.sampler];
    // Kept as they are, but for the held values cut to one key below, which only LINEAR and STEP keys allow (a
    // CUBICSPLINE key is three values: in-tangent, value, out-tangent).
    if (sampler.interpolation === "CUBICSPLINE") {
      throw new Error(`${animation.name}: CUBICSPLINE keys; this script reads LINEAR and STEP`);
    }
    const target = partName(gltf.nodes[channel.target.node].name);
    const type = channel.target.path === "rotation" ? "VEC4" : "VEC3";
    let times = source.read(sampler.input);
    let values = source.read(sampler.output);
    // A value held the whole clip needs one key, not thirty.
    const size = type === "VEC4" ? 4 : 3;
    if (values.every((value, i) => Math.abs(value - values[i % size]) < 1e-6)) {
      times = times.slice(0, 1);
      values = values.slice(0, size);
    }
    samplers.push({
      input: addAccessor(times, "SCALAR", undefined, true),
      output: addAccessor(values, type, undefined, false),
      interpolation: sampler.interpolation ?? "LINEAR",
    });
    channels.push({ sampler: samplers.length - 1, target: { node: nodeIndex(target), path: channel.target.path } });
  }
  out.animations.push({ name, samplers, channels });
}

// Rotations, from angles in radians about each axis, applied x first, then y, then z.
function quat(x = 0, y = 0, z = 0) {
  const qx = [Math.sin(x / 2), 0, 0, Math.cos(x / 2)];
  const qy = [0, Math.sin(y / 2), 0, Math.cos(y / 2)];
  const qz = [0, 0, Math.sin(z / 2), Math.cos(z / 2)];
  return multiply(qz, multiply(qy, qx));
}

function multiply([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/**
 * A clip of our own: <keys> maps a node and path to [time, value] pairs; every other animated node holds its rest
 * transform, so the clip sets the whole pose whatever played before it.
 */
function clip(name, keys) {
  const samplers = [];
  const channels = [];
  for (const node of animated) {
    for (const path of ["translation", "rotation", "scale"]) {
      const frames = keys[`${node}.${path}`] ?? [[0, rest[node][path]]];
      samplers.push({
        input: addAccessor(new Float32Array(frames.map(([time]) => time)), "SCALAR", undefined, true),
        output: addAccessor(new Float32Array(frames.flatMap(([, value]) => value)), path === "rotation" ? "VEC4" : "VEC3", undefined, false),
        interpolation: "LINEAR",
      });
      channels.push({ sampler: samplers.length - 1, target: { node: nodeIndex(node), path } });
    }
  }
  out.animations.push({ name, samplers, channels });
}

const bodyY = rest.body.translation[1];
const tailRest = rest.tail.translation;

// Sitting: right back on its haunches, front legs straight, the back paws out in front either side of them (their soles
// showing, which is what tells a sitting cat from a standing one across a room), the tail curled round on the floor;
// the tail's tip twitches now and then.
const sitLean = -0.45;
clip("sit", {
  "body.translation": [[0, [0, bodyY + 0.1, -0.05]]],
  "body.rotation": [[0, quat(sitLean)]],
  "leg-back-left.translation": [[0, [0.47, 0.14, 0.22]]],
  "leg-back-left.rotation": [[0, quat(-Math.PI / 2)]],
  "leg-back-right.translation": [[0, [-0.47, 0.14, 0.22]]],
  "leg-back-right.rotation": [[0, quat(-Math.PI / 2)]],
  // The tail hangs off the body, which leans back: lifted and tipped forward by as much, to lie on the floor, not in it.
  "tail.translation": [[0, [0, 0.24, tailRest[2] - 0.1]]],
  "tail.rotation": [[0, quat(0.25, 0, -1.45)], [1.5, quat(0.25, 0, -1.45)], [1.8, quat(0.25, 0.25, -1.45)], [2.1, quat(0.25, 0, -1.45)], [4, quat(0.25, 0, -1.45)]],
});

// Asleep: lying flat with the front paws out in front, the tail along its side, breathing slowly.
const breathe = (low, high) => [[0, low], [1.5, high], [3, low]];
clip("sleep", {
  "root.translation": [[0, [0, -0.17, 0]]],
  "body.scale": breathe([1.04, 0.86, 1], [1.04, 0.9, 1]),
  "leg-front-left.translation": [[0, [0.25, 0.27, 0.42]]],
  "leg-front-left.rotation": [[0, quat(-Math.PI / 2)]],
  "leg-front-right.translation": [[0, [-0.25, 0.27, 0.42]]],
  "leg-front-right.rotation": [[0, quat(-Math.PI / 2)]],
  "tail.translation": [[0, [0.35, 0.22, tailRest[2]]]],
  "tail.rotation": [[0, quat(-0.9, 0, -1.4)]],
});

// Waving: leaning back a little, the front left paw held up beside the top of the head (and grown, to be seen from
// across a room) and waving side to side, the body rocking with it.
const pawOut = (angle) => quat(0, 0, Math.PI - angle);
clip("wave", {
  "body.rotation": [[0, quat(-0.15, 0, 0.1)], [0.3, quat(-0.15, 0, -0.1)], [0.6, quat(-0.15, 0, 0.1)]],
  "leg-front-left.translation": [[0, [0.7, 1.08, 0.3]]],
  "leg-front-left.scale": [[0, [1.3, 1.6, 1.3]]],
  "leg-front-left.rotation": [[0, pawOut(0.05)], [0.3, pawOut(1.0)], [0.6, pawOut(0.05)]],
  "tail.rotation": [[0, quat(0, 0, 0.15)], [0.3, quat(0, 0, -0.15)], [0.6, quat(0, 0, 0.15)]],
});

// Meowing: with a little hop the head is thrown back, mouth wide, holds while it meows, and comes back down; the tail
// goes up with it. Played once.
const meowUp = -0.4;
clip("meow", {
  "root.translation": [[0, [0, 0, 0]], [0.15, [0, 0.12, 0]], [0.6, [0, 0.12, 0]], [0.8, [0, 0, 0]]],
  "body.rotation": [[0, quat()], [0.15, quat(meowUp)], [0.6, quat(meowUp)], [0.8, quat()]],
  "mouth.scale": [[0, [1, 1, 1]], [0.15, [1.1, 2.4, 1]], [0.6, [1.1, 2.4, 1]], [0.8, [1, 1, 1]]],
  "tail.rotation": [[0, quat()], [0.15, quat(0.25)], [0.6, quat(0.25)], [0.8, quat()]],
});

// Dancing: two beats a second, a little hop on each; the left paw thrown up on the first beat and the right on the
// second (each held up beside the head, as in the wave), the body swaying and twisting with them, the tail wagging.
// Held, like a pose, until the cat walks.
const leftUp = [0.7, 1.08, 0.3];
const rightUp = [-0.7, 1.08, 0.3];
const pawUp = [1.3, 1.6, 1.3];
const leftRest = rest["leg-front-left"];
const rightRest = rest["leg-front-right"];
const leftHigh = quat(0, 0, Math.PI - 0.35);
const rightHigh = quat(0, 0, -(Math.PI - 0.35));
// Up on the first beat, down on the second; the other paw the other way round.
const onFirstBeat = (up, down) => [[0, up], [0.15, up], [0.4, down], [0.6, down], [0.85, up], [1, up]];
const onSecondBeat = (up, down) => [[0, down], [0.1, down], [0.35, up], [0.65, up], [0.9, down], [1, down]];
clip("dance", {
  "root.translation": [[0, [0, 0, 0]], [0.25, [0, 0.1, 0]], [0.5, [0, 0, 0]], [0.75, [0, 0.1, 0]], [1, [0, 0, 0]]],
  "body.rotation": [[0, quat(-0.1, -0.2, -0.12)], [0.5, quat(-0.1, 0.2, 0.12)], [1, quat(-0.1, -0.2, -0.12)]],
  "leg-front-left.translation": onFirstBeat(leftUp, leftRest.translation),
  "leg-front-left.rotation": onFirstBeat(leftHigh, leftRest.rotation),
  "leg-front-left.scale": onFirstBeat(pawUp, leftRest.scale),
  "leg-front-right.translation": onSecondBeat(rightUp, rightRest.translation),
  "leg-front-right.rotation": onSecondBeat(rightHigh, rightRest.rotation),
  "leg-front-right.scale": onSecondBeat(pawUp, rightRest.scale),
  "tail.rotation": [[0, quat(0, 0, 0.3)], [0.25, quat(0, 0, -0.3)], [0.5, quat(0, 0, 0.3)], [0.75, quat(0, 0, -0.3)], [1, quat(0, 0, 0.3)]],
});

const json = {
  asset: { version: "2.0", generator: "pspsps scripts/cat-model.mjs", copyright: "Kenney (www.kenney.nl), CC0" },
  scene: 0,
  scenes: [{ name: "cat", nodes: [nodeIndex("animal-cat")] }],
  nodes: out.nodes,
  meshes: out.meshes,
  accessors: out.accessors,
  bufferViews: out.bufferViews,
  buffers: [{ byteLength }],
  animations: out.animations,
};
writeFileSync(output, writeGlb(json, chunks, byteLength));
console.log(`${output}: ${readFileSync(output).length} bytes, ${out.meshes.length} meshes, clips ${out.animations.map((a) => a.name).join(", ")}`);

function readGlb(bytes) {
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString("utf8"));
  const bin = bytes.subarray(20 + jsonLength + 8);
  const types = { 5126: Float32Array, 5123: Uint16Array, 5121: Uint8Array };
  const sizes = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  return {
    json,
    read(index) {
      const accessor = json.accessors[index];
      const view = json.bufferViews[accessor.bufferView];
      const Type = types[accessor.componentType];
      const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
      const count = accessor.count * sizes[accessor.type];
      const copy = new Uint8Array(bin.subarray(start, start + count * Type.BYTES_PER_ELEMENT));
      const values = new Type(copy.buffer);
      // Indices go out as 16 bits whatever they came in as.
      return Type === Uint8Array ? new Uint16Array(values) : values;
    },
  };
}

function writeGlb(json, binChunks, binLength) {
  let text = JSON.stringify(json);
  text += " ".repeat((4 - (text.length % 4)) % 4);
  const jsonBytes = Buffer.from(text, "utf8");
  const binPadded = binLength + ((4 - (binLength % 4)) % 4);
  const total = 12 + 8 + jsonBytes.length + 8 + binPadded;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBytes.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binPadded, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jsonHeader, jsonBytes, binHeader, ...binChunks.map((c) => Buffer.from(c)), Buffer.alloc(binPadded - binLength)]);
}
