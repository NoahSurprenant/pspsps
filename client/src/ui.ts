import { whenSeen } from "./whenSeen";
import { drawnWords, el, unseen } from "./dom";
import { musicButton, type MusicSwitch } from "./musicButton";
import { FRAME_RATES, type FrameRate } from "./frameLimit";
import { exitAction, exitSide } from "./doors";
import { openOnFocus } from "./hatches";
import { emoteBar, emoteForKey, isTyping } from "./emotes";
import { isThrowKey } from "./throwing";
import type { Fishing } from "./fishing";
import { canGoTo, friendButtons, friendStatus, sections, whereIs, type FriendAction, type Here } from "./friends";
import { furFace, worldFace } from "./catFace";
import { hasMap, HOMES_PLACE } from "./islandMap";
import type { Climate } from "./weather";
import { laneNote, visitorChoices, type FurnitureLeft } from "./home";
import { homesPanel, type HomesActions } from "./homesList";
import { cartRunPanel, type RideMaker } from "./cartRunDialog";
import { catnipPanel, type HaulMaker } from "./catnipDialog";
import { herdingPanel, type HerdMaker } from "./herdingDialog";
import type { HerdBank } from "./herdingSession";
import { binocularsPanel } from "./binocularsDialog";
import { tubePanel, type WakeMaker } from "./tubeDialog";
import { flightPanel, type FlightMaker } from "./flightDialog";
import type { FlightBank, FlightSession } from "./flightSession";
import { surfPanel, type SurfMaker } from "./surfDialog";
import type { SurfBank, SurfSession } from "./surfSession";
import type { DojoPanel } from "./dojoDialog";
import type { FirePanel } from "./fireDialog";
import { ninjaLine, senseiWords } from "./fireSensei";
import { fireSenseiRules } from "./fireSession";
import { waterNinjaLine, waterSenseiWords } from "./waterSensei";
import { waterSenseiRules } from "./cascadeSession";
import type { SenseiWords } from "./sensei";
import type { WaterPanel } from "./cascadeDialog";
import type { SnowPanel } from "./snowDialog";
import type { SlidePanel } from "./slideDialog";
import { type KitchenMaker, pizzaPanel } from "./pizzaDialog";
import type { PawFourPanel } from "./pawFourDialog";
import type { DjMixPanel } from "./djMixDialog";
import type { CartBank } from "./cartRunSession";
import { activityLabel } from "./roomActivities";
import { textFit } from "./textFit";
import type { TourSheet } from "./tourQuiz";
import { drawMap } from "./worldMap";
import { exitsOf, type Exit } from "./overworld";
import {
  banLengths, bannedLines, bannedNetworks, canLift, maxReasonLength, mutedNote, muteLengths, networkLengths, networkLine,
  requestFor, standingLines,
  type CardModeration, type LengthChoice, type ModerationAction, type ModerationRequest, type Sanction,
} from "./moderation";
import {
  maxNoteLength, mutedStatus, newReportDraft, reportReasons, safetyButtons, type ReportDraft, type SafetyAction,
} from "./safety";
import {
  catalogueBlurb, catalogueSections, catalogueSort, catalogueSorts, hasBoughtToWear, keepCatalogueSort, wardrobeSections, type CatalogueSort, type FurToChoose, wearingLine, type ShopAction, type ShopRow, type ShopSection,
} from "./shop";
import type { DressingChoice, DressingPart, DressingRoom } from "./dressing";
import { maxDisplayNameLength, type OwnCardRename } from "./rename";
import { cardFrogsSection } from "./petDialogs";
import type { CardFrog } from "./pets";
import { pageTitle } from "./title";
import { onceSeenFor } from "./walkMark";
import type {
  DoorView, PropView, Emote, FireSenseiScreen, WaterSenseiScreen, Friend, FurnitureView, HomeVisitors, MutedView, Player, PlayerCard, RoomSnapshot, Shop,
  WorldSummary, ShopItem,
} from "./types";

/** A message for the player on a panel; an error shows in red. */
export interface Note {
  text: string;
  error: boolean;
}

/** The providers a guest can save their cat with, and what a button does. */
export interface SaveYourCat {
  providers: string[];
  link: (provider: string) => void;
}

/** What the fishing controls do: walk to the pond and cast, or reel in; and where the line is now. */
export interface FishingControls {
  fish: () => void;
  reel: () => void;
  state: () => Fishing;
}

/** A picture of a cat for its card: what it shows (for a screen reader), and the picture, now or once it is taken. */
export interface CatPicture {
  description: string;
  /** The picture, one being taken, or (for a long list) how to take it once it is scrolled into view. */
  src: string | Promise<string> | undefined | (() => string | Promise<string> | undefined);
}

/** The room's buttons for the keyboard (the room itself is a canvas): the player's own cat, and the catalogue in the shop. */
export interface RoomKeys {
  yourCat: () => void;
  catalogue?: () => void;
  activity: (prop: PropView) => void;
  travel: (roomId: string) => void;
  /** What the list of homes does, which the map's Cat Homes Lane opens. */
  homes: HomesActions;
  /** The room is the player's own home. */
  ownHome?: boolean;
  /** Aiming a throw: the throw key or button starts it (or calls it off), Escape calls it off. */
  aim?: { toggle: () => void; cancel: () => void; on: () => boolean };
  /** The club music's switch, where the room has music. */
  music?: MusicSwitch;
  /** Gives a tour of the room: under Emotes, shown only while the cat wears the tour guide hat (setTourGuide). */
  tour?: () => void;
}

/** What the owner's controls in their own home do: decorate, and choose who may visit (now `visitors`). */
export interface HomeControls {
  decorate: () => void;
  visitors: HomeVisitors;
  letIn: (visitors: HomeVisitors) => void;
  /** Whether their house on the lane keeps its lights off, and what changes that; none where there is no lane. */
  lightsOff?: boolean;
  keepLightsOff?: (off: boolean) => void;
}

/**
 * The decorating panel's contents: what to do next, the owner's furniture with how many of each are left to put out,
 * the pieces out in the home, the one picked to put out, and the piece selected.
 */
export interface DecorateView {
  hint: string;
  left: readonly FurnitureLeft[];
  placed: readonly FurnitureView[];
  picked?: string;
  selected?: FurnitureView;
}

/** What the decorating panel's buttons do. */
export interface DecorateActions {
  /** Picks a piece of furniture to put out (a tap on the floor puts it there), or drops the pick when it's picked. */
  pick: (itemId: string) => void;
  /** Puts the picked furniture out wherever it fits: for the keyboard, which can't tap the floor. */
  putAnywhere: (itemId: string) => void;
  /** Selects a piece out in the home (or drops the selection when it's selected). */
  select: (pieceId: string) => void;
  turn: (pieceId: string) => void;
  putAway: (pieceId: string) => void;
  done: () => void;
}

/** The HTML laid over the canvas: sign-in, the world list, the room bar and the chat box. */
export class Overlay {
  // Listeners that belong to what is showing (the room's emote keys): every show* ends them.
  private showing = new AbortController();
  // The word that the connection is down, while it is (setConnection).
  private connection: HTMLElement | undefined;
  private connectionSaid = false;
  // What the trouble page's button does: the newest try's (showTrouble).
  private tryAgain: (() => void) | undefined;
  // Listeners of the decorating panel, while it shows.
  private decorating: AbortController | undefined;
  private fishing: FishingControls | undefined;
  private pondNear = false;
  // The player card or friends list open over the room, if any.
  private dialog: { element: HTMLDialogElement; open: OpenDialog; closed?: () => void; dismissed?: () => void } | undefined;
  // The room of the open world the cat is in, once it has walked out of the one it arrived in.
  private here: { roomId: string; roomName: string } | undefined;

  /** Opens the friends list: the room bar has a Friends button once this is set. */
  onFriends: (() => void) | undefined;

  constructor(private readonly root: HTMLElement) {
    fitText();
    window.addEventListener("resize", () => {
      fitText();
      // A game's signs may take another line on a screen turned round.
      this.placeConnection();
    });
  }

  /** The start: the game's name and the ways in, over the town with a cat sitting in it (index.html). */
  showSignIn(providers: string[], signIn: (provider: string) => void, guest: () => void, note?: Note): void {
    this.replace(
      el("div", { className: "panel start" },
        el("div", { className: "start-name" },
          // Drawn as the game's own lettering (style.css): the words are for a screen reader.
          el("h1", {}, unseen("pspsps")),
          el("p", { text: "A town full of cats. Come hang out." }),
          ...noteParagraph(note),
        ),
        el("div", { className: "start-ways" },
          button("Play as a guest", guest, "primary"),
          ...providers.map((provider) => button(`Sign in with ${provider}`, () => signIn(provider))),
        ),
      ),
    );
  }

  /** An admin banned the player: why and until when, and nothing to press (they can't play until it ends). */
  showBanned(ban: Sanction): void {
    const [until, why] = bannedLines(ban);
    this.replace(
      stoppedPanel(
        el("h1", { text: "pspsps" }),
        el("p", { text: until, className: "banned" }),
        el("p", { text: why }),
      ),
    );
  }

  /** This tab stopped: the player opened the game in another one. */
  showReplaced(playHere: () => void): void {
    this.replace(
      stoppedPanel(
        el("h1", { text: "pspsps" }),
        el("p", { text: "You've joined from another tab." }),
        button("Play here instead", playHere, "primary"),
      ),
    );
  }

  /**
   * The game couldn't be reached at all: <message>, read out as it shows, and a button that tries again, which has the
   * focus. Told again while it shows (the next try failed too), it stays as it is, neither read out nor focused anew.
   */
  showTrouble(message: string, again: () => void): void {
    this.tryAgain = again;
    if (this.root.querySelector(".panel.trouble")) return;
    const said = el("p", { className: "error", text: message });
    said.setAttribute("role", "alert");
    const press = button("Try again", () => this.tryAgain?.(), "primary");
    const page = stoppedPanel(el("h1", { text: "pspsps" }), said, press);
    page.classList.add("trouble");
    this.replace(page);
    press.focus();
  }

  /**
   * The world list. A guest also gets "Save your cat with ..." for each provider in `save`, and `note` says how the
   * last try at that went.
   */
  showWorlds(
    player: Player,
    worlds: WorldSummary[],
    enter: (worldId: string) => void,
    signOut: () => void,
    save: SaveYourCat,
    note?: Note,
    frame?: FrameRateChoice,
    fur?: FurChoice,
  ): void {
    const saving = player.isGuest && save.providers.length > 0
      ? [el("div", { className: "saving" },
          el("p", { text: "You're a guest: your cat lasts as long as this browser remembers you." }),
          ...save.providers.map((provider) => button(`Save your cat with ${provider}`, () => save.link(provider))),
        )]
      : [];
    this.replace(
      panel(
        el("h1", { text: `Hi, ${player.displayName}!` }),
        ...noteParagraph(note),
        ...(fur && fur.furs.length > 1 ? [furChooser(fur)] : [el("p", { className: "fur-tip", text: "In the game, tap your cat to choose its fur." })]),
        el("h2", { text: "Pick a world." }),
        el("div", { className: "worlds" }, ...worlds.map((world) => worldButton(world, enter))),
        ...saving,
        ...(frame ? [frameRateChooser(frame)] : []),
        button("Sign out", signOut, "quiet"),
      ),
    );
    if (fur?.focus) {
      // Drawn again after a fur was chosen: the focus stays on it.
      this.root.querySelector<HTMLElement>(".fur-choice button[aria-pressed='true']")?.focus();
    }
  }

  /**
   * The room's bars and buttons. For a tab <back> in its room, a line half written stays, and with <back.game> so does the sheet
   * open over the last bars (a game the player is in).
   */
  showRoom(
    room: RoomSnapshot, say: (text: string) => void, emote: (emote: Emote) => void, throughDoor: (door: DoorView) => void,
    leave: () => void, coins: number, keys: RoomKeys, fishing?: FishingControls, home?: HomeControls, back?: { game: boolean },
  ): void {
    this.fishing = fishing;
    const input = el("input", { className: "chat" });
    input.maxLength = 120;
    input.placeholder = "Say something…";
    const written = back && this.root.querySelector<HTMLInputElement>("input.chat");
    const typing = Boolean(written) && written === document.activeElement;
    input.value = written?.value ?? "";
    // A muted player sees why and until when in place of the chat box (setChatMute).
    const muted = el("p", { className: "muted-note", id: "muted-note" });
    muted.hidden = true;
    const form = el("form", { className: "chat-bar" }, muted, input, drawn(button("Send", () => {}, "primary"), "send"));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const text = input.value.trim();
      if (text) {
        say(text);
        input.value = "";
      }
    });

    const choices = el("div", { className: "emote-list" },
      ...emoteBar.map(({ emote: name, label, key }) => {
        const pick = button(label, () => {
          closeEmotes();
          emote(name);
        }, `emote-pick ${name}`);
        pick.title = `${label} (${key})`;
        pick.setAttribute("aria-keyshortcuts", key);
        return pick;
      }),
      ...tourButton(keys.tour, () => closeEmotes()),
    );
    choices.hidden = true;
    const openEmotes = drawn(button("Emotes", () => {
      choices.hidden = !choices.hidden;
      openEmotes.setAttribute("aria-expanded", String(!choices.hidden));
    }), "emote-toggle");
    openEmotes.setAttribute("aria-haspopup", "true");
    openEmotes.setAttribute("aria-expanded", "false");
    const closeEmotes = () => {
      choices.hidden = true;
      openEmotes.setAttribute("aria-expanded", "false");
    };
    // A finger's throw button beside the emotes (a mouse and keyboard throw with T, and show none).
    const aim = keys.aim;
    const throwButton = aim ? [drawn(button("Throw", () => aim.toggle()), "throw-toggle")] : [];
    for (const toggle of throwButton) {
      toggle.title = "Throw (T)";
      toggle.setAttribute("aria-keyshortcuts", "T");
      toggle.setAttribute("aria-pressed", "false");
    }
    const emotes = el("div", { className: "emote-bar" }, openEmotes, ...throwButton, choices);
    // The room the cat arrived in, until it walks into another (setHere).
    this.here = undefined;
    const map = drawn(button("World map", () => this.showMap(room, keys.travel, keys.homes, keys.ownHome)), "bar-map");
    map.setAttribute("aria-haspopup", "dialog");
    this.swap(
      back?.game === true,
      // Small, to leave the room in view: the coins, friends, world map and world picker.
      el("div", { className: "room-bar" },
        el("span", { className: "coins", id: "coins" }, ...drawnWords(coinText(coins))),
        ...(this.onFriends ? [drawn(button("Friends", this.onFriends), "bar-friends")] : []),
        ...(hasMap(room) ? [map] : []),
        drawn(button("Worlds", leave), "bar-worlds"),
        ...(room.music && keys.music ? [musicButton(keys.music, true)] : []),
      ),
      // The cat, the doors and the catalogue are drawn on the canvas, which the keyboard can't reach: a button for each,
      // unseen until it has focus.
      keyboardLinks(room, throughDoor, keys),
      el("div", { className: "dock" },
        el("div", { className: "toast", id: "toast" }),
        ...(fishing ? [el("div", { className: "fishing", id: "fishing" })] : []),
        ...(home ? [homeTools(home)] : []),
        emotes,
        form,
      ),
    );

    document.title = pageTitle(room.roomName);
    if (typing) input.focus();

    // After replace(), which ends the last view's listeners.
    // The emote choices close on Escape or a click anywhere else.
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !choices.hidden) {
        closeEmotes();
        openEmotes.focus();
      }
    }, { signal: this.showing.signal });
    document.addEventListener("pointerdown", (event) => {
      if (!choices.hidden && !emotes.contains(event.target as Node)) {
        closeEmotes();
      }
    }, { signal: this.showing.signal });
    document.addEventListener("keydown", (event) => {
      // Never while typing in the chat box.
      const name = emoteForKey(event);
      if (name) {
        event.preventDefault();
        emote(name);
      }
      if (aim && isThrowKey(event)) {
        event.preventDefault();
        aim.toggle();
      } else if (aim?.on() && event.key === "Escape") {
        aim.cancel();
      }
    }, { signal: this.showing.signal });

    if (fishing) {
      this.setFishing(fishing.state());
      // Space reels in at a bite (not while typing): faster than reaching for the button. A button with the focus (the
      // last one clicked) would take the same Space as a click of its own on keyup: it loses the focus, and that keyup
      // is swallowed.
      let reeledBySpace = false;
      document.addEventListener("keydown", (event) => {
        if (event.code === "Space" && !event.repeat && !isTyping(event.target) && fishing.state() === "bite") {
          event.preventDefault();
          reeledBySpace = true;
          if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
          }
          fishing.reel();
        }
      }, { signal: this.showing.signal });
      document.addEventListener("keyup", (event) => {
        if (event.code === "Space" && reeledBySpace) {
          event.preventDefault();
          reeledBySpace = false;
        }
      }, { signal: this.showing.signal });
    }
  }

  /**
   * The room of the open world the cat has walked into: the map opened from the room bar says "you are here" for it,
   * and goes anywhere else (the room the cat first arrived in too, which it would not go back to).
   */
  setHere(roomId: string, roomName: string): void {
    this.here = { roomId, roomName };
  }

  /** The exits of the room the cat has walked into, in place of the last room's. A focused one that is gone leaves the focus at the top. */
  setExits(exits: Exit[], throughDoor: (door: DoorView) => void): void {
    const nav = this.root.querySelector<HTMLElement>("nav.doors");
    // They change under the player's fingers (a neighbour's lights go on): the focus stays on the door it was on.
    const focused = document.activeElement instanceof HTMLElement && nav?.contains(document.activeElement) ? document.activeElement.dataset.door : undefined;
    nav?.replaceChildren(...exitButtons(exits, throughDoor));
    if (focused === undefined) return;
    const buttons = [...nav?.querySelectorAll("button") ?? []];
    (buttons.find((each) => each.dataset.door === focused) ?? this.root.querySelector<HTMLElement>(".keyboard-links button"))?.focus({ preventScroll: true });
  }

  /**
   * What there is to do in the room the cat has walked into, in place of the last room's: its <props> as the scene draws
   * them, at their spots in the world. A focused button that goes leaves the focus at the top of the room's buttons.
   */
  setActivities(props: readonly PropView[], use: (prop: PropView) => void): void {
    const links = this.root.querySelector<HTMLElement>(".keyboard-links");
    const activities = links?.querySelector(".activities");
    const focused = activities?.contains(document.activeElement);
    activities?.replaceChildren(...activityButtons(props, use));
    if (focused) links?.querySelector("button")?.focus();
  }

  /** Whether the player's cat is within reach of a pond: the Fish button shows only then. */
  setPondNear(near: boolean): void {
    this.pondNear = near;
    if (this.fishing) {
      this.setFishing(this.fishing.state());
    }
  }

  /** Shows where the line is: a Fish button, casting, waiting for a bite, a bite to reel in now, or reeling in. */
  /** Shows whether the player is aiming a throw: the throw button stays pressed until the throw or Escape. */
  setAiming(aiming: boolean): void {
    this.root.querySelector(".throw-toggle")?.setAttribute("aria-pressed", String(aiming));
  }

  setFishing(state: Fishing): void {
    const box = this.root.querySelector<HTMLElement>("#fishing");
    const controls = this.fishing;
    if (!box || !controls) {
      return;
    }
    box.dataset.state = state;
    box.hidden = state === "idle" && !this.pondNear;
    switch (state) {
      case "idle":
        box.replaceChildren(worded(button("🎣 Fish", controls.fish, "primary")));
        break;
      case "casting":
        box.replaceChildren(el("span", { text: "Casting…" }));
        break;
      case "reeling":
        box.replaceChildren(el("span", { text: "Reeling in…" }));
        break;
      case "waiting":
        box.replaceChildren(el("span", { text: "Waiting for a bite…" }), button("Reel in", controls.reel, "quiet"));
        break;
      case "bite":
        box.replaceChildren(el("strong", { text: "Bite!" }), button("Reel!", controls.reel, "primary reel"));
        break;
    }
  }

  setCoins(coins: number): void {
    const counter = this.root.querySelector<HTMLElement>("#coins");
    if (counter) {
      counter.replaceChildren(...drawnWords(coinText(coins)));
    }
  }

  /** Shows or hides Give a tour under Emotes: shown while the player's cat wears the tour guide hat. */
  setTourGuide(on: boolean): void {
    const tour = this.root.querySelector<HTMLButtonElement>(".tour-give");
    if (tour) tour.hidden = !on;
  }

  /** Turns the chat box off while the player is muted, saying why and until when; on again with null. */
  setChatMute(mute: Sanction | null): void {
    const form = this.root.querySelector<HTMLFormElement>(".chat-bar");
    const note = form?.querySelector<HTMLElement>("#muted-note");
    if (!form || !note) {
      return;
    }
    note.textContent = mute ? mutedNote(mute) : "";
    note.hidden = !mute;
    for (const control of form.querySelectorAll<HTMLElement>("input, button")) {
      control.hidden = !!mute;
    }
  }

  /** Shows who may visit the owner's home, as it is now (changed from another tab, say). */
  setVisitors(visitors: HomeVisitors): void {
    const choice = this.root.querySelector<HTMLSelectElement>("#home-visitors");
    if (choice) {
      choice.value = visitors;
      showLightsOf(this.root, visitors);
    }
  }

  /** Shows whether the owner's house keeps its lights off, as it is now. */
  setLightsOff(off: boolean): void {
    const box = this.root.querySelector<HTMLInputElement>("#home-lights");
    if (box) box.checked = off;
  }

  /** Whether the decorating panel is showing. */
  get isDecorating(): boolean {
    return this.decorating !== undefined;
  }

  /**
   * The panel of the player's house (housePanel.ts), docked as the decorating panel is, its <content> shown again in place as
   * things change: the focus stays on what had it, and the list where it was scrolled to.
   */
  showHousePanel(content: Node[], done: () => void): void {
    const dock = this.root.querySelector<HTMLElement>(".dock");
    if (!dock) return;
    const open = dock.querySelector<HTMLElement>("#decorate");
    const panel = open ?? this.openDecorating(dock, done);
    panel.classList.add("house-panel");
    const active = document.activeElement instanceof HTMLElement && panel.contains(document.activeElement)
      ? document.activeElement.dataset.focusKey : undefined;
    const scrolled = panel.scrollTop;
    panel.replaceChildren(...content);
    panel.scrollTop = scrolled;
    const again = [...panel.querySelectorAll<HTMLButtonElement>("button")].find((each) => each.dataset.focusKey === active && !each.disabled);
    if (again) again.focus({ preventScroll: true });
    else if (active !== undefined) panel.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }

  /** How much of the screen's height the panel docked under the room covers. */
  get panelShare(): number {
    const panel = this.root.querySelector<HTMLElement>("#decorate");
    return panel ? Math.min(0.6, (window.innerHeight - panel.getBoundingClientRect().top) / window.innerHeight) : 0;
  }

  /** The collar's paintbrush: there while the cat is in its own front yard. */
  setPaintbrush(paint: (() => void) | undefined): void {
    const bar = this.root.querySelector<HTMLElement>(".room-bar");
    const there = bar?.querySelector<HTMLElement>(".bar-paint");
    if (!paint) {
      there?.remove();
    } else if (!there) {
      const brush = drawn(button("Paint your house", paint), "bar-paint");
      bar?.querySelector(".coins")?.after(brush);
    }
  }

  /**
   * The decorating panel, in place of the emotes and the chat at the bottom of the screen, the room still showing (and
   * taking taps) above it: the owner's furniture to pick and put out, the pieces out to select, and Turn and Put away
   * for the one selected. Shown again in place as things change, keeping the focus where it was. Escape or Done ends it.
   */
  showDecorating(view: DecorateView, actions: DecorateActions): void {
    const dock = this.root.querySelector<HTMLElement>(".dock");
    if (!dock) {
      return;
    }
    const panel = dock.querySelector<HTMLElement>("#decorate") ?? this.openDecorating(dock, actions.done);
    const active = document.activeElement instanceof HTMLElement && panel.contains(document.activeElement)
      ? document.activeElement.dataset.focusKey ?? "heading"
      : undefined;

    const keyed = (text: string, key: string, onClick: () => void, className = "", label?: string) => {
      const pick = button(text, onClick, className);
      pick.dataset.focusKey = key;
      if (label) {
        pick.setAttribute("aria-label", label);
      }
      return pick;
    };
    const heading = el("h2", { text: "Decorating", id: "decorate-title" });
    heading.tabIndex = -1;
    const parts: Node[] = [
      el("div", { className: "decorate-head" }, heading, keyed("Done", "done", actions.done, "primary", "Done decorating")),
      el("p", { className: "decorate-hint", id: "decorate-hint", text: view.hint }),
    ];
    const selected = view.selected;
    const picked = view.left.find((row) => row.item.id === view.picked);
    if (selected) {
      parts.push(el("div", { className: "actions" },
        keyed("Turn", "turn", () => actions.turn(selected.id), "", `Turn the ${selected.name}`),
        keyed("Put away", "put-away", () => actions.putAway(selected.id), "", `Put away the ${selected.name}`)));
    } else if (picked) {
      parts.push(el("div", { className: "actions" },
        keyed("Find a spot", "anywhere", () => actions.putAnywhere(picked.item.id), "", `Find a spot for the ${picked.item.name}`)));
    }
    if (view.left.length > 0) {
      parts.push(el("h3", { text: "Your furniture" }), el("ul", { className: "furniture-list" },
        ...view.left.map((row) => {
          const pick = keyed(`${row.item.name} · ${row.left} left`, `item-${row.item.id}`, () => actions.pick(row.item.id));
          pick.setAttribute("aria-pressed", String(row.item.id === view.picked));
          pick.disabled = row.left === 0;
          return el("li", {}, pick);
        })));
    }
    if (view.placed.length > 0) {
      parts.push(el("h3", { text: "In your home" }), el("ul", { className: "furniture-list" },
        ...view.placed.map((piece, i) => {
          const pick = keyed(piece.name, `piece-${piece.id}`, () => actions.select(piece.id), "",
            `${piece.name}, ${i + 1} of ${view.placed.length}`);
          pick.setAttribute("aria-pressed", String(piece.id === selected?.id));
          return el("li", {}, pick);
        })));
    }
    panel.replaceChildren(...parts);

    const again = [...panel.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.dataset.focusKey === active && !b.disabled);
    if (again) {
      again.focus();
    } else if (active !== undefined) {
      // What had the focus went (a piece put away, the last one put out), or the panel just opened: at its heading.
      panel.scrollTop = 0;
      heading.focus();
    } else {
      // Changed from the room (a tap on the floor or a piece): at its top, where the hint and Turn and Put away are, not
      // scrolled down where the last button pressed was (on a short screen, its heading and Done were off the top).
      panel.scrollTop = 0;
    }
  }

  /** Ends the decorating panel: the emotes and the chat come back. */
  stopDecorating(): void {
    if (!this.decorating) {
      return;
    }
    this.decorating.abort();
    this.decorating = undefined;
    const dock = this.root.querySelector<HTMLElement>(".dock");
    dock?.querySelector("#decorate")?.remove();
    for (const part of dock?.querySelectorAll<HTMLElement>(":scope > [data-decorating-hides]") ?? []) {
      part.hidden = false;
      delete part.dataset.decoratingHides;
    }
    this.root.querySelector<HTMLElement>("#home-tools button, .bar-paint")?.focus();
  }

  // Makes the decorating panel in the dock, in place of what the dock showed (but its toast), with the focus on it.
  private openDecorating(dock: HTMLElement, done: () => void): HTMLElement {
    for (const part of dock.querySelectorAll<HTMLElement>(":scope > :not(.toast)")) {
      part.hidden = true;
      part.dataset.decoratingHides = "";
    }
    const panel = el("section", { className: "decorate", id: "decorate" });
    panel.setAttribute("aria-labelledby", "decorate-title");
    dock.append(panel);
    this.decorating = new AbortController();
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !this.openDialogFor) {
        event.preventDefault();
        done();
      }
    }, { signal: this.decorating.signal });
    // The focus moves from the Decorate button, now hidden, to the panel: shown as its heading, once it has one.
    const placeholder = el("span", {});
    placeholder.dataset.focusKey = "heading";
    placeholder.tabIndex = -1;
    panel.append(placeholder);
    placeholder.focus();
    return panel;
  }

  /**
   * Another cat's player card, over the room: its name, a picture of the cat as it looks now, its fur, and where the
   * two stand, with the buttons for that (add, cancel, accept or decline, remove), and "Visit home" when <visitHome> is
   * given (main.ts decides when). `act` runs a button's change. Under them, quieter, Mute (or Unmute, when `muted`) and
   * Report, which `safety` runs.
   */
  showPlayerCard(
    card: PlayerCard, picture: CatPicture, act: (action: FriendAction) => void, visitHome: (() => void) | undefined,
    muted: boolean, safety: (action: SafetyAction) => void, moderate?: (request: ModerationRequest) => void,
  ): void {
    const visit = visitHome ? [button("Visit home", visitHome)] : [];
    const status = friendStatus(card.friendState);
    const wearing = wearingLine(card);
    // An admin's Moderate section, kept open (and its reason kept) when the same card is brought up to date.
    const open = this.openDialogFor;
    const before = open?.kind === "card" && open.playerId === card.playerId
      ? this.dialog?.element.querySelector<HTMLDetailsElement>("details.moderate")
      : undefined;
    const moderation = card.moderation && moderate
      ? [moderateSection(card.displayName, card.moderation, moderate, (message) => this.say(message), before ?? undefined)]
      : [];
    this.openDialog({ kind: "card", playerId: card.playerId }, "player-card",
      openingHeading(card.displayName),
      el("div", { className: "card-top" },
        portrait(picture),
        el("div", { className: "card-facts" },
          el("p", { className: "fur" }, furFace(card.furColor), el("span", { text: `${card.furColor} fur` })),
          ...(wearing ? [el("p", { text: wearing, className: "wearing" })] : []),
          ...ninjaRank(card.gems),
          ...(status ? [el("p", { text: status, className: "friend-status" })] : []))),
      el("div", { className: "actions" },
        ...friendButtons(card.friendState).map((b) => button(b.label, () => act(b.action), b.primary ? "primary" : "")),
        ...visit),
      ...(muted ? [el("p", { text: mutedStatus, className: "muted-status" })] : []),
      el("div", { className: "actions safety" },
        ...safetyButtons(muted).map((b) => {
          const pick = button(b.label, () => safety(b.action), "quiet");
          pick.setAttribute("aria-label", `${b.label} ${card.displayName}`);
          return pick;
        })),
      ...moderation,
    );
  }

  /** A word from the admins, over whatever shows: the player reads it, then closes it. */
  showNotice(title: string, text: string, closed: () => void): void {
    this.openDialog({ kind: "notice" }, "notice", openingHeading(title), el("p", { text, className: "notice-text" }));
    if (this.dialog) {
      this.dialog.closed = closed;
    }
  }

  // Said on the start screen or the world list, under its title, in place of the last thing said there: what went wrong (an
  // <error>, in red), or news. Not on a page that says the tab has stopped (a ban, another tab): what that cut off fails
  // after it, and says nothing the page doesn't.
  private sayOnPanel(message: string, error: boolean): void {
    const panel = this.root.querySelector<HTMLElement>(".panel:not(.stopped)");
    if (!panel) return;
    panel.querySelector("#panel-message")?.remove();
    const line = el("p", { className: error ? "error" : "note", id: "panel-message", text: message });
    line.setAttribute("role", error ? "alert" : "status");
    panel.querySelector("h1")?.after(line);
    panel.scrollTop = 0;
  }

  // Says <message> in the open dialog (its message line), as the toast would behind it.
  private say(message: string): void {
    const line = this.dialog?.element.querySelector<HTMLElement>("#dialog-message");
    if (line) {
      line.textContent = message;
    }
  }

  /**
   * The report form for another cat, over the room (from its card): a reason from the list, an optional note, and "Also
   * mute them" (ticked to begin with). `send` takes the form as filled in; `back` goes back to the card.
   */
  showReport(playerId: string, name: string, send: (draft: ReportDraft) => void, back: () => void): void {
    const draft = newReportDraft();
    const reasons = el("fieldset", { className: "report-reasons" }, el("legend", { text: "What's wrong?" }),
      ...reportReasons.map(({ reason, label }) => {
        const pick = el("input");
        pick.type = "radio";
        pick.name = "report-reason";
        pick.value = reason;
        pick.addEventListener("change", () => (draft.reason = reason));
        return choice(pick, label);
      }));
    const note = el("textarea", { id: "report-note" });
    note.maxLength = maxNoteLength;
    note.rows = 3;
    note.addEventListener("input", () => (draft.note = note.value));
    const noteLabel = el("label", { text: "Anything to add? (optional)" });
    noteLabel.htmlFor = note.id;
    const mute = el("input");
    mute.type = "checkbox";
    mute.checked = draft.alsoMute;
    mute.addEventListener("change", () => (draft.alsoMute = mute.checked));
    const form = el("form", { className: "report-form" },
      el("p", { text: "If they're in this room or said something in it, the last things said here go with your report, for the people who keep the game friendly." }),
      reasons,
      el("div", { className: "report-note" }, noteLabel, note),
      choice(mute, "Also mute them"),
      el("div", { className: "actions" }, button("Send report", () => {}, "primary", "submit"), button("Back", back)),
    );
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      send({ ...draft });
    });
    this.openDialog({ kind: "report", playerId }, "player-card report", openingHeading(`Report ${name}`), form);
  }

  /**
   * The friends list, over the room: the way home first ("Go home", unless the player is home), then each friend with
   * where they are, "Go to" and, when their home lets the player in, "Visit home"; then requests to the player (accept,
   * decline) and the player's own (cancel). A friend's name opens their card.
   */
  showFriends(
    list: Friend[],
    here: Here | undefined,
    actions: {
      card: (playerId: string) => void;
      goTo: (playerId: string) => void;
      act: (action: FriendAction, playerId: string) => void;
      goHome: () => void;
      visitHome: (playerId: string) => void;
      unmute: (playerId: string) => void;
    },
    atHome = false,
    muted: readonly MutedView[] = [],
  ): void {
    const { friends, received, sent } = sections(list);
    const name = (friend: Friend) => {
      const open = button(friend.displayName, () => actions.card(friend.playerId), "name");
      open.setAttribute("aria-label", `${friend.displayName}'s card`);
      return open;
    };
    const labelled = (text: string, label: string, onClick: () => void, className = "") => {
      const pick = button(text, onClick, className);
      pick.setAttribute("aria-label", label);
      return pick;
    };
    const row = (friend: Friend, ...children: Node[]) =>
      el("li", { className: "friend" }, furFace(friend.furColor), name(friend), ...children);

    // The player's own home lives here, with the homes of their friends, rather than in the room bar, which a folded
    // phone has no room left in.
    const parts: Node[] = [
      openingHeading("Friends"),
      el("div", { className: "home-row" },
        atHome
          ? el("p", { text: "You're home." })
          : button("Go home", actions.goHome, "primary go-home")),
    ];
    if (list.length === 0) {
      parts.push(el("p", { className: "empty no-friends", text: "No friends yet. Tap a cat to see its card and add it." }));
    }
    if (friends.length > 0) {
      parts.push(el("ul", { className: "friend-list" }, ...friends.map((friend) => {
        const go = labelled("Go to", `Go to ${friend.displayName}`, () => actions.goTo(friend.playerId), "primary");
        go.disabled = !canGoTo(friend, here);
        const inTheirHome = here?.homeOwnerId === friend.playerId;
        const visit = friend.canVisitHome && !inTheirHome
          ? [labelled("Visit home", `Visit home of ${friend.displayName}`, () => actions.visitHome(friend.playerId))]
          : [];
        return row(friend,
          el("span", { className: friend.place ? "where online" : "where", text: whereIs(friend, here) }),
          el("span", { className: "friend-buttons" }, go, ...visit));
      })));
    }
    if (received.length > 0) {
      parts.push(el("h3", { text: "Asking you" }), el("ul", { className: "friend-list" }, ...received.map((friend) => row(friend,
        el("span", { className: "actions" },
          labelled("Accept", `Accept ${friend.displayName}`, () => actions.act("accept", friend.playerId), "primary"),
          labelled("Decline", `Decline ${friend.displayName}`, () => actions.act("decline", friend.playerId)))))));
    }
    if (sent.length > 0) {
      parts.push(el("h3", { text: "You asked" }), el("ul", { className: "friend-list" }, ...sent.map((friend) => row(friend,
        labelled("Cancel", `Cancel the request to ${friend.displayName}`, () => actions.act("cancel", friend.playerId))))));
    }
    // Whom the player has muted, to undo it: here, where people are listed, rather than another button in the room.
    if (muted.length > 0) {
      parts.push(el("h3", { text: "Muted" }), el("ul", { className: "friend-list muted-list" }, ...muted.map((cat) =>
        el("li", { className: "friend" },
          furFace(cat.furColor),
          el("span", { className: "name", text: cat.displayName }),
          labelled("Unmute", `Unmute ${cat.displayName}`, () => actions.unmute(cat.playerId))))));
    }
    this.openDialog({ kind: "friends" }, "friends", ...parts);
  }

  /**
   * The shop's catalogue, over the room (opened at its stand, in the shop): the player's coins, then the hats, collars,
   * furs and furniture, each with its price and Buy (disabled, with the coins still needed, when the player can't afford
   * it); what they have already says so. `act` runs a button's change.
   */
  showCatalogue(shop: Shop, act: (action: ShopAction, itemId: string) => void, picture?: (item: ShopItem) => CatPicture | undefined): void {
    const sort = catalogueSort(() => localStorage);
    this.openDialog({ kind: "catalogue" }, "catalogue",
      openingHeading("Catalogue"),
      el("p", { className: "catalogue-blurb", text: catalogueBlurb(shop) }),
      el("p", { className: "purse" }, ...drawnWords(`You have ${coinText(shop.coins)}`)),
      sortChoice(sort, (chosen) => {
        // Kept for next time, and the catalogue drawn again in that order (in place: the choice keeps the focus).
        keepCatalogueSort(() => localStorage, chosen);
        this.showCatalogue(shop, act, picture);
        // The choice is a new element now: the focus goes to it, whether or not the old one had it (a tap on a phone
        // changes it without focusing it).
        this.dialog?.element.querySelector<HTMLElement>("#catalogue-sort")?.focus();
      }),
      ...sectionsOf(catalogueSections(shop, sort), act, picture),
    );
  }

  /**
   * The shop's mirror, over the room: a picture of the player's cat in the outfit picked, a choice of hat, collar and
   * fur from everything the shop sells (their own first), what of it is still to buy and for how much, and one button
   * that buys what is missing and puts it all on. `choose` picks a thing for a part; `wear` runs the button.
   */
  showDressingRoom(
    room: DressingRoom, coins: number, picture: CatPicture, choose: (part: DressingPart, value: string) => void, wear: () => void,
  ): void {
    const { button: action } = room;
    // Read out when a pick changes it (what the outfit costs now): the same element is kept from one drawing of the
    // mirror to the next, and its words changed once it is back on the page, since a screen reader says nothing of a
    // status that arrives already written.
    const kept = this.dialog?.open.kind === "dressing" ? this.dialog.element.querySelector<HTMLElement>("#dressing-summary") : null;
    const summary = kept ?? el("p", { className: "dressing-summary", id: "dressing-summary", text: room.summary });
    summary.setAttribute("role", "status");
    const parts: Node[] = [
      openingHeading("Dressing room"),
      el("p", { className: "dressing-blurb", text: "Try on anything the shop sells. Nothing is bought until you say so." }),
      portrait(picture),
      el("p", { className: "purse" }, ...drawnWords(`You have ${coinText(coins)}`)),
      el("div", { className: "dressing-parts" }, ...room.parts.map((part) => dressingChoice(part, (value) => {
        choose(part.part, value);
        // The mirror is drawn again, and the choice is a new element: the focus goes to it, whether or not the old one
        // had it (a tap on a phone changes it without focusing it), so the arrow keys go on through the list.
        this.dialog?.element.querySelector<HTMLElement>(`#dressing-${part.part}`)?.focus();
      }))),
      summary,
    ];
    if (action) {
      const press = button(action.label, wear, "primary");
      press.setAttribute("aria-label", action.ariaLabel);
      press.setAttribute("aria-describedby", summary.id);
      press.disabled = action.disabled;
      parts.push(press);
    }
    this.openDialog({ kind: "dressing" }, "dressing", ...parts);
    if (summary.textContent !== room.summary) {
      summary.textContent = room.summary;
    }
  }

  /**
   * The player's own card, over the room (a tap on their own cat): their name with a small Rename control (`rename`,
   * which opens an inline text box with Save and Cancel), a picture of their cat as it looks now, what it wears, and
   * everything they have to wear, with Wear or Take off (a fur is changed, not taken off). `act` runs a button's change.
   * `goHome`, set unless the player is already home, adds a "Go home" button under their cat's picture. `frogs` lists
   * the player's frogs, each opening its sheet, to walk or care for it from anywhere. `pictures` shows each thing to wear.
   */
  showOwnCard(
    name: string, shop: Shop, picture: CatPicture, act: (action: ShopAction, itemId: string) => void,
    rename: OwnCardRename, playerId?: string, goHome?: () => void, frogs?: { rows: readonly CardFrog[]; open: (petId: string) => void },
    pictures?: (item: ShopItem) => CatPicture | undefined,
  ): void {
    const nameOf = (id: string | null | undefined) => (id ? shop.items.find((item) => item.id === id)?.name : undefined);
    const wearing = wearingLine({
      hatName: nameOf(shop.hat),
      collarName: nameOf(shop.collar),
      clothesNames: [shop.feet, shop.body, shop.face, shop.hand].map(nameOf).filter((name): name is string => name !== undefined),
    });
    this.openDialog({ kind: "own-card" }, "player-card own-card",
      el("div", { className: "card-head" }, openingHeading(name), ...(rename.editing ? [] : [renameButton(rename.start)])),
      ...(rename.editing ? [renameForm(name, rename)] : []),
      // Its picture, and beside it what it is and the way home.
      el("div", { className: "card-top" },
        portrait(picture),
        el("div", { className: "card-facts" },
          el("p", { className: "fur" }, furFace(shop.furColor), el("span", { text: `${shop.furColor} fur` })),
          el("p", { text: wearing ?? "Wearing nothing yet", className: "wearing" }),
          ...ninjaRank(shop.gems),
          ...(goHome ? [button("Go home", goHome, "primary go-home")] : []))),
      ...(frogs ? cardFrogsSection(frogs.rows, frogs.open) : []),
      ...(hasBoughtToWear(shop)
        ? []
        : [el("p", { className: "wardrobe-hint", text: "Hats and collars are sold from the catalogue in the Cat Shop, off Town Square." })]),
      ...sectionsOf(wardrobeSections(shop), act, pictures),
      ...(playerId ? [details(playerId)] : []),
    );
    if (rename.editing) {
      // Not from a fresh showModal() (autofocus only applies then): moved here by hand, as the decorating panel does.
      const input = this.dialog?.element.querySelector<HTMLInputElement>("#rename-input");
      if (input && document.activeElement !== input) {
        input.focus();
        input.select();
      }
    }
  }

  /** What is open over the room: a player card (whose), the player's own card, the friends list, the catalogue, or nothing. */
  get openDialogFor(): OpenDialog | undefined {
    return this.dialog?.element.open ? this.dialog.open : undefined;
  }

  /** Closes the dialog open, if any; <byPlayer> when the player closed it (Close, Escape, a tap outside it). */
  closeDialog(byPlayer = false): void {
    const dialog = this.dialog;
    this.dialog = undefined;
    // Ended at once, however it closes (another sheet opening, a walk to another room): its sound and song with it.
    dialog?.dismissed?.();
    if (dialog?.element.open) {
      dialog.element.close();
    }
    this.placeConnection();
    dialog?.element.remove();
    if (byPlayer) {
      dialog?.closed?.();
    }
  }

  // A modal dialog over the room (the page behind it inert until it closes), replacing any open one. Escape or Close
  // closes it. The same one open already (the list, or the same cat's card) is brought up to date in place instead.
  private openDialog(open: OpenDialog, className: string, ...children: Node[]): void {
    const current = this.dialog;
    if (current?.element.open && sameDialog(current.open, open)) {
      refreshInPlace(current.element, children);
      this.placeConnection();
      return;
    }
    this.closeDialog();
    const dialog = el("dialog", { className: `sheet ${className}` },
      ...children,
      el("p", { className: "dialog-message", id: "dialog-message" }),
      closeButton(() => this.closeDialog(true)),
    );
    dialog.setAttribute("aria-labelledby", "dialog-title");
    dialog.addEventListener("close", () => {
      if (this.dialog?.element === dialog) {
        this.closeDialog(true);
      }
    });
    // A tap on the backdrop (outside the sheet) closes it too.
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        const r = dialog.getBoundingClientRect();
        if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) {
          this.closeDialog(true);
        }
      }
    });
    this.root.append(dialog);
    this.dialog = { element: dialog, open };
    dialog.showModal();
    this.placeConnection();
  }

  /**
   * Says that the connection is down (<words>), with a button that tries <again>; nothing with undefined. It stays
   * whatever shows, in the open dialog if there is one (the page behind it takes no taps).
   */
  setConnection(words: string | undefined, again: () => void): void {
    this.setNote(words, "Try again", again, "alert");
  }

  /** Says, where a lost connection is said, that the game was updated since this page loaded, with a button that does <load>. */
  offerUpdate(load: () => void): void {
    this.setNote("A new version is ready.", "Load it", load, "status");
  }

  /** Whether the player has written something that isn't sent yet. */
  get isWriting(): boolean {
    return [...this.root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input:not([type=radio], [type=checkbox]), textarea")]
      .some((field) => field.value !== "");
  }

  private setNote(words: string | undefined, action: string, act: () => void, role: "alert" | "status"): void {
    this.connection?.remove();
    this.connection = undefined;
    this.connectionSaid = false;
    if (words === undefined) return;
    const said = el("p", { text: words });
    const note = el("div", { className: "connection-note" }, said, button(action, act, "primary"));
    // Read out as it comes; only then (placeConnection).
    note.setAttribute("role", role);
    this.connection = note;
    this.placeConnection();
    this.connectionSaid = true;
  }

  // Where the word on the connection covers nothing to press: under the title of the sheet or panel showing, in its flow; under
  // the signs of a game; else under the room bar (style.css).
  private placeConnection(): void {
    const note = this.connection;
    if (!note) return;
    // Moved to a sheet that opens, or back: an alert put on the page anew would be read out again.
    if (this.connectionSaid) note.removeAttribute("role");
    const focused = note.contains(document.activeElement) ? document.activeElement : null;
    note.style.top = "";
    const dialog = this.dialog?.element.open ? this.dialog.element : undefined;
    const sheet = dialog ?? this.root.querySelector<HTMLElement>(".panel");
    const title = sheet?.querySelector(":scope > :is(h1, h2, .card-head)");
    if (title) title.after(note);
    else (sheet ?? this.root).append(note);
    if (focused instanceof HTMLElement) focused.focus();
    if (dialog?.classList.contains("cart-run-sheet")) note.style.top = `calc(${signsEnd(dialog)}px / var(--fit, 1))`;
  }

  /** Shows <children> in place of whatever was showing, and ends the old view's listeners. */
  private replace(...children: Node[]): void {
    this.swap(false, ...children);
  }

  // As replace; with <keepGame>, under the sheet open over it all.
  private swap(keepGame: boolean, ...children: Node[]): void {
    if (!keepGame) this.closeDialog();
    this.decorating?.abort();
    this.decorating = undefined;
    this.showing.abort();
    this.showing = new AbortController();
    const dialog = this.dialog?.element;
    for (const old of [...this.root.children]) {
      if (old !== dialog) old.remove();
    }
    // Before the sheet, which is never taken off the page: a browser closes one that is.
    this.root.prepend(...children);
    this.placeConnection();
    // Outside a room (showRoom names it), the game's name.
    document.title = pageTitle();
  }

  /**
   * A brief ring where a click or tap sent the cat, in pixels from the canvas's top left, and a small mark that stays
   * there for as long as <wanted> says.
   */
  markWalk(point: () => { x: number; y: number } | undefined, wanted: () => boolean): void {
    this.markGoal(point, wanted);
    this.root.querySelector(".walk-marker")?.remove();
    const marker = el("div", { className: "walk-marker" });
    marker.setAttribute("aria-hidden", "true");
    this.root.append(marker);
    const follow = () => {
      const position = point();
      if (marker.isConnected && position) {
        marker.style.left = `${position.x}px`;
        marker.style.top = `${position.y}px`;
        requestAnimationFrame(follow);
      }
    };
    follow();
    // As long as its animation in style.css.
    onceSeenFor(580, () => marker.remove());
  }

  private markGoal(point: () => { x: number; y: number } | undefined, wanted: () => boolean): void {
    this.root.querySelector(".walk-goal")?.remove();
    const goal = el("div", { className: "walk-goal" });
    goal.setAttribute("aria-hidden", "true");
    goal.hidden = true;
    this.root.append(goal);
    // From the next frame: the walk this marks is begun just after.
    const follow = () => {
      if (!goal.isConnected) return;
      const position = point();
      if (!position || !wanted()) {
        goal.remove();
        return;
      }
      goal.hidden = false;
      goal.style.left = `${position.x}px`;
      goal.style.top = `${position.y}px`;
      requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
  }

  showMap(room: RoomSnapshot, travel: (id: string) => void, homes: HomesActions, ownHome = false): void {
    // From the button or the town's map board: "you are here" is where the cat has walked to, not where it arrived.
    // It opens on its heading: on the first pin, that pin would look like the chosen one.
    const heading = openingHeading("World map");
    // The list of homes takes the island's place in the sheet, as it is now each time, and gives it back.
    const seeHomes = () => {
      const panel = homesPanel(homes, ownHome, () => {
        panel.remove();
        map.hidden = false;
        heading.textContent = "World map";
        map.querySelector<HTMLElement>(`[data-place="${HOMES_PLACE}"]`)?.focus();
      });
      map.hidden = true;
      map.after(panel);
      heading.textContent = "Cat Homes Lane";
      heading.focus();
    };
    const map = drawMap({ ...room, ...this.here }, travel, seeHomes, ownHome);
    this.openDialog({ kind: "map" }, "map-sheet", heading, map);
  }

  /**
   * The DJ booth: the mixer, to record a song of the player's own, and the tracks to put on for the whole room, the one
   * playing marked. Shown again while open (another cat put a track on), it is brought up to date in place.
   */
  showDjBooth(
    choices: readonly { id: string; name: string; playing: boolean }[], play: (track: string) => void, mix: () => void, music: MusicSwitch,
  ): void {
    const mixer = button("Mix a song", mix, "primary");
    mixer.dataset.focusKey = "mix";
    const heard = musicButton(music);
    heard.dataset.focusKey = "music";
    this.openDialog({ kind: "dj-booth" }, "dj-booth neon", openingHeading("DJ booth"),
      el("p", { text: "Mix live from loops for everyone here, and earn coins recording a song." }),
      el("div", { className: "actions" }, mixer),
      el("p", { text: "Or put on a track: everyone here hears it, and the floor lights up to it." }),
      el("div", { className: "actions" }, ...choices.map((choice) => {
        const pick = button(choice.name, () => play(choice.id));
        pick.setAttribute("aria-pressed", String(choice.playing));
        // Brought up to date in place, the button that had the focus keeps it.
        pick.dataset.focusKey = `track-${choice.id}`;
        return pick;
      })),
      el("div", { className: "actions" }, heard));
  }

  /**
   * A small sheet about pets (petDialogs.ts): the Pet Shop's adoption stand or food machine, or one of the player's own
   * frogs. The same one open already is brought up to date in place. <dock>: docked low over the room, as the DJ mixer
   * is, so the frog and what the care does to it stay in sight; it is told the sheet (to frame the room above it) and
   * when the sheet goes.
   */
  showPetSheet(open: OpenDialog, children: Node[], dock?: { framed: (dialog: HTMLElement) => void; dispose: () => void }): void {
    this.openDialog(open, dock ? "pet-sheet pet-docked" : "pet-sheet", ...children);
    const dialog = this.dialog;
    if (dock && dialog?.element.open && !dialog.dismissed) {
      dialog.dismissed = dock.dispose;
      dialog.element.addEventListener("close", dock.dispose, { once: true });
      dock.framed(dialog.element);
    }
  }

  /** Opens the DJ mixer, docked under the room so the player's cat stays in sight. */
  showDjMixer(panel: DjMixPanel): void {
    this.openDialog({ kind: "dj-mix" }, "dj-mix-sheet neon", panel.element);
    const dialog = this.dialog;
    if (dialog?.element.contains(panel.element)) {
      dialog.dismissed = panel.dispose;
      // Escape closes the dialog without closeDialog: its close event ends the sitting then.
      dialog.element.addEventListener("close", panel.dispose, { once: true });
      panel.framed(dialog.element);
    }
  }

  /** Opens Mine Cart Run over the room. */
  showCartRun(bank: CartBank, ride: RideMaker): void {
    this.openDialog({ kind: "cart-run" }, "cart-run-sheet mine", cartRunPanel(bank, ride, () => this.closeDialog(true)).element);
  }

  /** Opens the herding game over the whole screen. */
  showHerding(bank: HerdBank, make: HerdMaker): void {
    this.openDialog({ kind: "herding" }, "cart-run-sheet meadow", herdingPanel(bank, make).element);
  }

  /** Opens Catnip Haul over the whole screen. */
  showCatnip(bank: CartBank, make: HaulMaker): void {
    this.openDialog({ kind: "catnip" }, "cart-run-sheet haul", catnipPanel(bank, make, () => this.closeDialog(true)).element);
  }

  /** Opens a table of Paw Four over the whole screen. */
  showPawFour(panel: PawFourPanel): void {
    this.openDialog({ kind: "paw-four" }, "cart-run-sheet library", panel.element);
  }

  /** Opens Pizza Rush over the whole screen. */
  showPizza(bank: CartBank, make: KitchenMaker): void {
    this.openDialog({ kind: "pizza" }, "cart-run-sheet kitchen", pizzaPanel(bank, make, () => this.closeDialog(true)).element);
  }

  /** Opens the Dojo's card duels over the whole screen. */
  showDojo(panel: DojoPanel): void {
    this.openDialog({ kind: "dojo" }, "cart-run-sheet scroll", panel.element);
  }

  /**
   * The fire dojo's Sensei's menu: what he says (the amulet given, the suit, the fire gem), how to play, the tables for games
   * against other cats, and Challenge the Sensei, with whether he can be beaten yet.
   */
  showFireSensei(screen: FireSenseiScreen, actions: { challenge: () => void; playOthers: () => void }): void {
    this.showSensei("fire-sensei", senseiWords(screen), fireSenseiRules, actions.challenge, button("Play other cats", actions.playOthers));
  }

  /**
   * The water dojo's Sensei's menu, as the fire dojo's: what he says (the amulet given, the suit, the water gem), how to
   * race, the tables for races against other cats, and Challenge the Sensei, with whether he can be beaten yet.
   */
  showWaterSensei(screen: WaterSenseiScreen, actions: { challenge: () => void; raceOthers: () => void }): void {
    this.showSensei("water-sensei", waterSenseiWords(screen), waterSenseiRules, actions.challenge, button("Race other cats", actions.raceOthers));
  }

  /** An element dojo's Sensei's menu: his <words>, how to play (<rules>, folded), <others> (the tables) and his challenge. */
  private showSensei(
    kind: "fire-sensei" | "water-sensei", words: SenseiWords, rules: readonly string[], challenged: () => void, others: HTMLButtonElement,
  ): void {
    const challenge = button("Challenge the Sensei", challenged, "primary");
    challenge.setAttribute("aria-describedby", "sensei-challenge");
    this.openDialog({ kind }, `sensei ${kind}`,
      openingHeading("Sensei"),
      el("p", { className: "sensei-says", text: words.says }),
      el("details", { className: "sensei-rules" }, el("summary", { text: "How to play" }), ...rules.map((text) => el("p", { text }))),
      el("div", { className: "actions" }, others, challenge),
      el("p", { className: "sensei-note", id: "sensei-challenge", text: words.challenge }));
  }

  /** Opens a table of Fire Stones over the whole screen. */
  showFire(panel: FirePanel): void {
    this.openDialog({ kind: "fire" }, "cart-run-sheet scroll ember", panel.element);
  }

  /** Opens a table of Cascade Run over the whole screen. */
  showWater(panel: WaterPanel): void {
    this.openDialog({ kind: "water" }, "cart-run-sheet scroll river", panel.element);
  }

  /** Opens the Alpine Slide over the whole screen. */
  showSlide(panel: SlidePanel): void {
    this.openDialog({ kind: "slide" }, "cart-run-sheet trail", panel.element);
  }

  /** Opens a table of Summit Siege over the whole screen. */
  showSnow(panel: SnowPanel): void {
    this.openDialog({ kind: "snow" }, "cart-run-sheet ice", panel.element);
  }

  /**
   * The tour booth's sheet (tourQuiz.ts, tourSheet): its heading and words, the choices to answer the question with
   * (each goes to <choose>, by its place), and its button (<act>). The same sheet open already is brought up to date in place.
   */
  showTourBooth(sheet: TourSheet, choose: (choice: number) => void, act: () => void): void {
    const words = el("div", { className: "tour-words" }, ...sheet.lines.map((text) => el("p", { text })));
    // The next question replaces the last in place: said as it comes.
    words.setAttribute("aria-live", "polite");
    const choices = sheet.choices.map((choice, i) => {
      const pick = button(choice, () => choose(i), "tour-choice");
      pick.dataset.focusKey = `choice-${i}`;
      return pick;
    });
    const action = sheet.action ? [el("div", { className: "actions" }, button(sheet.action.label, act, "primary"))] : [];
    this.openDialog({ kind: "tour-booth" }, "tour-booth", openingHeading(sheet.title), words,
      ...(choices.length > 0 ? [el("div", { className: "tour-choices" }, ...choices)] : []), ...action);
  }

  /** Opens the Cove's binoculars over the whole screen. */
  showBinoculars(): void {
    this.openDialog({ kind: "binoculars" }, "cart-run-sheet cove", binocularsPanel().element);
  }

  /** Opens the surfing game over the whole screen, at its start card. */
  showSurf(bank: SurfBank, make: SurfMaker): SurfSession {
    const panel = surfPanel(bank, make, () => this.closeDialog(true));
    this.openDialog({ kind: "surf" }, "cart-run-sheet shack", panel.element);
    return panel.session;
  }

  /** Opens Island Flight over the whole screen, at its start card. */
  showFlight(bank: FlightBank, make: FlightMaker): FlightSession {
    const panel = flightPanel(bank, make, () => this.closeDialog(true));
    this.openDialog({ kind: "flight" }, "cart-run-sheet hangar", panel.element);
    return panel.session;
  }

  /** Opens Tube Tow over the whole screen. */
  showTube(bank: CartBank, make: WakeMaker): void {
    this.openDialog({ kind: "tube" }, "cart-run-sheet wake", tubePanel(bank, make, () => this.closeDialog(true)).element);
  }

  /**
   * A short message over the room. <inDialog>: said in the open card or list too (the toast is behind it); not for news of
   * the room (a track put on), which mustn't overwrite what the open dialog says, nor show on the world list.
   */
  toast(message: string, inDialog = true, forMs = 4000): void {
    this.tell(message, inDialog, false, forMs);
  }

  /** What went wrong, said as toast() says things: on the start screen or the world list it is an error, in red. */
  problem(message: string): void {
    this.tell(message, true, true);
  }

  private tell(message: string, inDialog: boolean, error: boolean, forMs = 4000): void {
    const line = inDialog ? this.dialog?.element.querySelector<HTMLElement>("#dialog-message") : null;
    if (line) {
      line.textContent = message;
    }
    const toast = this.root.querySelector<HTMLElement>("#toast");
    if (!toast) {
      // The start or the world list: said on the panel itself, over the buttons that try it again.
      if (inDialog) this.sayOnPanel(message, error);
      return;
    }
    toast.textContent = message;
    toast.classList.add("visible");
    window.setTimeout(() => toast.classList.remove("visible"), forMs);
  }
}

/** One item in the shop: a fur's colour, its name, its price or whether it's worn, and its button. */
function shopItem(row: ShopRow, act: (action: ShopAction, itemId: string) => void, picture?: CatPicture): HTMLElement {
  const { item } = row;
  // The price on a tag of its own, and after it what is still needed for it.
  const status = el("span", { className: "item-status", id: `item-${item.id}` },
    el("span", { className: row.status.startsWith("🪙") ? "price-tag" : "item-standing" }, ...drawnWords(row.status)),
    ...(row.reason ? [unseen(" · "), el("span", { className: "item-reason", text: row.reason })] : []));
  const children: Node[] = [];
  if (picture) {
    // The player's cat with the item on: what it is, and how it would look, before buying.
    children.push(portrait(picture, "item-picture", 64));
  } else if (item.furColor) {
    children.push(furFace(item.furColor));
  }
  children.push(el("span", { className: "item-name", text: item.name }), status);
  const action = row.button;
  if (action) {
    const pick = button(action.label, () => act(action.action, item.id), action.primary ? "primary" : "");
    pick.setAttribute("aria-label", action.ariaLabel);
    // Its price, and why it can't be bought yet.
    pick.setAttribute("aria-describedby", status.id);
    pick.disabled = action.disabled;
    // Found again by its item when the shop is brought up to date (Buy becomes Wear): the focus stays on its row.
    pick.dataset.focusKey = item.id;
    children.push(pick);
  }
  return el("li", { className: "shop-item" }, ...children);
}

/** What is said on the row of a world whose weather never changes. */
const climateWords: Readonly<Record<Climate, string>> = { sunny: "Always summer, always day", rainy: "Always raining" };

/** A world to pick: a cat of its kind (or a sun or a rain cloud), its name, and how many cats are in it of how many it holds; off when it is full. */
function worldButton(world: WorldSummary, enter: (worldId: string) => void): HTMLButtonElement {
  const count = `${world.population}/${world.capacity}`;
  const pick = button("", () => enter(world.id), "world");
  const name = el("span", { text: world.name });
  // Under the name: what is special of the world.
  const words = world.climate
    ? el("span", { className: "world-words" }, name, unseen("·"), el("span", { className: "world-note", text: climateWords[world.climate] }))
    : name;
  pick.append(worldFace(world.id, world.climate), words, unseen("·"), el("span", { className: "world-count", text: count }));
  pick.disabled = world.population >= world.capacity;
  return pick;
}

/** How often the room is drawn, as the player set it: kept by the page, which applies it on the next frame. */
export interface FrameRateChoice {
  value: FrameRate;
  change(value: FrameRate): void;
}

/** The furs a player has, to choose between on the world list, before any cat sees theirs. */
export interface FurChoice {
  furs: readonly FurToChoose[];
  choose(id: string): void;
  /** Whether the fur worn should have the focus (the list drawn again after a choice). */
  focus?: boolean;
}

/** The fur choice: a button for each fur the player has, with its colours; the one their cat has on is pressed. */
function furChooser(fur: FurChoice): HTMLElement {
  const buttons = fur.furs.map((item) => {
    const pick = button("", () => fur.choose(item.id), "fur");
    pick.append(furFace(item.fur), el("span", { text: item.fur }));
    pick.setAttribute("aria-label", item.name);
    pick.setAttribute("aria-pressed", String(item.worn));
    return pick;
  });
  const group = el("div", { className: "fur-choice" }, ...buttons);
  group.setAttribute("role", "group");
  group.setAttribute("aria-labelledby", "fur-choice-title");
  return el("div", { className: "fur-chooser" }, el("h2", { id: "fur-choice-title", text: "Your cat's fur" }), group);
}

function frameRateChooser(frame: FrameRateChoice): HTMLElement {
  const choice = el("select", { id: "frame-rate" });
  for (const { value, label } of FRAME_RATES) {
    const option = el("option", { text: label });
    option.value = value;
    choice.append(option);
  }
  choice.value = frame.value;
  choice.addEventListener("change", () => frame.change(choice.value as FrameRate));
  const label = el("label", { text: "Frame rate" });
  label.htmlFor = choice.id;
  return el("p", { className: "frame-rate" }, label, choice);
}

/** The lights' switch is there while the house is: a home open to anyone alone has one on the lane. */
function showLightsOf(within: ParentNode, visitors: HomeVisitors): void {
  const lights = within.querySelector<HTMLElement>(".lights");
  if (lights) lights.hidden = visitors !== "Anyone";
}

/** Whether the house's windows may tell that its owner is about. */
function lightsSwitch(home: HomeControls): HTMLElement[] {
  const { keepLightsOff } = home;
  if (!keepLightsOff) return [];
  const box = el("input", { id: "home-lights" });
  box.type = "checkbox";
  box.checked = home.lightsOff === true;
  box.addEventListener("change", () => keepLightsOff(box.checked));
  const label = el("label", { className: "lights" }, box, document.createTextNode("Keep my lights off"));
  label.title = "The windows of your house on Cat Homes Lane stay dark, so nobody sees there that you are online.";
  return [label];
}

/** The owner's controls in their own home: Decorate, who can visit, and their house's lights. */
function homeTools(home: HomeControls): HTMLElement {
  const choice = el("select", { id: "home-visitors" });
  for (const { value, label } of visitorChoices) {
    const option = el("option", { text: label });
    option.value = value;
    choice.append(option);
  }
  choice.value = home.visitors;
  choice.addEventListener("change", () => home.letIn(choice.value as HomeVisitors));
  const label = el("label", { text: "Who can visit" });
  label.htmlFor = choice.id;
  const note = home.keepLightsOff ? [el("small", { className: "lane-note", id: "lane-note", text: laneNote })] : [];
  if (note.length > 0) choice.setAttribute("aria-describedby", "lane-note");
  const tools = el("div", { className: "home-tools", id: "home-tools" },
    button("Decorate", home.decorate, "primary"),
    el("span", { className: "visitors" }, label, choice),
    ...lightsSwitch(home),
    ...note,
  );
  showLightsOf(tools, home.visitors);
  return tools;
}

/**
 * The room's buttons for the keyboard, unseen until one has focus: the player's own cat (its card), the catalogue (in
 * the shop), and a button through each door. The cat, the stand and the doors themselves are drawn on the canvas.
 */
function keyboardLinks(room: RoomSnapshot, throughDoor: (door: DoorView) => void, keys: RoomKeys): HTMLElement {
  const nav = el("nav", { className: "doors" }, ...exitButtons(exitsOf(room), throughDoor));
  nav.setAttribute("aria-label", "Room exits");
  return el("div", { className: "keyboard-links" },
    button("Your cat", keys.yourCat),
    ...(keys.catalogue ? [button("Open the catalogue", keys.catalogue)] : []),
    nav,
    el("div", { className: "activities" }, ...activityButtons(room.props ?? [], keys.activity)),
  );
}

/** A button for each thing there is to do among a room's <props>. */
function activityButtons(props: readonly PropView[], use: (prop: PropView) => void): HTMLElement[] {
  return props.flatMap((prop) => {
    const label = activityLabel(prop, props);
    return label ? [button(label, () => use(prop))] : [];
  });
}

function exitButtons(exits: Exit[], throughDoor: (door: DoorView) => void): HTMLElement[] {
  const locals = exits.map((exit) => exit.local);
  return exits.map(({ door, local, width, depth, roomId }) => {
    const go = button(`${exitAction(local, { width, depth }, roomId)} ${door.toRoomName}${exitSide(local, locals)}`, () => throughDoor(door));
    go.dataset.door = door.id;
    // A hatch drawn in the room swings open while its button has the focus, as it does under the pointer.
    if (door.hatch) openOnFocus(go, door.id);
    return go;
  });
}

/** A dialog's heading that has the focus when it opens: its top, not scrolled down to the first button far below. */
function openingHeading(text: string): HTMLElement {
  const heading = el("h2", { text, id: "dialog-title" });
  heading.tabIndex = -1;
  heading.autofocus = true;
  return heading;
}

/** The catalogue's choice of order: a labelled list, with the one in use picked. */
function sortChoice(now: CatalogueSort, choose: (sort: CatalogueSort) => void): HTMLElement {
  const select = el("select", { id: "catalogue-sort" });
  for (const sort of catalogueSorts) {
    const option = el("option", { text: sort.label });
    option.value = sort.id;
    option.selected = sort.id === now;
    select.append(option);
  }
  select.addEventListener("change", () => {
    const chosen = catalogueSorts.find((sort) => sort.id === select.value);
    if (chosen) choose(chosen.id);
  });
  const label = el("label", { className: "catalogue-sort", text: "Sort by " });
  label.htmlFor = select.id;
  return el("p", { className: "catalogue-sort-row" }, label, select);
}

/** One part of an outfit at the mirror: a labelled list of the things to pick from, in their groups, with the one picked. */
function dressingChoice(part: DressingChoice, choose: (value: string) => void): HTMLElement {
  const select = el("select", { id: `dressing-${part.part}` });
  for (const group of part.groups) {
    const options = group.options.map((option) => {
      const element = el("option", { text: option.text });
      element.value = option.value;
      element.selected = option.value === part.value;
      return element;
    });
    if (group.label) {
      const titled = el("optgroup", {}, ...options);
      titled.label = group.label;
      select.append(titled);
    } else {
      select.append(...options);
    }
  }
  select.addEventListener("change", () => choose(select.value));
  const label = el("label", { text: part.label });
  label.htmlFor = select.id;
  return el("p", { className: "dressing-part" }, label, select);
}

/** A cat card's lines for its gems: "Fire Ninja" with the fire gem, "Water Ninja" with the water gem; nothing without. */
function ninjaRank(gems: string | null | undefined): HTMLElement[] {
  const ranks = [{ line: ninjaLine(gems), element: "fire" }, { line: waterNinjaLine(gems), element: "water" }];
  return ranks.flatMap(({ line, element }) => (line ? [el("p", { text: line, className: `ninja-rank ${element}` })] : []));
}

/** The parts of the catalogue or the wardrobe: each one's title, and its items. */
function sectionsOf(
  sections: ShopSection[], act: (action: ShopAction, itemId: string) => void, picture?: (item: ShopItem) => CatPicture | undefined,
): HTMLElement[] {
  return sections.flatMap((section) => [
    el("h3", { text: section.title }),
    el("ul", { className: "shop-list" }, ...section.rows.map((row) => shopItem(row, act, picture?.(row.item)))),
  ]);
}

/**
 * A picture of the cat on its card, described for a screen reader; shown once it is taken (a picture already taken
 * shows at once, so a card brought up to date doesn't flicker).
 */
function portrait(picture: CatPicture, className = "portrait", size = 160): HTMLElement {
  const image = el("img");
  image.alt = picture.description;
  image.width = image.height = size;
  const show = (src: string | Promise<string> | undefined) => {
    if (typeof src === "string") {
      image.src = src;
    } else {
      src?.then((url) => {
        image.src = url;
      }).catch((error: unknown) => console.warn("A picture couldn't be taken", error));
    }
  };
  const { src } = picture;
  if (typeof src === "function") {
    whenSeen(image, () => show(src()));
  } else {
    show(src);
  }
  return el("figure", { className }, image);
}

/**
 * A radio button or checkbox with its label, as one row big enough to tap: the box is drawn by the row (`.mark`), the
 * input itself spread over all of it, unseen.
 */
function choice(input: HTMLInputElement, label: string): HTMLElement {
  const mark = el("span", { className: input.type === "radio" ? "mark" : "mark check" });
  mark.setAttribute("aria-hidden", "true");
  return el("label", { className: "choice" }, input, mark, el("span", { text: label }));
}

function coinText(coins: number): string {
  return `🪙 ${coins}`;
}

function panel(...children: Node[]): HTMLElement {
  return el("div", { className: "panel" }, ...children);
}

/** Keeps the size at which a game's signs and keys all fit (gameUi.css), for the screen and the player's size of lettering now. */
function fitText(): void {
  const page = document.documentElement;
  page.style.setProperty("--fit", String(textFit(window.innerWidth, window.innerHeight, parseFloat(getComputedStyle(page).fontSize))));
}

/** A panel of a tab that has stopped, or can't start, which says why and nothing else (sayOnPanel). */
function stoppedPanel(...children: Node[]): HTMLElement {
  const made = panel(...children);
  made.classList.add("stopped");
  return made;
}

/** A button; a "submit" one sends its form (its `onClick` isn't used: the form's submit is). */
function button(
  text: string, onClick: () => void, className = "", type: "button" | "submit" = className === "primary" && text === "Send" ? "submit" : "button",
): HTMLButtonElement {
  const element = el("button", { text, className });
  element.type = type;
  if (element.type === "button") {
    element.addEventListener("click", onClick);
  }
  return element;
}

/** <button> with a picture in place of its words (roomUi.css draws one for <picture>), which stay its name and its tooltip. */
function drawn(button: HTMLButtonElement, picture: string): HTMLButtonElement {
  const words = button.textContent ?? "";
  button.classList.add("drawn-button", picture);
  button.title = words;
  button.replaceChildren(unseen(words));
  return button;
}

/** <button> with its words' emoji drawn in the game's own art. */
function worded(button: HTMLButtonElement): HTMLButtonElement {
  button.replaceChildren(...drawnWords(button.textContent ?? ""));
  return button;
}

/** A dialog's Close: a cross (style.css, gameUi.css), its word its name and its tooltip. */
function closeButton(close: () => void): HTMLButtonElement {
  const made = button("", close, "quiet close");
  made.append(el("span", { className: "close-word", text: "Close" }));
  made.title = "Close";
  return made;
}

/** A note as a paragraph (an error in red), or nothing. */
function noteParagraph(note: Note | undefined): HTMLElement[] {
  return note ? [el("p", { text: note.text, className: note.error ? "error" : "note" })] : [];
}

/** What a dialog over the room shows: another player's card, the player's own, the friends list, or the catalogue. */
export type OpenDialog =
  | { kind: "card"; playerId: string }
  | { kind: "report"; playerId: string }
  | { kind: "own-card" }
  | { kind: "friends" }
  | { kind: "map" }
  | { kind: "cart-run" }
  | { kind: "catnip" }
  | { kind: "herding" }
  | { kind: "tube" }
  | { kind: "surf" }
  | { kind: "flight" }
  | { kind: "binoculars" }
  | { kind: "dojo" }
  | { kind: "fire" }
  | { kind: "fire-sensei" }
  | { kind: "water-sensei" }
  | { kind: "water" }
  | { kind: "slide" }
  | { kind: "snow" }
  | { kind: "pizza" }
  | { kind: "paw-four" }
  | { kind: "catalogue" }
  | { kind: "dressing" }
  | { kind: "notice" }
  | { kind: "dj-booth" }
  | { kind: "tour-booth" }
  | { kind: "dj-mix" }
  | { kind: "adopt" }
  | { kind: "pet-food" }
  | { kind: "pet"; petId: string }
  | { kind: "let-go"; petId: string };

/** Give a tour, among the emotes: hidden until the cat wears the tour guide hat (Overlay.setTourGuide); none without <tour>. */
function tourButton(tour: (() => void) | undefined, closeEmotes: () => void): HTMLButtonElement[] {
  if (!tour) return [];
  const give = button("Give a tour", () => {
    closeEmotes();
    tour();
  }, "tour-give");
  give.hidden = true;
  return [give];
}

/** The small control under the player's own name on their own card, to open the inline Rename box. */
function renameButton(start: () => void): HTMLElement {
  const edit = button("Rename", start, "quiet rename");
  edit.setAttribute("aria-label", "Rename your cat");
  edit.title = "Rename your cat";
  return edit;
}

/**
 * The inline text box that replaces the Rename button once tapped, pre-filled with the cat's name now: Save sends it,
 * Cancel closes the box without saving. Big enough to tap and to type into without the page zooming in.
 */
function renameForm(name: string, rename: OwnCardRename): HTMLElement {
  const input = el("input", { id: "rename-input" });
  input.type = "text";
  input.value = name;
  // Not minLength: the browser's own validation would block the submit event (and show its own message) before the
  // form's listener ever runs. The server decides for real; a name too short comes back as a toast, same as any refusal.
  input.maxLength = maxDisplayNameLength;
  input.autocomplete = "off";
  input.setAttribute("aria-label", "New name");
  const form = el("form", { className: "rename-form" },
    input,
    button("Save", () => {}, "primary", "submit"),
    button("Cancel", rename.cancel));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    rename.save(input.value);
  });
  return form;
}

/**
 * The player's own details, folded away at the bottom of their card: their player ID, which is what makes a player an
 * admin (the server's admin list).
 */
function details(playerId: string): HTMLElement {
  const id = el("code", { text: playerId, id: "player-id" });
  return el("details", { className: "details" },
    el("summary", { text: "Details" }),
    el("p", {}, el("span", { text: "Your player ID: " }), id),
  );
}

/**
 * An admin's controls on another cat's card, folded away under "Moderate": the cat's ban and mute now, why (which the
 * player is shown), and Warn, Mute (for how long), Ban (for how long) and Lift. Another admin can't be moderated: it
 * says so instead. <before> is the section this one replaces (the same card brought up to date): open stays open, and
 * the reason typed stays.
 */
function moderateSection(
  name: string, moderation: CardModeration, moderate: (request: ModerationRequest) => void, say: (message: string) => void,
  before?: HTMLDetailsElement,
): HTMLElement {
  const section = el("details", { className: "moderate" }, el("summary", { text: "Moderate" }));
  section.open = before?.open ?? false;
  section.append(...standingLines(moderation).map((line) => el("p", { text: line, className: "standing" })));
  if (moderation.isAdmin) {
    // Not warned, muted or banned; but a ban or mute from before they were listed can still be lifted.
    section.append(el("p", { text: "This cat is an admin. Admins are changed in the server's settings, not here." }));
    if (canLift(moderation)) {
      const lift = button("Lift", () => moderate({ action: "lift", reason: "" }), "primary");
      lift.setAttribute("aria-label", `Lift ${name}`);
      section.append(el("div", { className: "moderate-row" }, lift));
    }
    return section;
  }

  const reason = el("input", { id: "moderate-reason" });
  reason.maxLength = maxReasonLength;
  reason.autocomplete = "off";
  reason.value = before?.querySelector<HTMLInputElement>("#moderate-reason")?.value ?? "";
  const label = el("label", { text: "Why (they're shown this)" });
  label.htmlFor = reason.id;

  const networks = networkChoices(moderation, before);
  const liftNetworks = el("input", { id: "lift-networks" });
  liftNetworks.type = "checkbox";
  liftNetworks.checked = before?.querySelector<HTMLInputElement>("#lift-networks")?.checked ?? true;
  const liftCat = moderation.ban !== null || moderation.mute !== null;

  const act = (action: ModerationAction, length?: string, networksOnly = false) => {
    const request = requestFor(action, reason.value, length, { networksOnly });
    if (typeof request === "string") {
      say(request);
      reason.focus();
      return;
    }
    if (action === "ban" && networks) {
      const checked = networks.boxes.filter((box) => box.checked).map((box) => box.value);
      if (request.networksOnly && checked.length === 0) {
        say("Check a network to ban first.");
        return;
      }
      if (checked.length > 0) {
        request.networks = checked;
        request.networkLength = networks.length.value;
      }
    }
    if (action === "lift") {
      request.liftCat = liftCat;
      request.liftNetworks = bannedNetworks(moderation) > 0 && (!liftCat || liftNetworks.checked);
    }
    moderate(request);
  };
  // "Mute Felix in every room": not the card's own Mute (which only hides their chat from this player).
  const labelled = (text: string, onClick: () => void, className = "") => {
    const pick = button(text, onClick, className);
    pick.setAttribute("aria-label", text === "Mute" ? `Mute ${name} in every room` : `${text} ${name}`);
    return pick;
  };
  const lengthRow = (action: "mute" | "ban", text: string, choices: readonly LengthChoice[]) => {
    const choice = el("select", { id: `${action}-length` });
    for (const { value, label: shown } of choices) {
      const option = el("option", { text: shown });
      option.value = value;
      choice.append(option);
    }
    const previous = before?.querySelector<HTMLSelectElement>(`#${action}-length`)?.value;
    if (previous) {
      choice.value = previous;
    }
    // Named in full for a screen reader; "for" is what shows, between the button and the choice.
    choice.setAttribute("aria-label", `${text} ${name} for`);
    const forLabel = el("label", { text: "for" });
    forLabel.htmlFor = choice.id;
    return el("div", { className: "moderate-row" },
      labelled(text, () => act(action, choice.value), action === "ban" ? "danger" : ""), forLabel, choice);
  };

  const renameTo = el("input", { id: "moderate-rename" });
  renameTo.maxLength = maxDisplayNameLength;
  renameTo.autocomplete = "off";
  renameTo.value = before?.querySelector<HTMLInputElement>("#moderate-rename")?.value ?? "";
  renameTo.setAttribute("aria-label", `${name}'s new name`);
  const renameLabel = el("label", { text: "New name" });
  renameLabel.htmlFor = renameTo.id;
  const renameAct = () => {
    const newName = renameTo.value.trim();
    if (newName.length === 0) {
      say("Type a new name first.");
      renameTo.focus();
      return;
    }

    moderate({ action: "rename", reason: newName });
  };

  section.append(
    el("div", { className: "moderate-reason" }, label, reason),
    el("div", { className: "moderate-row" }, labelled("Warn", () => act("warn"))),
    el("div", { className: "moderate-row moderate-rename" }, renameLabel, renameTo, labelled("Rename", renameAct)),
    lengthRow("mute", "Mute", muteLengths),
    lengthRow("ban", "Ban", banLengths),
    ...(networks ? [networks.part] : []),
    // A cat banned already: its networks can be banned alone, its own ban left as it is.
    ...(networks && moderation.ban !== null ? [networksOnlyRow(name, () => act("ban", undefined, true))] : []),
    ...(canLift(moderation) ? [el("div", { className: "moderate-row" }, labelled("Lift", () => act("lift"), "primary"))] : []),
    // Lifting the cat's ban offers to lift its networks' too (only theirs to lift: no choice).
    ...(liftCat && bannedNetworks(moderation) > 0 ? [choice(liftNetworks, "Also lift its networks' bans")] : []),
  );
  return section;
}

/** "Ban the checked networks": for a cat banned already, its networks alone (its own ban stays as it is). */
function networksOnlyRow(name: string, onClick: () => void): HTMLElement {
  const ban = button("Ban the checked networks", onClick, "danger");
  ban.setAttribute("aria-label", `Ban ${name}'s checked networks`);
  return el("div", { className: "moderate-row" }, ban);
}

/**
 * The networks the cat played from lately, on an admin's Moderate: each a box to check, with how many cats were on it this
 * week (a shared one catches others too) and its ban; the checked ones are banned with the cat, for a day or a week. None
 * seen (or network bans off): nothing.
 */
function networkChoices(
  moderation: CardModeration, before?: HTMLDetailsElement,
): { part: HTMLElement; boxes: HTMLInputElement[]; length: HTMLSelectElement } | undefined {
  const networks = moderation.networks ?? [];
  if (networks.length === 0) {
    return undefined;
  }
  const rows: HTMLElement[] = [];
  const boxes = networks.map((network) => {
    const box = el("input", { id: `network-${network.label}` });
    box.type = "checkbox";
    box.value = network.key;
    box.checked = before?.querySelector<HTMLInputElement>(`#${box.id}`)?.checked ?? false;
    rows.push(choice(box, networkLine(network)));
    return box;
  });
  const length = el("select", { id: "network-length" });
  for (const { value, label } of networkLengths) {
    const option = el("option", { text: label });
    option.value = value;
    length.append(option);
  }
  length.value = before?.querySelector<HTMLSelectElement>("#network-length")?.value ?? length.value;
  const lengthLabel = el("label", { text: "Checked ones for" });
  lengthLabel.htmlFor = length.id;
  const part = el("fieldset", { className: "networks" },
    el("legend", { text: "Its networks this week (checked: banned with it)" }),
    ...rows,
    el("div", { className: "moderate-row" }, lengthLabel, length),
  );
  return { part, boxes, length };
}


function sameDialog(a: OpenDialog, b: OpenDialog): boolean {
  if (a.kind === "card" || a.kind === "report") {
    return b.kind === a.kind && b.playerId === a.playerId;
  }
  if (a.kind === "pet" || a.kind === "let-go") {
    return b.kind === a.kind && b.petId === a.petId;
  }
  return a.kind === b.kind;
}

/**
 * Swaps a dialog's contents (all but its message, its Close and word of a lost connection) for `children`, keeping where the player was: the button
 * with the focus (found again by its focus key, the shop's item, or else by its name) and the scroll.
 */
function refreshInPlace(dialog: HTMLDialogElement, children: Node[]): void {
  const active = document.activeElement instanceof HTMLElement && dialog.contains(document.activeElement)
    ? document.activeElement
    : undefined;
  const key = active?.dataset.focusKey;
  const focused = active && nameOf(active);
  const scroll = dialog.scrollTop;
  const kept = dialog.querySelectorAll(":scope > :is(.dialog-message, .close, .connection-note)");
  dialog.replaceChildren(...children, ...kept);
  dialog.scrollTop = scroll;
  if (active?.id && !(active instanceof HTMLButtonElement)) {
    // Not a button (the shop's heading): the same element again.
    dialog.querySelector<HTMLElement>(`#${CSS.escape(active.id)}`)?.focus();
  } else if (focused !== undefined) {
    const buttons = [...dialog.querySelectorAll<HTMLElement>("button")];
    const again = (key !== undefined ? buttons.find((b) => b.dataset.focusKey === key && !isDisabled(b)) : undefined)
      ?? buttons.find((b) => nameOf(b) === focused && !isDisabled(b));
    (again ?? dialog.querySelector<HTMLElement>("button:not(:disabled)"))?.focus();
  }
}

/** Just under the lowest of the signs across the top of the game in <dialog>, its order and its buttons, in pixels. */
function signsEnd(dialog: HTMLElement): number {
  const signs = dialog.querySelectorAll(".cart-run-top > *, .fire-cat, .cart-run-tricks > summary, .cart-run-mute, .pizza-order, :scope > .close");
  return Math.max(...[...signs].map((sign) => sign.getBoundingClientRect().bottom)) + 8;
}

function isDisabled(element: HTMLElement): boolean {
  return element instanceof HTMLButtonElement && element.disabled;
}

function nameOf(element: HTMLElement): string {
  return element.getAttribute("aria-label") ?? element.textContent ?? "";
}
