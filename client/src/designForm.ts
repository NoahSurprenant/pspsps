// The changes the admin page makes to a prop design, one at a time: each returns a new design.
import type { Part, PropDesign } from "./props";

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

export function designFrom(text: string, kind: string): { design: PropDesign } | { problem: string } {
  try {
    const { size, parts, growth } = JSON.parse(text) as Partial<PropDesign>;
    if (typeof size !== "number" || !Array.isArray(parts)) return { problem: "A design needs a size and a list of parts." };
    return { design: { kind, size, parts, ...(growth ? { growth } : {}) } };
  } catch (error) {
    return { problem: `That isn't JSON: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export function filterKinds(kinds: readonly string[], search: string): string[] {
  const wanted = search.trim().toLowerCase();
  return kinds.filter((kind) => kind.includes(wanted));
}
