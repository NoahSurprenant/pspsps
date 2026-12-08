// A Paw Four table in 3D: the standing board with its pieces, the piece hanging over the column chosen, and the two cats
// who sit at it, one each side. A picture of a session at one moment: the rules are the server's.
import "@babylonjs/core/Rendering/outlineRenderer";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Cat, type CatAnimation, type Outfit } from "./cat";
import { columns, type PawFourSession, rows } from "./pawFourSession";
import { hitboxes, Outlines, type Shape } from "./debugShapes";
import { cellSpot, halfWidth, hangingHeight } from "./pawFourSpots";

const ink = "#241c2e";
const pieces = { r: "#e0524a", y: "#ffd84a" } as const;
const cameraBack = 16;
/** How long a piece takes to fall to its place. */
const fallFor = 0.45;
const catAt = 5.7;

interface Sitter {
  root: TransformNode;
  id: string;
  cat: Cat;
}

/** Debug mode's: the strip of the picture a click drops into each column from. */
function columnShapes(): Shape[] {
  return Array.from({ length: columns }, (_, column) => {
    const x = cellSpot(column).x;
    const first = [x - 0.5, 0.4, -0.5] as const;
    return { kind: "tap", points: [first, [x + 0.5, 0.4, -0.5], [x + 0.5, hangingHeight + 0.6, -0.5], [x - 0.5, hangingHeight + 0.6, -0.5], first] };
  });
}

/** The table's own cat, which a cat sitting alone may play: its ID as the server has it (PawFourTable.House). */
export const tableCatId = "7ab1eca7-0000-4000-8000-000000000004";

/**
 * How the table cat looks: a white cat in a dealer's green eyeshade, which no shop sells. It was drawn as a plain orange
 * cat, the same as any orange cat across the table.
 */
export const tableCatOutfit: Outfit = { fur: "White", hat: "table-visor", collar: null };

export class PawFourScene {
  readonly camera: FreeCamera;
  private readonly outlines: Outlines;
  readonly discs: Mesh[];
  readonly hanging: Mesh;
  readonly sitters: { r?: Sitter; y?: Sitter } = {};
  private readonly materials = new Map<string, StandardMaterial>();

  constructor(private readonly scene: Scene, private readonly model: AssetContainer, private readonly outfitOf: (id: string) => Outfit) {
    scene.clearColor = Color4.FromHexString("#7a4f3cff");
    this.outlines = new Outlines(scene);
    this.camera = new FreeCamera("table", new Vector3(0, 4.6, -cameraBack), scene);
    this.camera.setTarget(new Vector3(0, 3.5, 0));
    this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    this.camera.fov = 2 * Math.atan(halfWidth / cameraBack);
    this.buildRoom();
    this.buildBoard();
    this.discs = Array.from({ length: columns * rows }, (_, cell) => {
      const disc = this.disc(`piece${cell}`, 0.82);
      disc.setEnabled(false);
      return disc;
    });
    this.hanging = this.disc("hanging", 0.82);
    this.hanging.setEnabled(false);
  }

  catAnimation(seat: "r" | "y"): CatAnimation | undefined {
    return this.sitters[seat]?.cat.animation;
  }

  update(session: PawFourSession): void {
    const table = session.table;
    this.discs.forEach((disc, cell) => {
      const held = table?.cells[cell];
      disc.setEnabled(held === "r" || held === "y");
      if (held !== "r" && held !== "y") return;
      disc.material = this.colour(pieces[held]);
      const spot = cellSpot(cell);
      const falling = session.landed?.cell === cell ? Math.min(1, (session.elapsed - session.landed.at) / fallFor) : 1;
      // Gathering speed on the way down.
      disc.position.set(spot.x, hangingHeight + (spot.y - hangingHeight) * falling ** 2, -0.3);
      const winning = table?.line.includes(cell) === true;
      disc.scaling.setAll(winning ? 1 + Math.sin(session.elapsed * 8) * 0.09 : 1);
    });
    const seat = session.myTurn ? session.seat : undefined;
    this.hanging.setEnabled(seat !== undefined);
    if (seat) {
      this.hanging.material = this.colour(pieces[seat]);
      this.hanging.position.set(cellSpot(session.column).x, hangingHeight + Math.sin(session.elapsed * 4) * 0.08, -0.3);
    }
    this.seatCats(session);
    this.outlines.draw(hitboxes.on ? columnShapes() : []);
  }

  private seatCats(session: PawFourSession): void {
    const table = session.table;
    for (const seat of ["r", "y"] as const) {
      const id = (seat === "r" ? table?.redId : table?.yellowId) ?? undefined;
      let sitter = this.sitters[seat];
      if (sitter && sitter.id !== id) {
        sitter.root.dispose();
        sitter = this.sitters[seat] = undefined;
      }
      if (!id) continue;
      sitter ??= this.sitters[seat] = this.sitter(seat, id);
      const won = table?.state === "won" && table.winnerId === id;
      const lost = table?.state === "won" && !won;
      sitter.cat.play(catClip(won, lost));
      const moving = table?.state === "playing" && table.turn === seat;
      sitter.root.position.y = 1.1 + (moving ? Math.abs(Math.sin(session.elapsed * 3)) * 0.18 : 0);
    }
  }

  private sitter(seat: "r" | "y", id: string): Sitter {
    const side = seat === "r" ? -1 : 1;
    const root = new TransformNode(`seat-${seat}`, this.scene);
    root.position.set(side * catAt, 1.1, 0);
    // Facing the viewer, turned a little to the board.
    root.rotation.y = Math.PI - side * 0.45;
    root.scaling.setAll(1.7);
    // The table's own cat is no player's: it has its own look, where a player's cat wears what it has on.
    const outfit = id === tableCatId ? tableCatOutfit : this.outfitOf(id);
    const cat = new Cat(this.scene, this.model, root, `cat-${seat}`, outfit.fur);
    cat.dress(outfit);
    return { root, id, cat };
  }

  private buildRoom(): void {
    const room = new TransformNode("reading-room", this.scene);
    this.box("wall", 26, 14, 0.3, "#8a5a44", room, false).position.set(0, 5, 3);
    for (const y of [2.2, 5.2, 8.2]) {
      this.box("shelf", 26, 0.18, 0.7, "#5d3a2c", room).position.set(0, y, 2.6);
      for (let n = 0; n < 34; n++) {
        const height = 0.9 + ((n * 7 + Math.round(y)) % 5) * 0.16;
        const colour = ["#c8553d", "#4f7fb5", "#4f9e46", "#d9a468", "#8a5fa8"][(n * 3 + Math.round(y)) % 5] ?? ink;
        this.box("book", 0.34 + (n % 3) * 0.08, height, 0.4, colour, room).position.set(-12 + n * 0.72, y + 0.1 + height / 2, 2.7);
      }
    }
    this.box("table-top", 15, 0.4, 3.4, "#a8763f", room).position.set(0, -0.2, 0);
    for (const side of [-1, 1]) this.box("cushion", 2.6, 0.7, 2.2, side < 0 ? "#c8553d" : "#d9a42a", room).position.set(side * catAt, 0.4, 0);
  }

  private buildBoard(): void {
    const board = new TransformNode("board", this.scene);
    this.box("plate", columns + 0.5, rows + 0.4, 0.35, "#3d5fb0", board).position.set(0, 0.35 + rows / 2, 0);
    for (let cell = 0; cell < columns * rows; cell++) {
      const hole = this.disc(`hole${cell}`, 0.84);
      hole.material = this.colour("#22346b");
      hole.parent = board;
      const spot = cellSpot(cell);
      hole.position.set(spot.x, spot.y, -0.19);
      // Thin, facing the viewer as the disc it is baked from does.
      hole.scaling.z = 0.2;
    }
    for (const side of [-1, 1]) this.box("foot", 0.6, 0.35, 1.6, "#2d4684", board).position.set(side * (columns / 2), 0.17, 0);
  }

  /** A round flat piece facing the viewer. */
  private disc(name: string, across: number): Mesh {
    const disc = CreateCylinder(name, { diameter: across, height: 0.22, tessellation: 20 }, this.scene);
    disc.rotation.x = Math.PI / 2;
    disc.bakeCurrentTransformIntoVertices();
    this.outline(disc);
    disc.material = this.colour(pieces.r);
    disc.isPickable = false;
    return disc;
  }

  private box(name: string, width: number, height: number, depth: number, colour: string, parent: TransformNode, outlined = true): Mesh {
    const mesh = CreateBox(name, { width, height, depth }, this.scene);
    mesh.material = this.colour(colour);
    mesh.parent = parent;
    mesh.isPickable = false;
    if (outlined) this.outline(mesh);
    return mesh;
  }

  private outline(mesh: Mesh): void {
    mesh.renderOutline = true;
    mesh.outlineWidth = 0.025;
    mesh.outlineColor = Color3.FromHexString(ink);
  }

  private colour(hex: string): StandardMaterial {
    let material = this.materials.get(hex);
    if (!material) {
      material = new StandardMaterial(`table-${hex}`, this.scene);
      material.disableLighting = true;
      material.emissiveColor = Color3.FromHexString(hex);
      this.materials.set(hex, material);
    }
    return material;
  }
}

function catClip(won: boolean, lost: boolean): CatAnimation {
  if (won) return "wave";
  return lost ? "sleep" : "sit";
}

/** The table on a canvas of its own: an engine and scene that draw it when asked, until disposed. */
export interface TableView {
  draw(session: PawFourSession): void;
  dispose(): void;
}

export async function pawFourView(
  canvas: HTMLCanvasElement, outfitOf: (id: string) => Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>,
): Promise<TableView> {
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
    const table = new PawFourScene(scene, await loadModel(scene), outfitOf);
    return {
      draw: (session) => {
        table.update(session);
        scene.render();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
