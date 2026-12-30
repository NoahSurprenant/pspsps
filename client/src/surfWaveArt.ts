// The wave in 3D, side on, in the game's flat colours and ink outlines: the water of the wave and the flat sea before it,
// tinted light under the lip and darker in the trough; streaks along the face's curve; an ink line over its crest and
// down its face; the lip curling over from the crest (right over the cat in the barrel), its hollow dark beneath it and
// spray off its tip; and a tidy band of white water at the foot of the wave, chasing the cat. Rebuilt each frame from
// the shape surfWave.ts fits to the run.
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import type { SurfRide } from "./surf";
import { backY, facePoint, faceSpan, troughDepth, type Wave, waveFor } from "./surfWave";

const ink = "#241c2e";

/** How far back each layer stands (nearer the camera is more negative; the cat rides at -1). */
const layers = { water: 0.6, hollow: 0.5, streaks: 0.4, outline: 0.3, foam: -0.3, lipLine: -0.35, lip: -0.4, spray: -1.2 } as const;

type Point = { x: number; y: number };

/** A colour as its red, green and blue, 0 to 1. */
function rgb(hex: string): [number, number, number] {
  const c = Color3.FromHexString(hex);
  return [c.r, c.g, c.b];
}

function mix(a: string, b: string, t: number): [number, number, number] {
  const [ar, ag, ab] = rgb(a);
  const [br, bg, bb] = rgb(b);
  const k = Math.min(1, Math.max(0, t));
  return [ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k];
}

/** The tint of the face at <u> of the way from crest to trough: light under the lip, deep in the trough. */
function faceTint(u: number): [number, number, number] {
  return u < 0.45 ? mix("#a9f2ee", "#3fb1d8", u / 0.45) : mix("#3fb1d8", "#1d6fa8", (u - 0.45) / 0.55);
}

/** A mesh of quads built afresh each frame: positions and colours in stage pixels, drawn flat in its vertex colours. */
class Shape {
  private positions: number[] = [];
  private colours: number[] = [];
  private indices: number[] = [];
  /** How far in front of the first piece the next is drawn: what lies on another must not lie in one plane with it. */
  private nearer = 0;
  readonly mesh: Mesh;

  constructor(name: string, scene: Scene, material: StandardMaterial, private readonly z: number) {
    this.mesh = new Mesh(name, scene);
    this.mesh.material = material;
    this.mesh.isPickable = false;
  }

  /** A quad of four corners (in order round it), each with its colour. */
  quad(corners: readonly Point[], colours: readonly (readonly [number, number, number])[]): void {
    const at = this.positions.length / 3;
    corners.forEach((p, n) => {
      this.positions.push(p.x / 100, -p.y / 100, this.z - this.nearer);
      const [r, g, b] = colours[n] ?? [1, 1, 1];
      this.colours.push(r, g, b, 1);
    });
    this.indices.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }

  /** A band <width> wide along <line>, coloured <colour> (narrowing to <tip> of its width at the end, if given). */
  band(line: readonly Point[], width: number, colour: string, tip = 1): void {
    const c = rgb(colour);
    // Each point's own square to the line (the mean of its two segments'), so the pieces meet with no gaps or spikes.
    const sides = line.map((p, n) => {
      const a = line[Math.max(0, n - 1)] as Point;
      const b = line[Math.min(line.length - 1, n + 1)] as Point;
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const half = (width / 2) * (1 - (1 - tip) * (n / Math.max(1, line.length - 1)));
      return { x: (-(b.y - a.y) / length) * half, y: ((b.x - a.x) / length) * half, p };
    });
    for (let n = 0; n + 1 < sides.length; n++) {
      const a = sides[n];
      const b = sides[n + 1];
      if (!a || !b) continue;
      this.quad(
        [{ x: a.p.x + a.x, y: a.p.y + a.y }, { x: b.p.x + b.x, y: b.p.y + b.y }, { x: b.p.x - b.x, y: b.p.y - b.y }, { x: a.p.x - a.x, y: a.p.y - a.y }],
        [c, c, c, c],
      );
    }
  }

  /** What follows lies on what was drawn. */
  over(): void {
    this.nearer += 0.005;
  }

  /** Draws what was built since the last time, and starts again. */
  draw(): void {
    const data = new VertexData();
    data.positions = this.positions;
    data.colors = this.colours;
    data.indices = this.indices;
    data.applyToMesh(this.mesh, true);
    this.mesh.setEnabled(this.indices.length > 0);
    this.positions = [];
    this.colours = [];
    this.indices = [];
    this.nearer = 0;
  }
}

export class WaveArt {
  /** The wave drawn last: where its crest was, for a cat in the air. */
  wave: Wave | undefined;
  private readonly water: Shape;
  private readonly hollow: Shape;
  private readonly streaks: Shape;
  private readonly outline: Shape;
  private readonly foam: Shape;
  private readonly lip: Shape;
  private readonly lipLine: Shape;
  private readonly spray: Shape;

  constructor(scene: Scene, private readonly still: boolean) {
    const material = new StandardMaterial("surf-wave", scene);
    material.disableLighting = true;
    material.emissiveColor = Color3.White();
    material.diffuseColor = Color3.Black();
    material.specularColor = Color3.Black();
    material.backFaceCulling = false;
    const shape = (name: keyof typeof layers) => new Shape(`wave-${name}`, scene, material, layers[name]);
    this.water = shape("water");
    this.hollow = shape("hollow");
    this.streaks = shape("streaks");
    this.outline = shape("outline");
    this.foam = shape("foam");
    this.lip = shape("lip");
    this.lipLine = shape("lipLine");
    this.spray = shape("spray");
    for (const each of [this.water, this.hollow, this.streaks, this.outline, this.foam, this.lip, this.lipLine, this.spray]) {
      each.mesh.useVertexColors = true;
      each.mesh.hasVertexAlpha = false;
    }
  }

  /** Draws the wave for <ride> as it is now: the shape it is, for the cat to be drawn on. */
  update(ride: SurfRide): Wave {
    const fit = {
      catX: ride.px / 100, catY: ride.py / 100, lipY: ride.waterY / 100, gap: ride.gap, curlX: ride.waveX / 100 + 1510,
      onWater: ride.onWater && ride.phase === "riding",
    };
    const wave = waveFor(fit, this.wave?.crestX);
    this.wave = wave;
    const face = Array.from({ length: 41 }, (_, n) => facePoint(wave, n / 40));
    this.drawWater(wave, face);
    this.drawStreaks(wave, ride);
    this.drawLip(wave, ride);
    this.drawFoam(wave, ride);
    for (const each of [this.water, this.hollow, this.streaks, this.outline, this.foam, this.lip, this.lipLine, this.spray]) each.draw();
    return wave;
  }

  // The water: behind the crest the back of the wave falling away to the sea; the face down to the trough; then the
  // flat sea out to the right. Each column tinted at its top and deep blue at the bottom of any screen.
  private drawWater(wave: Wave, face: Point[]): void {
    const sea = wave.lipY + troughDepth;
    const bottom = sea + 2400;
    const back = Array.from({ length: 25 }, (_, n) => {
      const x = wave.crestX - 1600 + n * (1600 / 24);
      return { x, y: backY(wave, x) };
    });
    const top = [...back, ...face.slice(1), { x: wave.crestX + faceSpan + 2400, y: sea }];
    const tints = [
      ...back.map((p) => mix("#a9f2ee", "#2a8cc2", 0.35 + (wave.crestX - p.x) / 260)),
      ...face.slice(1).map((_, n) => faceTint((n + 1) / 40)),
      rgb("#3a9fd0"),
    ];
    const deep = rgb("#0f4570");
    for (let n = 0; n + 1 < top.length; n++) {
      const a = top[n] as Point;
      const b = top[n + 1] as Point;
      this.water.quad([a, b, { x: b.x, y: bottom }, { x: a.x, y: bottom }], [tints[n] ?? deep, tints[n + 1] ?? deep, deep, deep]);
    }
    // The flat sea's ripples, short lines out to the horizon.
    for (let n = 0; n < 6; n++) {
      const y = sea + 30 + n * n * 14;
      this.streaks.band([{ x: wave.crestX + faceSpan + 40 + n * 60, y }, { x: wave.crestX + faceSpan + 2400, y }], 2 + n * 0.6, "#7fc8e8");
    }
    // Ink over the crest and down the face, and the line where the flat sea meets the sky.
    this.outline.band([...back.slice(12), ...face.slice(1)], 3.5, ink);
    this.outline.band([face[face.length - 1] as Point, { x: wave.crestX + faceSpan + 2400, y: sea }], 2.5, "#2b6f9c");
  }

  // Streaks along the face's curve, a little in from its surface, drifting up the face as the cat goes.
  private drawStreaks(wave: Wave, ride: SurfRide): void {
    const drift = this.still ? 0 : ((-ride.ripplesX / 100) * 0.0009) % 1;
    for (let k = 0; k < 5; k++) {
      const inset = 34 + k * 46;
      const from = ((((k * 0.23) + drift) % 1) + 1) % 1 * 0.7 + 0.05;
      const line: Point[] = [];
      for (let n = 0; n <= 10; n++) {
        const u = from + n * 0.022;
        if (u > 0.98) break;
        const p = facePoint(wave, u);
        const q = facePoint(wave, u + 0.01);
        const length = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        // In from the surface: down and back, square to the face.
        line.push({ x: p.x - ((q.y - p.y) / length) * inset, y: p.y + ((q.x - p.x) / length) * inset });
      }
      if (line.length > 1) this.streaks.band(line, 3, k % 2 === 0 ? "#d6f8f8" : "#b6ecf4");
    }
  }

  // The lip: from the crest it rises a little and pitches out over the face, landing further down it; the nearer the
  // curl, the further out it throws, over the cat in the barrel. Beneath it the hollow; off its tip the spray.
  private drawLip(wave: Wave, ride: SurfRide): void {
    const reach = wave.curl;
    const crest = { x: wave.crestX, y: wave.lipY };
    const landing = facePoint(wave, Math.min(1, reach / faceSpan));
    const rise = { x: wave.crestX + reach * 0.55, y: wave.lipY - 36 - reach * 0.14 };
    const arc: Point[] = Array.from({ length: 17 }, (_, n) => {
      const t = n / 16;
      return {
        x: (1 - t) ** 2 * crest.x + 2 * (1 - t) * t * rise.x + t ** 2 * landing.x,
        y: (1 - t) ** 2 * crest.y + 2 * (1 - t) * t * rise.y + t ** 2 * landing.y,
      };
    });
    // The hollow under the lip, between it and the face: dark water.
    if (reach > 110) {
      for (let n = 0; n + 1 < arc.length; n++) {
        const a = arc[n] as Point;
        const b = arc[n + 1] as Point;
        const fa = facePoint(wave, Math.min(1, (a.x - wave.crestX) / faceSpan));
        const fb = facePoint(wave, Math.min(1, (b.x - wave.crestX) / faceSpan));
        this.hollow.quad([a, b, fb, fa], [rgb("#1b6c98"), rgb("#1b6c98"), rgb("#2687b8"), rgb("#2687b8")]);
      }
    }
    // The lip itself: thick at the crest, thinning to its tip, its top edge white and an ink line round it.
    const thick = 26 + Math.min(16, reach * 0.04);
    this.lipLine.band(arc, thick + 7, ink, 0.4);
    this.lip.band(arc, thick, "#a8eef0", 0.35);
    this.lip.over();
    this.lip.band(arc.map((p) => ({ x: p.x, y: p.y - thick * 0.28 })), thick * 0.36, "#f4feff", 0.3);
    // Spray off the tip and the top of the lip.
    const tip = arc[arc.length - 1] as Point;
    const top = arc.reduce((high, p) => (p.y < high.y ? p : high), arc[0] as Point);
    for (let n = 0; n < 9; n++) {
      const t = this.still ? 0.5 : ((ride.tick * 0.06) + n / 9) % 1;
      const fromTip = n % 3 !== 0;
      const at = fromTip
        ? { x: tip.x + 6 + t * 40 + (n % 2) * 10, y: tip.y - 10 - Math.sin(t * Math.PI) * 34 }
        : { x: top.x - 8 + t * 30, y: top.y - thick * 0.5 - Math.sin(t * Math.PI) * 14 };
      const size = 7 * (1 - t * 0.6) + (n % 2) * 2;
      this.spray.quad(
        [{ x: at.x - size, y: at.y }, { x: at.x, y: at.y - size }, { x: at.x + size, y: at.y }, { x: at.x, y: at.y + size }],
        [rgb("#ffffff"), rgb("#ffffff"), rgb("#e6fbff"), rgb("#e6fbff")],
      );
    }
  }

  // The white water at the foot of the wave, from far behind up to the curl, chasing the cat: a band with a scalloped
  // top edge and an ink line along it.
  private drawFoam(wave: Wave, ride: SurfRide): void {
    const from = wave.crestX - 1600;
    const to = wave.foamTo;
    if (to <= from + 20) return;
    const roll = this.still ? 0 : ride.tick * 0.25;
    const sea = wave.lipY + troughDepth;
    const edge: Point[] = [];
    // Its leading end rolls down into the water in a rounded front, the way it chases.
    for (let x = from; x <= to; x += 12) {
      const front = Math.min(1, (to - x) / 70);
      const top = this.foamTop(wave, x, sea) - 12 * Math.abs(Math.sin((x + roll) / 26));
      edge.push({ x, y: sea + 20 - (sea + 20 - top) * Math.sqrt(front) });
    }
    edge.push({ x: to, y: sea + 20 });
    for (let n = 0; n + 1 < edge.length; n++) {
      const a = edge[n] as Point;
      const b = edge[n + 1] as Point;
      this.foam.quad([a, b, { x: b.x, y: sea + 26 }, { x: a.x, y: sea + 26 }], [rgb("#ffffff"), rgb("#ffffff"), rgb("#d7f3fa"), rgb("#d7f3fa")]);
    }
    this.foam.over();
    this.foam.band(edge, 3, "#8fd4e8");
  }

  // The foam's top: a band along the foot of the wave, a little higher where it rolls up the bottom of the face.
  private foamTop(wave: Wave, x: number, sea: number): number {
    const onFace = (x - wave.crestX) / faceSpan;
    if (onFace <= 0.55) return sea - 46;
    return Math.max(sea - 70, facePoint(wave, onFace).y + 10);
  }
}
