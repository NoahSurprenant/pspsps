// The pets' small sheets over the room: the Pet Shop's adoption stand, its food machine, and one of the player's own
// frogs (its needs, Walk, and the care to give it). What they say and offer is pets.ts's; this only builds the page.
import { drawnWords, el } from "./dom";
import { frogKindOf, frogLook } from "./frogLooks";
import { frogTricks } from "./frogTrickList";
import {
  adoptionProblem, canDig, cardFrogGroups, careButtons, feedButtons, foodRows, furnitureRows, hatButtons, hatRows, moveButton, nameProblem, needRows, sheetDrawers, superToyRows,
  walkButton, type CardFrog, type CareAction, type HatButton,
} from "./pets";
import type { FrogTrick, PetState, PetsView } from "./types";

function heading(text: string): HTMLElement {
  const h = el("h2", { text, id: "dialog-title" });
  h.tabIndex = -1;
  h.autofocus = true;
  return h;
}

function button(text: string, onClick: () => void, className = "", focusKey?: string): HTMLButtonElement {
  const element = el("button", { className }, ...drawnWords(text));
  element.type = "button";
  element.addEventListener("click", onClick);
  if (focusKey) element.dataset.focusKey = focusKey;
  return element;
}

/** A frog's colour as a small round swatch: its body, and its belly. */
function swatch(colour: string): HTMLElement {
  const look = frogLook(frogKindOf(colour) ?? "green");
  const dot = el("span", { className: "frog-swatch" });
  dot.style.background = `radial-gradient(circle at 50% 70%, ${look.belly} 32%, ${look.body} 34%)`;
  dot.setAttribute("aria-hidden", "true");
  return dot;
}

/** A picture of a food the machine sells (roomUi.css has one for each). */
function food(id: string): HTMLElement {
  const picture = el("span", { className: `food-picture ${id}` });
  picture.setAttribute("aria-hidden", "true");
  return picture;
}

/**
 * The adoption stand: the ten colours to pick from, a name, and the button that adopts, off (with why) when the player
 * can't adopt now. <adopt> is told the colour and the name as typed (the server title-cases it).
 */
export function adoptionSheet(view: PetsView, adopt: (colour: string, name: string) => void, say: (message: string) => void): Node[] {
  const colours = el("div", { className: "frog-colours" });
  colours.setAttribute("role", "radiogroup");
  colours.setAttribute("aria-label", "Colour");
  view.colours.forEach((colour, index) => {
    const input = el("input");
    input.type = "radio";
    input.name = "frog-colour";
    input.value = colour;
    input.checked = index === 0;
    const label = el("label", { className: "frog-colour" }, input, swatch(colour), el("span", { text: colour }));
    colours.append(label);
  });
  const name = el("input", { id: "frog-name" });
  name.type = "text";
  name.maxLength = view.maxNameLength;
  name.autocomplete = "off";
  name.placeholder = "Name";
  name.setAttribute("aria-label", "Your frog's name");
  const problem = adoptionProblem(view);
  const go = button(`Adopt · 🪙 ${view.adoptionPrice}`, () => {
    const picked = colours.querySelector<HTMLInputElement>("input:checked")?.value ?? view.colours[0] ?? "Green";
    const wrong = nameProblem(name.value.trim(), view.maxNameLength);
    if (wrong) {
      say(wrong);
      return;
    }
    adopt(picked, name.value.trim());
  }, "primary", "adopt");
  go.disabled = problem !== undefined;
  return [
    heading("Adopt a frog"),
    el("p", { text: `Each comes with five fly crisps, an apple and a toy of its own. Up to ${view.maxPets} frogs for now: as many as your home holds.` }),
    colours,
    el("div", { className: "actions" }, name, go),
    ...(problem ? [el("p", { className: "note", text: problem })] : []),
  ];
}

/**
 * The food machine: each food, how many the player has, and a button for one (if sold singly) and for ten; then each
 * colour's super toy, bought once.
 */
export function foodSheet(
  view: PetsView, buy: (foodId: string, ten: boolean) => void, buyToy: (colour: string) => void = () => {}, buyHat: (hatId: string) => void = () => {},
  buyFurniture: (itemId: string) => void = () => {},
): Node[] {
  const list = el("ul", { className: "pet-foods" });
  for (const row of foodRows(view)) {
    const buys = row.buys.map((choice) => {
      const pick = button(choice.label, () => buy(row.id, choice.ten), "", `${row.id}-${choice.ten ? 10 : 1}`);
      pick.disabled = choice.disabled;
      pick.setAttribute("aria-label", `Buy ${choice.ten ? 10 : 1} ${row.name} for ${choice.price} coins`);
      return pick;
    });
    list.append(el("li", {}, food(row.id), el("span", { className: "item-name", text: row.name }), el("span", { className: "item-status", text: `×${row.have}` }), ...buys));
  }
  const toys = el("ul", { className: "pet-foods super-toys" });
  for (const row of superToyRows(view)) {
    const pick = button(row.label, () => buyToy(row.colour), "", `super-${row.colour}`);
    pick.disabled = row.disabled;
    pick.setAttribute("aria-label", row.have ? `${row.name}: had` : `Buy the ${row.name} for ${view.superToyPrice} coins`);
    toys.append(el("li", {}, swatch(row.colour), el("span", { className: "item-name", text: row.name }), pick));
  }
  const hats = el("ul", { className: "pet-foods pet-hats" });
  for (const row of hatRows(view)) {
    const pick = button(row.label, () => buyHat(row.id), "", row.id);
    pick.disabled = row.disabled;
    pick.setAttribute("aria-label", row.have ? `${row.name}: had` : `Buy the ${row.name} for ${view.hatPrice} coins`);
    hats.append(el("li", {}, el("span", { className: "item-name", text: row.name }), pick));
  }
  const furniture = el("ul", { className: "pet-foods pet-furniture" });
  for (const row of furnitureRows(view)) {
    const pick = button(row.label, () => buyFurniture(row.id), "", row.id);
    pick.disabled = row.disabled;
    pick.setAttribute("aria-label", `Buy a ${row.name} for ${row.label.replace("🪙 ", "")} coins`);
    furniture.append(el("li", {}, el("span", { className: "item-name", text: row.name }), el("span", { className: "item-status", text: `×${row.have}` }), pick));
  }
  return [
    heading("Pet food"), list, el("h3", { text: "Super toys" }), toys, el("h3", { text: "Frog hats" }), hats,
    ...(furniture.childElementCount > 0 ? [el("h3", { text: "Frog furniture" }), el("p", { className: "note", text: "For your home: your frogs use it." }), furniture] : []),
  ];
}

/** What a frog's sheet can ask for. */
export interface PetActions {
  walk: (petId: string | null) => void;
  care: (action: CareAction) => void;
  feed: (foodId: string) => void;
  /** The frog out on a walk digs for treasure. */
  dig: () => void;
  /** The frog out on a walk does a trick. */
  trick: (trick: FrogTrick) => void;
  /** The frog moves to the backyard, or home. */
  move: (toBackyard: boolean) => void;
  /** The frog puts on a hat the player has, or takes its hat off (null). */
  wear: (hatId: string | null) => void;
  /** Asks to let the frog go (letGoSheet asks again before anything is done). */
  letGo: () => void;
}

/** One of the player's own frogs: its name, its four needs, Walk (or Take home), the free care, and the food they have. */
export function petSheet(view: PetsView, pet: PetState, act: PetActions): Node[] {
  const needs = el("div", { className: "pet-needs" }, ...needRows(pet).map((need) => {
    const meter = el("meter");
    meter.min = 0;
    meter.max = 100;
    meter.low = 25;
    meter.optimum = 100;
    meter.value = need.value;
    meter.setAttribute("aria-label", `${need.label} ${need.value} of 100`);
    return el("label", { className: `pet-need ${need.label.toLowerCase()}${need.low ? " low" : ""}` }, el("span", { text: need.label }), meter);
  }));
  const walk = walkButton(view, pet);
  const move = moveButton(view, pet);
  const drawers = sheetDrawers(view, pet).map((kind) => kind === "tricks"
    ? drawer("Tricks", "tricks", frogTricks.map((t) => button(t.label, () => act.trick(t.trick), "", t.trick)))
    : drawer("Hats", "hats", hatButtons(view, pet).map((hat) => wearButton(hat, () => act.wear(hat.hatId)))));
  const feeds = feedButtons(view, pet);
  return [
    heading(pet.name),
    needs,
    el("div", { className: "actions" },
      button(walk.label, () => act.walk(walk.petId), "primary", "walk"),
      ...(move ? [button(move.label, () => act.move(move.toBackyard), "", "move")] : []),
      ...(canDig(view, pet) ? [button("Dig", () => act.dig(), "", "dig")] : []),
      ...careButtons(view, pet).map((care) => button(care.label, () => act.care(care.action), "", care.action)),
      ...drawers.map((drawer) => drawer.toggle),
      button("Let go", () => act.letGo(), "", "let-go")),
    ...drawers.map((drawer) => drawer.panel),
    feeds.length > 0
      ? el("div", { className: "actions" }, ...feeds.map((feed) => button(feed.label, () => act.feed(feed.foodId), "", feed.foodId)))
      : el("p", { className: "note", text: "No food left: the Pet Shop's machine sells more." }),
  ];
}

/**
 * A button that shows or hides a row of more buttons under the sheet's actions (the tricks, the hats), so the sheet stays
 * low enough for the frog to show above it: closed to begin with.
 */
function drawer(label: string, key: string, items: HTMLElement[]): { toggle: HTMLButtonElement; panel: HTMLElement } {
  const panel = el("div", { className: `actions pet-drawer pet-${key}`, id: `pet-${key}` }, ...items);
  panel.hidden = true;
  const toggle = button(label, () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
  }, "", `open-${key}`);
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", panel.id);
  return { toggle, panel };
}

// A hat to put on (pressed when the frog wears it), or Take off.
function wearButton(hat: HatButton, onClick: () => void): HTMLButtonElement {
  const pick = button(hat.label, onClick, hat.worn ? "primary" : "", hat.hatId ?? "hat-off");
  if (hat.hatId) pick.setAttribute("aria-pressed", String(hat.worn));
  return pick;
}

/**
 * Before letting <pet> go: what it means (for good, nothing paid back, what is kept), the button that does it, and Keep,
 * back to its sheet.
 */
export function letGoSheet(pet: PetState, confirm: () => void, keep: () => void): Node[] {
  return [
    heading(`Let ${pet.name} go?`),
    el("p", { text: `${pet.name} will hop off to live in the wild, for good. No coins come back; its hats, toys and food stay with you.` }),
    el("div", { className: "actions" }, button(`Let ${pet.name} go`, confirm, "danger", "let-go-sure"), button(`Keep ${pet.name}`, keep, "primary", "keep")),
  ];
}

/** The player's frogs on their own card (pets.ts cardFrogs): each a button with its colour, which opens its sheet; with none yet, where to find one. */
export function cardFrogsSection(frogs: readonly CardFrog[], open: (petId: string) => void): Node[] {
  if (frogs.length === 0) return [el("h3", { text: "Frogs" }), el("p", { className: "empty no-frogs", text: "No frogs yet. The Pet Shop has some looking for a home." })];
  return cardFrogGroups(frogs).flatMap((group) => {
    const list = el("ul", { className: "card-frogs" });
    for (const frog of group.frogs) {
      const pick = el("button", { className: "card-frog" }, swatch(frog.colour), el("span", { text: frog.label }));
      pick.type = "button";
      pick.addEventListener("click", () => open(frog.petId));
      list.append(el("li", {}, pick));
    }
    return [el("h3", { text: group.heading }), list];
  });
}
