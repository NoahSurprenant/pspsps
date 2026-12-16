// Painters and creatures the admins make as data (the server's painter_recipes and wildlife_recipes tables; the rules they
// are checked against are src/Pspsps.Domain/Rooms/LookRecipes.cs), so a new one needs no new client.
import type { Brush } from "./paint";
import { accentOf, shade, type PaintColours } from "./paintPlain";
import type { Part } from "./props";

export interface PaintRepeat {
  dx: number;
  dy: number;
  shift?: number;
  cycle?: number;
}

export interface PaintStep {
  op: "fill" | "rect" | "checker" | "ellipse" | "polygon";
  colour?: string;
  shade?: number;
  accent?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  cell?: number;
  line?: number;
  outline?: boolean;
  repeat?: PaintRepeat;
  /** A polygon's corners, each [x, y] in metres. */
  points?: [number, number][];
}

export interface PainterRecipe {
  id: string;
  surface: "floor" | "wall";
  steps: PaintStep[];
}

export interface WildlifeMotion {
  kind: "orbit" | "shuttle" | "wander";
  speed: number;
  height: number;
  reach?: number;
  prop?: string;
  bob?: number;
  sway?: number;
}

export interface WildlifeRecipe {
  id: string;
  parts: Part[];
  motion: WildlifeMotion;
}

/** The most rectangles, ovals and polygons one painting draws, whatever the recipe asks for. */
export const mostRects = 4000;

const recipes = {
  painters: new Map<string, PainterRecipe>(),
  wildlife: new Map<string, WildlifeRecipe>(),
};

export function setRecipes(painters: PainterRecipe[], wildlife: WildlifeRecipe[]): void {
  recipes.painters.clear();
  recipes.wildlife.clear();
  for (const painter of painters) {
    recipes.painters.set(`${painter.surface}:${painter.id}`, painter);
  }
  for (const creature of wildlife) {
    recipes.wildlife.set(creature.id, creature);
  }
}

export const painterRecipe = (surface: "floor" | "wall", name: string) => recipes.painters.get(`${surface}:${name}`);

export const wildlifeRecipe = (name: string) => recipes.wildlife.get(name);

function colourOf(reference: string | undefined, amount: number | undefined, colours: PaintColours): string {
  let base = colours.colour;
  if (reference === "accent") base = accentOf(colours);
  else if (reference?.startsWith("#")) base = reference;
  return amount ? shade(base, amount) : base;
}

/** How many rectangles a recipe has drawn so far (there is a most). */
interface Drawn {
  count: number;
}

function drawRect(brush: Brush, drawn: Drawn, step: PaintStep, x: number, y: number, scale: number): void {
  if (drawn.count++ >= mostRects) {
    return;
  }
  const [w, h] = [(step.width ?? 0) * scale, (step.height ?? 0) * scale];
  if (step.outline) {
    brush.lineWidth = Math.max(1, (step.line ?? 0.03) * scale);
    brush.strokeRect(x * scale, y * scale, w, h);
  } else {
    brush.fillRect(x * scale, y * scale, w, h);
  }
}

function paintChecker(brush: Brush, drawn: Drawn, step: PaintStep, size: [number, number], scale: number, colours: PaintColours): void {
  const [width, height] = size;
  const colour = colourOf(step.colour, step.shade, colours);
  const cell = Math.max(0.1, step.cell ?? 1);
  const other = colourOf(step.accent ?? "accent", step.shade, colours);
  for (let row = 0, y = 0; y < height && drawn.count < mostRects; row++, y += cell) {
    for (let column = 0, x = 0; x < width && drawn.count < mostRects; column++, x += cell) {
      brush.fillStyle = (row + column) % 2 === 0 ? colour : other;
      drawn.count++;
      brush.fillRect(x * scale, y * scale, cell * scale, cell * scale);
    }
  }
}

function paintRepeatedRects(brush: Brush, drawn: Drawn, step: PaintStep, size: [number, number], scale: number): void {
  const [width, height] = size;
  const { dx = 0, dy = 0, shift = 0, cycle = 2 } = step.repeat ?? {};
  const [x0, y0] = [step.x ?? 0, step.y ?? 0];
  const rowStep = step.repeat && dy >= 0.1 ? dy : height + 1;
  for (let row = 0, y = y0; y < height && drawn.count < mostRects; row++, y += rowStep) {
    const along = x0 + (row % Math.max(1, cycle)) * shift;
    const columnStep = step.repeat && dx >= 0.1 ? dx : width + 1;
    for (let x = along; x < width && drawn.count < mostRects; x += columnStep) {
      drawRect(brush, drawn, step, x, y, scale);
    }
  }
}

/** An oval about (x, y), <width> by <height> metres. */
function paintEllipse(brush: Brush, drawn: Drawn, step: PaintStep, scale: number): void {
  if (drawn.count++ >= mostRects) {
    return;
  }
  brush.beginPath();
  brush.ellipse((step.x ?? 0) * scale, (step.y ?? 0) * scale, (step.width ?? 0) / 2 * scale, (step.height ?? 0) / 2 * scale, 0, 0, Math.PI * 2);
  brush.fill();
}

/** A filled shape through <points>, in order; nothing for fewer than three. */
function paintPolygon(brush: Brush, drawn: Drawn, points: readonly [number, number][], scale: number): void {
  const [first, ...rest] = points;
  if (!first || rest.length < 2 || drawn.count++ >= mostRects) {
    return;
  }
  brush.beginPath();
  brush.moveTo(first[0] * scale, first[1] * scale);
  for (const [x, y] of rest) {
    brush.lineTo(x * scale, y * scale);
  }
  brush.closePath();
  brush.fill();
}

/** Draws a recipe's steps over a surface of <width> by <height> metres. */
export function paintSteps(brush: Brush, steps: readonly PaintStep[], width: number, height: number, scale: number, colours: PaintColours): void {
  const drawn: Drawn = { count: 0 };
  for (const step of steps) {
    const colour = colourOf(step.colour, step.shade, colours);
    brush.fillStyle = colour;
    brush.strokeStyle = colour;
    if (step.op === "fill") {
      brush.fillRect(0, 0, width * scale, height * scale);
    } else if (step.op === "checker") {
      paintChecker(brush, drawn, step, [width, height], scale, colours);
    } else if (step.op === "rect") {
      paintRepeatedRects(brush, drawn, step, [width, height], scale);
    } else if (step.op === "ellipse") {
      paintEllipse(brush, drawn, step, scale);
    } else if (step.op === "polygon") {
      paintPolygon(brush, drawn, step.points ?? [], scale);
    }
  }
}
