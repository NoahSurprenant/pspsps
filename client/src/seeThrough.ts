// On a turned view (cameraTurn.ts), what stands between the camera and the player's cat is drawn see-through: a building, a
// tree, a cliff, a wall; and so is whatever the camera would otherwise be inside. The scenery is merged into few meshes, so
// it is not done thing by thing but pixel by pixel, in their materials: most of the pixels near the line to the cat, or close
// to the camera, are left out, in an even pattern that needs no blending or sorting. The usual view's materials are as ever.
import type { Material } from "@babylonjs/core/Materials/material";
import { MaterialDefines } from "@babylonjs/core/Materials/materialDefines";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Scene } from "@babylonjs/core/scene";

// The numbers below are the shader's too. In metres, except where they are shares of the way to the cat.
/** The hole round the line to the cat: this far round it at the cat, or this share of the camera's distance if that is more. */
const radius = 2.2;
const radiusShare = 0.05;
/** How much of that it is at the camera. */
const narrowing = 0.4;
/** Its soft edge reaches this many times as far. */
const softness = 1.5;
/** Nothing this near the cat, towards the camera, is seen through: from here it fades in. */
const clearOfCat = 0.8;
const fadeOverCat = 2;
/** What is nearer the camera than this share of the way is seen through wherever it is, fading out to the second. */
const near = 0.35;
const nearEnd = 0.5;
/** How high over the cat's ground something starts to be seen through, and is wholly. */
const low = 0.2;
const high = 0.5;
/** The share of pixels left of what is wholly seen through. */
const ghost = 0.12;
const catMiddle = 0.7;

const smooth = (from: number, to: number, value: number): number => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * How far (0 to 1) the spot <point> is seen through, from a camera at <eye>, for a cat standing at <cat>, at <strength>.
 * The shader's sum, for taps: what is seen through does not take them.
 */
export function seenThrough(point: Vector3, eye: Vector3, cat: Vector3, strength: number): number {
  const line = new Vector3(cat.x - eye.x, cat.y + catMiddle - eye.y, cat.z - eye.z);
  const length = line.length();
  const way = line.scale(1 / length);
  const from = point.subtract(eye);
  const along = Vector3.Dot(from, way);
  const off = from.subtract(way.scale(along)).length();
  const round = Math.max(radius, length * radiusShare) * (narrowing + (1 - narrowing) * Math.max(0, Math.min(1, along / length)));
  const hole = (1 - smooth(round, round * softness, off)) * (1 - smooth(length - fadeOverCat, length - clearOfCat, along));
  const close = 1 - smooth(length * near, length * nearEnd, along);
  return Math.max(hole, close) * smooth(low, high, point.y - cat.y) * strength;
}

const float = (value: number): string => value.toFixed(3);

const definitions = `
#ifdef SEETHROUGH
float seeDither(vec2 a) { a = floor(a); return fract(a.x / 2. + a.y * a.y * .75); }
#endif
`;

const main = `
#ifdef SEETHROUGH
{
  vec3 seeLine = seeCat + vec3(0., ${float(catMiddle)}, 0.) - seeEye;
  float seeLength = length(seeLine);
  vec3 seeWay = seeLine / seeLength;
  vec3 seeFrom = vPositionW - seeEye;
  float seeAlong = dot(seeFrom, seeWay);
  float seeOff = length(seeFrom - seeWay * seeAlong);
  float seeRound = max(${float(radius)}, seeLength * ${float(radiusShare)}) * mix(${float(narrowing)}, 1., clamp(seeAlong / seeLength, 0., 1.));
  float seeHole = (1. - smoothstep(seeRound, seeRound * ${float(softness)}, seeOff)) * (1. - smoothstep(seeLength - ${float(fadeOverCat)}, seeLength - ${float(clearOfCat)}, seeAlong));
  float seeClose = 1. - smoothstep(seeLength * ${float(near)}, seeLength * ${float(nearEnd)}, seeAlong);
  float seeAmount = max(seeHole, seeClose) * smoothstep(${float(low)}, ${float(high)}, vPositionW.y - seeCat.y) * seeStrength;
  float seeBayer = seeDither(.5 * gl_FragCoord.xy) * .25 + seeDither(gl_FragCoord.xy) + 1. / 32.;
  if (seeAmount * ${float(1 - ghost)} > seeBayer) discard;
}
#endif
`;

/** Where the camera and the cat are, and how strongly: shared by every material of a room. */
interface Line { eye: Vector3; cat: Vector3; strength: number }

class SeeThroughPlugin extends MaterialPluginBase {
  constructor(material: Material, private readonly line: Line) {
    super(material, "SeeThrough", 200, { SEETHROUGH: false });
    this._enable(true);
  }

  /** The material is compiled again, with or without. */
  changed(): void {
    this.markAllDefinesAsDirty();
  }

  override prepareDefines(defines: MaterialDefines): void {
    (defines as MaterialDefines & { SEETHROUGH: boolean }).SEETHROUGH = this.line.strength > 0;
  }

  override getClassName(): string {
    return "SeeThroughPlugin";
  }

  override getUniforms() {
    return {
      ubo: [{ name: "seeEye", size: 3, type: "vec3" }, { name: "seeCat", size: 3, type: "vec3" }, { name: "seeStrength", size: 1, type: "float" }],
      fragment: "uniform vec3 seeEye;\nuniform vec3 seeCat;\nuniform float seeStrength;",
    };
  }

  override bindForSubMesh(uniforms: UniformBuffer): void {
    uniforms.updateVector3("seeEye", this.line.eye);
    uniforms.updateVector3("seeCat", this.line.cat);
    uniforms.updateFloat("seeStrength", this.line.strength);
  }

  override getCustomCode(shaderType: string): Record<string, string> | null {
    return shaderType === "fragment" ? { CUSTOM_FRAGMENT_DEFINITIONS: definitions, CUSTOM_FRAGMENT_MAIN_BEGIN: main } : null;
  }
}

/** The painted and written planes among the scenery, besides what is built of parts (which keeps its faces: props.ts). */
const planes = new Set(["back-wall-front", "clock", "score"]);
const isScenery = (mesh: AbstractMesh): boolean => {
  const drawn = mesh.metadata as { faces?: unknown; tall?: boolean } | null;
  return planes.has(mesh.name) || drawn?.faces !== undefined || drawn?.tall === true;
};

/** Marks a floor that rises (a terrace, a slope, a raised path): it can stand before the cat like any other scenery. */
export function standsTall(mesh: AbstractMesh): void {
  mesh.metadata = { ...(mesh.metadata as object | null), tall: true };
}

/** A room's see-through. */
export class SeeThrough {
  private readonly line: Line = { eye: new Vector3(), cat: new Vector3(), strength: 0 };
  private readonly plugins = new WeakMap<Material, SeeThroughPlugin>();

  /** How strongly it sees through now: none on the usual view. */
  get strength(): number {
    return this.line.strength;
  }

  /** How far <point> is seen through. */
  at(point: Vector3): number {
    return seenThrough(point, this.line.eye, this.line.cat, this.line.strength);
  }

  /** Each frame: the camera at <eye>, the cat standing at <cat>, <strength> as far as the view is turned. */
  update(scene: Scene, eye: Vector3, cat: Vector3, strength: number): void {
    const switched = (strength > 0) !== (this.line.strength > 0);
    this.line.eye.copyFrom(eye);
    this.line.cat.copyFrom(cat);
    this.line.strength = strength;
    // A view never turned leaves every material untouched.
    if (strength === 0 && !switched) return;
    for (const mesh of scene.meshes) {
      const { material } = mesh;
      if (!(material instanceof StandardMaterial) || !isScenery(mesh)) continue;
      const plugin = this.plugins.get(material);
      if (!plugin) this.plugins.set(material, new SeeThroughPlugin(material, this.line));
      else if (switched) plugin.changed();
    }
  }
}
