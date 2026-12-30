// The panel the paintbrush opens, under the room like the decorating panel: the house's style, its colours, its fence and what
// stands on each spot of its yard, tried on the house itself, which only the player sees change until they keep it.
import { el } from "./dom";
import { houseColours, isDark, paintSets } from "./housePaint";
import {
  colourNames, houseSections, isChanged, isChosen, keepButton, leaveButton, offered, paintSlots, setOf, withColour, withItem, withSet, yardSpots, type HouseEdit,
} from "./houseEdit";
import type { OutsideItem } from "./types";

export interface HousePanelActions {
  /** The look or the section changed: shown again so. */
  change(edit: HouseEdit): void;
  /** Buys what is missing, and shows the look to everyone. */
  keep(): void;
  done(): void;
}

/** A picture of <item> in the house's colours, once it has been drawn. */
export type ItemPicture = (item: OutsideItem) => Promise<string>;

function press(text: string, key: string, onClick: () => void, className = "", label?: string): HTMLButtonElement {
  const button = el("button", { className, text });
  button.type = "button";
  button.dataset.focusKey = key;
  if (label) button.setAttribute("aria-label", label);
  button.addEventListener("click", onClick);
  return button;
}

function pressed(button: HTMLButtonElement, on: boolean): HTMLButtonElement {
  button.setAttribute("aria-pressed", String(on));
  return button;
}

const group = (label: string, className: string, ...buttons: HTMLElement[]): HTMLElement => {
  const element = el("div", { className }, ...buttons);
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", label);
  return element;
};

const titled = (name: string): string => name.slice(0, 1).toUpperCase() + name.slice(1);

function itemChoice(edit: HouseEdit, item: OutsideItem, picture: ItemPicture, actions: HousePanelActions): HTMLElement {
  const price = item.owned ? "Yours" : `${item.price} coins`;
  const pick = pressed(press("", `item-${item.id}`, () => actions.change(withItem(edit, item)), "house-choice", `${item.name}, ${price}`), isChosen(edit, item));
  const image = el("img", {});
  image.alt = "";
  picture(item).then((url) => (image.src = url), () => image.remove());
  pick.append(image, el("span", { className: "house-choice-name", text: item.name }), el("span", { className: "house-choice-price", text: price }));
  return pick;
}

function swatches(edit: HouseEdit, actions: HousePanelActions): HTMLElement[] {
  const set = setOf(edit.look);
  const ready = Object.entries(paintSets).map(([name, paint]) => {
    const pick = pressed(press("", `set-${name}`, () => actions.change(withSet(edit, paint)), "house-set", titled(name)), name === set);
    pick.title = titled(name);
    const [walls, roof, door] = [houseColours.walls[paint.walls], houseColours.roof[paint.roof], houseColours.door[paint.door]];
    pick.style.background = `linear-gradient(${roof} 0 42%, ${walls} 0)`;
    const front = el("span", {});
    front.style.background = door ?? "";
    pick.append(front);
    return pick;
  });
  const rows = paintSlots.map(({ slot, label }) => el("div", { className: "house-colours" }, el("h3", { text: label }), group(label, "house-swatches", ...colourNames(slot).map((name) => {
    const colour = houseColours[slot][name] ?? "";
    const pick = pressed(press("", `${slot}-${name}`, () => actions.change(withColour(edit, slot, name)), "house-swatch", `${titled(name)} ${label.toLowerCase()}`), edit.look[slot] === name);
    pick.title = titled(name);
    pick.style.background = colour;
    // The mark on the chosen one reads on the lightest and the darkest of them.
    pick.classList.toggle("dark", isDark(colour));
    return pick;
  }))));
  return [el("div", { className: "house-colours" }, el("h3", { text: "Ready sets" }), group("Ready sets", "house-swatches", ...ready)), ...rows];
}

function choices(edit: HouseEdit, picture: ItemPicture, actions: HousePanelActions): HTMLElement[] {
  if (edit.section === "colours") return swatches(edit, actions);
  const items = offered(edit).map((item) => itemChoice(edit, item, picture, actions));
  if (edit.section !== "yard") return [group(edit.section === "house" ? "House" : "Fence", "house-choices", ...items)];
  const spots = yardSpots.map((name, spot) => pressed(press(name, `spot-${spot}`, () => actions.change({ ...edit, spot }), "house-spot"), spot === edit.spot));
  const nothing = pressed(press("Nothing", "item-none", () => actions.change(withItem(edit, undefined)), "house-choice house-nothing"), !edit.look.yard[edit.spot]);
  return [group("Where in the yard", "house-spots", ...spots), group(yardSpots[edit.spot] ?? "Yard", "house-choices", nothing, ...items)];
}

/** What the panel holds, for the look as it is tried. */
export function housePanel(edit: HouseEdit, picture: ItemPicture, actions: HousePanelActions): Node[] {
  const heading = el("h2", { text: "Your house", id: "decorate-title" });
  heading.tabIndex = -1;
  const [keep, leave] = [keepButton(edit), leaveButton(edit)];
  const button = press(keep.label, "keep", actions.keep, "primary");
  button.disabled = keep.disabled;
  const back = press("Undo", "undo", () => actions.change({ ...edit, look: edit.outside.look }), "", "Undo the changes");
  back.disabled = !isChanged(edit);
  const says = el("p", { className: "decorate-hint", id: "house-says", text: keep.says });
  says.setAttribute("role", "status");
  button.setAttribute("aria-describedby", says.id);
  return [
    // All of it stays in sight over the list: on a narrow screen in two rows.
    el("div", { className: "decorate-head house-head" }, heading, el("div", { className: "actions" }, back, button), press(leave.label, "done", actions.done, "house-done", leave.says)),
    group("What to change", "house-sections", ...houseSections.map(({ id, label }) => pressed(press(label, `section-${id}`, () => actions.change({ ...edit, section: id })), id === edit.section))),
    says,
    el("div", { className: "house-offer" }, ...choices(edit, picture, actions)),
  ];
}
