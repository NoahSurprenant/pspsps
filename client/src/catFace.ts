// A cat's face, drawn in the page: in a coat's colours for the furs, and in a kind's own marks for the worlds, which are
// named for kinds of cats. A picture only: what it stands for is written beside it.
import { coatOf } from "./fur";
import type { FurColor } from "./types";
import type { Climate } from "./weather";

/** What a face is drawn from: its colours, and the marks laid over the head, under its eyes. */
export interface Face {
  body: string;
  ear: string;
  line: string;
  eyes: string;
  marks: string;
}

const eyesOf = (colour: string, line: string): string =>
  [16, 32].map((x) => `<circle cx="${x}" cy="26" r="4.2" fill="${colour}" stroke="${line}" stroke-width="1.6"/><circle cx="${x}" cy="26.4" r="2.1" fill="${line}"/>`).join("");
const stripes = (colour: string): string =>
  `<path d="M18 12 L19.5 18 M24 11 V19 M30 12 L28.5 18 M5.5 25 L10 26 M42.5 25 L38 26" stroke="${colour}" stroke-width="3" fill="none"/>`;
const patches = (one: string, two: string): string =>
  `<path d="M4 23 L7 4 L19 13 Q21 22 12 24 Z" fill="${one}"/><path d="M29 13 L41 4 L43 18 Q36 24 30 19 Z" fill="${two}"/>`;

/** The marks each coat has over its main colour (fur.ts has its colours). */
export function coatFace(fur: FurColor): Face {
  const { body, accent, line } = coatOf(fur);
  const marks: Partial<Record<FurColor, string>> = {
    Orange: stripes(accent),
    Grey: stripes(accent),
    Calico: patches(accent, "#4b4a58"),
    Tuxedo: `<path d="M24 14 Q20 26 12 33 Q17 41 24 41 Q31 41 36 33 Q28 26 24 14 Z" fill="${accent}"/>`,
  };
  return { body, ear: accent, line, eyes: "#ffc85a", marks: marks[fur] ?? "" };
}

const tabby: Face = { body: "#d99a55", ear: "#a8662c", line: "#2a2230", eyes: "#b6e07a", marks: stripes("#8a4f1f") };

/** The faces of the worlds, by ID: any other world has the tabby's. */
const worldFaces: ReadonlyMap<string, Face> = new Map([
  ["tabby", tabby],
  ["calico", { body: "#fbf6ec", ear: "#ef9a4a", line: "#2a2230", eyes: "#ffc85a", marks: patches("#ef9a4a", "#4b4a58") }],
  ["siamese", {
    body: "#f7e9cf", ear: "#5b4038", line: "#2a2230", eyes: "#6cc4f2",
    marks: '<path d="M24 19 Q36 22 34 33 Q30 41 24 41 Q18 41 14 33 Q12 22 24 19 Z" fill="#7a574a"/>',
  }],
]);

/** The face's SVG, inside its svg element. */
export function faceMarkup({ body, ear, line, eyes, marks }: Face): string {
  const head = "M5 22 L6 4 L18 12 Q24 10.5 30 12 L42 4 L43 22 C47 34 39 42 24 42 C9 42 1 34 5 22 Z";
  return `<g stroke-linejoin="round" stroke-linecap="round"><path d="${head}" fill="${body}"/>`
    + `<path d="M8.5 9 L9.5 17 L15 13 Z M39.5 9 L38.5 17 L33 13 Z" fill="${ear}"/>${marks}`
    + `<path d="${head}" fill="none" stroke="${line}" stroke-width="2.6"/>${eyesOf(eyes, line)}`
    + `<path d="M22.4 31 h3.2 l-1.6 1.8 Z" fill="${line}" stroke="${line}"/><path d="M20 35 Q24 38 24 33.5 Q24 38 28 35" fill="none" stroke="${line}" stroke-width="1.8"/></g>`;
}

const ink = "#2a2230";

/** The picture of the world where it is always sunny, in place of a cat's face: a sun with its rays all round, a cat's eyes and mouth on it. */
function sunMarkup(): string {
  const ray = (index: number): string => `<path d="M19.4 9.5 L24 0.2 L28.6 9.5 Z" transform="rotate(${index * 36} 24 22)"/>`;
  const rays = Array.from({ length: 10 }, (_, index) => ray(index)).join("");
  return '<g stroke-linejoin="round" stroke-linecap="round">'
    + `<g class="sun-rays" fill="#ff9a2e" stroke="${ink}" stroke-width="2">${rays}</g>`
    + `<circle cx="24" cy="22" r="13" fill="#ffd43b" stroke="${ink}" stroke-width="2.4"/>`
    + `<circle cx="19.6" cy="20.6" r="1.7" fill="${ink}"/><circle cx="28.4" cy="20.6" r="1.7" fill="${ink}"/>`
    + `<path d="M20.6 25.4 Q24 28.6 24 24.6 Q24 28.6 27.4 25.4" fill="none" stroke="${ink}" stroke-width="1.8"/></g>`;
}

/** The picture of the world where it always rains: a cloud with a cat's eyes and mouth, big drops falling from it. */
function rainMarkup(): string {
  const drop = (x: number, y: number): string => `<path d="M${x} ${y} q4.4 5.8 0 8.6 q-4.4 -2.8 0 -8.6 Z"/>`;
  return '<g stroke-linejoin="round" stroke-linecap="round">'
    + `<g class="rain-drops" fill="#3d9be9" stroke="${ink}" stroke-width="1.8">${drop(12, 31)}${drop(24, 34)}${drop(36, 31)}</g>`
    + `<path d="M12 28.6 A8 8 0 0 1 10.6 12.8 A12.6 12.6 0 0 1 34 9.6 A9.6 9.6 0 0 1 37 28.6 Z" fill="#a9bbd6" stroke="${ink}" stroke-width="2.4"/>`
    + `<circle cx="19" cy="17.4" r="1.8" fill="${ink}"/><circle cx="29" cy="17.4" r="1.8" fill="${ink}"/>`
    + `<path d="M20.6 22 Q24 25.2 24 21.2 Q24 25.2 27.4 22" fill="none" stroke="${ink}" stroke-width="1.8"/></g>`;
}

/** What is drawn for the world <id>: a cat of its kind, or its weather where that never changes. */
export function worldMarkup(id: string, climate?: Climate | null): string {
  if (climate === "sunny") return sunMarkup();
  return climate === "rainy" ? rainMarkup() : faceMarkup(faceOfWorld(id));
}

function drawn(markup: string): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 48 44");
  svg.setAttribute("class", "cat-face");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = markup;
  return svg;
}

/** A cat's face in the coat <fur>. */
export function furFace(fur: FurColor): SVGSVGElement {
  return drawn(faceMarkup(coatFace(fur)));
}

/** The picture of the world <id>. */
export function worldFace(id: string, climate?: Climate | null): SVGSVGElement {
  return drawn(worldMarkup(id, climate));
}

export function faceOfWorld(id: string): Face {
  return worldFaces.get(id) ?? tabby;
}
