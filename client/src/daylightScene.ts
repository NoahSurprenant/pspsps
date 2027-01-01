// The hour's light (daylight.ts) on an outdoor room's scene: one grade over everything drawn (the scene's image
// processing reading a small colour table of the hour's grade, which every material, all unlit and flat, runs in its own
// shader: no extra pass), the sky in the same light, and the lamps' halos (lampGlow.ts), which the grade leaves alone so
// they read as light. A room indoors gets none of it.
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Constants } from "@babylonjs/core/Engines/constants";
import { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { RawTexture3D } from "@babylonjs/core/Materials/Textures/rawTexture3D";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { daylight, gradingTable, isNeutral, neutral, skyColour, type Daylight } from "./daylight";
import { addPools, haloShape, type GlowSpot, type LightPool } from "./lampGlow";
import { rainColour, withWeather } from "./weather";
import type { WeatherLight } from "./weatherScene";

/** How bright a halo is with the lamps fully lit: soft, never a white blot. */
const haloStrength = 0.85;
const haloTexture = 64;
const lamplight = "#ffc46b";
/** How many colours a side the grade's table has: the grade is straight lines, which a small table holds exactly. */
const tableSize = 16;

/** Leaves <material> out of the scene's grade: drawn as it is at any hour (a lamp's halo, a lit clock face). */
export function ungraded(material: StandardMaterial): void {
  const own = new ImageProcessingConfiguration();
  own.isEnabled = false;
  material.imageProcessingConfiguration = own;
}

/** How much of a halo shows at <distance> from its middle (0 to 1, its edge at 1): a bright core fading softly to nothing. */
export function haloAlpha(distance: number): number {
  const out = Math.min(1, Math.max(0, distance));
  return (1 - out) ** 2 * (0.55 + 0.45 * Math.max(0, 1 - out * 3));
}

/** The outdoor light of one room's scene: brought up to the clock's minute on each <update>. */
export class OutdoorLight {
  private minute = Number.NaN;
  private weather = "";
  private light: Daylight = neutral;
  /** What colour rain is in the light now (rainColour); another list whenever the light changes. */
  rain: readonly [number, number, number] = rainColour(neutral, 0);
  private readonly halos: Mesh | undefined;
  // The glow of the houses on the lane, made anew as their lights go on and off.
  private houses: Mesh | undefined;
  private houseGlow: { spots: readonly GlowSpot[]; pools: readonly LightPool[] } = { spots: [], pools: [] };
  // How far round the camera the halos face has gone.
  private yaw = 0;
  private table: RawTexture | RawTexture3D | undefined;

  /** <sky>: the sky of the room the cat is in. <pitch>: the camera's, which the halos face. <pools>: the light on the ground. */
  constructor(
    private readonly scene: Scene, private sky: Color4, private readonly spots: readonly GlowSpot[], private pitch: number,
    private readonly pools: readonly LightPool[] = [],
  ) {
    this.halos = haloMesh(scene, spots, pitch, pools);
  }

  /** How strongly the lamps glow now, 0 (out) to 1. */
  get glow(): number {
    return Number.isNaN(this.minute) ? 0 : this.light.glow;
  }

  /** The camera was turned: the halos face it again. */
  face(yaw: number, pitch: number): void {
    if (yaw === this.yaw && pitch === this.pitch) return;
    [this.yaw, this.pitch] = [yaw, pitch];
    const glows = [{ mesh: this.halos, spots: this.spots, pools: this.pools }, { mesh: this.houses, ...this.houseGlow }];
    for (const { mesh, spots, pools } of glows) {
      mesh?.updateVerticesData(VertexBuffer.PositionKind, addPools(haloShape(spots, pitch, yaw), pools).positions);
      // Their box moves with them, or they are left out for where they were.
      mesh?.refreshBoundingInfo();
    }
  }

  /** The houses' lights changed: their halos, and the light before their doors, in place of the last. */
  lightHouses(spots: readonly GlowSpot[], pools: readonly LightPool[]): void {
    this.houses?.dispose(false, true);
    this.houseGlow = { spots, pools };
    this.houses = haloMesh(this.scene, spots, this.pitch, pools, this.yaw);
    this.fade(this.houses);
  }

  /** As bright as the hour has the lamps. */
  private fade(halos: Mesh | undefined): void {
    if (!halos?.material) return;
    halos.material.alpha = this.light.glow * haloStrength;
    halos.isVisible = this.light.glow > 0;
  }

  /** The cat walked under another room's sky. */
  setSky(sky: Color4): void {
    this.sky = sky;
    this.drawSky();
  }

  /**
   * Lights the scene for <hour> under <weather> (weatherScene.ts: dimmer in rain, a storm's lightning flashing): whenever
   * its minute, or the weather's strength or flash, is another than the one lit.
   */
  update(hour: number, weather?: WeatherLight): void {
    const minute = Math.floor(hour * 60);
    const mood = weather ? `${weather.kind}:${Math.round(weather.intensity * 40)}:${Math.round(weather.flash * 20)}` : "";
    if (minute === this.minute && mood === this.weather) return;
    this.minute = minute;
    this.weather = mood;
    const hourLight = daylight(minute / 60);
    this.light = weather ? withWeather(hourLight, weather.kind, Math.round(weather.intensity * 40) / 40, Math.round(weather.flash * 20) / 20) : hourLight;
    this.rain = rainColour(this.light, hourLight.glow, weather?.flash);
    this.grade();
    this.drawSky();
    this.fade(this.halos);
    this.fade(this.houses);
  }

  /** The scene's grade: none in the day's light, so every material draws exactly as before; else the hour's table. */
  private grade(): void {
    const config = this.scene.imageProcessingConfiguration;
    if (isNeutral(this.light)) {
      config.colorGradingEnabled = false;
      return;
    }
    // A cube where WebGL 2 has three-dimensional textures: one lookup a pixel, half the work of the squares side by side.
    const cube = this.scene.getEngine().version >= 2;
    const table = gradingTable(this.light, tableSize, cube ? "cube" : "slices");
    if (this.table) {
      this.table.update(table);
    } else {
      this.table = cube
        ? new RawTexture3D(table, tableSize, tableSize, tableSize, Constants.TEXTUREFORMAT_RGBA, this.scene, false, false, Constants.TEXTURE_BILINEAR_SAMPLINGMODE)
        : new RawTexture(table, tableSize * tableSize, tableSize, Constants.TEXTUREFORMAT_RGBA, this.scene, false, false, Constants.TEXTURE_BILINEAR_SAMPLINGMODE);
      this.table.wrapU = this.table.wrapV = this.table.wrapR = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    }
    // Squares side by side: one per step of blue, red across and green up (gradingTable), read as they are.
    config.colorGradingWithGreenDepth = false;
    config.colorGradingBGR = true;
    config.colorGradingTexture = this.table;
    config.colorGradingEnabled = true;
  }

  private drawSky(): void {
    if (isNeutral(this.light)) {
      this.scene.clearColor = this.sky;
      return;
    }
    const [r, g, b] = skyColour(this.sky.toHexString(), this.light);
    this.scene.clearColor = new Color4(r, g, b, this.sky.a);
  }
}

/** The halos round <spots>, and the light on the ground, as one mesh, added onto what is behind them, out of the grade; none for neither. */
function haloMesh(scene: Scene, spots: readonly GlowSpot[], pitch: number, pools: readonly LightPool[], yaw = 0): Mesh | undefined {
  if (spots.length === 0 && pools.length === 0) return undefined;
  const shape = addPools(haloShape(spots, pitch, yaw), pools);
  const mesh = new Mesh("lamp-halos", scene);
  const data = new VertexData();
  data.positions = shape.positions;
  data.uvs = shape.uvs;
  data.colors = shape.colors;
  data.indices = shape.indices;
  data.applyToMesh(mesh, true);
  mesh.useVertexColors = true;
  mesh.isPickable = false;
  mesh.isVisible = false;
  const material = new StandardMaterial("lamp-halos", scene);
  material.disableLighting = true;
  // Lamplight: each bulb's own colour, warmed.
  material.diffuseColor = Color3.Black();
  material.emissiveColor = Color3.FromHexString(lamplight);
  material.diffuseTexture = haloPainting(scene);
  material.useAlphaFromDiffuseTexture = true;
  material.alphaMode = Constants.ALPHA_ADD;
  material.disableDepthWrite = true;
  material.backFaceCulling = false;
  material.alpha = 0;
  ungraded(material);
  mesh.material = material;
  mesh.freezeWorldMatrix();
  return mesh;
}

/** A white disc fading out from its middle, its fade in its alpha. */
function haloPainting(scene: Scene): DynamicTexture {
  const texture = new DynamicTexture("lamp-halo", { width: haloTexture, height: haloTexture }, scene, false);
  const context = texture.getContext();
  const pixels = context.getImageData(0, 0, haloTexture, haloTexture);
  const middle = (haloTexture - 1) / 2;
  for (let row = 0; row < haloTexture; row++) {
    for (let column = 0; column < haloTexture; column++) {
      const alpha = Math.round(255 * haloAlpha(Math.hypot(column - middle, row - middle) / middle));
      pixels.data.set([255, 255, 255, alpha], (row * haloTexture + column) * 4);
    }
  }
  context.putImageData(pixels, 0, 0);
  texture.update(false);
  texture.hasAlpha = true;
  return texture;
}
