// Babylon by module, not from its index, so the page loads only what it uses.
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { ICanvas } from "@babylonjs/core/Engines/ICanvas";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Node as BabylonNode } from "@babylonjs/core/node";
import type { PickingInfo } from "@babylonjs/core/Collisions/pickingInfo";
import { Scene } from "@babylonjs/core/scene";
// For its side effects: picking what a pointer touches.
import "@babylonjs/core/Culling/ray";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import type { Control } from "@babylonjs/gui/2D/controls/control";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { cameraFocus, cameraPitch, cameraRadius, fieldOfView, frontEdgeLift, insetShare, openView, roomPitch, startingZoom, wallHeight, zoomRadius } from "./view";
import { wildlife } from "./wildlife";
import { pondLife } from "./pondLife";
import { cycling, isCycling, liveParts, type Cycling } from "./liveParts";
import { sceneryTarget } from "./walking";
import { CameraTurn, followWeight, hiddenSides, turnedStep } from "./cameraTurn";
import { showView } from "./drawnFaces";
import { isPhone } from "./phone";
import { SeeThrough, standsTall } from "./seeThrough";
import { animationFor, Cat, facing, loadCatModel, MeowClip, type CatAnimation, type Outfit, type Wearing } from "./cat";
import { outfitOf as outfitFrom } from "./outfit";
import { cave, doorBox, doorTitle, halfWidthOf, hasDoorway, inBuilding, openLandscape, outwardOf, sameDoor, sealedTo } from "./doors";
import { indoorDoorway, isDoorFront, isSecretWay, leavesOf, opening as doorOpen, phaseOf, throughAndBefore, type Outdoors } from "./doorways";
import { Doorways, type Glow } from "./doorwayScene";
import { onAnotherRoom, sceneryFor } from "./scenery";
import { chunkAt, clampToWorld, onWorldFloor, place, worldBounds, worldHeight, type PlacedChunk, type RaisedPath } from "./overworld";
import { frogTagOf } from "./frog";
import type { Footprint } from "./frogMoves";
import { isFrogRug, tintedRug } from "./frogRug";
import { isFrogTrick } from "./frogTrickList";
import type { FurnitureUse } from "./frogFurniture";
import { frogObstacles, PetFrogs } from "./petFrogs";
import { fireDais, senseiDais } from "./fireSensei";
import { seatOn, senseiOutfit, type DaisDesign } from "./sensei";
import { waterDais, waterSenseiDais } from "./waterSensei";
import { isSummit } from "./summit";
import { summitLift, summitMesh } from "./summitPaint";
import { slabShape, stepEdges } from "./steps";
import { rampMesh, rampParts, slabs } from "./terraces";
import { lazily } from "./lazy";
import { appLog } from "./telemetry";
import { lookOf } from "./looks";
import {
  floorPixelsPerMetre, paintTurf, powerOfTwo, seeded, streetTile, textureSize, wallPixelsPerMetre, type Brush, type Floorplan,
} from "./paint";
import { activityName, MushroomPicks, patchSpot, RoomActivities, usedFrom } from "./roomActivities";
import { Viewport } from "@babylonjs/core/Maths/math.viewport";
import { dancePace, mixLights } from "./djMix";
import { trackParts } from "./djTracks";
import { mixedCount } from "./clubMusic";
import { hitboxes, Outlines, roomShapes } from "./debugShapes";
import { besideSpots, wayToUse } from "./approach";
import { catalogueStandKind } from "./catalogue";
import { Portraits } from "./portrait";
import { besideProp, buildParts, designOf, ink, mergeParts, meshOf, packed, propAt, propParts, type Part, type PropDesign } from "./props";
import { groundPatchHeight } from "./groundHeight";
import { chairKind, isChairlift, liftDoorOf, ridePose, rideSeconds, seatHeight, swayOf } from "./chairlift";
import { hatchOpening, hatchParts, hatchSwing, partsFrom, swingTowards, watchHover } from "./hatches";
import { bubbleOffsetY, CatLook, wrapBubble } from "./look";
import { backWall } from "./backWall";
import { boardsOf, followBall, onFloor, slide, type Ball, type Boards } from "./iceWalk";
import { scoreShown } from "./pitch";
import catModelUrl from "./models/cat.glb?url";
import type { BallView, CatView, ChunkView, DoorView, Emote, ForageView, FrogTrick, GardenView, HouseLook, OutfitView, PetView, PlotView, PropView, Pose, RoomSnapshot, TerraceView, ThrowView, ClubMusicView } from "./types";
import { withoutUnseen } from "./unseenFaces";
import { walks } from "./floor";
import { floorMesh, type FloorPoint } from "./floorShape";
import { modelData } from "./meshes";
import { frameClock, frameLimiter } from "./frameLimit";
import { RecentRooms, shortKey } from "./recentRooms";
import { daylight, noon } from "./daylight";
import { OutdoorLight } from "./daylightScene";
import { glowSpots, hasLitScenery, sceneryGlow, sceneryPools } from "./lampGlow";
import { gardenHit, gardenKinds } from "./garden";
import { GardenShow, type GardenProp } from "./gardenScene";
import { LaneHouses, mostNames, type PlotTap } from "./laneHouses";
import { flightSeconds, soapyAt, targetKinds, throwReach } from "./throwing";
import { aboveSnow, clearSkies, intensityAt, projectileKindFor, snowCover, snowy, type SnowBrush, type WeatherView } from "./weather";
import { WeatherShow, type WeatherSounds } from "./weatherScene";
import { rockingParts, sudsyStep, ThrowShow, type ShownTarget } from "./throwScene";

/** A place on the floor, in metres. */
type Spot = { x: number; z: number };

const movingKinds = new Set(["pitch-ball", "puck"]); // drawn apart from the decor, moved by the server
/** Whether a prop is drawn apart from the still decor: moved by the server (the pitch's ball), or a target that wobbles when hit. */
const drawnApart = (kind: string): boolean => movingKinds.has(kind) || targetKinds.has(kind) || gardenKinds.has(kind);
const walkSpeed = 4; // metres per second
const backdropReach = 0.3; // metres inside a floor's edge the backdrop's wall things stand
const turfTile = 8; // metres of slope one painted tile of turf covers
const turfPixelsPerMetre = 40;
const chairHangsFrom = 6; // metres above its foot, at the station's wheel
const climbSpeed = 8; // how fast a cat settles to the height of the ground it is on, per second
const sky = Color4.FromHexString("#bfe3f2ff");
// Where the name and bubbles hang: just over the tips of the ears.
const anchorHeight = 1.4;
/** How near a tap must land to the middle of a cat on screen, in CSS pixels, to count as on it: about a fingertip. */
export const catReach = 28;
/** The ring round the furniture selected while decorating: the buttons' orange. */
const selectionColour = "#f0a04b";
/** How close (in metres) a cat drawn walking somewhere counts as there. */
const there = 0.05;
/** How long (in seconds) a cat stands still short of where it is waited for before it is taken as stopped there. */
const stopped = 5;

// The cat model's bytes: fetched once, on the way into the first room; every room reads them into its own scene. A
// fetch that failed is tried again by the next room.
const catModel = lazily(async () => {
  const response = await fetch(catModelUrl);
  if (!response.ok) {
    throw new Error(`The cat model didn't load: ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
});

/** The cat model, read into <scene>. */
export async function catModelFor(scene: Scene): Promise<AssetContainer> {
  return loadCatModel(scene, await catModel());
}

interface CatOnScreen {
  // Where the cat stands and which way it faces; the model, once loaded, hangs off it.
  root: TransformNode;
  anchor: AbstractMesh;
  target: Vector3;
  look: CatLook;
  bubble?: { box: Rectangle; text: string };
  model?: Cat;
  // What it wears: put on the model once it's drawn, and whenever it changes.
  outfit: Outfit;
  meow: MeowClip;
  // Someone waiting for the cat to be drawn standing at a spot (a walk to a door), told true when it is, false if it
  // is sent elsewhere first, or stands still short of it for a while (the server stopped it before they waited).
  arrival?: { x: number; z: number; still: number; done: (arrived: boolean) => void };
  // How fast it is sliding, on ice (metres a second).
  slide?: Spot;
}

/** The daises a Sensei sits on, by kind: their designs' cushions, and what his meshes are named (the fire dojo's Sensei, the water dojo's). */
const senseiDaises: ReadonlyMap<string, { design: DaisDesign; name: string }> = new Map([
  [senseiDais, { design: fireDais, name: "fire-sensei" }],
  [waterSenseiDais, { design: waterDais, name: "water-sensei" }],
]);

/** Draws one room at a time and walks the cats in it. Knows nothing about the network. */
export class RoomScene {
  private scene: Scene;
  private gui: AdvancedDynamicTexture | undefined;
  private frameSeconds = 0;
  private readonly cats = new Map<string, CatOnScreen>();
  // The cat model, read into the scene showing.
  private model: Promise<AssetContainer | undefined> = Promise.resolve(undefined);
  private floorClicked: (x: number, z: number, straight: boolean) => void = () => {};
  private pondClicked: (stand?: Spot) => void = () => {};
  private doorClicked: (door: DoorView) => void = () => {};
  // The door the player's cat is on its way through.
  private sentTo: DoorView | undefined;
  private catClicked: (playerId: string) => void = () => {};
  private standClicked: (stand: PropView) => void = () => {};
  private petClicked: (petId: string) => void = () => {};
  // The pet frogs here: walked beside their cats, and in a home its own.
  private frogs: PetFrogs | undefined;
  // The ground before the doors, which frogs keep off as they do props.
  private frogDoors: Footprint[] = [];
  private editTapped: (x: number, z: number) => void = () => {};

  // The room showing's back wall and props (one mesh, rebuilt when a home's furniture changes), and the ring round the
  // piece of furniture selected while decorating.
  private decorRooms: { walls: Part[]; props: readonly PropView[] }[] = [];
  // The chunks showing in world metres: a room alone is one at the middle.
  private chunks: PlacedChunk[] | undefined;
  private groundPatches = 0;
  private readonly doorLabels: { label: TextBlock; anchor: AbstractMesh; length: number }[] = [];
  // The doors drawn as hatches (hatches.ts): the hinge each lid swings on, how open it is, and its name.
  // The open doorways and the light out of them (doorwayScene.ts), and the pointer's door.
  private doorways: Doorways | undefined;
  private readonly hatches: { door: DoorView; hinge: TransformNode | undefined; openness: number; label: TextBlock; sealed: boolean; root: TransformNode }[] = [];
  // The player's own ride on the chairlift, while one runs; it outlasts a room drawn again (late looks, a season's turn).
  private rideState: { playerId: string; from: Spot; to: Spot; elapsed: number; seconds: number; chair?: TransformNode } | undefined;
  private swaySeconds = 0;
  // Whether the player is a ninja, and the doors drawn sealed to them (DoorView.requires): what shows they are sealed, and
  // the name to give each when they open to the player.
  private ninja = false;
  /** Whether the player holds the snow gem: the way into Tusk's cave is sealed to everyone else. */
  private snowGem = false;
  private readonly sealedDoors: { door: DoorView; rope: AbstractMesh[]; label: TextBlock }[] = [];
  private readonly hatchMeshes = new Map<AbstractMesh, string>();
  // Stops the last room's watch of the pointer over its hatches.
  private stopHover: (() => void) | undefined;
  private roomEntered: ((chunk: ChunkView) => void) | undefined;
  // The still props and the back wall of each room drawn, a mesh for each: the graphics card skips those off screen.
  private decor: Mesh[] = [];
  // The props' parts that step through colours (a fountain's water), drawn apart from the decor, and how long the room
  // has shown: a redraw goes on from the colour showing.
  private decorLights: Cycling | undefined;
  private decorSeconds = 0;
  private activities = new RoomActivities();
  // The mushroom patches the player picked (kept from room to room), and the timer that draws them again as they grow.
  private readonly mushrooms = new MushroomPicks();
  private regrowth: ReturnType<typeof setTimeout> | undefined;
  // The track the room's DJ booth plays, and each room's dance-floor lights, built again in its colours when it changes.
  private track: string | null = null;
  private floorLights: { parts: Part[]; lights: Cycling | undefined }[] = [];
  /** The Pet Shop's rug (frogRug.ts), drawn in the shade of the player's walked frog (<ownFrog>, its colour). */
  private rugs: { parts: Part[]; mesh: Mesh | undefined }[] = [];
  private ownFrog: string | undefined;
  // The rows cats mixed that the room's DJ booth plays (0: its track), which light the floor, and how fast.
  private mixing = 0;
  private lightSpeed = 1;
  private activityClicked: (prop: PropView) => void = () => {};
  private props: PropView[] = [];
  private outlines: Outlines | undefined;
  private selection: Mesh | undefined;
  private ringedProp: PropView | undefined;
  // The pitch's ball (or puck): drawn apart from the still decor, moved as the server says; and the room whose floor is ice.
  private ballMesh: Mesh | undefined;
  private ballKind = "";
  /** The boards of the pitch it is on. */
  private boards: Boards | undefined;
  private ball: { told: Ball; at: number; drawn: Spot } | undefined;
  /** The pitch's ball as last told, for the goals its scoreboard writes. */
  private score: BallView | undefined;
  private ice: { x: number; z: number; width: number; depth: number } | undefined;
  // The throws flying and splashed in the room showing, and its targets, each drawn apart to wobble when hit.
  private throws: ThrowShow | undefined;
  private throwTargets: ShownTarget[] = [];
  // The community gardens of the rooms drawn (gardenScene.ts): drawn apart, as they grow.
  private gardens: GardenShow | undefined;
  // The houses on Cat Homes Lane (laneHouses.ts): drawn apart, as their owners come, go and paint; none where there is no lane.
  private houses: LaneHouses | undefined;
  private plotClicked: (plot: PlotView, on: PlotTap) => void = () => {};
  // The garden props of the rooms drawn, each with the room it is in.
  private gardenProps: GardenProp[] = [];
  // Aiming a throw: the next tap throws at where it lands, rather than walking (aimThrows).
  private aimed: ((x: number, z: number) => void) | undefined;
  // While aiming, the ring of how far the cat throws, round where the room has it standing (aimThrows).
  private reach: { from: Spot; ring: Mesh | undefined } | undefined;
  /**
   * Decorating a home: a tap goes to the furniture or the floor under it (onEditTapped), never to a cat, a door or the
   * pond, and walks no one.
   */
  editing = false;
  // What a tap does, given everything along its ray (multiPick): set for the room showing.
  private tap: (
    picks: readonly PickingInfo[], outside?: () => Spot | undefined, straight?: boolean, near?: string,
  ) => void = () => {};
  private pickScreen: (x: number, y: number, straight?: boolean, finger?: boolean) => void = () => {};
  private changeZoom: (factor: number) => void = () => {};
  // The share of a portrait screen a sheet docked at the bottom covers (the DJ mixer): the room is framed above it.
  private inset = 0;
  private refit: () => void = () => {};
  private zoom: number | undefined;
  // The angle the player has turned the camera to: kept from room to room.
  private readonly turn = new CameraTurn();
  // The usual tilt for the screen's shape, which a drag tips from.
  private usualPitch = cameraPitch;
  // What stands before the cat on a turned view, in the room showing.
  private seeThrough = new SeeThrough();
  // How much nearer than that it is for now (closeUp).
  private nearer = 1;
  /**
   * The player's own cat: a tap on it opens the player's own card, but only when nothing else a tap goes to is along its
   * ray (another cat, a door, the pond): a tap on a door just behind it still goes through the door.
   */
  playerId: string | undefined;

  /** The room editor's preview: the room being shown is edged in pink and named, so it can be found among its neighbours. */
  markArrival = false;

  /**
   * The hour (fractional, 0 to 24) the outdoors is lit for (daylight.ts), read each frame: noon, as painted, unless the
   * page says otherwise (main.ts: the player's own clock). A room indoors is never lit by it, nor is a world where it is
   * always day (litHour).
   */
  hourNow: () => number = () => noon;
  // The outdoor light of the room showing; none indoors.
  private outdoorLight: OutdoorLight | undefined;

  /**
   * The weather this page shows, from the world's (weather.ts, weatherFor): the server's, or what the page asks for. Set
   * by main.ts; the room's own weather as it came, unless told otherwise.
   */
  weatherFrom: (live: WeatherView | null | undefined) => WeatherView = (live) => live ?? clearSkies;
  /** The music as this player hears it (a muted cat's isn't played to them). */
  musicFrom: (music: ClubMusicView) => ClubMusicView = (music) => music;
  /** What plays thunder (weatherSound.ts); none under automation. */
  weatherSounds: WeatherSounds | undefined;
  // The weather over the room showing, and what falls in it outdoors (none indoors).
  private weather: WeatherView = clearSkies;
  private weatherShow: WeatherShow | undefined;
  // The world whose weather was last shown.
  private weatherWorld: string | undefined;
  // The room showing when it is drawn alone; none out in the open world.
  private aloneIn: string | undefined;
  /** The room showing is outdoors: its doors lead into lit rooms, and none shows the outdoors through it. */
  private outdoorsHere = false;
  // The cats that were covered in bubbles as this room was drawn again (a turn of the season, a rejoin) and still stand where they did.
  private stillCovered = new Set<string>();
  // Winter outdoors: snow on the ground, the paths and the tops of everything in the room showing.
  private snowy = false;

  /** Pictures of cats for their cards, taken off screen with this engine and the cat model. */
  readonly portraits: Portraits;

  /** Called as a frame is about to be drawn, before anything reads the canvas's size: the picture takes the size it should have (picture.ts). */
  beforeFrame: () => void = () => undefined;
  /** Called as a room is put in place of the one showing. */
  onShown: () => void = () => undefined;

  /** <loadModel> reads the cat model into a room's scene (the tests hand in their own). */
  constructor(
    private readonly engine: AbstractEngine,
    private readonly loadModel: (scene: Scene) => Promise<AssetContainer> = catModelFor,
    private readonly touch = false,
    maxFps: () => number | undefined = () => undefined,
  ) {
    this.scene = new Scene(this.engine);
    this.scene.clearColor = sky;
    this.portraits = new Portraits(this.engine, this.loadModel);
    // One loop for the page; it draws whichever room is showing.
    const due = frameLimiter(maxFps);
    const clock = frameClock();
    this.engine.runRenderLoop(() => {
      const now = performance.now();
      if (due(now)) {
        this.frameSeconds = clock(now);
        this.renderFrame();
      }
    });
  }

  /**
   * Settles once the room showing is drawn with everything in it ready (its materials compiled), or after <limit> ms
   * without such a frame: a hidden tab draws none.
   */
  drawn(limit = 1000): Promise<void> {
    const scene = this.scene;
    return new Promise((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        scene.onAfterRenderObservable.remove(observer);
        resolve();
      };
      const timer = setTimeout(done, limit);
      const observer = scene.onAfterRenderObservable.add(() => {
        if (scene.isReady()) {
          done();
        }
      });
    });
  }

  /** Draws one frame of whatever is showing. Until a room shows there is no camera: the canvas keeps its sky. */
  renderFrame(): void {
    if (this.scene.activeCamera) {
      this.beforeFrame();
      this.drawHitboxes();
      this.scene.render();
    }
  }

  /** Debug mode's outlines over the room, as it stands this frame; taken away when it is turned off. */
  private drawHitboxes(): void {
    if (!hitboxes.on && !this.outlines) return;
    // Each room shown has a scene of its own, and so outlines of its own.
    if (this.outlines?.scene !== this.scene) this.outlines = new Outlines(this.scene);
    const chunks = hitboxes.on ? this.chunks : undefined;
    const cats = [...this.cats.keys()].map((id) => this.positionOf(id)).filter((spot) => spot !== undefined);
    this.outlines.draw(chunks ? roomShapes(chunks, this.props, chunks.flatMap((chunk) => chunk.doors), cats) : []);
  }

  tapScreen(x: number, y: number): void {
    // A finger, not a mouse: a near miss of a cat counts.
    this.pickScreen(x, y, false, true);
  }

  /**
   * A sheet docked at the bottom covers <share> of the screen (0: none): on a portrait screen the room is framed in the
   * part above it, so the cat isn't hidden under the sheet with empty sky over the room. A landscape screen keeps the
   * whole of it (the sheet sits at the side there, or leaves the room room enough).
   */
  insetBottom(share: number): void {
    const next = Math.max(0, Math.min(share, 0.5));
    if (next === this.inset) return;
    this.inset = next;
    this.refit();
    for (const control of this.gui?.getDescendants(true) ?? []) this.inkLines(control);
  }

  /** How much of the canvas's height the docked panel takes from the room: none on a wide screen, where it lies over it. */
  private shareCovered(): number {
    return insetShare(this.engine.getRenderWidth(), this.engine.getRenderHeight(), this.inset);
  }

  /** Brings the camera <times> nearer than the player has it, for as long as something is looked at closely; 1: as they have it. */
  closeUp(times: number): void {
    this.nearer = times;
    this.refit();
  }

  zoomBy(factor: number): void {
    if (factor !== 1) {
      this.changeZoom(factor);
    }
  }

  /** The middle button dragged <dx> right and <dy> down: the camera goes round the cat, and up or down. */
  turnBy(dx: number, dy: number): void {
    this.turn.drag(dx, dy, this.usualPitch);
  }

  /** Back to the usual view. */
  resetTurn(): void {
    this.turn.reset();
  }

  /** How far the camera shows turned round and tipped from the usual view, in radians. */
  get turned(): { yaw: number; tilt: number } {
    return { yaw: this.turn.yaw, tilt: this.turn.tilt };
  }

  /** A step by key (<dx> right, <dz> up the screen) as a step across the floor, on the view as it is turned. */
  stepDirection(dx: number, dz: number): [number, number] {
    return turnedStep(dx, dz, this.turn.yaw);
  }

  /** A tap on the floor; <straight> when it asks for a straight walk, round nothing (the right mouse button). */
  onFloorClicked(handler: (x: number, z: number, straight: boolean) => void): void {
    this.floorClicked = handler;
  }

  /** Told when the player's cat walks into another room of the open world. */
  onRoomEntered(handler: (chunk: ChunkView) => void): void {
    this.roomEntered = handler;
  }

  onPondClicked(handler: (stand?: Spot) => void): void {
    this.pondClicked = handler;
  }

  onDoorClicked(handler: (door: DoorView) => void): void {
    this.doorClicked = handler;
  }

  /** A tap or click on a cat (the player's own included): its player's ID. */
  onCatClicked(handler: (playerId: string) => void): void {
    this.catClicked = handler;
  }

  /** A tap or click on the shop's catalogue stand (or the floor it stands on). */
  /** A tap on one of the player's own frogs: its sheet. */
  onPetClicked(handler: (petId: string) => void): void {
    this.petClicked = handler;
  }

  /** This room is <ownerId>'s home, and these frogs live in it (not the one out on a walk). */
  setHomePets(ownerId: string, pets: readonly PetView[]): void {
    const chunk = this.chunks?.[0];
    if (chunk) this.frogs?.atHome(ownerId, pets, chunk);
  }

  /** The frog <petId> played with its toy <toyId>; cared for (<toyId> none), it leaps for joy; every need met (<celebrating>), hearts over it. */
  petCaredFor(petId: string, toyId?: string, celebrating = false): void {
    if (celebrating) this.frogs?.celebrated(petId);
    else if (toyId) this.frogs?.played(petId, toyId);
    else this.frogs?.cheered(petId);
  }

  /** The frog <petId> at home goes to the nearest piece of its furniture for <use>, if the home has one, and uses it. */
  petGoesToFurniture(petId: string, use: FurnitureUse): void {
    this.frogs?.useFurniture(petId, use);
  }

  /** The frog <petId> dug, and found <find>. */
  petDug(petId: string, find: "Coins" | "Food"): void {
    this.frogs?.dug(petId, find);
  }

  /** The frogs drawn, and where each is on the canvas (for the end-to-end tests, which tap them). */
  frogsOnScreen(): { petId: string; walked: boolean; x: number; y: number }[] {
    return (this.frogs?.drawn ?? []).flatMap((frog) => {
      const at = this.frogs?.positionOf(frog.petId);
      const spot = at && this.project(new Vector3(at.x, (this.chunks ? worldHeight(this.chunks, at) : 0) + 0.2, at.z));
      return spot ? [{ ...frog, ...spot }] : [];
    });
  }

  onStandClicked(handler: (stand: PropView) => void): void {
    this.standClicked = handler;
  }

  /** A house on the lane tapped (its door), or a mailbox. */
  onPlotClicked(handler: (plot: PlotView, on: PlotTap) => void): void {
    this.plotClicked = handler;
  }

  onActivityClicked(handler: (prop: PropView) => void): void {
    this.activityClicked = handler;
  }

  /**
   * The prop drawn that is <prop> of the room the cat arrived in, as that room has it: in the open world, where the drawn
   * ones are at their spots in the world, this one.
   */
  drawnProp(prop: PropView, room: RoomSnapshot): PropView {
    const chunk = this.chunks?.find((each) => each.roomId === room.roomId);
    const at = { x: prop.x + (chunk?.x ?? 0), z: prop.z + (chunk?.z ?? 0) };
    return this.props.find((each) => each.kind === prop.kind && Math.hypot(each.x - at.x, each.z - at.z) < 1e-6) ?? prop;
  }

  /**
   * The way the cat drawn at <from> goes to use <prop>, one of the props drawn, the spot it stands on last: <first>, or else
   * beside it, or as near it as it can get and the server lets it use it from; none when it can't.
   */
  approach(prop: PropView, room: RoomSnapshot, from: Spot, first?: Spot): Spot[] | undefined {
    const floor = (this.chunks && chunkAt(this.chunks, prop)) ?? room;
    return wayToUse(room, prop, this.props, first ? [first] : besideSpots(prop, this.props, floor), from, usedFrom(prop));
  }

  /** The room's DJ booth plays <track> now: the dance floor lights up in its colours and pattern. */
  playTrack(track: string): void {
    if (track === this.track) return;
    const lit = this.litTrack();
    this.track = track;
    if (this.litTrack() !== lit) this.relight();
  }

  /** What the room's DJ booth plays, as this player hears it: its track, and the floor lit to it or to the mix. */
  playMusic(music: ClubMusicView): void {
    const heard = this.musicFrom(music);
    const lit = this.litTrack();
    this.track = heard.track;
    this.mixing = mixedCount(heard);
    this.lightSpeed = mixLights(this.mixing)?.speed ?? 1;
    if (this.litTrack() !== lit) this.relight();
  }

  /** The player mixing at the DJ booth has <level> rows playing: their cat dances harder the more there are. */
  mixLevel(level: number): void {
    if (this.playerId) this.cats.get(this.playerId)?.model?.setPace(dancePace(level));
  }

  // The track the floor shows: the mix while one plays, or the room's track.
  private litTrack(): string | null {
    return mixLights(this.mixing)?.track ?? this.track;
  }

  // The player's own cat walks <colour>'s frog now (none: no frog): the Pet Shop's rug takes its shade.
  private walksFrog(playerId: string, colour: string | undefined): void {
    if (playerId !== this.playerId || colour === this.ownFrog) return;
    this.ownFrog = colour;
    for (const rug of this.rugs) this.tintRug(rug);
  }

  private tintRug(rug: { parts: Part[]; mesh: Mesh | undefined }): void {
    rug.mesh?.dispose();
    rug.mesh = buildParts(this.scene, "frog-rug", tintedRug(rug.parts, this.ownFrog), { snow: this.snowy });
    if (rug.mesh) rug.mesh.isPickable = false;
  }

  private relight(): void {
    for (const floor of this.floorLights) {
      floor.lights?.dispose();
      floor.lights = cycling(this.scene, "lights", trackParts(floor.parts, this.litTrack()));
    }
  }

  /** The track the room's DJ booth plays now, if it has one. */
  get playing(): string | null {
    return this.track;
  }

  /** The server's answer to a pick: the patch it names (its room, its spot there) is picked, and grows back in its time. */
  picked(pick: ForageView): void {
    const spot = patchSpot(pick, this.chunks ?? []);
    if (!spot) return;
    this.mushrooms.picked(spot, pick.growsBackIn, Date.now(), pick.growBack);
    this.drawDecor();
    this.growBack();
  }

  /** Every patch the player picked (anywhere) that is growing back, as the server says: drawn so, in place of the rest. */
  showPicks(picks: readonly ForageView[]): void {
    const rooms = this.chunks ?? [];
    this.mushrooms.replace(picks.flatMap((pick) => {
      const spot = patchSpot(pick, rooms);
      return spot ? [{ spot, growsBackIn: pick.growsBackIn, growBack: pick.growBack }] : [];
    }), Date.now());
    this.drawDecor();
    this.growBack();
  }

  // Draws the picked patches again each time one of them changes as it grows back.
  private growBack(): void {
    clearTimeout(this.regrowth);
    const wait = this.mushrooms.nextChange(Date.now());
    if (wait === undefined) return;
    this.regrowth = setTimeout(() => {
      this.drawDecor();
      this.growBack();
    }, wait + 50);
  }

  tend(prop: PropView): string {
    const before = this.activities.stage(prop);
    const message = this.activities.tend(prop, this.props.filter(p => p.kind === "pear-tree").length);
    if (before !== this.activities.stage(prop)) this.drawDecor();
    return message;
  }

  /** A tap while decorating: where on the floor, under the furniture or the floor tapped. */
  onEditTapped(handler: (x: number, z: number) => void): void {
    this.editTapped = handler;
  }

  /** The nearest furniture or floor along the ray (not the wall, which is in the same mesh): the spot on the floor under it. */
  private editTap(hits: PickingInfo[], floors: ReadonlySet<AbstractMesh>, decor: readonly (AbstractMesh | undefined)[]): void {
    const onFurniture = (point: Vector3) => this.props.some((p) => Math.hypot(point.x - p.x, point.z - p.z) <= p.radius);
    const spot = hits.map((pick) => (pick.pickedMesh && floors.has(pick.pickedMesh)) || (pick.pickedMesh && decor.includes(pick.pickedMesh) && pick.pickedPoint && onFurniture(pick.pickedPoint))
      ? pick.pickedPoint
      : null).find((point) => point);
    if (spot) {
      this.editTapped(spot.x, spot.z);
    }
  }

  /** The cats covered in bubbles in the room showing that stand on the same spot in <room>, when it is that room drawn again: none in any other. */
  private coveredStill(room: RoomSnapshot): Set<string> {
    const covered = this.aloneIn === room.roomId ? this.throws?.covered ?? [] : [];
    return new Set(covered.filter((was) => room.cats.some((cat) => cat.playerId === was.playerId && Math.hypot(cat.x - was.x, cat.z - was.z) <= sudsyStep))
      .map((was) => was.playerId));
  }

  /** Replaces whatever room was showing. */
  show(room: RoomSnapshot): void {
    this.stillCovered = this.coveredStill(room);
    for (const cat of this.cats.values()) {
      cat.arrival?.done(false);
    }
    this.cats.clear();
    this.editing = false;
    this.selection = undefined;
    this.sentTo = undefined;
    this.scene.dispose();
    paintings.room(room.roomId);
    shapes.room(room.roomId);
    this.scene = new Scene(this.engine);
    this.seeThrough = new SeeThrough();
    this.groundPatches = 0;
    this.doorLabels.length = 0;
    this.hatches.length = 0;
    this.doorways = new Doorways(this.scene, globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
    this.sealedDoors.length = 0;
    this.hatchMeshes.clear();
    this.stopHover?.();
    this.stopHover = undefined;
    hatchOpening.reset();
    this.track = room.track ?? null;
    this.floorLights = [];
    this.rugs = [];
    const music = room.music ? this.musicFrom(room.music) : undefined;
    if (music) this.track = music.track;
    this.mixing = mixedCount(music);
    this.lightSpeed = mixLights(this.mixing)?.speed ?? 1;
    this.gui = AdvancedDynamicTexture.CreateFullscreenUI("ui", true, this.scene);
    // Its names and bubbles take no focus: left on, it took Tab for itself whenever the canvas had the focus (after a tap
    // on the room), and the keyboard could no longer reach the page's buttons.
    this.gui.disableTabNavigation = true;
    this.keepWordsTheirSize(this.gui);
    const scene = this.scene;
    this.model = this.loadModel(scene)
      .then((model) => {
        // A room left while its model loaded: the scene and its dispose hooks are gone; nothing else would free it.
        if (scene.isDisposed) {
          model.dispose();
          return undefined;
        }
        scene.onDisposeObservable.add(() => model.dispose());
        return model;
      })
      .catch((error: unknown) => {
        // The room still works without its cats drawn: their names and bubbles show. A room already left doesn't
        // matter (reading into a scene that's gone fails).
        if (!scene.isDisposed) {
          appLog.error("The cat model didn't load", error);
        }
        return undefined;
      });

    // The viewing direction stays as the player left it while zooming and following the cat.
    const camera = new ArcRotateCamera("camera", -Math.PI / 2, cameraPitch, 1, Vector3.Zero(), this.scene);
    camera.fov = fieldOfView;
    // The open world: every outdoor room in place, and a camera that follows the cat over all of it. A room alone is the
    // same, as one chunk at the middle.
    const chunks = (room.chunks?.length
      ? room.chunks
      : [{ roomId: room.roomId, name: room.roomName, x: 0, z: 0, width: room.width, depth: room.depth, pond: room.pond,
        doors: room.doors, props: room.props ?? [], look: room.look ?? null, terraces: room.terraces, walkable: room.walkable, blocked: room.blocked }]).map(place);
    const world = room.chunks?.length ? chunks : undefined;
    this.chunks = chunks;
    const arrival = chunks.find((chunk) => chunk.roomId === room.roomId) ?? chunks[0];
    if (!arrival) {
      throw new Error("The room has no floor.");
    }
    let aspect = this.engine.getAspectRatio(camera);
    const view = world ? openView : room;
    let fitted = cameraRadius(aspect, view.width, view.depth);
    // The angle alone changes as the camera is turned: how far back it stands stays as the player has it.
    const angle = () => {
      camera.alpha = -Math.PI / 2 + this.turn.yaw;
      camera.beta = this.turn.pitch(this.usualPitch);
    };
    const aim = () => {
      const cat = this.playerId === undefined ? undefined : this.positionOf(this.playerId);
      if (world) {
        const focus = cat ?? arrival;
        camera.target.set(focus.x, this.chunks ? worldHeight(this.chunks, focus) : 0, focus.z);
        return;
      }
      if (camera.radius === fitted) {
        return;
      }
      // Its front edge just over the bars along the bottom, which stand as tall on any screen.
      const lift = frontEdgeLift(this.engine.getRenderingCanvas()?.clientHeight);
      const focus = cameraFocus(room, cat, aspect, camera.radius, fitted, lift);
      // The usual view keeps the room's front and back where they look best; a turned one follows the cat.
      const turned = camera.radius < fitted && cat ? followWeight(this.turn.yaw, this.turn.tilt) : 0;
      camera.target.set(focus.x + ((cat?.x ?? 0) - focus.x) * turned, 0, focus.z + ((cat?.z ?? 0) - focus.z) * turned);
    };
    const fit = () => {
      const share = this.shareCovered();
      camera.viewport = new Viewport(0, share, 1, 1 - share);
      aspect = this.engine.getAspectRatio(camera);
      fitted = cameraRadius(aspect, view.width, view.depth);
      this.usualPitch = roomPitch(aspect);
      angle();
      camera.radius = zoomRadius(fitted, (this.zoom ?? startingZoom(aspect, this.touch, world ? undefined : room)) * this.nearer);
      camera.target.setAll(0);
      aim();
    };
    this.changeZoom = (factor) => {
      // Start from the actual camera, so coming out of the closest view responds to the first gesture.
      this.zoom = Math.max(1, Math.min(fitted / 9, (fitted / camera.radius) * factor)) / this.nearer;
      fit();
    };
    fit();
    this.refit = fit;
    this.engine.onResizeObservable.add(fit);
    this.scene.onDisposeObservable.add(() => this.engine.onResizeObservable.removeCallback(fit));
    camera.inputs.clear();

    const floors = new Set<AbstractMesh>();
    const ponds = new Set<AbstractMesh>();
    // Where a cat stands to fish from each jetty: a tap on the jetty goes there rather than to the water's nearest edge.
    const jetties = new Map<AbstractMesh, Spot>();
    const doors = new Map<AbstractMesh, DoorView>();
    const animations: ((seconds: number) => void)[] = [];
    const skies = new Map<string, Color4>();
    const distant = new Set<string>();
    const baseGround = world ? groundChunkOf(chunks, arrival) : arrival;
    this.aloneIn = aloneIn(world !== undefined, arrival);
    this.outdoorsHere = outdoors(world !== undefined, arrival);
    this.snowy = this.weatherOver(room, this.outdoorsHere);
    this.decorRooms = chunks.map((chunk) => {
      const walls: Part[] = [];
      this.drawChunk(chunk, world ? chunks : undefined, { floors, ponds, jetties, doors, walls, animations, skies, baseGround, distant, marked: this.markArrival ? arrival : undefined });
      return { walls, props: chunk.props };
    });
    this.activities = new RoomActivities();
    this.props = chunks.flatMap((chunk) => chunk.props);
    this.decor = [];
    this.decorLights = undefined;
    this.decorSeconds = 0;
    this.boards = boardsAmong(chunks);
    this.ice = chunks.find((chunk) => chunk.props.some((prop) => prop.kind === "ice-patch"));
    this.ballMesh = undefined;
    this.ball = undefined;
    this.score = room.ball ?? undefined;
    this.drawDecor(true);
    this.showGardens(chunks, room.gardens ?? []);
    this.showThrows(chunks);
    this.frogDoors = chunks.flatMap((chunk) => chunk.doors).map((door) => ({ x: door.x, z: door.z, radius: door.radius }));
    this.frogs = new PetFrogs(this.scene, {
      playerId: this.playerId,
      props: [...frogObstacles(this.props), ...this.frogDoors],
      // A frog keeps a little in from the floor's edges, as it does from props.
      floor: (spot) => [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].every(([dx = 0, dz = 0]) => onWorldFloor(chunks, { x: spot.x + dx, z: spot.z + dz })),
      height: (spot) => worldHeight(chunks, spot),
      still: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
    });
    this.frogs.setFurniture(this.props);
    this.seatSensei();
    this.growBack();
    if (room.ball) {
      this.moveBall(room.ball);
    }
    this.light(world !== undefined, arrival, skies.get(arrival.roomId) ?? sky, camera.beta);
    this.houses = this.housesOn(chunks, room.lane ?? []);
    this.outdoorLight?.face(this.turn.yaw, camera.beta);
    this.showWeather(room.worldId);

    // A tap goes to the first thing along its ray in this order, not to the nearest: another cat, a door the
    // player's own cat does not stand before, the pond, that cat, the catalogue stand, a prop (beside it), the floor or its edge. Props are tall and cats walk through them: a
    // cat among a table's chairs still takes the tap; and the player's own
    // cat takes the tap that lands on it, whatever door is behind. The ground before a door is floor: a walk there goes
    // through it, unless it has just refused the cat (DoorWalks.doorTaken). A tap that would only walk, but lands a fingertip from a cat (<near>),
    // opens that cat's card instead: cats are small to hit.
    this.tap = (picks, outside, straight = false, near) => {
      let hits = picks.filter((pick) => pick.hit && pick.pickedMesh).sort((a, b) => a.distance - b.distance);
      // The still furniture and its changing parts.
      // The still furniture and its changing parts, and the targets: a walking tap on a target goes beside it, as on any prop.
      const decor: (AbstractMesh | undefined)[] = [...this.decor, ...(this.decorLights?.meshes ?? []), ...this.throwTargets.map((target) => target.mesh), ...(this.gardens?.meshes ?? [])];
      // What is seen through takes no tap: it goes on to what is seen behind it.
      hits = hits.filter((pick) => !(pick.pickedPoint && (decor.includes(pick.pickedMesh ?? undefined) || floors.has(pick.pickedMesh as AbstractMesh)) && this.seeThrough.at(pick.pickedPoint) > 0.5));
      if (this.editing) {
        this.editTap(hits, floors, decor);
        return;
      }
      if (this.aimed) {
        this.aimTap(this.aimed, hits, [...floors, ...decor], outside, near);
        return;
      }
      const catIds = hits.map((pick) => catPlayerIdOf(pick.pickedMesh));
      const catId = catIds.find((id) => id !== undefined && id !== this.playerId);
      const ownFrog = hits.map((pick) => frogTagOf(pick.pickedMesh)).find((tag) => tag?.ownerId === this.playerId);
      const ownCat = this.playerId !== undefined && catIds.includes(this.playerId) ? this.playerId : undefined;
      const pondHit = pondTapped(hits.map((pick) => pick.pickedMesh), ponds, jetties, ownCat !== undefined);
      const onProps = hits.filter((pick) => pick.pickedMesh && decor.includes(pick.pickedMesh) && pick.pickedPoint);
      const wayIn = this.wayIn(hits, doors, onProps[0]?.distance ?? Infinity);
      const ground = hits.find((pick) => pick.pickedMesh && floors.has(pick.pickedMesh))?.pickedPoint;
      // The stand, tapped, or the floor it stands on (it is small, to tap on a phone).
      const pickedProp = [...onProps.map((pick) => pick.pickedPoint), ground]
        .map((point) => (point ? propAt(this.props, point.x, point.z) : undefined))
        .find((prop) => prop && (prop.kind === catalogueStandKind || activityName(prop) || this.liftAt(prop)));
      const beside = onProps
        .map((pick) => this.besideAt(pick.pickedPoint?.x ?? 0, pick.pickedPoint?.z ?? 0)).find((spot) => spot);
      if (catId !== undefined) {
        this.catClicked(catId);
      } else if (ownFrog) {
        this.petClicked(ownFrog.petId);
      } else if (wayIn && ownCat === undefined) {
        wayIn();
      } else if (pondHit) {
        this.pondClicked(pondHit.stand);
      } else if (ownCat !== undefined) {
        this.catClicked(ownCat);
      } else if (pickedProp) {
        this.propClicked(pickedProp);
      } else if (near !== undefined) {
        this.catClicked(near);
      } else {
        const point = beside ?? ground ?? outside?.();
        if (point) {
          this.floorClicked(point.x, point.z, straight);
        }
      }
    };
    this.pickScreen = (x, y, straight, finger = false) => {
      this.tap(this.scene.multiPick(x, y) ?? [], () => {
        const cat = this.playerId === undefined ? undefined : this.positionOf(this.playerId);
        if (cat) {
          const ray = this.scene.createPickingRay(x, y, Matrix.Identity(), camera);
          if (world) {
            // Past the floor's edge: the nearest spot of the world's floor under where the tap points.
            // At or above the horizon (a view turned low): far ahead.
            const distance = ray.direction.y < -0.0001 ? -ray.origin.y / ray.direction.y : 1000;
            return clampToWorld(world, { x: ray.origin.x + ray.direction.x * distance, z: ray.origin.z + ray.direction.z * distance });
          }
          return sceneryTarget(cat, ray, room);
        }
      }, straight, finger ? this.catNear(x, y) : undefined);
    };
    const canvas = this.engine.getRenderingCanvas();
    if (canvas && (doors.size > 0 || this.houses)) {
      // A door opens under the pointer (doorwayScene.ts), a secret way's lid too, and the front door of a house of the lane.
      this.stopHover = watchHover(canvas, (x, y) => {
        const over = scene.pick(x, y, (mesh) => doors.has(mesh) || this.houses?.tapped(mesh)?.on === "house")?.pickedMesh;
        return over ? doors.get(over)?.id ?? this.houses?.tapped(over)?.plot.plot : undefined;
      });
    }
    this.scene.onPointerDown = (event) => {
      // The left button walks round what is in the way; the right walks straight, and stops at it.
      if (event.pointerType !== "touch" && (event.button === 0 || event.button === 2)) {
        this.pickScreen(this.scene.pointerX, this.scene.pointerY, event.button === 2);
      }
    };
    let skyOf = arrival.roomId;
    this.scene.onBeforeRenderObservable.add(() => {
      const seconds = this.frameSeconds;
      this.step(seconds);
      this.throws?.step(seconds);
      this.gardens?.step(seconds);
      this.houses?.step(this.playerId === undefined ? undefined : this.positionOf(this.playerId));
      this.stackDoorLabels();
      this.swingHatches(seconds);
      const own = this.playerId === undefined ? undefined : this.positionOf(this.playerId);
      this.doorways?.step({
        seconds, cat: own, pointed: (door) => hatchOpening.isOpen(door.id), sent: (door) => this.isSentTo(door), sealed: (door) => sealedTo(door, this.ninja, this.snowGem),
        night: this.outdoorLight?.glow ?? 0, outdoors: this.outdoorsNow(),
      });
      this.houses?.answer(seconds, own, (plot) => hatchOpening.isOpen(plot));
      for (const animate of animations) {
        animate(seconds);
      }
      this.decorSeconds += seconds;
      this.decorLights?.step(seconds);
      if (this.turn.step(seconds)) {
        angle();
        this.outdoorLight?.face(this.turn.yaw, camera.beta);
      }
      aim();
      this.showFaces(world ? undefined : room);
      this.seeToCat(camera);
      const weather = this.weatherShow?.step(seconds, Date.now(), camera.target, camera.radius);
      this.outdoorLight?.update(this.litHour(), weather);
      if (this.outdoorLight) this.weatherShow?.colourRain(this.outdoorLight.rain);
      // The sky of the room the cat is in. A rider is in the one it is riding to, whatever it is drawn passing.
      const cat = world && !this.rideState && this.playerId !== undefined ? this.positionOf(this.playerId) : undefined;
      const here = cat && chunkAt(chunks, cat);
      if (here && here.roomId !== skyOf) {
        skyOf = here.roomId;
        this.showSky(skies.get(skyOf) ?? sky);
        this.roomEntered?.(here);
      }
    });

    for (const cat of room.cats) {
      this.place(cat);
    }
    aim();
    if (onPhone) paintings.clear(emptied);
    this.onShown();
  }

  /**
   * Draws each mesh's triangles for the view as it is (drawnFaces.ts): in a room alone (<floor>), turned, without the walls
   * on the camera's side.
   */
  private showFaces(floor: { width: number; depth: number } | undefined): void {
    const turned = this.turn.turned;
    const hidden = turned && floor ? hiddenSides(this.turn.yaw) : 0;
    for (const mesh of this.scene.meshes) {
      const faces = (mesh.metadata as { faces?: unknown } | null)?.faces;
      // Only what stands where it was built can be told to be a wall. The backdrop stands round the floor, its wall things
      // just inside it; of the props' mesh only the back wall is past it.
      if (faces) showView(mesh as Mesh, floor && !mesh.parent ? { ...floor, reach: mesh.name === "backdrop" ? backdropReach : 0 } : undefined, turned, hidden);
    }
  }

  /** Has what stands between the camera and the player's cat seen through, as far as the view is turned (seeThrough.ts). */
  private seeToCat(camera: ArcRotateCamera): void {
    const cat = this.playerId === undefined ? undefined : this.cats.get(this.playerId);
    const strength = cat ? followWeight(this.turn.yaw, this.turn.tilt) : 0;
    this.seeThrough.update(this.scene, camera.globalPosition, cat?.root.position ?? camera.target, strength);
  }

  /**
   * The names and bubbles are drawn on a sheet with as many pixels as the room, and are laid out in CSS pixels all the same: Babylon scales what is
   * laid out by the sheet's ideal width, the canvas's on the page. The lines round letters and boxes it leaves as they are, so those are scaled here.
   */
  private keepWordsTheirSize(gui: AdvancedDynamicTexture): void {
    const fit = (): void => {
      const level = this.engine.getHardwareScalingLevel();
      // At one there is nothing to scale: none is Babylon's own start.
      gui.idealWidth = level === 1 ? 0 : this.engine.getRenderWidth() * level;
      for (const control of gui.getDescendants()) this.inkLines(control);
    };
    fit();
    this.engine.onResizeObservable.add(fit);
    this.scene.onDisposeObservable.add(() => this.engine.onResizeObservable.removeCallback(fit));
  }

  /** Draws the line round a name's letters, or a bubble, as wide as it is to be on the page: <width> CSS pixels, or what it was given before. */
  private inkLines(control: Control, width?: number): void {
    if (width !== undefined) control.metadata = { line: width };
    // The sheet is squeezed into the room's part of the screen while a panel is docked under it: the words are not.
    if (!control.parent || control.parent === this.gui?.rootContainer) control.scaleY = 1 / (1 - this.shareCovered());
    const line = (control.metadata as { line?: number } | null)?.line;
    if (line === undefined) return;
    const drawn = line / this.engine.getHardwareScalingLevel();
    if (control instanceof TextBlock) control.outlineWidth = drawn;
    else if (control instanceof Rectangle) control.thickness = drawn;
  }

  /** The still scenery of a room, in pieces out in the open world (<cut>): a tap never tests it. */
  private drawBackdrop(parts: readonly Part[], cut: boolean): void {
    for (const still of inPieces(parts, cut)) {
      const backdrop = buildKept(this.scene, "backdrop", still, this.snowy);
      if (backdrop) backdrop.isPickable = false;
    }
  }

  private drawChunk(
    chunk: PlacedChunk,
    world: PlacedChunk[] | undefined,
    drawn: {
      floors: Set<AbstractMesh>; ponds: Set<AbstractMesh>; jetties: Map<AbstractMesh, Spot>; doors: Map<AbstractMesh, DoorView>; walls: Part[];
      animations: ((seconds: number) => void)[]; skies: Map<string, Color4>;
      baseGround: PlacedChunk; distant: Set<string>; marked: PlacedChunk | undefined;
    },
  ): void {
    const { floors, ponds, doors, walls, animations, skies } = drawn;
    const look = lookOf(chunk.roomId, chunk.look);
    skies.set(chunk.roomId, Color4.FromHexString(`${look.sky}ff`));
    const { x: cx, z: cz, width, depth } = chunk;
    const { pond: roomPond, doors: roomDoors, props: roomProps } = chunk.local;
    const plan: Floorplan = { width, depth, pond: roomPond, doors: roomDoors, props: look.floorNeedsProps ? roomProps : undefined };
    const material = look.paintFloor
      ? painted(this.scene, "floor", `${chunk.roomId}/floor/${look.floorVariant ?? ""}${look.paintKey ?? ""}/${JSON.stringify(plan)}`, textureSize(width, depth, floorPixelsPerMetre),
        // A season's own floor (the rink's ice) is painted as it lies in that season: swept.
        (brush, scale) => look.paintFloor?.(brush, plan, scale), undefined, this.snowy && !look.floorVariant)
      : flat(this.scene, "floor", this.snowed(look.floorColour));
    const floor = look.floorShape ? this.shapedFloor(look.floorShape, chunk) : CreateGround("floor", { width, height: depth }, this.scene);
    floor.position.set(cx, 0, cz);
    floor.material = material;
    floors.add(floor);
    for (const path of chunk.paths ?? []) {
      floors.add(this.drawFloorStrip(chunk.roomId, { x: cx + path.x, z: cz + path.z, width: path.width, depth: path.depth }, this.snowed(look.floorColour)));
    }
    for (const part of [...(chunk.raised ?? []).map((path) => this.drawRaisedPath(chunk.roomId, path)), ...this.drawTerraces(chunk)]) {
      standsTall(part);
      floors.add(part);
    }
    // The floor's dark edge: a little larger and just below it. Not renderOutline, whose pass, from far off (a narrow
    // screen backs the camera away), covered whatever lay flat on the floor, the pond.
    this.drawEdge(chunk, chunk === drawn.marked, look.floorShape !== undefined);
    this.drawGrounds(chunk, look, world, drawn.baseGround);
    // The back wall, outlined like the props (and with them), its front painted: a plane just in front of it (the
    // doorways stand in front of that).
    const wallStands = !openLandscape(chunk.roomId) && !cave(chunk.roomId) && !onAnotherRoom(world, chunk, cx, cz + depth / 2 + 0.15) && !chunk.paths?.some((path) => path.z > depth / 2);
    if (look.paintWall && wallStands) {
      const front = CreatePlane("back-wall-front", { width, height: wallHeight }, this.scene);
      front.position.set(cx, wallHeight / 2, cz + depth / 2 - 0.01);
      // Painted round the doorways in it (the doors by the wall: the ones drawDoor draws a doorway for).
      const doorways = roomDoors.filter((door) => hasDoorway(door, { width, depth }, chunk.roomId));
      front.material = painted(this.scene, "back-wall-front",
        `${chunk.roomId}/wall${look.paintKey ?? ""}/${width}/${JSON.stringify(doorways)}`, textureSize(width, wallHeight, wallPixelsPerMetre),
        (brush, scale) => look.paintWall?.(brush, width, wallHeight, scale, doorways));
      front.isPickable = false;
    }
    if (wallStands) {
      walls.push(backWall({ width, depth, x: cx, z: cz }, look.wallColour));
    }
    // The backdrop is another mesh, which a tap never tests: it does nothing there.
    const scenery = sceneryFor(world, chunk,
      look.backdrop(plan, wallHeight).map((part) => ({ ...part, at: [part.at[0] + cx, part.at[1], part.at[2] + cz] as [number, number, number] })),
      drawn.distant);
    const rug = scenery.filter((part) => isFrogRug(chunk.roomId, part));
    this.drawBackdrop(scenery.filter((part) => !isCycling(part) && !rug.includes(part)), world !== undefined);
    if (rug.length > 0) {
      const tinted: { parts: Part[]; mesh: Mesh | undefined } = { parts: rug, mesh: undefined };
      this.rugs.push(tinted);
      this.tintRug(tinted);
    }
    const dance: { parts: Part[]; lights: Cycling | undefined } = { parts: scenery.filter(isCycling), lights: undefined };
    dance.lights = cycling(this.scene, "lights", trackParts(dance.parts, this.litTrack()));
    this.floorLights.push(dance);
    animations.push(...liveParts(this.scene, scenery.filter((part) => !isCycling(part)), () => scoreShown(this.score)), (seconds) => dance.lights?.step(seconds * this.lightSpeed));

    // The pond: a flat disc of water just above the floor. Clicking it fishes, rather than walking into it.
    if (chunk.pond) {
      // Two flat cylinders: the water, and a little larger and just below it, its dark edge, as the floor has. Not
      // renderOutline: on something this flat the outline pass painted over the whole of it.
      const edge = CreateCylinder("pond-edge", { diameter: chunk.pond.radius * 2 + 0.16, height: 0.02, tessellation: 48 }, this.scene);
      edge.position.set(chunk.pond.x, 0.01, chunk.pond.z);
      edge.material = flat(this.scene, "pond-edge", ink);
      edge.isPickable = false;
      const water = CreateCylinder("pond", { diameter: chunk.pond.radius * 2, height: 0.02, tessellation: 48 }, this.scene);
      water.position.set(chunk.pond.x, 0.03, chunk.pond.z);
      water.material = flat(this.scene, "pond", "#5fb3d9");
      ponds.add(water);
      // A jetty at its edge and rings spreading on it, so it reads as water to fish from; a tap on the jetty fishes too.
      const life = pondLife(this.scene, chunk.pond, { x: cx, z: cz });
      life.taps.forEach((mesh) => ponds.add(mesh));
      life.stands.forEach(([mesh, stand]) => drawn.jetties.set(mesh, stand));
      animations.push(...life.animations);
    }

    // The doors, each a doorway or only the light on its way out, that walk the cat through when
    // clicked. Drawn as the room has them, under a node at its middle; a tap gets the door in world metres.
    const at = new TransformNode(`doors-${chunk.roomId}`, this.scene);
    at.position.set(cx, 0, cz);
    roomDoors.forEach((door, index) => {
      const placed = chunk.doors[index] ?? door;
      const lift = this.chunks ? worldHeight(this.chunks, placed) : 0;
      const parts = door.hatch ? this.drawHatch(door, placed, lift, at) : this.drawDoor(door, placed, chunk, lift, at);
      for (const part of parts) {
        doors.set(part, placed);
      }
    });
    const animate = wildlife(this.scene, chunk, look.wildlife);
    if (animate) {
      animations.push(animate);
    }
  }

  /** A ground patch in the open world, fading out past its edges (<groundBlendOf>: 40 m for a room's own, so it melts into the ground of the room next to it; far longer for the one under the whole world). */
  private drawGroundPatch(
    look: NonNullable<ReturnType<typeof lookOf>["ground"]>, patchOf: { chunk: PlacedChunk; wholeWorld: boolean }, paintKey: string | undefined,
    feather: Feathers,
  ): void {
    const { chunk, wholeWorld } = patchOf;
    const [width, depth] = [chunk.width + feather.west + feather.east, chunk.depth + feather.south + feather.north];
    const patch = CreateGround(`ground-${chunk.roomId}`, { width, height: depth }, this.scene);
    patch.position.set(chunk.x + (feather.east - feather.west) / 2, groundPatchHeight(wholeWorld, wholeWorld ? 0 : this.groundPatches++), chunk.z + (feather.north - feather.south) / 2);
    patch.isPickable = false;
    const { colour, paint } = look;
    const material = paint
      ? painted(this.scene, "ground", `${chunk.roomId}/ground${paintKey ?? ""}`, textureSize(streetTile, streetTile, floorPixelsPerMetre), paint,
        { u: width / streetTile, v: depth / streetTile }, this.snowy)
      : flat(this.scene, "ground", this.snowed(colour));
    const fade = new DynamicTexture(`ground-fade-${chunk.roomId}`, { width: 128, height: 128 }, this.scene, false);
    const context = fade.getContext();
    const pixels = context.getImageData(0, 0, 128, 128);
    for (let row = 0; row < 128; row++) {
      for (let column = 0; column < 128; column++) {
        const level = fadeAtSides(column / 127, row / 127, { west: feather.west / width, east: feather.east / width, south: feather.south / depth, north: feather.north / depth });
        pixels.data.set([level, level, level, 255], (row * 128 + column) * 4);
      }
    }
    context.putImageData(pixels, 0, 0);
    fade.update(false);
    fade.getAlphaFromRGB = true;
    material.opacityTexture = fade;
    patch.material = material;
  }

  /** A room's ground: the one under the whole world (or round a room alone), or, in the open world, a patch fading out round the room. */
  private drawGrounds(chunk: PlacedChunk, look: ReturnType<typeof lookOf>, world: PlacedChunk[] | undefined, baseGround: PlacedChunk): void {
    const { ground, paintKey } = look;
    if (!ground) {
      return;
    }
    if (chunk !== baseGround) {
      if (world && !sameGround(ground, lookOf(baseGround.roomId, baseGround.look).ground)) {
        const unlike = world.filter((other) => other !== chunk && !sameGround(ground, lookOf(other.roomId, other.look).ground));
        this.drawGroundPatch(ground, groundPatchOf(chunk, baseGround, world), paintKey, shoreFeathers(chunk, unlike, groundBlendOf(false)));
      }
      return;
    }
    if (!world) {
      this.drawGround(ground, chunk, paintKey);
      return;
    }
    const blend = groundBlendOf(true);
    this.drawGroundPatch(ground, groundPatchOf(chunk, baseGround, world), paintKey, { west: blend, east: blend, south: blend, north: blend });
  }

  /** The ground round a room alone, below the floor's edge: out past where the camera sees. */
  private drawGround(look: NonNullable<ReturnType<typeof lookOf>["ground"]>, chunk: PlacedChunk, paintKey: string | undefined): void {
    const { x: cx, depth } = chunk;
    const [groundWidth, groundDepth] = [400, 200 + depth / 2 + 40];
    const ground = CreateGround("ground", { width: groundWidth, height: groundDepth }, this.scene);
    // Under a rooftop it lies as far down as the look says (RoomLook.ground).
    ground.position.set(cx, -0.03 - (look.drop ?? 0), (depth / 2 + 40 - 200) / 2);
    const { colour, paint } = look;
    ground.material = paint
      ? painted(this.scene, "ground", `${chunk.roomId}/ground${paintKey ?? ""}`, textureSize(streetTile, streetTile, floorPixelsPerMetre), paint,
        { u: groundWidth / streetTile, v: groundDepth / streetTile }, this.snowy)
      : flat(this.scene, "ground", this.snowed(colour));
    ground.isPickable = false;
  }

  place(cat: CatView): void {
    this.frogs?.walk(cat.playerId, cat.pet, { x: cat.x, z: cat.z });
    this.walksFrog(cat.playerId, cat.pet?.colour);
    const existing = this.cats.get(cat.playerId);
    if (existing) {
      this.sendTo(existing, cat.x, cat.z);
      existing.look.pose = cat.pose ?? undefined;
      this.dressOnScreen(existing, outfitOf(cat));
      return;
    }

    // The anchor (name, bubbles) hangs off the root, above whatever the model is doing.
    const name = `cat-${cat.playerId}`;
    const root = new TransformNode(name, this.scene);
    // Whose cat this is, for a tap on any of its meshes (another cat's take the pointer once its model is drawn).
    root.metadata = { catPlayerId: cat.playerId };
    root.position.set(cat.x, 0, cat.z);
    // Facing the camera until it walks somewhere.
    root.rotation.y = Math.PI;
    const anchor = CreateBox(`anchor-${cat.playerId}`, { size: 0.01 }, this.scene);
    anchor.parent = root;
    anchor.position.y = anchorHeight;
    anchor.isVisible = false;
    anchor.isPickable = false;

    this.nameAbove(`name-${cat.playerId}`, cat.displayName, anchor);

    const look = new CatLook(cat.pose);
    const shown: CatOnScreen = {
      root, anchor, target: new Vector3(cat.x, 0, cat.z), look, meow: new MeowClip(), outfit: outfitOf(cat),
    };
    this.cats.set(cat.playerId, shown);
    if (this.stillCovered.delete(cat.playerId)) this.throws?.cover(cat.playerId);
    const scene = this.scene;
    void this.model.then((model) => {
      // Not for a cat that left, or a room that's gone, meanwhile.
      if (model && this.cats.get(cat.playerId) === shown && this.scene === scene && !root.isDisposed()) {
        try {
          shown.model = new Cat(scene, model, root, name, shown.outfit.fur);
          this.dressOnScreen(shown, shown.outfit);
        } catch (error) {
          // That cat goes undrawn; its name and bubbles still show.
          console.error("A cat couldn't be drawn", error);
        }
      }
    });
  }

  /** A cat's name, written over <anchor>. */
  private nameAbove(name: string, text: string, anchor: AbstractMesh): TextBlock {
    const label = new TextBlock(name, text);
    label.color = ink;
    label.fontSize = 14;
    label.fontWeight = "bold";
    label.outlineColor = "white";
    this.inkLines(label, 3);
    this.gui?.addControl(label);
    label.linkWithMesh(anchor);
    label.linkOffsetY = -6;
    return label;
  }

  /**
   * The element dojos' Sensei, sitting on his dais's cushion (sensei.ts) wherever one stands, the fire dojo's or the water
   * dojo's: no player's cat, so nothing of him takes a tap, which goes to the dais under him (his menu). Named, as the cats are.
   */
  private seatSensei(): void {
    const dais = this.props.find((prop) => senseiDaises.has(prop.kind));
    const sits = dais ? senseiDaises.get(dais.kind) : undefined;
    if (!dais || !sits) {
      return;
    }
    const { design, name } = sits;
    const seat = seatOn(dais, design, this.chunks ? worldHeight(this.chunks, dais) : 0);
    const scene = this.scene;
    const root = new TransformNode(name, scene);
    root.position.set(seat.x, seat.y, seat.z);
    root.rotation.y = seat.turn;
    const anchor = CreateBox(`${name}-anchor`, { size: 0.01 }, scene);
    anchor.parent = root;
    anchor.position.y = anchorHeight;
    anchor.isVisible = false;
    anchor.isPickable = false;
    this.nameAbove(`name-${name}`, "Sensei", anchor);
    void this.model.then((model) => {
      if (!model || scene.isDisposed || root.isDisposed()) {
        return;
      }
      try {
        const sensei = new Cat(scene, model, root, name, senseiOutfit.fur);
        sensei.dress(senseiOutfit);
        sensei.play("sit");
        for (const mesh of root.getChildMeshes(false)) {
          mesh.isPickable = false;
        }
      } catch (error) {
        // The dais stays, and his menu with it.
        console.error("The Sensei couldn't be drawn", error);
      }
    });
  }

  /** The cat put on or took off something, or changed its fur. */
  dress(outfit: OutfitView): void {
    const cat = this.cats.get(outfit.playerId);
    if (cat) {
      this.dressOnScreen(cat, outfitFrom(outfit));
      this.frogs?.walk(outfit.playerId, outfit.pet, { x: cat.root.position.x, z: cat.root.position.z });
      this.walksFrog(outfit.playerId, outfit.pet?.colour);
    }
  }

  /** The cat's name above it changed. */
  rename(playerId: string, displayName: string): void {
    const label = this.gui?.getControlByName(`name-${playerId}`);
    if (label instanceof TextBlock) {
      label.text = displayName;
    }
  }

  /** A home's furniture changed: the room's props are drawn again as <props>, with the back wall (one mesh). */
  furnish(props: PropView[]): void {
    if (this.decorRooms.every(({ walls }) => walls.length === 0)) {
      return;
    }
    this.props = props;
    this.drawDecor();
    this.frogs?.setProps([...frogObstacles(props), ...this.frogDoors]);
    this.frogs?.setFurniture(props);
  }

  /** Where a cat sent beside the prop at a spot (in world metres) stands, by the edges and the ground of the room the spot is in. */
  private besideAt(x: number, z: number): Spot | undefined {
    const chunk = this.chunks && (chunkAt(this.chunks, { x, z }) ?? this.chunks[0]);
    if (!chunk) {
      return undefined;
    }
    const props = this.props.map((p) => ({ ...p, x: p.x - chunk.x, z: p.z - chunk.z }));
    const spot = besideProp(props, chunk, x - chunk.x, z - chunk.z, (at) => walks(chunk, { x: at.x + chunk.x, z: at.z + chunk.z }));
    return spot && { x: spot.x + chunk.x, z: spot.z + chunk.z };
  }

  /** Whatever <draw> makes that has no parent yet hangs off <node>. */
  private under<T>(node: TransformNode, draw: () => T): T {
    const known = new Set(this.scene.meshes);
    const drawn = draw();
    for (const mesh of this.scene.meshes) {
      if (!known.has(mesh) && !mesh.parent) {
        mesh.parent = node;
      }
    }
    return drawn;
  }

  /**
   * Draws each room's wall and still props as one mesh, and their changing parts. <asShown>: the room as it shows on the way in,
   * whose shape is kept for when it shows again; not once tended or decorated, which would keep a shape for every change.
   */
  private drawDecor(asShown = false): void {
    this.decor.forEach((mesh) => mesh.dispose(false, true));
    const partsOf = (props: readonly PropView[]): Part[] => props.filter((prop) => !drawnApart(prop.kind)).flatMap(prop => {
      const stage = prop.kind === "field-mushrooms" ? this.mushrooms.stage(prop, Date.now()) : this.activities.stage(prop);
      return this.partsInPlace(prop, stage);
    });
    // A room alone draws the props it has now (a home its furniture as it changes); the open world's rooms, each its own.
    const [alone, ...others] = this.decorRooms;
    const rooms = alone && others.length === 0 ? [{ walls: alone.walls, props: this.props }] : this.decorRooms;
    const drawn = rooms.map(({ walls, props }) => ({ walls, parts: partsOf(props) }));
    this.decor = drawn.flatMap(({ walls, parts }) => [...inPieces(parts.filter((part) => !isCycling(part)), others.length > 0, walls)].flatMap((still) =>
      (asShown ? buildKept(this.scene, "decor", still, this.snowy) : buildParts(this.scene, "decor", still, { snow: this.snowy, unseen: false })) ?? []));
    const parts = drawn.flatMap((each) => each.parts);
    this.decorLights?.dispose();
    this.decorLights = cycling(this.scene, "decor-lights", parts.filter(isCycling));
    this.decorLights?.step(this.decorSeconds);
    // A tap on moving water is a tap on its prop.
    this.decorLights?.meshes.forEach((mesh) => (mesh.isPickable = true));
  }

  /**
   * The sky, and outdoors (the open world, or a room alone with ground round it) the hour's light, from the room's first
   * frame: its grade, its sky and its lamps (seen by a camera pitched <pitch>). A room indoors keeps its own light.
   */
  private light(inWorld: boolean, arrival: PlacedChunk, skyHere: Color4, pitch: number): void {
    this.scene.clearColor = skyHere;
    this.outdoorLight = undefined;
    if (!outdoors(inWorld, arrival)) return;
    const lamps = glowSpots(this.props.filter((prop) => !drawnApart(prop.kind)), (prop) => this.partsInPlace(prop),
      (prop) => (this.chunks ? worldHeight(this.chunks, prop) : 0));
    const lit = (this.chunks ?? [arrival]).filter((chunk) => hasLitScenery(chunk.roomId));
    const scenery = lit.flatMap((chunk) => sceneryGlow(chunk.roomId, lookOf(chunk.roomId, chunk.look).backdrop(chunk, wallHeight), chunk));
    const pools = lit.flatMap((chunk) => sceneryPools(chunk.roomId, chunk));
    this.outdoorLight = new OutdoorLight(this.scene, skyHere, [...lamps, ...scenery], pitch, pools);
    this.outdoorLight.update(this.litHour());
  }

  /** The hour the outdoors showing is lit for: the page's, and noon at any hour where it is always day. */
  private litHour(): number {
    return this.weather.climate === "sunny" ? noon : this.hourNow();
  }

  /** The outdoors now, as a door out shows it from indoors: this world's hour, weather and season. */
  private outdoorsNow(): Outdoors {
    const falling = intensityAt(this.weather, Date.now()) > 0.05;
    return { phase: phaseOf(daylight(this.litHour()).glow), weather: falling ? this.weather.kind : "clear", winter: this.weather.winter };
  }

  /** The weather over <room> as this page shows it, kept for the room; whether snow lies there (winter, <outside>). */
  private weatherOver(room: RoomSnapshot, outside: boolean): boolean {
    this.weather = this.weatherFrom(room.weather);
    return this.weather.winter && outside;
  }

  /** What falls outdoors in the room showing (WeatherShow); nothing indoors, which has no outdoor light. */
  private showWeather(worldId: string): void {
    const before = this.weatherShow;
    before?.dispose();
    this.weatherShow = undefined;
    if (!this.outdoorLight) return;
    const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    this.weatherShow = new WeatherShow(this.scene, { phone: this.touch, still, sounds: this.weatherSounds });
    // Weather that stopped as the room was drawn again (the season turned) thins away here; none comes along
    // from another world.
    if (worldId === this.weatherWorld) this.weatherShow.takeOver(before);
    this.weatherWorld = worldId;
    this.weatherShow.set(this.weather);
  }

  /** The sky of the room the cat is in, in the hour's light outdoors. */
  private showSky(colour: Color4): void {
    if (this.outdoorLight) {
      this.outdoorLight.setSky(colour);
    } else {
      this.scene.clearColor = colour;
    }
  }

  /** A prop's parts at <stage>, standing on the ground where it is (up on a terrace, a hill). */
  private partsInPlace(prop: PropView, stage = 0): Part[] {
    const lift = this.chunks ? worldHeight(this.chunks, prop) : 0;
    const parts = this.snowy ? aboveSnow(prop.kind, propParts(prop, stage)) : propParts(prop, stage);
    return parts.map((part) => lift === 0 ? part : { ...part, at: [part.at[0], part.at[1] + lift, part.at[2]] as [number, number, number] });
  }

  /** Where the pitch's ball is drawn in the world now (where its mesh really is, not where it was told to be). */
  ballDrawnAt(): Spot | undefined {
    if (!this.ballMesh) {
      return undefined;
    }
    this.ballMesh.computeWorldMatrix(true);
    const at = this.ballMesh.getAbsolutePosition();
    return { x: at.x, z: at.z };
  }

  /** The ball (or puck) was kicked or is rolling: draws it, and has it follow the server's word. */
  moveBall(ball: BallView): void {
    this.score = ball;
    if (!this.ballMesh || this.ballKind !== ball.kind) {
      this.ballMesh?.dispose(false, true);
      this.ballKind = ball.kind;
      this.ballMesh = buildParts(this.scene, "ball", propParts({ kind: ball.kind, x: 0, z: 0, radius: ball.kind === "puck" ? 0.4 : 0.5, facing: 0 }), { moves: true });
      if (this.ballMesh) {
        this.ballMesh.isPickable = false;
        this.ballMesh.position.set(ball.x, 0, ball.z);
      }
      this.ball = { told: ball, at: performance.now(), drawn: { x: ball.x, z: ball.z } };
      return;
    }
    this.ball = { told: ball, at: performance.now(), drawn: this.ball?.drawn ?? { x: ball.x, z: ball.z } };
  }

  /** Rings the piece of furniture selected while decorating, on the floor round it; none, no ring. */
  /** The prop ringed now (ring), if any. */
  get ringed(): PropView | undefined {
    return this.selection ? this.ringedProp : undefined;
  }

  ring(prop: PropView | undefined): void {
    this.selection?.dispose(false, true);
    this.selection = undefined;
    this.ringedProp = prop;
    if (!prop) {
      return;
    }
    const ring = CreateTorus("selection", { diameter: prop.radius * 2 + 0.1, thickness: 0.08, tessellation: 48 }, this.scene);
    ring.position.set(prop.x, 0.06, prop.z);
    ring.material = flat(this.scene, "selection", selectionColour);
    ring.isPickable = false;
    this.selection = ring;
  }

  /** The props drawn now (for the end-to-end tests): a home's furniture as it was last furnished. */
  get drawnProps(): readonly PropView[] {
    return this.props;
  }

  /** What a cat is drawn wearing (for the end-to-end tests), if it is in the room and drawn. */
  wearingOf(playerId: string): Wearing | undefined {
    return this.cats.get(playerId)?.model?.wearing;
  }

  /** The animation a cat is playing (for the end-to-end tests), if it is in the room and drawn. */
  animationOf(playerId: string): CatAnimation | undefined {
    return this.cats.get(playerId)?.model?.animation;
  }

  /** Whether the player's cat is on the chairlift. */
  get riding(): boolean {
    return this.rideState !== undefined;
  }

  /** Draws the cat of <playerId> riding from the chair at <from> to the one at <to>, then stepping off to where it is. */
  ride(playerId: string, from: Spot, to: Spot, seconds = rideSeconds): void {
    this.endRide();
    this.rideState = { playerId, from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z }, elapsed: 0, seconds };
    const cat = this.cats.get(playerId);
    if (cat) this.seatRider(cat, 0);
  }

  /** Ends a ride under way: the cat is drawn where it is. */
  endRide(): void {
    this.rideState?.chair?.dispose(false, true);
    this.rideState = undefined;
    for (const hatch of this.hatches) hatch.root.setEnabled(true);
  }

  // Puts <cat> and its chair where the ride has got to, after <seconds> more; past its end, the cat steps off.
  private seatRider(cat: CatOnScreen, seconds: number): void {
    const ride = this.rideState;
    if (!ride) return;
    ride.elapsed += seconds;
    const share = ride.elapsed / ride.seconds;
    const ground = (spot: Spot): number => (this.chunks ? worldHeight(this.chunks, spot) : 0);
    if (share >= 1) {
      cat.root.position.set(ride.to.x, ground(ride.to), ride.to.z);
      this.endRide();
      return;
    }
    const at = ridePose(ride.from, ride.to, share, ground);
    cat.root.position.set(at.x, at.y, at.z);
    cat.root.rotation.y = facing(ride.to.x - ride.from.x, ride.to.z - ride.from.z);
    if (!ride.chair || ride.chair.isDisposed()) ride.chair = this.buildChair();
    ride.chair.position.set(at.x, at.y - seatHeight, at.z);
    // The chair at the far station is where this one ends; the one at the near station is the next to come round.
    for (const hatch of this.hatches.filter((each) => isChairlift(each.door))) {
      const far = Math.hypot(hatch.door.x - ride.to.x, hatch.door.z - ride.to.z) < 0.1;
      const near = Math.hypot(hatch.door.x - ride.from.x, hatch.door.z - ride.from.z) < 0.1;
      hatch.root.setEnabled(!far && !(near && share < 0.4));
    }
  }

  private buildChair(): TransformNode {
    const root = new TransformNode("ridden-chair", this.scene);
    const chair = buildParts(this.scene, "ridden-chair-parts", designOf(chairKind)?.parts ?? [], { moves: true });
    if (chair) {
      chair.parent = root;
      chair.isPickable = false;
    }
    return root;
  }

  /** Sends the cat somewhere new: it gets up (a pose taken while it walks holds until the next walk). */
  walk(playerId: string, x: number, z: number): void {
    const cat = this.cats.get(playerId);
    if (cat) {
      this.sendTo(cat, x, z);
      cat.look.walk();
    }
  }

  /**
   * Resolves true once the cat is drawn standing at (x, z), or false if it is sent elsewhere first, stops short of it,
   * leaves, or another room shows (or the cat isn't here).
   */
  reached(playerId: string, x: number, z: number): Promise<boolean> {
    const cat = this.cats.get(playerId);
    if (!cat) {
      return Promise.resolve(false);
    }
    cat.arrival?.done(false);
    return new Promise((resolve) => {
      cat.arrival = { x, z, still: 0, done: resolve };
    });
  }

  /** Where a spot on the ground is drawn (up on a terrace or a hill, where one is), in CSS pixels from the canvas's top left; undefined until a room shows. */
  screenPoint(x: number, z: number): { x: number; y: number } | undefined {
    return this.project(new Vector3(x, this.chunks ? worldHeight(this.chunks, { x, z }) : 0, z));
  }

  /** Where a cat is drawn on the floor now, as it walks (not where it is walking to); undefined when it isn't here. */
  positionOf(playerId: string): Spot | undefined {
    const cat = this.cats.get(playerId);
    return cat && { x: cat.root.position.x, z: cat.root.position.z };
  }

  /**
   * Where the middle of a cat is drawn, as it walks, in CSS pixels from the canvas's top left; undefined when it isn't in
   * the room. For the end-to-end tests, which tap cats.
   */
  screenPositionOf(playerId: string): { x: number; y: number } | undefined {
    const cat = this.cats.get(playerId);
    return cat && this.project(cat.root.position.add(new Vector3(0, 0.5, 0)));
  }

  /**
   * Another player's cat drawn nearest a spot on the canvas (CSS pixels), if one is within a fingertip's reach of it.
   * Never the player's own: a tap beside it is a step that way.
   */
  private catNear(x: number, y: number): string | undefined {
    let nearest: string | undefined;
    let best = catReach;
    for (const playerId of this.cats.keys()) {
      if (playerId === this.playerId) continue;
      const spot = this.screenPositionOf(playerId);
      const distance = spot ? Math.hypot(spot.x - x, spot.y - y) : Infinity;
      if (distance <= best) {
        nearest = playerId;
        best = distance;
      }
    }
    return nearest;
  }

  private project(spot: Vector3): { x: number; y: number } | undefined {
    const camera = this.scene.activeCamera;
    if (!camera) {
      return undefined;
    }
    // Worked out now: the camera keeps them from its last render, and a room just shown has had none.
    camera.getViewMatrix();
    camera.getProjectionMatrix();
    const width = this.engine.getRenderWidth();
    const height = this.engine.getRenderHeight();
    const point = Vector3.Project(
      spot, Matrix.Identity(), camera.getTransformationMatrix(), camera.viewport.toGlobal(width, height));
    // The canvas may draw at more pixels than it takes on the page.
    const scale = (this.engine.getRenderingCanvas()?.clientWidth ?? width) / width;
    return { x: point.x * scale, y: point.y * scale };
  }

  remove(playerId: string): void {
    const cat = this.cats.get(playerId);
    if (!cat) {
      return;
    }
    for (const control of [...(this.gui?.getDescendants() ?? [])]) {
      if (control.name === `name-${playerId}` || control.name === `bubble-${playerId}`) {
        control.dispose();
      }
    }
    cat.arrival?.done(false);
    cat.root.dispose();
    this.cats.delete(playerId);
    this.frogs?.remove(playerId);
  }

  speak(playerId: string, text: string): void {
    this.cats.get(playerId)?.look.say(text, performance.now());
  }

  /** The player muted this cat: the line over it goes at once. */
  hush(playerId: string): void {
    this.cats.get(playerId)?.look.hush();
  }

  /** What the bubble over a cat says now, if anything (for the end-to-end tests). */
  bubbleOf(playerId: string): string | undefined {
    return this.cats.get(playerId)?.look.bubbleAt(performance.now());
  }

  /**
   * Sit and sleep are poses the cat holds until it walks (asleep, with a "z z z" over it); wave raises a paw for a
   * moment; meow lifts the head with "meow!" over it.
   */
  emote(playerId: string, emote: Emote | FrogTrick): void {
    if (isFrogTrick(emote)) this.frogs?.trick(playerId, emote);
    else this.cats.get(playerId)?.look.emote(emote, performance.now());
  }

  /**
   * A cat threw something (ThrowView): it turns to the spot with a paw raised, and the throw flies there from where the
   * cat is drawn (where the room said it stood, when it isn't drawn here).
   */
  thrown(view: ThrowView): void {
    const cat = this.cats.get(view.playerId);
    const from = cat ? { x: cat.root.position.x, z: cat.root.position.z } : { x: view.fromX, z: view.fromZ };
    if (cat) {
      cat.look.threw(performance.now());
      if (Math.hypot(cat.target.x - from.x, cat.target.z - from.z) <= 0.01) {
        cat.root.rotation.y = facing(view.toX - from.x, view.toZ - from.z);
      }
    }
    // From the washing side of the Hotel's spa it is a soap bubble: by where the server says it came from, so every browser agrees.
    const soapy = this.aloneIn !== undefined && soapyAt(this.aloneIn, { x: view.fromX, z: view.fromZ });
    this.throws?.launch(view.playerId, from, { x: view.toX, z: view.toZ }, soapy ? "soap-bubble" : undefined);
    // One on its way into a garden's tank: the garden's new look waits for it to land.
    const hit = gardenHit(this.gardenProps, { x: view.toX, z: view.toZ });
    if (hit?.on === "tank") {
      const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      this.gardens?.expectLanding(hit.prop.roomId, still ? 0 : flightSeconds(Math.hypot(view.toX - from.x, view.toZ - from.z)));
    }
  }

  /** A room's community garden changed (GardenView): drawn so, once a throw on its way into its tank lands. */
  garden(view: GardenView): void {
    this.gardens?.update(view);
  }

  /** Plots of Cat Homes Lane changed: their houses are drawn so, and nothing else is. */
  plots(changes: readonly PlotView[]): void {
    this.houses?.update(changes);
  }

  /** Shows the player's house as they try it, on their own screen; as it is again without a look. */
  tryHouse(ownerId: string, look: HouseLook | undefined): void {
    this.houses?.tryOn(ownerId, look);
  }

  // The door of the chair hanging from <prop>, when it is a station of the chairlift.
  private liftAt(prop: PropView): DoorView | undefined {
    return liftDoorOf(prop, this.chunks?.flatMap((chunk) => chunk.doors) ?? []);
  }

  /** A prop that does something tapped: the shop's stand, or an activity. */
  private propClicked(prop: PropView): void {
    const lift = this.liftAt(prop);
    if (lift) this.doorClicked(lift);
    else if (prop.kind === catalogueStandKind) this.standClicked(prop);
    else this.activityClicked(prop);
  }

  /** What a tap does that is on a door, or on a plot of the lane: its house, its mailbox or its sign. */
  private wayIn(hits: readonly PickingInfo[], doors: ReadonlyMap<AbstractMesh, DoorView>, nearestProp: number): (() => void) | undefined {
    // A doorway behind a prop leaves the tap to the prop; a hatch in the floor, however little of it shows, does not.
    const door = hits.filter((pick) => !pick.pickedMesh?.name.startsWith("door") || pick.distance < nearestProp)
      .map((pick) => (pick.pickedMesh ? doors.get(pick.pickedMesh) : undefined)).find((d) => d);
    if (door) {
      return () => this.doorClicked(door);
    }
    const tapped = hits.map((pick) => this.houses?.tapped(pick.pickedMesh)).find((plot) => plot);
    return tapped && (() => this.plotClicked(tapped.plot, tapped.on));
  }

  /** How many houses still wait to be drawn (for the end-to-end tests). */
  get housesWaiting(): number {
    return this.houses?.waiting ?? 0;
  }

  /** The houses on the plots of the rooms drawn, where there are any, their light with the lamps'. */
  private housesOn(chunks: readonly PlacedChunk[], lane: readonly PlotView[]): LaneHouses | undefined {
    const spots = chunks.flatMap((chunk) => (chunk.plots ?? []).map((spot) => ({ ...spot, x: spot.x + chunk.x, z: spot.z + chunk.z })));
    if (spots.length === 0) return undefined;
    return new LaneHouses(this.scene, {
      snowy: this.snowy,
      still: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
      nameAbove: (id, name, anchor) => {
        const label = this.nameAbove(`${id}-name`, name, anchor);
        return { show: (shown) => (label.isVisible = shown), dispose: () => label.dispose() };
      },
      glow: (glows, pools) => this.outdoorLight?.lightHouses(glows, pools),
    }, spots, lane, this.touch ? mostNames.phone : mostNames.wide);
  }

  /** How a room's garden is drawn now (for the end-to-end tests): its look, and each of its props' stages. */
  gardenShown(roomId: string): { look: GardenView | undefined; stages: Record<string, number | undefined> } | undefined {
    if (!this.gardens) return undefined;
    const stages = Object.fromEntries(this.gardenProps.filter((prop) => prop.roomId === roomId).map((prop) => [prop.kind, this.gardens?.stageOf(prop)]));
    return { look: this.gardens.look(roomId), stages };
  }

  private showGardens(chunks: readonly PlacedChunk[], gardens: readonly GardenView[]): void {
    this.gardenProps = chunks.flatMap((chunk) => chunk.props.filter((prop) => gardenKinds.has(prop.kind)).map((prop) => ({ ...prop, roomId: chunk.roomId })));
    this.gardens = this.gardenProps.length === 0 ? undefined : new GardenShow(this.scene, {
      parts: (prop, stage) => this.partsInPlace(prop, stage),
      ground: (spot) => worldHeight(chunks, spot),
      still: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
    }, this.gardenProps, gardens);
  }

  /**
   * While <throwAt> is set, the next tap on the room is aimed: it throws where it lands, and walks no one. A faint ring
   * round <from> (where the room has the cat: the server measures a throw's reach from there) shows how far it goes.
   */
  aimThrows(throwAt: ((x: number, z: number) => void) | undefined, from?: Spot): void {
    this.aimed = throwAt;
    this.scene.defaultCursor = throwAt ? "crosshair" : "";
    this.scene.hoverCursor = throwAt ? "crosshair" : "pointer";
    this.reach?.ring?.dispose(false, true);
    this.reach = throwAt && from ? { from, ring: this.reachRing(from) } : undefined;
  }

  /** The room has the player's cat somewhere new (it walks): the reach ring, while aiming, goes round it there. */
  moveReach(from: Spot): void {
    if (!this.reach?.ring) return;
    this.reach.from = from;
    this.reach.ring.position.set(from.x, (this.chunks ? worldHeight(this.chunks, from) : 0) + 0.04, from.z);
  }

  private reachRing(from: Spot): Mesh {
    const ring = CreateTorus("throw-reach", { diameter: throwReach * 2, thickness: 0.07, tessellation: 96 }, this.scene);
    const material = flat(this.scene, "throw-reach", "#ffffff");
    material.alpha = 0.55;
    ring.material = material;
    ring.isPickable = false;
    ring.position.set(from.x, (this.chunks ? worldHeight(this.chunks, from) : 0) + 0.04, from.z);
    return ring;
  }

  /** How many throws show (for the end-to-end tests). */
  throwsShown(): number {
    return this.throws?.count ?? 0;
  }

  /**
   * The room's throws, and its targets: each its foot (the parts lying low) still with the props, and the rest its own
   * mesh, rocking on the top of the foot when hit.
   */
  private showThrows(chunks: readonly PlacedChunk[]): void {
    const rocking = this.props.filter((prop) => targetKinds.has(prop.kind)).flatMap((prop) => {
      const ground = worldHeight(chunks, prop);
      const { foot, top, pivot } = rockingParts(propParts({ ...prop, x: 0, z: 0 }));
      const mesh = buildParts(this.scene, `target-${prop.kind}`, top, { moves: true });
      if (!mesh) return [];
      mesh.position.set(prop.x, ground + pivot, prop.z);
      const still = buildParts(this.scene, `target-foot-${prop.kind}`, foot.map((part) => ({ ...part, at: [part.at[0] + prop.x, part.at[1] + ground, part.at[2] + prop.z] as [number, number, number] })));
      if (still) still.isPickable = false;
      const { minimum, maximum } = mesh.getBoundingInfo().boundingBox;
      // Its face: high on it, where a throw at it splashes.
      return [{ x: prop.x, z: prop.z, radius: prop.radius, height: pivot + minimum.y + (maximum.y - minimum.y) * 0.6, mesh, hitAt: undefined }];
    });
    // The gardens' tanks and beds are targets too, that stand still: a throw goes into a tank's top, or bursts among a bed's leaves.
    this.throwTargets = [...rocking, ...(this.gardens?.targets ?? [])];
    this.throws = new ThrowShow(this.scene, {
      ground: (spot) => worldHeight(chunks, spot),
      cats: () => [...this.cats].map(([playerId, cat]) => ({ playerId, x: cat.root.position.x, z: cat.root.position.z })),
      catNode: (playerId) => this.cats.get(playerId)?.root,
      still: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
    }, this.throwTargets, projectileKindFor(this.weather.winter));
    // The last room's ring went with its scene.
    const from = this.reach?.from;
    this.reach = undefined;
    this.aimThrows(this.aimed, from);
  }

  /**
   * A tap while aiming: on a target, a throw at its middle; on another cat (or a fingertip from one, <near>), at it; else
   * at the spot of the floor or the prop under it, or past the floor's edge as a walk would go.
   */
  private aimTap(
    throwAt: (x: number, z: number) => void, hits: readonly PickingInfo[], ground: readonly (AbstractMesh | undefined)[],
    outside: (() => Spot | undefined) | undefined, near: string | undefined,
  ): void {
    const target = this.throwTargets.find((shown) => hits.some((pick) => pick.pickedMesh === shown.mesh));
    const catId = hits.map((pick) => catPlayerIdOf(pick.pickedMesh)).find((id) => id !== undefined && id !== this.playerId) ?? near;
    const cat = catId === undefined ? undefined : this.positionOf(catId);
    const point = hits.find((pick) => pick.pickedMesh && ground.includes(pick.pickedMesh))?.pickedPoint;
    const spot = target ?? cat ?? (point ? { x: point.x, z: point.z } : outside?.());
    if (spot) throwAt(spot.x, spot.z);
  }

  /**
   * Dresses the cat (its model, once drawn). Tapping any part of a cat, what it wears included, opens its card (the tap
   * decides whether the player's own cat takes it); its name's anchor never takes the pointer.
   */
  private dressOnScreen(cat: CatOnScreen, outfit: Outfit): void {
    cat.outfit = outfit;
    if (!cat.model) {
      return;
    }
    cat.model.dress(outfit);
    for (const mesh of cat.root.getChildMeshes(false)) {
      mesh.isPickable = mesh !== cat.anchor;
    }
  }

  // Tells whoever waits for the cat to stand somewhere (reached) that it does, or that it has stopped short of there.
  private awaitArrival(cat: CatOnScreen, moving: boolean, seconds: number): void {
    const { arrival } = cat;
    if (!arrival) return;
    const arrived = Math.hypot(cat.root.position.x - arrival.x, cat.root.position.z - arrival.z) <= there;
    arrival.still = moving ? 0 : arrival.still + seconds;
    if (!arrived && arrival.still < stopped) return;
    cat.arrival = undefined;
    arrival.done(arrived);
  }

  /** Points the cat at a new spot; whoever waited for it to reach another is told it won't. */
  private sendTo(cat: CatOnScreen, x: number, z: number): void {
    cat.target.set(x, 0, z);
    if (cat.arrival && Math.hypot(cat.arrival.x - x, cat.arrival.z - z) > there) {
      cat.arrival.done(false);
      cat.arrival = undefined;
    }
  }

  /**
   * Draws a room's exit: a doorway in the back wall with its door, or, at the way the room draws itself (a gate, a tunnel, a
   * flight of stairs), the light that falls out of it. Returns the meshes that a click can use to take the exit.
   */
  private drawDoor(door: DoorView, placed: DoorView, room: Pick<RoomSnapshot, "roomId" | "width" | "depth">, lift: number, at: TransformNode): AbstractMesh[] {
    const name = `door-${door.id}`;
    const doorway = hasDoorway(door, room, room.roomId);
    const taps = doorway ? this.drawDoorway(door, placed, room, at) : [];
    if (!doorway) this.lightWay(door, placed, lift, at, openLandscape(room.roomId));
    const high = cave(room.roomId) || door.stairs === true || inBuilding(door, room) ? 1.5 : 0.5;
    // Within the doorway so the sign stays below the room bar on short screens.
    const label = this.under(at, () => (doorway
      ? this.labelDoor(name, doorTitle(door, this.ninja, this.snowGem), door.x, 2.15, room.depth / 2 - 0.16)
      : this.labelDoor(name, doorTitle(door, this.ninja, this.snowGem), door.x, lift + high, door.z)));
    this.sealIfSealed(door, label, () => this.under(at, () => this.drawRope(name, door, doorway ? 0 : lift)));
    const opening = doorway ? undefined : this.under(at, () => this.doorOpening(name, door, lift));
    return [...taps, ...(opening ? [opening] : [])];
  }

  /** The doorway in the back wall (doorways.ts), onto a lit room or the outdoors, with its door. */
  private drawDoorway(door: DoorView, placed: DoorView, room: Pick<RoomSnapshot, "roomId" | "width" | "depth">, at: TransformNode): AbstractMesh[] {
    const name = `door-${door.id}`;
    const { frame, through, leaves, foot } = indoorDoorway(door, room);
    const drawn = [buildParts(this.scene, `${name}-frame`, frame, { moves: true }), buildParts(this.scene, `${name}-through`, through, { moves: true })].filter((mesh) => mesh !== undefined);
    for (const mesh of drawn) mesh.parent = at;
    const hung = this.doorways?.add(placed, at, {
      leaves, behind: leaves.length > 0 ? drawn[1] : undefined, sill: { x: foot.x, y: 0, z: foot.z - 0.05 }, turn: 0, width: doorOpen.width * 0.95, length: 2.6, glow: { colour: "#ffd48a", day: 0.5, night: 0.5, answer: 0.3 },
      outdoors: openLandscape(door.toRoomId) ? { ...doorOpen, at: { x: foot.x, y: 0, z: foot.z - 0.04 } } : undefined,
    });
    return [...drawn, ...(hung ?? [])];
  }

  /** A way out that has no doorway of its own (a gate, a bridge, stairs) is plain to see as it is: light comes over it only when it answers. */
  private lightWay(door: DoorView, placed: DoorView, lift: number, at: TransformNode, outside: boolean): void {
    const out = outwardOf(door.edge);
    // Out in the open it lies in the way out itself, under the gate or on the path beyond.
    const back = (door.back ?? door.radius) - 0.05 + (outside ? 0.7 : 0);
    const glow: Glow = { colour: "#ffd48a", day: 0, night: 0, answer: 0.5 };
    this.doorways?.add(placed, at, {
      leaves: [], open: true, sill: { x: door.x + out.x * back, y: lift, z: door.z + out.z * back }, turn: Math.atan2(out.x, out.z), width: halfWidthOf(door) * 2.2, length: outside ? 2 : back + door.radius + 1.2, glow,
    });
  }

  /**
   * What takes a tap on the drawn door itself, which is scenery and takes none: an unseen pane across the doorway, at the
   * back of the ground its door is entered from. None at the front of a room, where it would stand before all that is in it.
   */
  private doorOpening(name: string, door: DoorView, lift: number): AbstractMesh | undefined {
    const box = doorBox(door);
    if (!box || door.edge === "south") return undefined;
    const [height, thin] = [2.2, 0.05];
    const sideways = door.edge === "east" || door.edge === "west";
    const pane = CreateBox(`${name}${openingName}`, sideways ? { width: thin, height, depth: box.depth } : { width: box.width, height, depth: thin }, this.scene);
    const [out, back] = [outwardOf(door.edge), door.back ?? 0];
    pane.position.set(door.x + out.x * back, lift + height / 2, door.z + out.z * back);
    pane.visibility = 0;
    return pane;
  }

  /**
   * Whether the player is a ninja (they beat the Sensei): the doors only ninjas pass are drawn sealed to everyone else, a
   * rope across the way (and "(sealed)" in the name debug mode shows). Becoming one opens those of the room showing at once.
   */
  setNinja(ninja: boolean): void {
    this.ninja = ninja;
    this.unseal();
  }

  /** Whether the player holds the snow gem: the way into Tusk's cave is drawn sealed to everyone else, and opens once they do. */
  setSnowGem(snowGem: boolean): void {
    this.snowGem = snowGem;
    this.unseal();
  }

  // Opens the doors of the room showing that are no longer sealed to the player.
  private unseal(): void {
    for (const sealed of this.sealedDoors.filter((each) => !sealedTo(each.door, this.ninja, this.snowGem))) {
      for (const mesh of sealed.rope) mesh.dispose();
      sealed.label.text = sealed.door.toRoomName;
      this.sealedDoors.splice(this.sealedDoors.indexOf(sealed), 1);
    }
    for (const hatch of this.hatches.filter((each) => each.sealed && !sealedTo(each.door, this.ninja, this.snowGem))) {
      hatch.sealed = false;
      hatch.label.text = hatch.door.toRoomName;
    }
  }

  // Keeps what shows <door> sealed (<draw> it), and its name, to open it when the player becomes a ninja.
  private sealIfSealed(door: DoorView, label: TextBlock, draw: () => AbstractMesh[]): void {
    if (sealedTo(door, this.ninja, this.snowGem)) this.sealedDoors.push({ door, rope: draw(), label });
  }

  /**
   * A red rope across a sealed door (across the way through it: along the edge it is on) between two short posts, a
   * paper seal hanging from its middle. None take taps.
   */
  private drawRope(name: string, door: DoorView, lift: number): AbstractMesh[] {
    const half = door.radius;
    const along = door.edge === "east" || door.edge === "west" ? { x: 0, z: 1 } : { x: 1, z: 0 };
    const parts: AbstractMesh[] = [];
    for (const side of [-1, 1]) {
      const post = CreateBox(`${name}-post`, { width: 0.1, height: 0.62, depth: 0.1 }, this.scene);
      post.position.set(door.x + side * half * along.x, lift + 0.31, door.z + side * half * along.z);
      post.material = flat(this.scene, `${name}-post`, "#5a3a22");
      parts.push(post);
    }
    const rope = CreateBox(`${name}-rope`, { width: 0.07 + (half * 2 - 0.07) * along.x, height: 0.07, depth: 0.07 + (half * 2 - 0.07) * along.z }, this.scene);
    rope.position.set(door.x, lift + 0.5, door.z);
    rope.material = flat(this.scene, `${name}-rope`, "#c0392b");
    parts.push(rope);
    const seal = CreateBox(`${name}-rope-seal`, { width: 0.2, height: 0.3, depth: 0.03 }, this.scene);
    seal.position.set(door.x, lift + 0.3, door.z);
    seal.material = flat(this.scene, `${name}-rope-seal`, "#f4ead2");
    parts.push(seal);
    for (const part of parts) part.isPickable = false;
    return parts;
  }

  /** A colour of the ground, under winter's snow outdoors (weather.ts, snowy); as it is otherwise. */
  private snowed(hex: string): string {
    return this.snowy ? snowy(hex) : hex;
  }

  /**
   * The world's weather changed (WeatherChanged, or the page's own): what falls from now. True when the season turned,
   * which the room's ground and throws only show once it is drawn again.
   */
  setWeather(live: WeatherView | null | undefined): boolean {
    const next = this.weatherFrom(live);
    const turned = next.winter !== this.weather.winter;
    this.weather = next;
    this.weatherShow?.set(next);
    return turned;
  }

  /** The weather of the room showing, how many drops or flakes fall in it (none indoors), and the hour its outdoors is lit for. */
  get weatherShown(): { kind: string; winter: boolean; falling: number; snowy: boolean; projectile: string; hour: number } {
    return { hour: this.litHour(), kind: this.weather.kind, winter: this.weather.winter, falling: this.weatherShow?.shown ?? 0, snowy: this.snowy, projectile: projectileKindFor(this.weather.winter) };
  }

  /** The floor inside the outlines a look draws it in (RoomLook.floorShape), in one mesh. */
  private shapedFloor(outlines: readonly (readonly FloorPoint[])[], chunk: Pick<PlacedChunk, "width" | "depth">): Mesh {
    const data = new VertexData();
    const pieces = outlines.map((outline) => floorMesh(outline, chunk.width, chunk.depth));
    data.positions = pieces.flatMap((piece) => piece.positions);
    let first = 0;
    data.indices = pieces.flatMap((piece) => {
      const from = first;
      first += piece.positions.length / 3;
      return piece.indices.map((index) => index + from);
    });
    data.uvs = pieces.flatMap((piece) => piece.uvs);
    data.normals = data.positions.map((_, at) => (at % 3 === 1 ? 1 : 0));
    const floor = new Mesh("floor", this.scene);
    data.applyToMesh(floor);
    return floor;
  }

  /** A narrow strip of floor out of a room, in its colour, on a dark edge like a room's. */
  private drawFloorStrip(roomId: string, box: { x: number; z: number; width: number; depth: number }, colour: string): AbstractMesh {
    const rim = CreateGround("path-edge", { width: box.width + 0.08, height: box.depth + 0.08 }, this.scene);
    rim.position.set(box.x, -0.01, box.z);
    rim.material = flat(this.scene, "floor-edge", ink);
    rim.isPickable = false;
    const strip = CreateGround(`path-${roomId}`, { width: box.width, height: box.depth }, this.scene);
    strip.position.set(box.x, 0.001, box.z);
    strip.material = flat(this.scene, "floor", colour);
    return strip;
  }

  /** The way on over a path from a terrace, level with it: a carpet up to a building's sill. */
  private drawRaisedPath(roomId: string, { x, z, width, depth, height, colour }: RaisedPath): AbstractMesh {
    const strip = CreateGround(`path-${roomId}-raised`, { width, height: depth }, this.scene);
    strip.position.set(x, height, z);
    strip.material = flat(this.scene, "floor", this.snowed(colour ?? "#c9b58e"));
    return strip;
  }

  /** A ramp: its sloping top, painted like the ground it climbs from, and its darker sides, or a mountain's grass, rock and earth. All tappable as floor. */
  private drawRamp(roomId: string, terrace: TerraceView): Mesh[] {
    if (isSummit(terrace)) return this.drawSummit(roomId, terrace);
    const drawn = rampMesh(terrace);
    const { positions } = drawn;
    const part = (indices: number[], colour: string, turf: boolean): Mesh => {
      const mesh = new Mesh(`terrace-${roomId}`, this.scene);
      const data = new VertexData();
      data.positions = positions;
      data.indices = indices;
      if (turf) {
        data.uvs = positions.flatMap((value, at) => (at % 3 === 1 ? [] : [value / turfTile]));
      }
      data.applyToMesh(mesh);
      const material = turf
        ? painted(this.scene, "terrace-ramp", `turf${colour}`, textureSize(turfTile, turfTile, turfPixelsPerMetre),
          (brush, scale) => paintTurf(brush, turfTile, scale, colour, seeded(colour.length * 977 + parseInt(colour.slice(1), 16))), { u: 1, v: 1 }, this.snowy)
        : flat(this.scene, "terrace-ramp", this.snowed(colour));
      material.backFaceCulling = false;
      mesh.material = material;
      return mesh;
    };
    return rampParts(terrace, drawn).map(({ indices, colour, turf }) => part(indices, colour, turf));
  }

  /** The top of the island, each ramp of it one mesh. Tappable as floor. */
  private drawSummit(roomId: string, terrace: TerraceView): Mesh[] {
    const { positions, colours } = summitMesh(terrace, this.snowy);
    const data = new VertexData();
    data.positions = positions.map((value, i) => (i % 3 === 1 ? value + summitLift : value));
    data.colors = colours;
    data.indices = Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
    const mesh = meshOf(this.scene, `terrace-${roomId}`, data);
    return mesh ? [mesh] : [];
  }

  /** A room's raised ground, all of it tapped as floor: its ramps, and the steps of the rest. */
  private drawTerraces(chunk: PlacedChunk): Mesh[] {
    const terraces = chunk.terraces ?? [];
    const steps = this.drawSteps(chunk.roomId, terraces.filter((terrace) => !terrace.slope));
    return [...terraces.filter((terrace) => terrace.slope).flatMap((terrace) => this.drawRamp(chunk.roomId, terrace)), ...(steps ? [steps] : [])];
  }

  /**
   * The steps of <terraces>, one mesh for all their blocks (tapped as floor) and one for their dark edges, however many there
   * are: each a block of paving, a shade apart from the next so they read as steps.
   */
  private drawSteps(roomId: string, terraces: readonly TerraceView[]): Mesh | undefined {
    const blocks: VertexData[] = [];
    const edges: VertexData[] = [];
    for (const terrace of terraces) {
      const steps = slabs(terrace);
      steps.forEach((slab, index) => {
        edges.push(...stepEdges(slab, terrace.edge));
        const stepColour = slab.colour ?? (index % 2 === 0 ? "#e3d8bd" : "#efe6d0");
        blocks.push(slabShape(slab, 0, slab.top, index === steps.length - 1 ? this.snowed(slab.colour ?? "#c9b58e") : stepColour));
      });
    }
    const drawn = (name: string, [first, ...rest]: VertexData[]) => meshOf(this.scene, name, first?.merge(rest, true));
    const rim = drawn("terrace-edge", edges);
    if (rim) {
      rim.isPickable = false;
      standsTall(rim);
    }
    return drawn(`terrace-${roomId}`, blocks);
  }

  /** The floor's dark edge, a little larger and just below it. Not renderOutline, whose pass, from far off (a narrow
   * screen backs the camera away), covered whatever lay flat on the floor, the pond. A room marked in the preview has a wide pink one, and its name. */
  private drawEdge(chunk: PlacedChunk, marked: boolean, shaped: boolean): void {
    // Open countryside and caves have no dark rim: their floors melt into what is round them, so the room isn't a visible rectangle.
    // Nor has a floor drawn in outlines of its own, where the rim would show through what is cut out of it (a stairwell).
    if (!openLandscape(chunk.roomId) && !cave(chunk.roomId) && !shaped) {
      const rim = CreateGround("floor-edge", { width: chunk.width + 0.08, height: chunk.depth + 0.08 }, this.scene);
      rim.position.set(chunk.x, -0.01, chunk.z);
      rim.material = flat(this.scene, "floor-edge", ink);
      rim.isPickable = false;
    }
    if (!marked) {
      return;
    }
    // On top of the floors, inside the room's bounds: a floor that touches this one can't cover it. Drawn over everything, since a raised terrace (a hill) would hide the strip.
    const pink = flat(this.scene, "room-outline", "#ff3b8b");
    for (const strip of outlineStrips(chunk, outlineWidth)) {
      const bar = CreateBox("room-outline", { width: strip.width, height: 0.04, depth: strip.depth }, this.scene);
      bar.position.set(strip.x, 0.03, strip.z);
      bar.material = pink;
      bar.isPickable = false;
      bar.renderingGroupId = 1;
    }
    this.nameRoom(chunk);
  }

  private nameRoom(chunk: PlacedChunk): void {
    const anchor = CreateBox(`room-anchor-${chunk.roomId}`, { size: 0.01 }, this.scene);
    anchor.position.set(chunk.x, 0.3, chunk.z);
    anchor.isVisible = false;
    anchor.isPickable = false;
    const label = new TextBlock(`room-name-${chunk.roomId}`, chunk.name);
    label.color = "#ff3b8b";
    label.fontSize = 26;
    label.fontWeight = "bold";
    label.outlineColor = "white";
    this.inkLines(label, 5);
    this.gui?.addControl(label);
    label.linkWithMesh(anchor);
  }

  /** Where a door leads, written over it in debug mode alone: what is drawn there says there is a door, not its name. */
  private labelDoor(name: string, title: string, x: number, y: number, z: number): TextBlock {
    const anchor = CreateBox(`${name}-anchor`, { size: 0.01 }, this.scene);
    anchor.position.set(x, y, z);
    anchor.isVisible = false;
    anchor.isPickable = false;
    const label = new TextBlock(`${name}-label`, title);
    label.color = ink;
    label.fontSize = 14;
    label.fontWeight = "bold";
    label.outlineColor = "white";
    this.inkLines(label, 3);
    this.gui?.addControl(label);
    label.linkWithMesh(anchor);
    label.isVisible = hitboxes.on;
    this.doorLabels.push({ label, anchor, length: title.length });
    return label;
  }

  /**
   * Draws a door that is a hatch or a ladder (hatches.ts) as its design, under <at> (the room's middle), facing its way:
   * what stays put, and the lid on a hinge of its own, which <swingHatches> opens. Returns the meshes a tap can use to go through.
   */
  private drawHatch(door: DoorView, placed: DoorView, lift: number, at: TransformNode): AbstractMesh[] {
    const design = door.hatch ? designOf(door.hatch) : undefined;
    const name = `hatch-${door.id}`;
    const root = new TransformNode(name, this.scene);
    root.parent = at;
    root.position.set(door.x, lift, door.z);
    root.rotation.y = door.hatchFacing ?? 0;
    if (design && isDoorFront(door.hatch)) return this.drawDoorFront(door, placed, design, root, lift);
    const { fixed, lid, hinge } = hatchParts(design ?? { parts: [] });
    const meshes: AbstractMesh[] = [];
    const still = buildParts(this.scene, `${name}-base`, fixed, { moves: true });
    if (still) {
      still.parent = root;
      meshes.push(still);
    }
    let hinged: TransformNode | undefined;
    const cover = buildParts(this.scene, `${name}-lid`, partsFrom(lid, hinge), { moves: true });
    if (cover) {
      hinged = new TransformNode(`${name}-hinge`, this.scene);
      hinged.parent = root;
      hinged.position.set(hinge.x, 0, hinge.z);
      cover.parent = hinged;
      meshes.push(cover);
    }
    const top = Math.max(1.2, ...fixed.map((part) => part.at[1]));
    const label = this.under(at, () => this.labelDoor(name, doorTitle(door, this.ninja, this.snowGem), door.x, lift + Math.min(top, 2.2), door.z));
    for (const mesh of meshes) {
      this.hatchMeshes.set(mesh, placed.id);
    }
    if (!isSecretWay(door)) this.lightWay(door, placed, lift, at, this.outdoorsHere);
    this.hatches.push({ door: placed, hinge: hinged, openness: 0, label, sealed: sealedTo(door, this.ninja, this.snowGem), root });
    // A waiting chair swings about the top of its hanger.
    if (isChairlift(door)) root.setPivotPoint(new Vector3(0, chairHangsFrom, 0));
    // Its rope across its foot, where a cat stands to go through.
    this.sealIfSealed(door, label, () => this.under(at, () => this.drawRope(name, door, lift)));
    return meshes;
  }

  /** Draws the front of a doorway (doorways.ts) where the room has one of its own: what is seen through it, its leaves, and the light out of it. */
  private drawDoorFront(door: DoorView, placed: DoorView, design: PropDesign, root: TransformNode, lift: number): AbstractMesh[] {
    const name = `door-${door.id}`;
    const { through, before } = throughAndBefore(design.parts);
    const [opening] = design.parts;
    const [width, height] = opening?.shape === "box" ? [opening.width, opening.height] : [door.radius * 2, 2];
    const foot = { x: opening?.at[0] ?? 0, y: (opening?.at[1] ?? 0) - height / 2, z: (opening?.at[2] ?? 0) - 0.04 };
    // Indoors, a door out shows the outdoors as it is; anything else shows the room behind it, which is lit whatever the hour.
    const out = openLandscape(door.toRoomId) && !this.outdoorsHere;
    const own = out && through.length > 1;
    const seen = this.doorways?.lit(`${name}-through`, out ? through.slice(0, 1) : through, root);
    if (seen) {
      seen.isPickable = true;
      // Its own view is drawn as the hour has it (Doorways), in the same place: this one only takes the taps.
      if (own) seen.visibility = 0;
    }
    const front = buildParts(this.scene, `${name}-front`, before, { moves: true, snow: this.snowy });
    if (front) front.parent = root;
    const hung = this.doorways?.add(placed, root, {
      leaves: leavesOf(design, door.hatchFacing ?? 0), sill: { ...foot, y: Math.max(0, foot.y - 0.5) }, turn: 0, width, length: 2.2, glow: { colour: opening?.colour ?? "#ffd48a", day: 0.28, night: 0.85, answer: 0.35 },
      outdoors: out && !own ? { width, height, at: foot } : undefined,
      seen: own ? through : undefined, behind: seen, glazed: this.outdoorsHere,
    });
    const over = root.parent;
    const label = this.under(over instanceof TransformNode ? over : root, () => this.labelDoor(name, doorTitle(door, this.ninja, this.snowGem), door.x, lift + 1.5, door.z));
    this.sealIfSealed(door, label, () => this.under(over instanceof TransformNode ? over : root, () => this.drawRope(name, door, lift)));
    return [seen, front, ...(hung ?? [])].filter((mesh) => mesh !== undefined);
  }

  /** The player's cat is on its way through <door> (DoorWalks), which stands open for it; none, any more. */
  openFor(door: DoorView | undefined): void {
    this.sentTo = door;
  }

  private isSentTo(door: DoorView): boolean {
    return this.sentTo !== undefined && sameDoor(this.sentTo, door);
  }

  /** Swings each hatch's lid towards open or shut: open while pointed at, its button focused, or the player's cat on it. */
  private swingHatches(seconds: number): void {
    const cat = this.playerId === undefined ? undefined : this.positionOf(this.playerId);
    this.swaySeconds += seconds;
    const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    for (const hatch of this.hatches) {
      if (isChairlift(hatch.door)) hatch.root.rotation.z = swayOf(this.swaySeconds, still);
      if (!hatch.hinge) continue;
      // A secret one opens for a cat sent down it, never for one that happens to stand there.
      const wanted = !isSecretWay(hatch.door) || this.isSentTo(hatch.door);
      const catOnIt = wanted && cat !== undefined && Math.hypot(cat.x - hatch.door.x, cat.z - hatch.door.z) <= hatch.door.radius + 0.3;
      const open = hatchOpening.isOpen(hatch.door.id, catOnIt);
      // A sealed one stays shut.
      hatch.openness = swingTowards(hatch.openness, open && !hatch.sealed, seconds);
      hatch.hinge.rotation.y = hatch.openness * hatchSwing;
    }
  }

  /** The doors' names, shown in debug mode alone: those that would draw over each other on screen are stacked, the left-most lowest. */
  private stackDoorLabels(): void {
    for (const { label } of this.doorLabels) label.isVisible = hitboxes.on;
    if (!hitboxes.on) return;
    // The anchor's place in the world (a door under a room's node has its own spot in that room), not its spot in the room.
    const shown = this.doorLabels.map((door) => ({ door, at: this.project(door.anchor.getAbsolutePosition()) }));
    const placed = shown.filter((item): item is { door: (typeof item)["door"]; at: { x: number; y: number } } => item.at !== undefined);
    const kept = placed.map(({ door, at }) => {
      const width = door.length * labelCharWidth;
      // In the page's own pixels, as the names are laid out.
      return { door, name: { x: at.x, y: at.y, width } };
    });
    const levels = stackLevels(kept.map(({ name }) => name));
    kept.forEach(({ door }, index) => {
      door.label.linkOffsetY = -(levels[index] ?? 0) * labelLineHeight;
    });
  }

  // Draws the cat of <playerId> on the chairlift, sitting, if it is riding; false once it walks again.
  private stepRider(playerId: string, cat: CatOnScreen, seconds: number, now: number): boolean {
    if (this.rideState?.playerId !== playerId) return false;
    this.seatRider(cat, seconds);
    if (!this.rideState) return false;
    this.drawLook(playerId, cat, false, now, "sit");
    return true;
  }

  private step(seconds: number): void {
    const now = performance.now();
    this.stepBall(seconds, now);
    for (const [playerId, cat] of this.cats) {
      if (this.stepRider(playerId, cat, seconds, now)) continue;
      const raised = this.chunks ? worldHeight(this.chunks, cat.root.position) : 0;
      cat.root.position.y += (raised - cat.root.position.y) * Math.min(1, seconds * climbSpeed);
      const offset = cat.target.subtract(cat.root.position);
      offset.y = 0;
      const distance = offset.length();
      let moving = distance > 0.01;
      if (this.ice && onFloor(cat.root.position, this.ice)) {
        const glide = slide(cat.slide ?? { x: 0, z: 0 }, cat.root.position, cat.target, walkSpeed, seconds);
        cat.slide = glide;
        cat.root.position.x += glide.x * seconds;
        cat.root.position.z += glide.z * seconds;
        moving = Math.hypot(glide.x, glide.z) > 0.3;
        if (moving) {
          cat.root.rotation.y = facing(glide.x, glide.z);
        }
      } else if (moving) {
        cat.slide = undefined;
        const stride = Math.min(distance, walkSpeed * seconds);
        cat.root.position.addInPlace(offset.scale(stride / distance));
        cat.root.rotation.y = facing(offset.x, offset.z);
      }
      this.awaitArrival(cat, moving, seconds);
      this.drawLook(playerId, cat, moving, now);
    }
    this.frogs?.step(seconds, (ownerId) => {
      const cat = this.cats.get(ownerId);
      return cat && { at: { x: cat.root.position.x, z: cat.root.position.z }, to: { x: cat.target.x, z: cat.target.z }, facing: cat.root.rotation.y };
    }, this.playerId === undefined ? undefined : this.positionOf(this.playerId));
  }

  private stepBall(seconds: number, now: number): void {
    const { ball, ballMesh } = this;
    if (!ball || !ballMesh) {
      return;
    }
    ball.drawn = followBall(ball.drawn, ball.told, Math.min(0.3, (now - ball.at) / 1000), seconds, this.boards);
    const lift = this.chunks ? worldHeight(this.chunks, ball.drawn) : 0;
    ballMesh.position.set(ball.drawn.x, lift, ball.drawn.z);
  }

  /** Brings the cat's animation and bubble in line with its look. */
  private drawLook(playerId: string, cat: CatOnScreen, moving: boolean, now: number, held?: Pose): void {
    const { look } = cat;
    const doing = { moving, pose: held ?? look.pose, waving: look.wavingAt(now), meowing: false };
    const meow = cat.meow.next(look.meows, look.meowingAt(now), animationFor(doing));
    cat.model?.play(animationFor({ ...doing, meowing: meow.show }), meow.restart);

    const text = cat.look.bubbleAt(now);
    if (text !== cat.bubble?.text) {
      cat.bubble?.box.dispose();
      cat.bubble = text === undefined ? undefined : { box: this.bubble(playerId, cat, text), text };
    }
  }

  private bubble(playerId: string, cat: CatOnScreen, text: string): Rectangle {
    const box = new Rectangle(`bubble-${playerId}`);
    box.adaptWidthToChildren = true;
    box.adaptHeightToChildren = true;
    box.cornerRadius = 12;
    this.inkLines(box, 2);
    box.color = ink;
    box.background = "white";
    // Broken into lines a phone has room for: a long chat line would run off its screen.
    const wrapped = wrapBubble(text);
    const line = new TextBlock(`bubble-text-${playerId}`, wrapped);
    line.resizeToFit = true;
    line.textWrapping = false;
    line.fontSize = 15;
    line.color = ink;
    line.paddingLeft = line.paddingRight = "10px";
    line.paddingTop = line.paddingBottom = "6px";
    box.addControl(line);
    this.gui?.addControl(box);
    box.linkWithMesh(cat.anchor);
    // Hung by its bottom, just over the name: a bubble of several lines grows upwards, never over the name or the head.
    box.linkOffsetY = bubbleOffsetY(wrapped.split("\n").length);
    return box;
  }
}

/** The boards of the pitch among the rooms showing: the one with a ball or a puck. */
function boardsAmong(chunks: readonly PlacedChunk[]): Boards | undefined {
  const pitch = chunks.find((chunk) => chunk.props.some((prop) => movingKinds.has(prop.kind)));
  return pitch && boardsOf(pitch);
}

/** What a cat in a room wears. */
function outfitOf(cat: CatView): Outfit {
  return outfitFrom(cat);
}

/** The player whose cat a picked mesh is part of (a cat's root carries the ID), if any. */
export function catPlayerIdOf(mesh: BabylonNode | null | undefined): string | undefined {
  for (let node = mesh; node; node = node.parent) {
    const id: unknown = (node.metadata as { catPlayerId?: unknown } | null)?.catPlayerId;
    if (typeof id === "string") {
      return id;
    }
  }
  return undefined;
}

const outlineWidth = 0.6;

/** The four strips (centre and size, in metres) of a room's outline, all inside its bounds. */
export function outlineStrips(chunk: PlacedChunk, thickness: number): { x: number; z: number; width: number; depth: number }[] {
  const halfWidth = chunk.width / 2;
  const halfDepth = chunk.depth / 2;
  const half = thickness / 2;
  const sideDepth = chunk.depth - thickness * 2;
  return [
    { x: chunk.x, z: chunk.z + halfDepth - half, width: chunk.width, depth: thickness },
    { x: chunk.x, z: chunk.z - halfDepth + half, width: chunk.width, depth: thickness },
    { x: chunk.x + halfWidth - half, z: chunk.z, width: thickness, depth: sideDepth },
    { x: chunk.x - halfWidth + half, z: chunk.z, width: thickness, depth: sideDepth },
  ];
}

/** What the unseen pane across a drawn door (doorOpening) is called, after its door. */
const openingName = "-opening";
const labelCharWidth = 9;
const labelLineHeight = 18;

/** How many lines up each name must sit to clear the names already placed to its left: names are centred on (x, y) and as wide as <width>. */
export function stackLevels(names: { x: number; y: number; width: number }[]): number[] {
  const levelOf = new Map<{ x: number; y: number; width: number }, number>();
  const placed: { x: number; y: number; width: number }[] = [];
  for (const name of [...names].sort((a, b) => a.x - b.x)) {
    let level = 0;
    while (placed.some((other) => levelOf.get(other) === level
      && Math.abs(other.x - name.x) < (other.width + name.width) / 2 && Math.abs(other.y - name.y) < labelLineHeight)) {
      level++;
    }
    levelOf.set(name, level);
    placed.push(name);
  }
  return names.map((name) => levelOf.get(name) ?? 0);
}

/** How far a room's ground reaches past its edges, fading, in the open world: about as far as the camera sees. */
const groundBlend = 40;

/** How far a ground patch fades out past its edges: a room's over <groundBlend> metres into its neighbour's; the one under the whole world over far more, so that within sight it is still nearly whole and meets the sky at the horizon, not as an edge. */
export function groundBlendOf(wholeWorld: boolean): number {
  return wholeWorld ? worldGroundBlend : groundBlend;
}

const worldGroundBlend = 120;

/** The patch the ground of <chunk> is drawn on: the one under every room (the base ground's), fading out long, or a room's own, fading out short. */
export function groundPatchOf(chunk: PlacedChunk, baseGround: PlacedChunk, world: PlacedChunk[]): { chunk: PlacedChunk; wholeWorld: boolean } {
  if (chunk !== baseGround) {
    return { chunk, wholeWorld: false };
  }
  const { minX, maxX, minZ, maxZ } = worldBounds(world);
  return { chunk: { ...chunk, x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, width: maxX - minX, depth: maxZ - minZ }, wholeWorld: true };
}

/** The room whose ground lies under the whole open world: the one most of the placed rooms' area has, so no room's ground (the arrival room's street) runs on past the world's edge. */
function groundChunkOf(chunks: PlacedChunk[], arrival: PlacedChunk): PlacedChunk {
  const groups: { chunk: PlacedChunk; area: number }[] = [];
  for (const chunk of chunks) {
    const ground = lookOf(chunk.roomId, chunk.look).ground;
    if (!ground) {
      continue;
    }
    const group = groups.find((g) => sameGround(ground, lookOf(g.chunk.roomId, g.chunk.look).ground));
    if (group) {
      group.area += chunk.width * chunk.depth;
    } else {
      groups.push({ chunk, area: chunk.width * chunk.depth });
    }
  }
  return groups.reduce((best, g) => (g.area > best.area ? g : best), { chunk: arrival, area: 0 }).chunk;
}

/** Whether two grounds look the same: the same colour and painting. */
function sameGround(a: NonNullable<ReturnType<typeof lookOf>["ground"]>, b: ReturnType<typeof lookOf>["ground"]): boolean {
  return b !== undefined && a.colour === b.colour && a.paint === b.paint;
}

export interface Feathers { west: number; east: number; south: number; north: number }

/** How far a room's ground fades out past each side: `max` metres, but only as far as the nearest room of another ground beyond that side, so a sea's blue never washes over the land next to it. */
export function shoreFeathers(chunk: PlacedChunk, unlike: PlacedChunk[], max: number): Feathers {
  const [minX, maxX, minZ, maxZ] = [chunk.x - chunk.width / 2, chunk.x + chunk.width / 2, chunk.z - chunk.depth / 2, chunk.z + chunk.depth / 2];
  const feathers = { west: max, east: max, south: max, north: max };
  for (const other of unlike) {
    const [oMinX, oMaxX, oMinZ, oMaxZ] = [other.x - other.width / 2, other.x + other.width / 2, other.z - other.depth / 2, other.z + other.depth / 2];
    const sharesZ = oMinZ < maxZ && oMaxZ > minZ;
    const sharesX = oMinX < maxX && oMaxX > minX;
    if (sharesZ && oMinX >= maxX) feathers.east = Math.min(feathers.east, Math.max(1, oMinX - maxX));
    if (sharesZ && oMaxX <= minX) feathers.west = Math.min(feathers.west, Math.max(1, minX - oMaxX));
    if (sharesX && oMinZ >= maxZ) feathers.north = Math.min(feathers.north, Math.max(1, oMinZ - maxZ));
    if (sharesX && oMaxZ <= minZ) feathers.south = Math.min(feathers.south, Math.max(1, minZ - oMaxZ));
  }
  return feathers;
}

/** <fadeAt> with a width of fade for each side (as fractions of the patch): (u) runs west to east, (v) south to north. */
export function fadeAtSides(u: number, v: number, feather: Feathers): number {
  const edge = Math.min(u / feather.west, (1 - u) / feather.east, v / feather.south, (1 - v) / feather.north);
  return Math.round(255 * Math.max(0, Math.min(1, edge)));
}

/** How much of a room's ground shows (0 to 255) at a spot of its patch: all of it over the room, fading to none at the patch's edge. (u, v) run 0 to 1 across the patch; (feather) is the fade's width in the same units. */
export function fadeAt(u: number, v: number, featherU: number, featherV: number): number {
  const edge = Math.min(Math.min(u, 1 - u) / featherU, Math.min(v, 1 - v) / featherV);
  return Math.round(255 * Math.max(0, Math.min(1, edge)));
}

/**
 * What a tap on the pond is: nothing if nothing it went through is the pond's water or jetty; else the nearest of them
 * (a jetty carries the spot to fish from), except that a tap through the player's own cat standing on a jetty is the cat's.
 */
export function pondTapped(
  meshes: readonly (AbstractMesh | null | undefined)[], ponds: ReadonlySet<AbstractMesh>, jetties: ReadonlyMap<AbstractMesh, Spot>, onOwnCat: boolean,
): { stand: Spot | undefined } | undefined {
  const first = meshes.find((mesh) => mesh && ponds.has(mesh));
  const stand = first ? jetties.get(first) : undefined;
  return first && !(onOwnCat && stand) ? { stand } : undefined;
}

/** The room drawn on its own; none in the open world. */
function aloneIn(inWorld: boolean, arrival: PlacedChunk): string | undefined {
  return inWorld ? undefined : arrival.roomId;
}

/** Whether a room is drawn outdoors (the open world, or a room alone with ground round it): lit by the hour, under the weather. */
function outdoors(inWorld: boolean, arrival: PlacedChunk): boolean {
  return inWorld || lookOf(arrival.roomId, arrival.look).ground !== undefined;
}

function flat(scene: Scene, name: string, hex: string): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.disableLighting = true;
  material.emissiveColor = Color3.FromHexString(hex);
  return material;
}

// On a phone little is kept, or the browser shuts the page down as the cat travels (phone.ts).
const onPhone = isPhone();
// The rooms' paintings, by what they show (<key> and size): those of the room showing and the three shown before it. A phone
// keeps none: once the room is drawn its textures are on the graphics card, and the canvases give their pixels back
// (a picture lost there loads the page anew: lostPicture.ts).
const paintings = new RecentRooms<ICanvas>(4);
const emptied = (canvas: ICanvas): void => { canvas.width = canvas.height = 0; };
// The shapes of the rooms' props and backdrops, by the parts they are built of, kept the same way (two rooms' on a phone); null for none.
const shapes = new RecentRooms<VertexData | null>(onPhone ? 2 : 4);

/** How wide the open world's rooms are cut up to be drawn, in metres. */
const pieceSize = 18;

/**
 * A room's still parts as they are drawn: in one mesh for a room alone (with its <walls>); out in the open world (<cut>), where a
 * screen shows a corner of a room, in pieces, so the rest of it costs nothing.
 */
function inPieces(parts: readonly Part[], cut: boolean, walls: readonly Part[] = []): Part[][] {
  if (!cut) return [[...walls, ...parts]];
  const pieces = new Map<string, Part[]>(walls.length > 0 ? [["walls", [...walls]]] : []);
  for (const part of parts) {
    const key = `${Math.floor(part.at[0] / pieceSize)} ${Math.floor(part.at[2] / pieceSize)}`;
    const piece = pieces.get(key);
    if (piece) piece.push(part);
    else pieces.set(key, [part]);
  }
  return [...pieces.values()];
}

/** buildParts, from the shape built for the same parts before if a recent room built it. */
function buildKept(scene: Scene, name: string, parts: readonly Part[], snow = false): Mesh | undefined {
  // A shape missing a mesh that hasn't come is not kept: it is whole the next time it is drawn.
  if (parts.some((part) => part.shape === "model" && !modelData(part.model))) return buildParts(scene, name, parts, { snow, unseen: false });
  const shape = shapes.get(shortKey(`${name}${snow ? "/snow" : ""}:${JSON.stringify(parts)}`), () => packed(withoutUnseen(mergeParts(parts, undefined, snow))) ?? null);
  return meshOf(scene, name, shape ?? undefined);
}

/**
 * A flat material painted by <paint> onto a canvas <size.width> by <size.height> pixels (<size.scale> to the metre),
 * shown as it is, unlit; once across its mesh, or <repeat> times each way, under winter's snow (<snow>: weather.ts,
 * snowCover). The painting is kept by <key> and painted only the first time.
 */
function painted(scene: Scene, name: string, key: string, size: { width: number; height: number; scale: number },
  paint: (brush: Brush, scale: number) => void, repeat?: { u: number; v: number }, snow = false): StandardMaterial {
  const canvas = paintings.get(`${key}${snow ? "/snow" : ""}@${size.width}x${size.height}`, () => {
    // Sides of powers of two (for WebGL1's mipmaps), painted stretched to fill them: the mesh shows it unstretched.
    const [width, height] = [powerOfTwo(size.width), powerOfTwo(size.height)];
    const made = scene.getEngine().createCanvas(width, height);
    const brush = made.getContext("2d") as unknown as Brush;
    brush.scale(width / size.width, height / size.height);
    paint(brush, size.scale);
    if (snow) snowCover(brush as unknown as SnowBrush, size.width, size.height, size.scale, 1, { width, height });
    return made;
  });
  // The texture draws from the kept canvas, and leaves it be when the room's scene is disposed.
  const texture = new DynamicTexture(name, canvas, scene, true);
  if (repeat) {
    // A dynamic texture clamps at its edges unless told otherwise.
    texture.wrapU = texture.wrapV = DynamicTexture.WRAP_ADDRESSMODE;
    texture.uScale = repeat.u;
    texture.vScale = repeat.v;
  }
  texture.update();
  const material = new StandardMaterial(name, scene);
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  material.diffuseTexture = texture;
  return material;
}

