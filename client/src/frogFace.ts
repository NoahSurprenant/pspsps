// A frog, drawn in the page in its colour, with the line round it that every drawing of the game has: a white one is seen
// on paper too. A picture only: its colour or its name is written beside it.
import { frogKindOf, frogLook } from "./frogLooks";

/** The drawing's SVG, inside its svg element: a frog of the colour as the server names it ("White"); green for one not known. */
export function frogMarkup(colour: string): string {
  const { body, belly, line } = frogLook(frogKindOf(colour) ?? "green");
  const eye = (x: number): string =>
    `<circle cx="${x}" cy="9" r="7" fill="${body}"/><circle cx="${x}" cy="8.8" r="4.3" fill="#fff" stroke="none"/><circle cx="${x}" cy="8.8" r="2.4" fill="${line}" stroke="none"/>`;
  return `<g stroke="${line}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">`
    + `<path d="M22 9 C36 9 42 17 42 24 C42 31 33 34.5 22 34.5 C11 34.5 2 31 2 24 C2 17 8 9 22 9 Z" fill="${body}"/>`
    + `<ellipse cx="22" cy="28" rx="11" ry="5" fill="${belly}" stroke="none"/>${eye(12)}${eye(32)}`
    + `<path d="M13 22 Q22 28 31 22" fill="none"/></g>`;
}

export function frogFace(colour: string): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 44 36");
  svg.setAttribute("class", "frog-swatch");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = frogMarkup(colour);
  return svg;
}
