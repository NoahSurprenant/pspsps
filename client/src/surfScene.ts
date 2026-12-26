// The surfing game in 3D: the wave seen side on, as the run is ridden (surf.ts). The camera looks straight at the stage,
// so a point on the screen is the same point on the stage the pointer steers by (surfControls.ts). The face of the wave
// fills everything below its lip; the curl rolls in from the left, a see-through barrel the cat rides inside while it
// shoots the tube; the cat stands on its board in front of the face, side on, doing what its tricks are.
import "@babylonjs/core/Rendering/outlineRenderer";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Cat, type CatAnimation, type Outfit } from "./cat";
import { comboIndexOf, type SurfRide } from "./surf";
import { shownStage } from "./surfControls";

const ink = "#241c2e";
/** How far the camera stands back from the stage. */
const back = 14;
/** The cat and its board stand this far in front of the face. */
const riderZ = -0.7;
/** The curl's edge, from where the reference keeps the wave: 1510 pixels right of it. */
const curlOffset = 1510;
/** How far down the face the trough is, in units (a hundred pixels each): just past the deepest a cat may ride. */
const troughDepth = 4.35;

/** How far back of the curl's leading edge its curtain is, at <down> of the way from the crest (0) to the trough (1). */
function curlEdgeBack(down: number): number {
  return 2.2 * down ** 1.6;
}

/** A stage point (in hundredths of a pixel) in the scene: a pixel is a hundredth of a unit, and up is up. */
export function sceneAt(x: number, y: number): { x: number; y: number } {
  return { x: x / 10000, y: -y / 10000 };
}

/** Where the curl's edge is on the stage, in pixels, for a ride. */
export function curlAt(ride: Pick<SurfRide, "waveX">): number {
  return ride.waveX / 100 + curlOffset;
}

const basicClips: Readonly<Record<string, CatAnimation>> = { wave: "wave", lie: "sit", dance: "dance" };

/** How each combo looks, in the order of combos (surf.ts): its two tricks at once. */
const comboPoses: readonly { clip: CatAnimation; upsideDown: boolean }[] = [
  { clip: "wave", upsideDown: true }, { clip: "sit", upsideDown: true }, { clip: "dance", upsideDown: true },
  { clip: "dance", upsideDown: false }, { clip: "dance", upsideDown: false }, { clip: "sit", upsideDown: false },
];

/** What the cat does on its board for the trick it is doing. */
export function poseOf(ride: Pick<SurfRide, "trickType" | "phase" | "stabilizing" | "grinding">): { clip: CatAnimation; upsideDown: boolean } {
  if (ride.phase === "wipeout" || ride.phase === "respawn") return { clip: "sleep", upsideDown: false };
  const type = ride.trickType;
  const combo = comboPoses[comboIndexOf(type)];
  if (combo) return combo;
  const basic = /^(wave|lie|hand|dance)/.exec(type)?.[1];
  if (basic === "hand") return { clip: "idle", upsideDown: true };
  if (basic) return { clip: basicClips[basic] ?? "idle", upsideDown: false };
  return { clip: ride.stabilizing || ride.grinding ? "meow" : "idle", upsideDown: false };
}

export class SurfScene {
  readonly camera: FreeCamera;
  private readonly cat: Cat;
  private readonly rider: TransformNode;
  private readonly body: TransformNode;
  private readonly board: TransformNode;
  private readonly face: TransformNode;
  private readonly streaks: Mesh[];
  private readonly lumps: Mesh[];
  private readonly foam: Mesh[];
  private readonly curl: TransformNode;
  private readonly curlSpray: Mesh[];
  private readonly spray: Mesh[];
  private readonly splash: Mesh[];
  private readonly ice: TransformNode[];
  private readonly hazard: TransformNode;
  private readonly shark: TransformNode;
  private readonly far: TransformNode;
  private readonly storm: Mesh[];
  private readonly materials = new Map<string, StandardMaterial>();

  constructor(private readonly scene: Scene, model: AssetContainer, outfit: Outfit, private readonly still = false) {
    scene.clearColor = Color4.FromHexString("#9fdcf5ff");
    this.camera = new FreeCamera("surf-camera", new Vector3(3.8, -2.4, -back), scene);
    this.camera.setTarget(new Vector3(3.8, -2.4, 0));
    this.camera.minZ = 0.5;

    this.far = this.horizon();
    this.face = this.waveFace();
    // Water rushing up the face: long thin streaks, tipped up toward the curl.
    this.streaks = Array.from({ length: 26 }, (_, n) => {
      const streak = this.box(`streak${n}`, 0.8 + (n % 4) * 0.45, 0.035, 0.02, n % 3 === 0 ? "#e6fbff" : "#b5e9f5", this.face, false);
      streak.rotation.z = 0.08 + (n % 3) * 0.04;
      return streak;
    });
    // The rolling lip: lumps of water along the crest, each a little different, drifting by as the cat goes.
    this.lumps = Array.from({ length: 30 }, (_, n) => {
      const lump = this.ball(`lump${n}`, 0.5 + ((n * 7) % 5) * 0.06, n % 2 === 0 ? "#9eeaf2" : "#86e0ec", this.face, false);
      lump.scaling.set(1.8, 0.75, 0.9);
      return lump;
    });
    this.foam = Array.from({ length: 60 }, (_, n) => {
      const puff = this.ball(`foam${n}`, 0.1 + ((n * 7) % 5) * 0.03, "#ffffff", this.face, n % 4 === 0);
      puff.position.z = -0.42;
      return puff;
    });
    this.curl = this.barrel();
    this.curlSpray = Array.from({ length: 18 }, (_, n) => this.ball(`curl-spray${n}`, 0.08 + (n % 3) * 0.04, "#f6feff", undefined, false));
    this.splash = Array.from({ length: 14 }, (_, n) => this.ball(`splash${n}`, 0.16 + (n % 3) * 0.08, "#ffffff", undefined, n % 2 === 0));
    this.spray = Array.from({ length: 12 }, (_, n) => this.ball(`spray${n}`, 0.09, "#f2fbff", undefined, false));

    this.rider = new TransformNode("rider", scene);
    this.board = this.surfboard();
    this.body = new TransformNode("rider-body", scene);
    this.body.parent = this.rider;
    this.body.position.y = 0.1;
    // Side on: the cat looks the way it rides, to the right.
    this.body.rotation.y = Math.PI / 2 + 0.55;
    this.body.scaling.setAll(0.46);
    this.cat = new Cat(scene, model, this.body, "surfer", outfit.fur);
    this.cat.dress(outfit);

    this.ice = [this.iceBlock(0), this.iceBlock(1)];
    this.hazard = this.warning();
    this.shark = this.sharkShape();
    this.storm = Array.from({ length: 40 }, (_, n) => this.box(`storm${n}`, 0.03, 0.32, 0.03, "#e6f2ff", undefined, false));
  }

  /** Frames the stage for a picture of <aspect>, as the pointer is framed (surfControls.ts): the same scale both ways, following the cat at <focusX> on a narrow screen. */
  frame(aspect: number, focusX: number): void {
    const shown = shownStage(aspect, focusX);
    const middle = new Vector3((shown.x + shown.width / 2) / 100, -(shown.y + shown.height / 2) / 100, 0);
    this.camera.position.set(middle.x, middle.y, -back);
    this.camera.setTarget(middle);
    this.camera.fov = 2 * Math.atan(shown.height / 100 / 2 / back);
  }

  update(ride: SurfRide): void {
    const lip = -ride.waterY / 10000;
    this.face.position.y = lip;
    this.far.position.y = lip;
    this.flow(ride);
    this.placeCurl(ride, lip);
    this.placeRider(ride);
    this.placeSpray(ride);
    this.placeSurvival(ride);
    this.weather(ride);
  }

  // The face's streaks and the lip's foam drift by as the cat goes, the stage's own scroll (ripplesX).
  private flow(ride: SurfRide): void {
    const by = ride.ripplesX / 10000;
    const span = 26;
    this.streaks.forEach((streak, n) => {
      const x = ((((n * 3.1) + by) % span) + span) % span - 9;
      const down = 0.7 + (n % 7) * 0.5 + (n % 3) * 0.12;
      streak.position.set(x, -down, -0.1 + down * 0.09);
    });
    this.lumps.forEach((lump, n) => {
      const x = ((((n * 0.88) + by * 1.15) % span) + span) % span - 9;
      lump.position.set(x, 0.12 + ((n * 3) % 4) * 0.025, -0.42);
    });
    this.foam.forEach((puff, n) => {
      const x = ((((n * 0.437) + by * 1.3) % span) + span) % span - 9;
      const bob = this.still ? 0 : Math.sin(ride.tick * 0.2 + n) * 0.025;
      puff.position.set(x, 0.3 + bob + ((n * 5) % 3) * 0.045, -0.45 - (n % 2) * 0.08);
    });
  }

  private placeCurl(ride: SurfRide, lip: number): void {
    const edge = curlAt(ride) / 100;
    this.curl.position.set(edge, lip, 0);
    this.curl.setEnabled(edge > -4);
    // Spray thrown off the top of the pitching lip and up from where it lands.
    this.curlSpray.forEach((drop, n) => {
      const t = this.still ? 0.4 : ((ride.tick * 0.05) + n / this.curlSpray.length) % 1;
      const fromTop = n % 2 === 0;
      const x = fromTop ? edge - 0.4 + t * 0.8 : edge - curlEdgeBack(1) - t * 0.7;
      const y = fromTop ? lip + 0.35 + Math.sin(t * Math.PI) * 0.45 : lip - troughDepth + 0.3 + Math.sin(t * Math.PI) * 1.2;
      drop.position.set(x + (n % 3) * 0.12, y, -1.2);
      drop.scaling.setAll(1 - t * 0.5);
      drop.setEnabled(edge > -4);
    });
  }

  private placeRider(ride: SurfRide): void {
    // A run over rests on the water where it ended (the wave drains away under a cat left in the air).
    const at = sceneAt(ride.px, ride.over ? Math.max(ride.py, ride.waterY) : ride.py);
    const away = ride.phase === "respawn";
    this.rider.setEnabled(!away);
    this.rider.position.set(at.x, at.y, riderZ);
    // Turned as the run turns it, and on the water tipped down the face as it goes down it, up as it climbs.
    const tip = ride.onWater ? Math.max(-25, Math.min(25, ride.vy / 70)) : 0;
    this.rider.rotation.z = -((ride.rotation / 100) + tip) * (Math.PI / 180);
    const pose = poseOf(ride);
    this.cat.play(pose.clip);
    this.body.rotation.z = pose.upsideDown ? Math.PI : 0;
    this.body.position.y = pose.upsideDown ? 0.95 : 0.1;
    // A trick in the air spins the cat round on its board: once a spin's frames.
    const spinning = !ride.onWater && ride.trickType.includes("^");
    this.body.rotation.x = spinning && !this.still ? (ride.trickFrame / 7) * Math.PI * 2 : 0;
    // Wiped out: the cat tumbles off and the board flies.
    const wiping = ride.phase === "wipeout";
    if (wiping) {
      const f = this.still ? 12 : ride.phaseFrame;
      this.board.rotation.z = 0.6 + f * 0.2;
      this.board.position.set(-0.3 - Math.min(1.2, f * 0.04), 0.2 + Math.sin(Math.min(Math.PI, f * 0.08)) * 0.9, 0);
      this.body.position.y = -0.15;
      this.body.rotation.z = -0.9 - f * 0.12;
    } else {
      this.board.rotation.z = 0;
      this.board.position.set(0, 0, 0);
    }
    this.splash.forEach((puff, n) => {
      puff.setEnabled(wiping);
      const turn = (n / this.splash.length) * Math.PI * 2;
      const spread = 0.35 + Math.min(0.5, ride.phaseFrame * 0.02) + (n % 3) * 0.08;
      puff.position.set(at.x + Math.cos(turn) * spread, at.y + Math.abs(Math.sin(turn)) * spread * 0.7, riderZ - 0.2);
    });
  }

  private placeSpray(ride: SurfRide): void {
    const on = ride.onWater && ride.phase === "riding" && !this.still;
    const at = sceneAt(ride.px, ride.py);
    this.spray.forEach((drop, n) => {
      const t = (ride.tick * 0.12 + n / this.spray.length) % 1;
      drop.isVisible = on || (ride.grinding && !this.still);
      drop.position.set(at.x - 0.42 - t * 0.55, at.y + 0.02 + Math.sin(Math.PI * t) * 0.18, riderZ - 0.12 + (n % 2) * 0.24);
      drop.scaling.setAll(1 - t * 0.6);
    });
  }

  private placeSurvival(ride: SurfRide): void {
    ride.ice.forEach((block, n) => {
      const node = this.ice[n];
      if (!node) return;
      node.setEnabled(block.shown);
      const at = sceneAt(block.x + ride.ripplesX, block.y + ride.ripplesY);
      node.position.set(at.x, at.y, riderZ);
    });
    const coming = ride.ice.find((block) => block.shown && block.x + ride.ripplesX > 76000);
    this.hazard.setEnabled(coming !== undefined);
    if (coming) this.hazard.position.set(7, sceneAt(0, coming.y + ride.ripplesY).y, riderZ - 0.2);
    this.shark.setEnabled(ride.sharkOn && ride.mode === "survival" && ride.phase !== "over" && ride.sharkX > -60000);
    const shark = sceneAt(ride.sharkX, ride.waterY + 40000);
    this.shark.position.set(shark.x, shark.y, riderZ + 0.1);
  }

  private weather(ride: SurfRide): void {
    const stormy = ride.storm && !this.still;
    this.scene.clearColor = Color4.FromHexString(ride.storm ? "#7d93a8ff" : "#9fdcf5ff");
    const icy = ride.mode === "survival";
    this.storm.forEach((drop, n) => {
      drop.isVisible = stormy;
      if (!stormy) return;
      const fall = ((ride.tick * (icy ? 0.04 : 0.15) + n * 0.37) % 1) * 9;
      drop.position.set(((n * 1.73) % 14) - 3, 2.5 - fall, -1.5);
      drop.scaling.set(1, icy ? 0.25 : 1, 1);
    });
  }

  // ---- building ----

  /** Far off behind the wave: the open sea out to the sky, and Sunny Cove's headland. */
  private horizon(): TransformNode {
    const node = new TransformNode("horizon", this.scene);
    // Seen a little from above: past the crest, the back of the wave runs down to the open sea, darker, out to the horizon.
    this.box("wave-back", 60, 0.9, 0.1, "#2b8fc2", node, false).position.set(4, 0.45, 3);
    this.box("far-sea", 60, 3, 0.1, "#4aa8d6", node, false).position.set(4, -0.6, 10);
    this.box("far-glint", 60, 0.05, 0.1, "#d8f3ff", node, false).position.set(4, 0.85, 9.9);
    const land = this.box("headland", 4.5, 0.9, 1, "#6fae52", node);
    land.position.set(10.5, 0.75, 9);
    this.box("headland-sand", 4.9, 0.3, 1.1, "#f2d9a0", node).position.set(10.5, 0.3, 8.9);
    this.box("headland-rock", 1.4, 1.2, 1, "#8a8f9c", node).position.set(8.6, 0.7, 8.8);
    for (const [x, tall] of [[9.6, 1.6], [10.6, 2], [11.7, 1.5]] as const) {
      const trunk = this.cylinder("palm", 0.12, 0.18, tall, "#8a5a38", node);
      trunk.position.set(x, 1.2 + tall / 2, 8.5);
      const crown = this.ball("palm-crown", 0.9, "#3f9a52", node);
      crown.position.set(x, 1.2 + tall, 8.5);
      crown.scaling.y = 0.45;
    }
    for (const [x, y, w] of [[2, 3.2, 2.4], [8, 2.6, 3], [13, 3.4, 2]] as const) {
      const cloud = this.ball("cloud", w, "#ffffff", node, false);
      cloud.position.set(x, y, 9.5);
      cloud.scaling.y = 0.35;
    }
    return node;
  }

  /**
   * The face of the wave, its lip at y 0 of the node: bright and see-through at the top where the sun comes through the
   * lip, darkening down the slope to the trough 430 pixels down, where it flattens into the sea with a line of foam. The
   * lip itself is a thick rolling crest, leaning out over the face, its foam feathering off the top.
   */
  private waveFace(): TransformNode {
    const node = new TransformNode("face", this.scene);
    const bands = ["#9ef0ec", "#73dfe6", "#52cbe0", "#3ab4d8", "#2c9dcd", "#2387bf", "#1d73ad", "#196299", "#16568a"];
    // Each band a little further back as the face goes down: the slope leans away under the lip.
    bands.forEach((colour, n) => {
      this.box(`face${n}`, 60, 0.5, 0.2, colour, node, false).position.set(4, -0.25 - n * 0.48, 0.05 + n * 0.09);
    });
    // The trough, where the face meets the flat sea, and the sea beyond it, down past any screen's bottom.
    this.box("trough", 60, 0.22, 0.2, "#dff7fb", node, false).position.set(4, -4.45, 0.9);
    this.box("sea", 60, 16, 0.2, "#2f93c8", node, false).position.set(4, -12.55, 1);
    for (let n = 0; n < 6; n++) this.box(`sea-line${n}`, 60, 0.04 + n * 0.012, 0.05, "#7cc7e6", node, false).position.set(4, -4.8 - n * (0.35 + n * 0.12), 0.85);
    // The light through the lip: a pale wash at the top of the face.
    this.box("lip-glow", 60, 0.35, 0.05, "#c9fbf4", node, false, 0.75).position.set(4, -0.2, -0.12);
    // The crest, rolling over the face, darker underneath where it overhangs.
    const under = this.cylinder("crest-under", 0.42, 0.42, 60, "#2fa6c9", node, false);
    under.rotation.z = Math.PI / 2;
    under.position.set(4, -0.06, -0.32);
    const crest = this.cylinder("crest", 0.4, 0.4, 60, "#8fe6ee", node, false);
    crest.rotation.z = Math.PI / 2;
    crest.position.set(4, 0.06, -0.42);
    return node;
  }

  /**
   * The curl, seen from in front, its leading edge at the node: left of it the lip has pitched out and fallen, a
   * see-through curtain of water from the crest down to the trough, the hollow of the barrel dark behind it. The
   * curtain's edge curves down and back from the crest, thick and foaming, and lands in a line of white water at the
   * trough; further left the wave has broken to foam. The cat rides in the hollow while it shoots the tube.
   */
  private barrel(): TransformNode {
    const node = new TransformNode("curl", this.scene);
    const slices = 36;
    for (let n = 0; n < slices; n++) {
      const top = -(n / slices) * troughDepth;
      const back = curlEdgeBack(n / slices);
      // The hollow behind the curtain, darker the deeper in.
      this.box(`hollow${n}`, 30, troughDepth / slices, 0.05, "#155a87", node, false, 0.6)
        .position.set(-back - 15, top - troughDepth / slices / 2, -0.22);
      // The curtain in front.
      this.box(`curtain${n}`, 30, troughDepth / slices, 0.05, "#9fe6f4", node, false, 0.42)
        .position.set(-back - 15 - 0.05, top - troughDepth / slices / 2, -1.25);
      // The curtain's thick edge, foaming where the lip pitches.
      const edge = this.ball(`curl-edge${n}`, 0.5 - n * 0.006, n < 10 ? "#ffffff" : "#c8f3fb", node, n % 6 === 0, n < 10 ? 1 : 0.9);
      edge.position.set(-back - 0.12, top - 0.1, -1.25);
    }
    // The pitching lip at the top, rolled over the crest.
    const pitch = this.cylinder("pitch", 0.62, 0.62, 30, "#e8fbff", node, true);
    pitch.rotation.z = Math.PI / 2;
    pitch.position.set(-15.1, 0.22, -1.1);
    // Where the curtain lands: white water along the trough, and the broken wave left of the barrel.
    for (let n = 0; n < 16; n++) {
      const puff = this.ball(`landing${n}`, 0.5 + ((n * 7) % 4) * 0.16, "#ffffff", node, n % 4 === 0);
      puff.position.set(-curlEdgeBack(1) - n * 0.42, -troughDepth + 0.15 + ((n * 5) % 3) * 0.18, -1.35);
    }
    this.box("broken", 30, troughDepth + 0.4, 0.08, "#dff6fb", node, false, 0.9).position.set(-curlEdgeBack(1) - 3.2 - 15, -troughDepth / 2 + 0.2, -1.3);
    for (let n = 0; n < 14; n++) {
      const foam = this.ball(`broken-foam${n}`, 0.6 + ((n * 3) % 4) * 0.2, "#ffffff", node, false);
      foam.position.set(-curlEdgeBack(1) - 3.3 - (n % 4) * 0.8, -0.3 - Math.floor(n / 4) * 1.2, -1.4);
    }
    return node;
  }

  private surfboard(): TransformNode {
    const node = new TransformNode("board", this.scene);
    node.parent = this.rider;
    const deck = this.box("deck", 0.9, 0.07, 0.32, "#ffd84a", node);
    deck.position.y = 0.035;
    const nose = this.cylinder("nose", 0.32, 0.32, 0.07, "#ffd84a", node);
    nose.position.set(0.45, 0.035, 0);
    const tail = this.cylinder("tail", 0.32, 0.32, 0.07, "#ffd84a", node);
    tail.position.set(-0.45, 0.035, 0);
    this.box("stripe", 1.15, 0.08, 0.08, "#e0524a", node, false).position.set(0, 0.04, 0);
    this.box("fin", 0.13, 0.13, 0.03, "#e0524a", node).position.set(-0.4, -0.06, 0);
    return node;
  }

  private iceBlock(n: number): TransformNode {
    const node = new TransformNode(`ice${n}`, this.scene);
    const block = this.box(`ice${n}-block`, 0.8, 0.42, 0.6, "#d8f4ff", node);
    block.rotation.z = n === 0 ? 0.15 : -0.2;
    this.box(`ice${n}-shine`, 0.3, 0.06, 0.62, "#ffffff", node, false).position.set(-0.12, 0.12, 0);
    node.setEnabled(false);
    return node;
  }

  /** The sign that ice is coming, at the right of the stage at its height. */
  private warning(): TransformNode {
    const node = new TransformNode("hazard", this.scene);
    const sign = this.cylinder("hazard-sign", 0, 0.5, 0.06, "#e0524a", node, true, 1, 3);
    sign.rotation.x = -Math.PI / 2;
    this.box("hazard-mark", 0.05, 0.16, 0.08, "#ffffff", node, false).position.set(0, 0.02, -0.04);
    node.setEnabled(false);
    return node;
  }

  private sharkShape(): TransformNode {
    const node = new TransformNode("shark", this.scene);
    const body = this.ball("shark-body", 1.8, "#6f7890", node);
    body.scaling.set(1, 0.32, 0.4);
    const belly = this.ball("shark-belly", 1.4, "#d9dde6", node);
    belly.scaling.set(1, 0.16, 0.36);
    belly.position.y = -0.08;
    const fin = this.cylinder("shark-fin", 0, 0.5, 0.5, "#586078", node);
    fin.scaling.z = 0.2;
    fin.position.set(0.05, 0.4, 0);
    const tail = this.cylinder("shark-tail", 0, 0.4, 0.45, "#586078", node);
    tail.rotation.z = Math.PI / 2;
    tail.scaling.z = 0.2;
    tail.position.set(-1, 0, 0);
    this.ball("shark-eye", 0.08, ink, node, false).position.set(0.65, 0.07, -0.16);
    node.setEnabled(false);
    return node;
  }

  private box(name: string, width: number, height: number, depth: number, colour: string, parent?: TransformNode, outlined = true, alpha = 1): Mesh {
    const mesh = CreateBox(name, { width, height, depth }, this.scene);
    this.paint(mesh, colour, outlined, alpha);
    if (parent) mesh.parent = parent;
    return mesh;
  }

  private ball(name: string, size: number, colour: string, parent?: TransformNode, outlined = true, alpha = 1): Mesh {
    const mesh = CreateSphere(name, { diameter: size, segments: 10 }, this.scene);
    this.paint(mesh, colour, outlined, alpha);
    if (parent) mesh.parent = parent;
    return mesh;
  }

  private cylinder(
    name: string, top: number, bottom: number, height: number, colour: string, parent?: TransformNode, outlined = true, alpha = 1, sides = 18,
  ): Mesh {
    const mesh = CreateCylinder(name, { diameterTop: top, diameterBottom: bottom, height, tessellation: sides }, this.scene);
    this.paint(mesh, colour, outlined, alpha);
    if (parent) mesh.parent = parent;
    return mesh;
  }

  private paint(mesh: Mesh, colour: string, outlined: boolean, alpha = 1): void {
    const key = `${colour}:${alpha}`;
    let material = this.materials.get(key);
    if (!material) {
      material = new StandardMaterial(`surf-${key}`, this.scene);
      material.disableLighting = true;
      material.emissiveColor = Color3.FromHexString(colour);
      material.alpha = alpha;
      this.materials.set(key, material);
    }
    mesh.material = material;
    mesh.isPickable = false;
    if (outlined) {
      mesh.renderOutline = true;
      mesh.outlineWidth = 0.02;
      mesh.outlineColor = Color3.FromHexString(ink);
    }
  }
}

/** The wave on a canvas of its own: an engine and scene that draw a run when asked, until disposed. */
export interface SurfView {
  draw(ride: SurfRide): void;
  dispose(): void;
}

export async function surfView(
  canvas: HTMLCanvasElement, outfit: Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>, still = false,
): Promise<SurfView> {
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
    const surf = new SurfScene(scene, await loadModel(scene), outfit, still);
    return {
      draw: (ride) => {
        surf.frame(engine.getRenderWidth() / Math.max(1, engine.getRenderHeight()), ride.px / 100);
        surf.update(ride);
        scene.render();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
