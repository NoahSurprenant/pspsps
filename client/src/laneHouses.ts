// Draws the houses of Cat Homes Lane out in the open world, apart from the rooms: each plot (lanePlot.ts) a mesh of its own, built
// again alone when it changes, so a neighbour who comes home, goes or paints redraws one house and moves nobody. Its lit panes are
// a second mesh, kept out of the evening's grade. The houses nearest the player's cat are built first, one a frame.
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { ungraded } from "./daylightScene";
import { drawFreePlot, drawPlot, gardenCount, type PlotDrawing } from "./lanePlot";
import { answersWithin } from "./doorwayScene";
import { swingTowards } from "./hatches";
import { openDoor } from "./houseBuilder";
import { mailboxAt, withPlots } from "./lanePlots";
import type { GlowSpot, LightPool } from "./lampGlow";
import { buildParts, mergeParts, meshOf, packed } from "./props";
import type { HouseLook, PlotSpotView, PlotView } from "./types";
import { withoutUnseen } from "./unseenFaces";

type Spot = { x: number; z: number };

/** What a tap on a plot is on: the house (its door) or its mailbox. An empty plot takes none. */
export type PlotTap = "house" | "mailbox";

/** What the drawing needs of the room. */
export interface LaneRoom {
  /** Winter outdoors: snow on the roofs. */
  snowy: boolean;
  /** Reduced motion: a front door is open or shut, and never seen to swing. */
  still: boolean;
  /** Writes <name> over <anchor>, as a cat's name is; what it returns takes it away. */
  nameAbove(id: string, name: string, anchor: AbstractMesh): { show(shown: boolean): void; dispose(): void };
  /** The houses' lights changed: where they glow at night. */
  glow(spots: GlowSpot[], pools: LightPool[]): void;
}

/** A name shows over the mailboxes this near the player's cat, in metres, and over so many at most: on a phone, and on any wider screen. */
export const namesWithin = 12;
export const mostNames = { phone: 4, wide: 6 } as const;

/** The plots whose names show for a cat at <cat>: the nearest <most> within reach. */
export function namedPlots(plots: readonly (Spot & { id: string })[], cat: Spot | undefined, most: number): Set<string> {
  if (!cat) return new Set();
  return new Set(plots
    .map(({ id, x, z }) => ({ id, away: Math.hypot(x + mailboxAt.x - cat.x, z + mailboxAt.z - cat.z) }))
    .filter(({ away }) => away <= namesWithin)
    .sort((a, b) => a.away - b.away)
    .slice(0, most)
    .map(({ id }) => id));
}

interface Shapes { body: VertexData | undefined; lit: VertexData | undefined; drawing: PlotDrawing }

/** The shapes of the looks drawn lately: a house whose lights go on and off, or a lane come back to, is not built anew. */
const shapes = new Map<string, Shapes>();
const mostShapes = 60;

/** <turn>: which plot of the lane it is, for what grows on it while it is nobody's. */
function shapesOf(plot: PlotView | undefined, snow: boolean, turn: number): Shapes {
  const key = plot?.look ? `${snow}/${plot.lit}/${JSON.stringify(plot.look)}` : `${snow}/free/${turn % gardenCount}`;
  const known = shapes.get(key);
  if (known) return known;
  const drawing = plot?.look ? drawPlot(plot.look, plot.lit) : drawFreePlot(turn);
  const made: Shapes = {
    drawing,
    body: packed(withoutUnseen(mergeParts(drawing.parts, undefined, snow, false))),
    lit: packed(withoutUnseen(mergeParts(drawing.lit))),
  };
  if (shapes.size >= mostShapes) shapes.clear();
  shapes.set(key, made);
  return made;
}

interface Drawn {
  spot: PlotSpotView;
  plot: PlotView | undefined;
  /** What is drawn differs from the plot: built again at its turn. */
  stale: boolean;
  meshes: Mesh[];
  taps: Map<AbstractMesh, PlotTap>;
  name: { show(shown: boolean): void; dispose(): void } | undefined;
  drawing: PlotDrawing | undefined;
}

/** A front door standing open for the player: how far (0 to 1), and what is drawn of it over the house's own. */
interface OpenDoor { drawn: Drawn; openness: number; leaf: Mesh | undefined; meshes: Mesh[] }

/** How far a front door swings, in radians. */
const swing = 1.25;

export class LaneHouses {
  private readonly open: OpenDoor[] = [];
  private lane: readonly PlotView[];
  private readonly drawn: Drawn[];
  /** A look the player tries on their own house, before they keep it: theirs alone to see. */
  private tried: { ownerId: string; look: HouseLook } | undefined;
  private named = "";

  /** <spots>: the plots, in world metres; <most>: how many names show at once. */
  constructor(private readonly scene: Scene, private readonly room: LaneRoom, spots: readonly PlotSpotView[], lane: readonly PlotView[], private readonly most: number) {
    this.lane = lane;
    this.drawn = spots.map((spot) => ({ spot, plot: this.plotOn(spot.id), stale: true, meshes: [], taps: new Map(), name: undefined, drawing: undefined }));
  }

  /** What a tap on <mesh> is on, if it is a plot's. */
  tapped(mesh: AbstractMesh | null | undefined): { plot: PlotView; on: PlotTap } | undefined {
    for (const { taps, plot } of this.drawn) {
      const on = mesh ? taps.get(mesh) : undefined;
      if (on && plot) return { on, plot };
    }
    return undefined;
  }

  /** Plots changed: those that show otherwise are built again, one a frame. */
  update(changes: readonly PlotView[]): void {
    this.lane = withPlots(this.lane, changes);
    this.refresh();
  }

  /** Shows the house of <ownerId> in <look> on this screen alone; as it is again without one. */
  tryOn(ownerId: string, look: HouseLook | undefined): void {
    this.tried = look && { ownerId, look };
    this.refresh();
  }

  /** The lane as drawn: which plots still wait for their turn, for whoever waits to look at it (the tests). */
  get waiting(): number {
    return this.drawn.filter(({ stale }) => stale).length;
  }

  /** Before each frame: builds the nearest house that waits, and shows the names near the cat. */
  step(cat: Spot | undefined): void {
    const next = this.drawn.filter(({ stale }) => stale)
      .sort((a, b) => this.away(a.spot, cat) - this.away(b.spot, cat))[0];
    if (next) this.draw(next);
    const near = namedPlots(this.drawn.filter(({ plot }) => plot?.ownerName).map(({ spot }) => spot), cat, this.most);
    const key = [...near].join();
    if (key === this.named && !next) return;
    this.named = key;
    for (const { spot, name } of this.drawn) name?.show(near.has(spot.id));
  }

  /** Opens the front door of a house that is <pointed> at or that the cat has come up to, and shuts it again after. */
  answer(seconds: number, cat: Spot | undefined, pointed: (plot: string) => boolean): void {
    for (const drawn of this.drawn) {
      const wanted = nearDoor(drawn, cat) || (doorOf(drawn) !== undefined && pointed(drawn.spot.id));
      let door = this.open.find((each) => each.drawn === drawn);
      if (wanted && !door) {
        door = { drawn, openness: 0, ...this.openOver(drawn) };
        this.open.push(door);
      }
      if (door) this.swing(door, wanted, seconds);
    }
  }

  /** Swings <door> open or shut as the rooms' doors do, and takes it away once it is shut. */
  private swing(door: OpenDoor, open: boolean, seconds: number): void {
    door.openness = swingTowards(door.openness, open, this.room.still ? Infinity : seconds);
    if (door.leaf) door.leaf.rotation.y = door.openness * swing;
    if (door.openness === 0) this.takeAway(door);
  }

  private takeAway(door: OpenDoor): void {
    door.meshes.forEach((mesh) => mesh.dispose(false, true));
    this.open.splice(this.open.indexOf(door), 1);
  }

  private openOver({ spot, drawing, plot }: Drawn): Pick<OpenDoor, "leaf" | "meshes"> {
    if (!drawing?.entry) return { leaf: undefined, meshes: [] };
    const { through, leaf, hinge } = openDoor(drawing.entry, plot?.lit === true);
    const name = `house-${spot.id}-door`;
    const [room, slab] = [buildParts(this.scene, `${name}-through`, through, { moves: true }), buildParts(this.scene, `${name}-leaf`, leaf, { moves: true })];
    room?.position.set(spot.x, 0, spot.z);
    slab?.position.set(spot.x + hinge.x, 0, spot.z + hinge.z);
    if (room && plot?.lit) ungraded(room.material as StandardMaterial);
    const meshes = [room, slab].filter((mesh) => mesh !== undefined);
    for (const mesh of meshes) mesh.isPickable = false;
    return { leaf: slab, meshes };
  }

  private away(spot: Spot, cat: Spot | undefined): number {
    return cat ? Math.hypot(spot.x - cat.x, spot.z - cat.z) : 0;
  }

  private plotOn(id: string): PlotView | undefined {
    const plot = this.lane.find((each) => each.plot === id);
    return plot?.look && plot.ownerId === this.tried?.ownerId ? { ...plot, look: this.tried.look } : plot;
  }

  private refresh(): void {
    for (const drawn of this.drawn) {
      const plot = this.plotOn(drawn.spot.id);
      if (!shownAlike(drawn.plot, plot)) drawn.stale = true;
      drawn.plot = plot;
    }
  }

  private draw(drawn: Drawn): void {
    const { spot, plot } = drawn;
    drawn.stale = false;
    // Its door as the house was: it opens anew as the house is.
    this.open.filter((door) => door.drawn === drawn).forEach((door) => this.takeAway(door));
    drawn.meshes.forEach((mesh) => mesh.dispose(false, true));
    drawn.name?.dispose();
    const { body, lit, drawing } = shapesOf(plot, this.room.snowy, this.drawn.indexOf(drawn));
    const name = `house-${spot.id}`;
    drawn.drawing = drawing;
    const [house, panes] = [meshOf(this.scene, name, body, true), meshOf(this.scene, `${name}-lit`, lit, true)];
    if (panes) ungraded(panes.material as StandardMaterial);
    const taps = this.tapsOf(name, plot);
    drawn.taps = new Map(taps.map(({ mesh, on }) => [mesh, on]));
    drawn.meshes = [house, panes, ...taps.map(({ mesh }) => mesh)].filter((mesh) => mesh !== undefined);
    drawn.name = plot?.ownerName ? this.nameOn(name, plot.ownerName, drawn) : undefined;
    drawn.name?.show(false);
    this.named = "";
    for (const mesh of [house, panes]) if (mesh) mesh.isPickable = false;
    for (const mesh of drawn.meshes) {
      mesh.position.x += spot.x;
      mesh.position.z += spot.z;
      mesh.freezeWorldMatrix();
    }
    this.light();
  }

  /** The unseen boxes that take the taps: the house as far as its eaves, and its mailbox; none on an empty plot. */
  private tapsOf(name: string, plot: PlotView | undefined): { mesh: Mesh; on: PlotTap }[] {
    const pane = (on: PlotTap, size: { width: number; height: number; depth: number }, x: number, z: number): { mesh: Mesh; on: PlotTap } => {
      const mesh = CreateBox(`${name}-${on}`, size, this.scene);
      mesh.position.set(x, size.height / 2, z);
      mesh.visibility = 0;
      return { mesh, on };
    };
    if (!plot?.look) return [];
    return [pane("house", { width: 4, height: 4.2, depth: 2.6 }, 0, -0.45), pane("mailbox", { width: 0.9, height: 1.7, depth: 0.9 }, mailboxAt.x, mailboxAt.z)];
  }

  private nameOn(id: string, ownerName: string, drawn: Drawn): Drawn["name"] {
    const anchor = CreateBox(`${id}-name`, { size: 0.01 }, this.scene);
    anchor.position.set(mailboxAt.x, 1.6, mailboxAt.z);
    anchor.isVisible = false;
    anchor.isPickable = false;
    drawn.meshes.push(anchor);
    return this.room.nameAbove(id, ownerName, anchor);
  }

  private light(): void {
    const at = <T extends { x: number; z: number }>(each: T, spot: Spot): T => ({ ...each, x: each.x + spot.x, z: each.z + spot.z });
    this.room.glow(
      this.drawn.flatMap(({ spot, drawing }) => drawing?.glow.map((glow) => at(glow, spot)) ?? []),
      this.drawn.flatMap(({ spot, drawing }) => drawing?.pools.map((pool) => at(pool, spot)) ?? []),
    );
  }
}

/** The front door of the house drawn on a plot; none on an empty plot, or while the house waits to be built again. */
function doorOf({ plot, stale, drawing }: Drawn): PlotDrawing["entry"] {
  return plot?.look && !stale ? drawing?.entry : undefined;
}

function nearDoor(drawn: Drawn, cat: Spot | undefined): boolean {
  const entry = doorOf(drawn);
  return entry !== undefined && cat !== undefined && Math.hypot(drawn.spot.x + entry.x - cat.x, drawn.spot.z + entry.z - 0.6 - cat.z) < answersWithin;
}

function shownAlike(a: PlotView | undefined, b: PlotView | undefined): boolean {
  return a?.ownerId === b?.ownerId && a?.ownerName === b?.ownerName && a?.lit === b?.lit && JSON.stringify(a?.look) === JSON.stringify(b?.look);
}
