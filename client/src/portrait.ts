// Pictures of cats for their player cards (the room's cat model, dressed, facing the viewer) and of furniture for the
// catalogue (a piece built from its design, seen from the front and a little to one side), drawn once off screen into
// an image. Nothing is downloaded (the model's bytes are the room's), and nothing keeps drawing: a picture is a still,
// taken once per outfit and kept, in a scene of its own on the room's engine that is gone as soon as it is taken.
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Cat, type Outfit } from "./cat";
import { buildParts, designSize, propParts, type Part } from "./props";

/** How many pixels a side a picture is (shown at half that on the card: sharp on a phone's screen). */
export const pictureSize = 320;

/** How many pictures are kept, the ones used last: a card opened again shows at once. */
export const picturesKept = 48;

/**
 * What takes the picture: draws <scene> (with <sitter> in it, dressed, when it is of a cat) through <camera> into a
 * square <size> pixels a side, as an image's URL.
 */
export type Snap = (scene: Scene, camera: ArcRotateCamera, size: number, sitter?: Cat) => Promise<string>;

/** An outfit as a key: the same outfit, the same picture. */
export function outfitKey(outfit: Outfit): string {
  const key = `${outfit.fur}/${outfit.hat ?? ""}/${outfit.collar ?? ""}`;
  // What is on the feet, body, face and front paws, up to the last thing worn: an outfit without the later ones keyed as before.
  const clothes = [outfit.feet, outfit.body, outfit.face, outfit.hand];
  const worn = clothes.slice(0, clothes.findLastIndex((id) => id) + 1);
  return worn.length > 0 ? `${key}/${worn.map((id) => id ?? "").join("/")}` : key;
}

/** The pictures of cats, by outfit, taken one at a time. */
export class Portraits {
  private readonly taken = new Map<string, string>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly engine: AbstractEngine,
    private readonly loadModel: (scene: Scene) => Promise<AssetContainer>,
    private readonly snap: Snap = drawToImage,
  ) {}

  /** The picture of a cat in <outfit>, if it has been taken: kept as the one used last. */
  cached(outfit: Outfit): string | undefined {
    return this.recall(outfitKey(outfit));
  }

  /** A picture of a cat dressed in <outfit>, facing the viewer: the one taken already, or taken now (one at a time). */
  picture(outfit: Outfit): Promise<string> {
    const already = this.cached(outfit);
    if (already) {
      return Promise.resolve(already);
    }
    const next = this.queue.then(() => this.cached(outfit) ?? this.take(outfit));
    // A picture that couldn't be taken doesn't stop the next.
    this.queue = next.catch(() => undefined);
    return next;
  }

  /**
   * A picture of the piece of furniture <kind>, from its design: the one taken already, or taken now (one at a time,
   * in turn with the cats'). Fails for a kind that has no design.
   */
  furniture(kind: string): Promise<string> {
    const key = `furniture/${kind}`;
    const already = this.recall(key);
    if (already) {
      return Promise.resolve(already);
    }
    const next = this.queue.then(() => this.recall(key) ?? this.takeFurniture(kind, key));
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** The picture kept under <key>, now the one used last (last in the map, which drops its first when it is full). */
  private recall(key: string): string | undefined {
    const url = this.taken.get(key);
    if (url !== undefined) {
      this.taken.delete(key);
      this.taken.set(key, url);
    }
    return url;
  }

  private keep(key: string, url: string): void {
    this.taken.set(key, url);
    if (this.taken.size > picturesKept) {
      const oldest = this.taken.keys().next().value;
      if (oldest !== undefined) {
        this.taken.delete(oldest);
      }
    }
  }

  private takeFurniture(kind: string, key: string): Promise<string> {
    const size = designSize(kind);
    if (size === undefined) {
      return Promise.reject(new Error(`There is no design to picture ${kind} from`));
    }
    return this.takeParts(propParts({ kind, x: 0, z: 0, radius: size, facing: 0 }), key);
  }

  /** A picture of something built of <parts>, kept by <key>: a house, a fence, a thing for the yard. */
  parts(key: string, parts: () => readonly Part[]): Promise<string> {
    const already = this.recall(key);
    if (already) return Promise.resolve(already);
    const next = this.queue.then(() => this.recall(key) ?? this.takeParts(parts(), key));
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async takeParts(parts: readonly Part[], key: string): Promise<string> {
    const scene = new Scene(this.engine, { virtual: true });
    scene.detachControl();
    try {
      scene.clearColor = new Color4(0, 0, 0, 0);
      const piece = buildParts(scene, "furniture", parts);
      if (!piece) {
        throw new Error(`There is nothing to draw of ${key}`);
      }
      // On its middle, from the front and a little to one side and above, back far enough to hold all of it.
      piece.refreshBoundingInfo();
      const { center, radius } = piece.getBoundingInfo().boundingSphere;
      const camera = new ArcRotateCamera("furniture", -Math.PI / 2 - 0.5, 1.15, 1, center.clone(), scene);
      camera.fov = 0.62;
      camera.radius = (radius / Math.sin(camera.fov / 2)) * 1.05;
      const url = await this.snap(scene, camera, pictureSize);
      this.keep(key, url);
      return url;
    } finally {
      scene.dispose();
    }
  }

  private async take(outfit: Outfit): Promise<string> {
    // Virtual: not one of the engine's scenes, so nothing else (the render loop, the room) ever sees it.
    const scene = new Scene(this.engine, { virtual: true });
    // Never tapped: it takes no pointer or keys from the canvas.
    scene.detachControl();
    try {
      scene.clearColor = new Color4(0, 0, 0, 0);
      // Level with the cat's face, a little above, and back far enough for a top hat's crown and its paws.
      const camera = new ArcRotateCamera("portrait", -Math.PI / 2, 1.38, 3.1, new Vector3(0, 0.6, 0), scene);
      camera.fov = 0.62;
      const model = await this.loadModel(scene);
      const root = new TransformNode("sitter", scene);
      // The model looks along +z; the camera is in front, at -z.
      root.rotation.y = Math.PI;
      const cat = new Cat(scene, model, root, "sitter", outfit.fur);
      cat.dress(outfit);
      const url = await this.snap(scene, camera, pictureSize, cat);
      this.keep(outfitKey(outfit), url);
      return url;
    } finally {
      scene.dispose();
    }
  }
}

/**
 * Draws <scene> once into a texture of its own, square, then reads it back into a PNG. The camera's shape is the
 * canvas's unless told otherwise: square, just while it draws (synchronously, so the room never draws meanwhile).
 */
async function drawToImage(scene: Scene, camera: ArcRotateCamera, size: number): Promise<string> {
  const engine = scene.getEngine();
  const target = new RenderTargetTexture("portrait", { width: size, height: size }, scene, false, false, undefined, false,
    undefined, undefined, true);
  try {
    scene.activeCamera = camera;
    await scene.whenReadyAsync();
    const [width, height] = [engine.getRenderWidth, engine.getRenderHeight];
    engine.getRenderWidth = () => size;
    engine.getRenderHeight = () => size;
    camera.outputRenderTarget = target;
    try {
      scene.render();
    } finally {
      engine.getRenderWidth = width;
      engine.getRenderHeight = height;
      camera.outputRenderTarget = null;
    }
    const pixels = await target.readPixels();
    if (!pixels) {
      throw new Error("The cat's picture couldn't be read");
    }
    return toPng(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength), size);
  } finally {
    target.dispose();
  }
}

/** RGBA pixels, bottom row first (as WebGL reads them), as a PNG's data URL. */
function toPng(pixels: Uint8Array, size: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No canvas to make the cat's picture with");
  }
  const image = context.createImageData(size, size);
  const row = size * 4;
  for (let y = 0; y < size; y++) {
    image.data.set(pixels.subarray((size - 1 - y) * row, (size - y) * row), y * row);
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}
