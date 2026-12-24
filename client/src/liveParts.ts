// The parts of a backdrop that don't stand still: those that step through colours (a dance floor's tiles), those that
// show the time (a clock face) and those that show the pitch's score (a scoreboard).
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { ungraded } from "./daylightScene";
import { buildParts, type Part } from "./props";

/** Seconds a colour stays before the next: slow enough to be no flashing light (well under three changes a second). */
const beat = 0.8;
const weekdays = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
const digitColour = "#8fe0f0";
const face = { width: 512, height: 332 };

export function isCycling(part: Part): boolean {
  return (part.cycle?.length ?? 0) > 1;
}

/** The parts as drawn at each step: as many frames as the longest cycle. */
export function cycleFrames(parts: readonly Part[]): Part[][] {
  const count = Math.max(1, ...parts.map((part) => part.cycle?.length ?? 1));
  return Array.from({ length: count }, (_, frame) =>
    parts.map((part) => ({ ...part, colour: part.cycle?.[frame % part.cycle.length] ?? part.colour })));
}

export function frameAt(elapsed: number, count: number): number {
  return Math.floor(elapsed / beat) % count;
}

/** A moment on the viewer's own clock, as a clock face writes it. */
export function clockText(now: Date): { time: string; day: string } {
  const minutes = String(now.getMinutes()).padStart(2, "0");
  return { time: `${now.getHours() % 12 || 12}:${minutes}`, day: `${now.getHours() < 12 ? "AM" : "PM"} ${weekdays[now.getDay()] ?? ""}` };
}

/** The score a scoreboard writes, read each time it is drawn: red's goals and blue's. */
export type ScoreNow = () => { red: string; blue: string };

/**
 * Draws the changing colours of a backdrop (the still parts are the caller's), its clock faces and its scoreboards
 * (which write what <score> says now); returns what moves them on.
 */
export function liveParts(scene: Scene, parts: readonly Part[], score: ScoreNow = () => ({ red: "0", blue: "0" })): ((seconds: number) => void)[] {
  const lights = cycling(scene, "lights", parts.filter(isCycling));
  return [...(lights ? [lights.step] : []), ...parts.flatMap((part) => [...clock(scene, part), ...scoreboard(scene, part, score)])];
}

/** Parts stepping through their colours: a mesh for each frame, one of them drawn. */
export interface Cycling {
  meshes: readonly Mesh[];
  /** Moves on by <seconds>; stays on the first frame for a viewer who asks for less motion. */
  step(seconds: number): void;
  dispose(): void;
}

/** Every step is built once as one mesh (<name>-<frame>), and only the one showing is drawn; nothing from no parts. */
export function cycling(scene: Scene, name: string, parts: readonly Part[]): Cycling | undefined {
  if (parts.length === 0) return undefined;
  const meshes = cycleFrames(parts).flatMap((frame, index) => buildParts(scene, `${name}-${index}`, frame) ?? []);
  meshes.forEach((mesh, index) => {
    mesh.isPickable = false;
    mesh.setEnabled(index === 0);
  });
  const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let elapsed = 0;
  let shown = 0;
  return {
    meshes,
    step: (seconds) => {
      if (still) return;
      elapsed += seconds;
      const next = frameAt(elapsed, meshes.length);
      if (next !== shown) {
        meshes[shown]?.setEnabled(false);
        meshes[next]?.setEnabled(true);
        shown = next;
      }
    },
    dispose: () => meshes.forEach((mesh) => mesh.dispose(false, true)),
  };
}

/**
 * Where a clock's face is written on a board that shows the time: on its front, facing the camera, for a board wider than
 * it is deep (on the back wall); along its long side, facing into the room, for one deeper than it is wide (on a side
 * wall, where a face on its front would be seen edge on). Turn is about the vertical, as a plane facing -z is turned.
 */
export function clockFace(part: { width: number; height: number; depth: number; at: [number, number, number] }): { width: number; height: number; at: [number, number, number]; turn: number } {
  const [x, y, z] = part.at;
  const { width, height, depth } = part;
  if (depth <= width) return { width, height, at: [x, y, z - depth / 2 - 0.02], turn: 0 };
  // A board on the left wall faces +x, one on the right faces -x: into the room either way.
  return x < 0
    ? { width: depth, height, at: [x + width / 2 + 0.02, y, z], turn: -Math.PI / 2 }
    : { width: depth, height, at: [x - width / 2 - 0.02, y, z], turn: Math.PI / 2 };
}

function clock(scene: Scene, part: Part): ((seconds: number) => void)[] {
  if (part.show !== "time" || part.shape !== "box") return [];
  const placed = clockFace(part);
  const plane = CreatePlane("clock", { width: placed.width, height: placed.height }, scene);
  plane.position.set(...placed.at);
  plane.rotation.y = placed.turn;
  plane.isPickable = false;
  // Sides of powers of two, for WebGL1.
  const texture = new DynamicTexture("clock", { width: 512, height: 256 }, scene, true);
  const material = new StandardMaterial("clock", scene);
  // A lit face: as bright at night as by day.
  ungraded(material);
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  material.diffuseTexture = texture;
  plane.material = material;
  let written = "";
  const write = () => {
    const { time, day } = clockText(new Date());
    if (written === `${time} ${day}`) return;
    written = `${time} ${day}`;
    const brush = texture.getContext() as unknown as CanvasRenderingContext2D;
    brush.setTransform(512 / face.width, 0, 0, 256 / face.height, 0, 0);
    brush.fillStyle = part.colour;
    brush.fillRect(0, 0, face.width, face.height);
    brush.fillStyle = digitColour;
    brush.textAlign = "center";
    brush.textBaseline = "middle";
    brush.font = "bold 180px sans-serif";
    brush.fillText(time, face.width / 2, face.height * 0.38, face.width * 0.94);
    brush.font = "bold 70px sans-serif";
    brush.fillText(day, face.width / 2, face.height * 0.8, face.width * 0.94);
    texture.update();
  };
  write();
  return [write];
}

const redColour = "#f0625c";
const blueColour = "#6f9be8";
const colonColour = "#ffd23f";

// The texture a scoreboard is written on: sides of powers of two, for WebGL1.
const scoreTexture = { width: 512, height: 256 };

/**
 * Where a scoreboard's face is written, for a board <width> by <height> metres: the face is drawn in the board's own
 * shape (as high as the texture, as wide as the board is to its height) and squeezed across onto the texture, which the
 * board stretches back, so the digits keep their shape. Red's goals go over the board's left end, blue's over its right.
 */
export function scoreFace(width: number, height: number): { width: number; height: number; squeeze: number; red: number; blue: number; colon: number } {
  const across = (scoreTexture.height * width) / height;
  return { width: across, height: scoreTexture.height, squeeze: scoreTexture.width / across, red: across * 0.18, blue: across * 0.82, colon: across / 2 };
}

/** A box that shows the score: red's goals, a colon, blue's, written on its front and written again when they change. */
function scoreboard(scene: Scene, part: Part, score: ScoreNow): ((seconds: number) => void)[] {
  if (part.show !== "score" || part.shape !== "box") return [];
  const plane = CreatePlane("score", { width: part.width, height: part.height }, scene);
  const [x, y, z] = part.at;
  plane.position.set(x, y, z - part.depth / 2 - 0.02);
  plane.isPickable = false;
  const face = scoreFace(part.width, part.height);
  const texture = new DynamicTexture("score", scoreTexture, scene, true);
  const material = new StandardMaterial("score", scene);
  // A lit board: as bright at night as by day.
  ungraded(material);
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  material.diffuseTexture = texture;
  plane.material = material;
  let written = "";
  const write = () => {
    const { red, blue } = score();
    if (written === `${red}:${blue}`) return;
    written = `${red}:${blue}`;
    const brush = texture.getContext() as unknown as CanvasRenderingContext2D;
    brush.setTransform(face.squeeze, 0, 0, 1, 0, 0);
    brush.fillStyle = part.colour;
    brush.fillRect(0, 0, face.width, face.height);
    brush.textAlign = "center";
    brush.textBaseline = "middle";
    brush.font = "bold 200px sans-serif";
    brush.fillStyle = redColour;
    brush.fillText(red, face.red, face.height * 0.54, face.width * 0.3);
    brush.fillStyle = blueColour;
    brush.fillText(blue, face.blue, face.height * 0.54, face.width * 0.3);
    brush.fillStyle = colonColour;
    brush.fillText(":", face.colon, face.height * 0.48, face.width * 0.1);
    texture.update();
  };
  write();
  return [write];
}
