// The homes to visit, in the map's own sheet: the player's own and the lane first, then every home that lets them in, a page of
// the server's list (HomesToVisit) at a time, and a press on one goes straight in. What it knows is HomesFound, pure; the rest
// draws it.
import { furFace } from "./catFace";
import { drawnWords, el } from "./dom";
import type { HomeToVisit, HomesPage } from "./types";

export interface HomesActions {
  /** A page of the homes from <from> on, with <name> in their owners' names. */
  find(name: string, from: number): Promise<HomesPage>;
  /** Goes into the home; told <why> when it doesn't let the player in after all, or is full. */
  visit(ownerId: string, refused: (why: string) => void): void;
  yourHome(): void;
  /** To the player's front yard or the lane's start; none while there is no lane. */
  walkTheLane?: () => void;
  message(error: unknown): string;
}

/** From how many homes on there is a box to search them by name. */
export const searchFrom = 13;

/** The homes found so far for a name: pages join on in their order, each home once. */
export class HomesFound {
  homes: readonly HomeToVisit[] = [];
  /** Where the next page starts; null when there is none. */
  next: number | null = null;
  /** There are homes enough to search: found out with no name looked for, and so from then on. */
  searchable = false;
  name = "";
  private asked = 0;

  /** Starts anew, for <name>: what its request is known by. */
  look(name: string): number {
    this.name = name.trim();
    this.homes = [];
    this.next = null;
    return ++this.asked;
  }

  /** Another page of the same, if there is one: not while another name is looked for. */
  more(): { asked: number; from: number } | undefined {
    return this.next === null ? undefined : { asked: ++this.asked, from: this.next };
  }

  /** Whether <asked> was the last request: one before it nobody waits for any more, whatever came of it. */
  isLast(asked: number): boolean {
    return asked === this.asked;
  }

  /** Takes the page that request <asked> came back with; false for one that isn't the last (isLast). */
  take(asked: number, page: HomesPage): boolean {
    if (!this.isLast(asked)) return false;
    const known = new Set(this.homes.map(({ playerId }) => playerId));
    this.homes = [...this.homes, ...page.homes.filter(({ playerId }) => !known.has(playerId))];
    this.next = page.next;
    if (this.name === "") this.searchable = page.total >= searchFrom;
    return true;
  }

  /** What stands in the place of the homes when there are none. */
  get empty(): string {
    if (this.homes.length > 0 || this.next !== null) return "";
    return this.name === "" ? "Nobody else's home is open right now." : `No open home of a cat called “${this.name}”.`;
  }
}

/** What a home's button is called: whose it is, and what its marks say. */
export const homeName = ({ displayName, isFriend, isOnline }: HomeToVisit): string =>
  [`Visit ${displayName}'s home`, ...(isFriend ? ["your friend"] : []), ...(isOnline ? ["online"] : [])].join(", ");

/** How long the search waits for the next letter, in milliseconds. */
const typing = 250;

/** The list as it is now, for the map's sheet; <back> shows the map again. */
export function homesPanel(actions: HomesActions, ownHome: boolean, back: () => void): HTMLElement {
  const found = new HomesFound();
  const press = (text: string, onClick: () => void, className = ""): HTMLButtonElement => {
    const button = el("button", { text, className });
    button.type = "button";
    button.addEventListener("click", onClick);
    return button;
  };
  const search = el("input", { className: "homes-search" });
  search.type = "search";
  search.placeholder = "Find a cat's home";
  search.setAttribute("aria-label", "Find a cat's home by name");
  search.autocomplete = "off";
  search.maxLength = 40;
  search.hidden = true;
  const list = el("ul", { className: "friend-list homes-list" });
  list.setAttribute("aria-label", "Homes to visit");
  const said = el("p", { className: "homes-said" });
  said.setAttribute("role", "status");
  const more = press("More homes", () => {
    const next = found.more();
    if (next) void ask(next.asked, next.from, true);
  }, "homes-more");
  more.hidden = true;

  const row = (home: HomeToVisit): HTMLElement => {
    const where = el("span", { className: "where online", text: home.isOnline ? "Online" : "" });
    const name = el("span", { className: "name", text: home.displayName }, ...(home.isFriend ? drawnWords("♥") : []));
    const visit = press("", () => {
      where.className = "where";
      where.textContent = "";
      where.setAttribute("role", "alert");
      actions.visit(home.playerId, (why) => (where.textContent = why));
    }, "home-pick");
    visit.setAttribute("aria-label", homeName(home));
    visit.append(furFace(home.furColor), name);
    return el("li", { className: "friend" }, visit, where);
  };

  const ask = async (asked: number, from: number, goOn = false): Promise<void> => {
    try {
      const already = found.homes.length;
      if (!found.take(asked, await actions.find(found.name, from))) return;
      const added = found.homes.slice(already).map(row);
      if (goOn) list.append(...added);
      else list.replaceChildren(...added);
      said.textContent = found.empty;
      search.hidden = !found.searchable;
      // The button that asked is where the focus was: on to the first home it brought.
      if (goOn) added[0]?.querySelector("button")?.focus();
      more.hidden = found.next === null;
    } catch (error) {
      if (found.isLast(asked)) said.textContent = actions.message(error);
    }
  };
  // The homes of the name before go at once, and with them the way to more of them, whatever comes of looking.
  const look = (name: string): void => {
    const asked = found.look(name);
    list.replaceChildren();
    more.hidden = true;
    said.textContent = "Looking for homes…";
    void ask(asked, 0);
  };
  let wait = 0;
  search.addEventListener("input", () => {
    window.clearTimeout(wait);
    wait = window.setTimeout(() => look(search.value), typing);
  });

  look("");
  const { walkTheLane } = actions;
  return el("div", { className: "homes" },
    el("div", { className: "actions homes-ways" },
      ownHome ? el("p", { text: "You're home." }) : press("Your home", actions.yourHome, "primary"),
      ...(walkTheLane ? [press("Walk down the lane", walkTheLane, "primary")] : []),
    ),
    search,
    el("div", { className: "homes-scroll" }, list, said, more),
    press("Back to the map", back, "homes-back"),
  );
}
