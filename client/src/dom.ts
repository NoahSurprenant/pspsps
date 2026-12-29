// Building the page's HTML in code, shared by the game's overlay (ui.ts) and the admin page (adminPage.ts): nothing of
// the 3D scene, so the admin page loads none of it.

/** An element <tag> with its text, class and ID (each when given), holding <children>. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, options: { text?: string; className?: string; id?: string } = {}, ...children: Node[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (options.text) element.textContent = options.text;
  if (options.className) element.className = options.className;
  if (options.id) element.id = options.id;
  element.append(...children);
  return element;
}

/** Words a screen reader says and a test reads, unseen on the page: the name of a button that is drawn. */
export function unseen(text: string): HTMLElement {
  return el("span", { className: "visually-hidden", text });
}

/** The signs our words have, and the picture the game draws for each (roomUi.css, gameUi.css). */
const pictures: ReadonlyMap<string, string> = new Map([
  ["🪙", "coin"], ["🎣", "fish"], ["🔥", "flame"], ["💧", "drop"], ["❄", "flake"], ["❄️", "flake"], ["✨", "spark"], ["🌊", "wave"],
  ["🐱", "cat"], ["💫", "dizzy"], ["♥", "heart"], ["★", "star"], ["●", "dot"], ["◀", "arrow left"], ["▶", "arrow right"], ["▲", "arrow up"],
  ["▼", "arrow down"],
]);
const signs = /(🪙|🎣|🔥|💧|❄️?|✨|🌊|🐱|💫|♥|★|●|◀|▶|▲|▼)/u;

/** <words> cut where the game has a picture for a sign: each piece as written, and its picture's name if it has one. */
export function wordsAndPictures(words: string): { text: string; picture?: string }[] {
  return words.split(signs).filter((text) => text !== "").map((text) => {
    const picture = pictures.get(text);
    return picture ? { text, picture } : { text };
  });
}

/**
 * <words> with each sign the game has a picture for in an element of its own, which is drawn over it. The words stay as
 * they are: copied, read out or searched, a coin is still a coin.
 */
export function drawnWords(words: string): Node[] {
  return wordsAndPictures(words).map(({ text, picture }) =>
    picture ? el("span", { className: `picture ${picture}`, text }) : document.createTextNode(text));
}

/** Writes <words> on <node>, their signs drawn; nothing is touched when it says them already. */
export function writeWords(node: HTMLElement, words: string): void {
  if (node.textContent !== words) node.replaceChildren(...drawnWords(words));
}
