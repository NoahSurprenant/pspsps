// Snow Forts in 3D: the Frost Pavilion's terrace behind the board, under a pale winter sky: the three fort lanes tinted for
// their banners, the banners at the back, snow walls and pines, and the two cats either side of the forts: the player's
// on the left, the computer's on the right. A picture of a session at one moment; the board itself is fortsDialog.ts's.
import "@babylonjs/core/Rendering/outlineRenderer";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Cat, type CatAnimation, type Outfit } from "./cat";
import type { FortsSession } from "./fortsSession";
import { ball, block, buildSet, furniture } from "./gameSet";
import type { Part } from "./props";

/** Half the width seen at the lanes' middle (the camera keeps it on any screen): each lane is a third of the picture. */
export const halfWidth = 8;
const cameraBack = 13;

/**
 * How the camera frames the terrace on a picture <aspect> wide to its height: on a tall or square screen the lanes fill
 * the width; on a short wide one (a phone on its side) it stands back, so the banners and the cats at the far end show
 * between the buttons at the top and the forts over the lower half.
 */
export function framing(aspect: number): { halfWidth: number; target: [number, number, number] } {
  if (aspect < 1.6) return { halfWidth, target: [0, 0.2, 0.5] };
  return { halfWidth: halfWidth * 2.2, target: [0, -3.6, 0.5] };
}

/** The middle of each lane across, left to right: a third of the width each, as the board's columns are. */
export const laneX: readonly number[] = [-halfWidth * (2 / 3), 0, halfWidth * (2 / 3)];

/** Each lane's tint of snow, for its banner. */
export const laneTints: readonly string[] = ["#f6cdb8", "#c4dcf2", "#cfe8c0"];

const snow = "#f4f8fc";
const shade = "#dbe6f0";
const laneNear = -14;
const laneFar = 6;

/** The terrace: snow, the three tinted lanes between their snow walls, the banners at the back, pines and lanterns. */
export function terraceParts(): Part[] {
  const lanes = laneX.flatMap((x, lane) => [
    block(x, 0.03, (laneNear + laneFar) / 2, 4.6, 0.06, laneFar - laneNear, laneTints[lane] ?? snow, { outlined: false }),
    // A low snow rim along each side of the lane.
    ...[-1, 1].map((way) => block(x + way * 2.4, 0.12, (laneNear + laneFar) / 2, 0.22, 0.24, laneFar - laneNear, shade)),
    ...furniture("snow-fort-wall", x, laneFar + 0.4, 2.2),
  ]);
  const banners = (["snow-banner-fire", "snow-banner-water", "snow-banner-leaf"] as const).flatMap((kind, lane) => furniture(kind, laneX[lane] ?? 0, laneFar + 1.6, 1.1));
  const pines = [[-10.5, 9], [-7.5, 11], [-2.6, 12.5], [2.6, 12.5], [7.5, 11], [10.5, 9], [-11, 3], [11, 3]].flatMap(([x, z]) => furniture("snow-pine", x ?? 0, z ?? 0, 2));
  return [
    block(0, -0.2, 4, 60, 0.4, 40, snow, { outlined: false }),
    // A drift along the back, and a low hill beyond, to hide where the snow ends.
    block(0, 0.6, 14, 60, 1.2, 6, shade, { outlined: false }),
    ball(-14, -2, 22, 30, "#e8f0f8", 12),
    ball(14, -2, 24, 34, "#e8f0f8", 14),
    ...lanes,
    ...banners,
    ...pines,
    ...furniture("snow-lantern", -8.6, 6.5, 0.9),
    ...furniture("snow-lantern", 8.6, 6.5, 0.9),
    ...furniture("snow-ball-stack", -9, -1, 1.2),
    ...furniture("snow-ball-stack", 9, -1, 1.2),
  ];
}

/** Who the player faces at each level (SnowFortsGrain.cs), dressed as no shop sells, so none is taken for a player's cat. */
export function computerOutfit(level: number): Outfit {
  switch (level) {
    case 2: return { fur: "Tuxedo", hat: "dojo-headband", collar: null };
    case 3: return { fur: "White", hat: "dojo-straw-hat", collar: null };
    default: return { fur: "White", hat: "dojo-headband", collar: null };
  }
}

/** A cat cheers a round where it holds more forts, cheers a game it won, drops at one lost, and otherwise sits. */
export function clipFor(holding: number, result: number): CatAnimation {
  if (result !== 0) return result > 0 ? "wave" : "sleep";
  if (holding === 0) return "sit";
  return holding > 0 ? "wave" : "idle";
}

interface Seated {
  root: TransformNode;
  key: string;
  cat: Cat;
}

export class FortsScene {
  readonly camera: FreeCamera;
  readonly cats: { me?: Seated; them?: Seated } = {};

  constructor(
    private readonly scene: Scene, private readonly model: AssetContainer, private readonly me: string,
    private readonly outfitOf: (id: string) => Outfit,
  ) {
    scene.clearColor = Color4.FromHexString("#cfe3f3ff");
    this.camera = new FreeCamera("forts", new Vector3(0, 6.5, -cameraBack), scene);
    this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    this.frame();
    buildSet(scene, "frost-terrace", terraceParts());
  }

  private framed = "";

  /** Frames the terrace for the picture's shape, again whenever it changes. */
  frame(): void {
    const { halfWidth: across, target } = framing(this.scene.getEngine().getAspectRatio(this.camera));
    const now = `${across} ${target.join(" ")}`;
    if (now === this.framed) return;
    this.framed = now;
    this.camera.setTarget(new Vector3(...target));
    this.camera.fov = 2 * Math.atan(across / cameraBack);
  }

  catAnimation(who: "me" | "them"): CatAnimation | undefined {
    return this.cats[who]?.cat.animation;
  }

  update(session: FortsSession): void {
    this.frame();
    const view = session.view;
    const playing = session.inGame;
    this.seat("me", playing ? this.me : undefined, () => this.outfitOf(this.me));
    const level = view?.level ?? 1;
    this.seat("them", playing ? `computer-${level}` : undefined, () => computerOutfit(level));
    const over = view?.state === "over" && !session.revealing ? view.result : 0;
    const holding = session.revealing ? Math.sign((view?.lanes ?? []).reduce((sum, lane) => sum + lane.holding, 0)) : 0;
    this.cats.me?.cat.play(clipFor(holding, over));
    this.cats.them?.cat.play(clipFor(-holding, -over));
  }

  private seat(who: "me" | "them", key: string | undefined, outfit: () => Outfit): void {
    let seated = this.cats[who];
    if (seated && seated.key !== key) {
      seated.root.dispose();
      seated = this.cats[who] = undefined;
    }
    if (!key || seated) return;
    const root = new TransformNode(`forts-${who}`, this.scene);
    // Either side of the forts at the back, beside the outer banners, turned toward each other and a little to the viewer.
    const way = who === "me" ? -1 : 1;
    root.position.set(way * 7.2, 0, laneFar - 0.6);
    root.rotation.y = way * -1.9;
    root.scaling.setAll(2.2);
    const dressed = outfit();
    const cat = new Cat(this.scene, this.model, root, `forts-${who}-cat`, dressed.fur);
    cat.dress(dressed);
    this.cats[who] = { root, key, cat };
  }
}

/** The terrace on a canvas of its own: an engine and scene that draw a session when asked, until disposed. */
export interface FortsTerrace {
  draw(session: FortsSession): void;
  dispose(): void;
}

export async function fortsView(
  canvas: HTMLCanvasElement, me: string, outfitOf: (id: string) => Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>,
): Promise<FortsTerrace> {
  const engine = new Engine(canvas, true, { stencil: true }, true);
  const resized = new ResizeObserver(() => engine.resize());
  resized.observe(canvas);
  const dispose = () => {
    resized.disconnect();
    engine.dispose();
  };
  try {
    const scene = new Scene(engine);
    scene.detachControl();
    const terrace = new FortsScene(scene, await loadModel(scene), me, outfitOf);
    return {
      draw: (session) => {
        terrace.update(session);
        scene.render();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
