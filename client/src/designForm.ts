// The changes the admin page makes to a prop design, one at a time: each returns a new design.
import type { Part, PropDesign } from "./props";

/** The width of a part's outline (props.ts): a design must be wider than it. */
const outline = 0.05;

export type PartField = "colour" | "width" | "height" | "depth" | "diameter" | "x" | "y" | "z";

export const editableShapes = ["box", "cylinder", "ball"] as const;
export type EditableShape = (typeof editableShapes)[number];

const axes = { x: 0, y: 1, z: 2 } as const;

const change = (design: PropDesign, index: number, to: (part: Part) => Part): PropDesign =>
  ({ ...design, parts: design.parts.map((part, i) => (i === index ? to(part) : part)) });

export function withPart(design: PropDesign, index: number, field: PartField, value: string | number): PropDesign {
  return change(design, index, (part) => {
    if (field === "x" || field === "y" || field === "z") {
      const at: [number, number, number] = [...part.at];
      at[axes[field]] = Number(value);
      return { ...part, at };
    }
    return { ...part, [field]: field === "colour" ? String(value) : Number(value) } as Part;
  });
}

/** The part as another shape: its place, turn and colour kept, its sizes carried over where the new shape has them. */
export function withShape(design: PropDesign, index: number, shape: EditableShape): PropDesign {
  return change(design, index, (part) => {
    const sizes = part as { width?: number; height?: number; diameter?: number };
    const across = sizes.diameter ?? sizes.width ?? 0.4;
    const height = sizes.height ?? across;
    const kept = { at: part.at, colour: part.colour, ...(part.turn ? { turn: part.turn } : {}), ...(part.outlined === false ? { outlined: false } : {}) };
    if (shape === "box") return { shape, width: across, height, depth: across, ...kept };
    if (shape === "cylinder") return { shape, diameter: across, height, ...kept };
    return { shape, diameter: across, ...kept };
  });
}

export function addPart(design: PropDesign): PropDesign {
  return { ...design, parts: [...design.parts, { shape: "box", width: 0.3, height: 0.3, depth: 0.3, at: [0, 0.15, 0], colour: "#c98f5a" }] };
}

export function duplicatePart(design: PropDesign, index: number): PropDesign {
  return { ...design, parts: design.parts.flatMap((part, i) => (i === index ? [part, structuredClone(part)] : [part])) };
}

export function removePart(design: PropDesign, index: number): PropDesign {
  return { ...design, parts: design.parts.filter((_, i) => i !== index) };
}

export function designText(design: PropDesign): string {
  return JSON.stringify({ size: design.size, parts: design.parts, ...(design.growth ? { growth: design.growth } : {}) }, null, 2);
}

/** <models>: the built-in meshes a part may name (those the designs the server serves already use). */
export function designFrom(text: string, kind: string, models: readonly string[] = []): { design: PropDesign } | { problem: string } {
  try {
    const { size, parts, growth } = JSON.parse(text) as Partial<PropDesign>;
    if (typeof size !== "number" || !Array.isArray(parts)) return { problem: "A design needs a size and a list of parts." };
    const problem = size > outline ? partsProblem(parts, "", models) ?? growthProblem(growth, models) : `The size must be above ${outline}.`;
    if (problem) return { problem };
    return { design: { kind, size, parts, ...(growth ? { growth } : {}) } };
  } catch (error) {
    return { problem: `That isn't JSON: ${error instanceof Error ? error.message : String(error)}` };
  }
}

function partsProblem(parts: unknown, where: string, models: readonly string[]): string | undefined {
  if (!Array.isArray(parts) || parts.length === 0) return `${where}There are no parts.`;
  const index = parts.findIndex((part) => !drawable(part, models));
  return index < 0 ? undefined : `${where}Part ${index + 1} can't be drawn: it needs a known shape with its sizes, a place of three numbers and a colour.`;
}

function growthProblem(growth: unknown, models: readonly string[]): string | undefined {
  if (growth === undefined) return undefined;
  if (!Array.isArray(growth)) return "Growth is a list of stages.";
  return growth.map((stage, i) => partsProblem((stage as { parts?: unknown } | null)?.parts, `Growth ${i + 1}: `, models)).find((problem) => problem);
}

function drawable(value: unknown, models: readonly string[]): boolean {
  if (typeof value !== "object" || value === null) return false;
  const part = value as Record<string, unknown>;
  const sized = (...names: string[]): boolean => names.every((name) => typeof part[name] === "number" && part[name] > 0);
  const triple = (list: unknown): boolean => Array.isArray(list) && list.length === 3 && list.every((n) => Number.isFinite(n));
  if (!triple(part["at"]) || (part["turn"] !== undefined && part["turn"] !== null && !triple(part["turn"])) || typeof part["colour"] !== "string" || !/^#[0-9a-fA-F]{6}$/.test(part["colour"])) return false;
  if (part["shape"] === "box") return sized("width", "height", "depth");
  if (part["shape"] === "cylinder") return sized("diameter", "height");
  if (part["shape"] === "ball") return sized("diameter");
  return part["shape"] === "model" && sized("scale") && typeof part["model"] === "string" && models.includes(part["model"]);
}

/** Whether two designs say the same, whatever order their keys came in and whether an absent value is written as null. */
export function sameDesign(a: PropDesign, b: PropDesign): boolean {
  const written = (design: PropDesign): string => JSON.stringify([design.size, design.parts, design.growth ?? []], (_key, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null && v !== undefined).sort(([x], [y]) => x.localeCompare(y)))
      : value);
  return written(a) === written(b);
}

export function filterKinds(kinds: readonly string[], search: string): string[] {
  const wanted = search.trim().toLowerCase();
  return kinds.filter((kind) => kind.includes(wanted));
}
