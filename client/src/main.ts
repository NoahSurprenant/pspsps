import { type MixSession, roomDecks } from "./djMixSession";
import { appLog, startTelemetry, telemetry } from "./telemetry";
import { FpsSampler, watchBabylonLog, watchWebGlContext } from "./telemetry/performance";
import { debugLegend } from "./debugLegend";
import { DebugOverlay } from "./debugOverlay";
import { setHitboxes } from "./debugFlags";
import { DoorWalks, doorAt, holdsSnowGem } from "./doors";
import { addressNote, linkUrl, loginUrl } from "./link";
import { watchLostPicture } from "./lostPicture";
import { isPhone } from "./phone";
import {
  GameConnection, NetworkBannedError, fetchMe, fetchNetworkBan, fetchProviders, messageOf, playAsGuest, signOut,
} from "./net";
import { lazily, within } from "./lazy";
import { isUpdated } from "./newVersion";
import { whenSeen } from "./seen";
import { ConnectionNote, quietFor } from "./connectionNote";
import { keepTrying, spread } from "./keepTrying";
import { SoloGames, type SoloKind, type SoloPaid } from "./soloGames";
import { drawRoom } from "./roomDrawing";
import { loadRoom, PendingEvents } from "./pending";
import { askTwice, keepWhileShown, keepsGame, leaveNote, leavesNote, placeOf, saysSentOutAgain, takeNote, wasReloaded, type Place } from "./rejoin";
import { catchBubble, FishingState, gotAwayMessage, inReachOfPond, paid, pondEdge, reelMessage, type Fishing } from "./fishing";
import { openTourBooth, showsGiveTour, tourGuideHat, tourSheet } from "./tourQuiz";
import { coinsAfterPick, fireTableOf, forageMessage, hasMushrooms, notOpenYet, pawFourTableOf, playPiano, slideRunOf, snowTableOf, tuskTableOf, waterTableOf } from "./roomActivities";
import { HouseKeeper } from "./houseKeeper";
import { HOMES_PLACE } from "./islandMap";
import { houseOwnerOf } from "./lanePlots";
import { PetKeeper } from "./petKeeper";
import { cardFrogs, careStationOf, type CardFrog } from "./pets";
import { fireSenseiId, snowSenseiId, nearestTable, playOthersLine, pointAt, sayingNotice, senseiDais, senseiOutfit } from "./fireSensei";
import { raceOthersLine, waterSenseiDais, waterSenseiId } from "./waterSensei";
import { TrackAnnouncements, trackChoices } from "./djTracks";
import { heardMusic, mixedCount } from "./clubMusic";
import { type ClubSound, pageClubSound } from "./clubSound";
import { musicButton } from "./musicButton";
import { Room } from "./room";
import { roomGestures } from "./roomGestures";
import type { CatAnimation } from "./cat";
import type { RoomScene } from "./scene";
import { Overlay, type CatPicture, type DecorateActions, type Note } from "./ui";
import type { PawFourPanel } from "./pawFourDialog";
import type { FirePanel } from "./fireDialog";
import type { WaterPanel } from "./cascadeDialog";
import type { SlidePanel } from "./slideDialog";
import type { SnowPanel } from "./snowDialog";
import type { DojoPanel } from "./dojoDialog";
import { cannotReach } from "./approach";
import { catalogueStand, goRead } from "./catalogue";
import { outfitOf as outfitFrom, outfitOfDrawn, withGems, type Outfit, type Wearing } from "./outfit";
import {
  canVisitFromCard, decoratingHint, furnitureLeft, isOwnHome, pieceAt, propOf, propsOf, openHomeNote, tellsOpenHome, visitorsMessage,
  type Decorating,
} from "./home";
import type { HomesActions } from "./homesList";
import { friendAsks, type FriendAction } from "./friends";
import type { OwnCardRename } from "./rename";
import { dressingRoom, pick as pickOutfit, putOn, wornNow, type Dressing } from "./dressing";
import { describeCat, fursToChoose, shopMessage, showsOutfit, tryOn, wornNames, wornOutfit, type ShopAction } from "./shop";
import { Notices, doneMessage, inForce, mutedToast, type ModerationRequest, type Sanction } from "./moderation";
import { Mutes, muteMessage, reportRequest, reportSentMessage, type ReportDraft, type SafetyAction } from "./safety";
import { pageTitle } from "./title";
import { WalkKeys } from "./walkKeys";
import { Curtain, whenCovered } from "./curtain";
import { FRAME_RATE_KEY, maxFps, savedFrameRate, type FrameRate } from "./frameLimit";
import { stepInRoom } from "./walking";
import { readoutAsked, scaleAsked } from "./scaleAsked";
import { arrivalChair, isChairlift } from "./chairlift";
import { doorStand, exitsOf, legsFrom, nearestPond, place, stepInWorld, walkStop, wayTo, worldDoors } from "./overworld";
import { Walker } from "./walker";
import { WalkGoal } from "./walkMark";
import { goalLine } from "./pitch";
import { hourClock } from "./daylight";
import { isWinter, WeatherBook, weatherFor, type WeatherView } from "./weather";
import { weatherSounds } from "./weatherSound";
import type { HomesPage, PlotView, ClubMusicView } from "./types";
import type {
  DojoScreen, DoorView, HomeView, HomeVisitors, MutedView, OutfitView, Player, PlayerCard, PropView, RoomSnapshot, Shop, ShopItem, SnowScreen, WorldSummary,
  BallView, GardenView,
} from "./types";
import { aimedTap, ThrowAim, ThrowPace } from "./throwing";

// First, so the errors of everything after are reported (when telemetry is on: docs/telemetry.md).
startTelemetry();

const overlay = new Overlay(required<HTMLElement>("#ui"));
overlay.onFriends = () => void openFriends();
// Said while the connection is down, whatever shows: trying again by hand loads the page anew.
const connectionNote = new ConnectionNote((words) => overlay.setConnection(words, () => window.location.reload()));
/** How long a connection the server closed is left before it is opened again, in milliseconds (spread by chance). */
const closedFor = 1000;
// Tries at once what the page is waiting to try again (keepTrying), if it is.
let tryNow: (() => void) | undefined;
// The 3D scene, made on the way into the first room: Babylon (most of the page's script) loads only then, so the
// sign-in screen and the world list stay light, and nothing draws until there is a room to draw.
let scene: RoomScene | undefined;
let frameRate: FrameRate = readFrameRate();
// The page's address as it was opened, for its ?hour= (it changes as the player moves on).
const openedWith = window.location.search;
// Read as the page opens, and kept for the tab: signing in leaves the page and comes back to a plain address.
const scale = scaleAsked(openedWith, () => window.sessionStorage, navigator.webdriver);

/** The weather the page shows for the world's <live> weather (weather.ts): ?weather= to see one, clear under automation. */
const shownWeather = (live: WeatherView | null | undefined): WeatherView => weatherFor(live, openedWith, navigator.webdriver);
// The newest weather told of each world: a room's snapshot never undoes a change told after it was taken.
const weatherBook = new WeatherBook();

// A scene that failed to load (a dropped connection, a deploy that replaced the chunks) is tried again on the next room.
const stage = lazily(async (): Promise<RoomScene> => {
  try {
    return await makeStage();
  } catch (error) {
    appLog.error("The 3D scene didn't load", error);
    throw error;
  }
});

async function makeStage(): Promise<RoomScene> {
  const [{ drawAs, sharpEngine }, { RoomScene }, { Logger }, { loadContent }] = await Promise.all([
    import("./sharpEngine"), import("./scene"), import("@babylonjs/core/Misc/logger"), import("./looks"),
    // The look of everything over the room, and of the games in it: none of it is needed to sign in.
    import("./roomUi.css"), import("./gameUi.css"),
  ]);
  await loadContent();
  const canvas = required<HTMLCanvasElement>("#game");
  if (telemetry.enabled) {
    watchBabylonLog(Logger, appLog);
    watchWebGlContext(canvas, appLog);
  }
  watchLostPicture(canvas, {
    restores: !isPhone(),
    giveUp: (again) => overlay.showTrouble("The picture was lost: this device may be short of memory.", again),
  });
  // Babylon makes the canvas a Tab stop (tabindex 1), again whenever the pointer moves over it; the room is played
  // with the pointer and the buttons, so it isn't a stop at all.
  drawAs(scale, readoutAsked(openedWith), () => frameRate);
  const { engine, frame, fresh, dispose } = sharpEngine(canvas, "room", { stencil: true, canvasTabIndex: -1 });
  let made: RoomScene;
  try {
    const touch = matchMedia("(pointer: coarse)").matches;
    made = new RoomScene(engine, undefined, touch, () => maxFps(frameRate, touch));
    made.beforeFrame = frame;
    made.onShown = fresh;
    // Outdoors is lit by the hour of the player's own clock (?hour= to see another; noon under automation).
    made.hourNow = hourClock(openedWith, navigator.webdriver);
    // And under the world's weather (?weather= to see one; clear under automation), with thunder unless automated.
    made.weatherFrom = shownWeather;
    made.musicFrom = heard;
    made.weatherSounds = navigator.webdriver ? undefined : weatherSounds(localStorage);
  } catch (error) {
    // Nothing left behind for the next try: it makes its own engine.
    dispose();
    throw error;
  }
  roomGestures(canvas, (x, y) => made.tapScreen(x, y), (factor) => made.zoomBy(factor),
    { by: (dx, dy) => made.turnBy(dx, dy), reset: () => made.resetTurn() });
  // The right button walks the cat straight (below): no menu over the room.
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  if (telemetry.enabled) {
    // The frame rate while a room shows, a median every few seconds.
    const fps = new FpsSampler((value) => telemetry.vital("FPS", value), () => room !== undefined);
    engine.onEndFrameObservable.add(() => fps.frame(performance.now()));
  }
  engine.onEndFrameObservable.add(() => {
    if (debug.shown) {
      debug.stats.frame(performance.now());
    }
  });
  const floorTapped = (x: number, z: number, straight: boolean, doors = true): void => {
    // On the chairlift the cat stays in its chair.
    if (!room || scene?.riding) {
      return;
    }
    // The mark goes where the cat will stop: on the tap when there is a way to it (round a rock, if need be), else short
    // of the water or the wall on the straight way there. The right button asks for the straight way alone.
    // Walking onto a door goes through it; onto a hatch, only walks (a click on the hatch itself goes down).
    // While the player paints their house a tap by its door only walks the cat there.
    const cat = me ? scene?.positionOf(me.id) : undefined;
    const door = doors && !houseKeeper.editing ? doorWalks.doorTaken(worldDoors(room.snapshot, me?.id), cat ?? { x, z }, { x, z }) : undefined;
    if (door) {
      markWalk(x, z);
      void goThrough(door);
      return;
    }
    const way = cat && !straight ? wayTo(room.snapshot, cat, { x, z }) : [{ x, z }];
    const stop = cat && way.length === 1 ? walkStop(room.snapshot, cat, { x, z }) : { x, z };
    markWalk(stop.x, stop.z);
    void moveCat(x, z, cat ? way : undefined, straight);
  };
  made.onFloorClicked(floorTapped);
  walkHook = (x, z) => floorTapped(x, z, true, false);
  made.onPondClicked((stand) => void fish(stand));
  made.onDoorClicked((door) => {
    markWalk(door.x, door.z);
    void goThrough(door);
  });
  made.onEditTapped((x, z) => editTap(x, z));
  // A cat: its player card; the player's own, their own card (what they wear, to change it).
  made.onCatClicked((playerId) => {
    if (!room) {
      return;
    }
    if (playerId === me?.id) {
      void openOwnCard();
    } else {
      void openCard(playerId);
    }
  });
  // A plot of Cat Homes Lane: into the house, or its owner's card.
  made.onPlotClicked((plot, on) => houseKeeper.tapped(plot, on));
  // The shop's catalogue stand: the cat walks up to it, and the catalogue opens.
  made.onStandClicked((stand) => void readCatalogue(stand));
  // One of the player's own frogs: its sheet.
  made.onPetClicked((petId) => {
    if (room) petKeeper.openPet(petId).catch((error: unknown) => overlay.problem(messageOf(error)));
  });
  scene = made;
  return made;
}

let room: Room | undefined;
// Where the tab was before the room showing went (one that loads, or was lost), for going back there: at first, where the page
// this one took the place of was, when it was loaded anew.
let lastPlace: Place | undefined = takeNote(() => window.sessionStorage, wasReloaded());
// Since when (performance.now) the tab is on its way back to where it was, while it is.
let goingBackSince: number | undefined;
// Set once the player leaves the world for the list of them, which loads the page anew.
let leavingWorld = false;
// Decorating the player's own home: what is picked or selected, and the furniture they have (the shop, as last read).
let decorating: Decorating | undefined;
let decoratingShop: Shop | undefined;
// Who is playing, once known: the world picker needs it again when a world is lost. Their coins (me.coins) are the
// ones shown in the room bar, kept up to date by every catch.
let me: Player | undefined;
// Whether the own card's inline Rename box is open now, in place of the small Rename button.
let renamingOwnCard = false;
// Where the player's fishing line is.
const fishing = new FishingState((state) => overlay.setFishing(state));
// The player's house on Cat Homes Lane: its paintbrush and panel, and taps on the lane's plots.
const houseKeeper = new HouseKeeper({
  get connection() { return connection; },
  get overlay() { return overlay; },
  room: () => room,
  scene: () => scene,
  playerId: () => me?.id,
  coins: (coins) => {
    if (!me) return;
    me = { ...me, coins };
    overlay.setCoins(coins);
  },
  enter: (door) => void goThrough(door),
  card: (playerId) => {
    if (playerId === me?.id) void openOwnCard();
    else void openCard(playerId);
  },
  message: messageOf,
});
// The walk to a door (which goes through it once the cat gets there) or to the catalogue stand (which opens it).
const doorWalks = new DoorWalks((door) => scene?.openFor(door));
const walkKeys = new WalkKeys(
  () => !!room && !decorating && !overlay.openDialogFor && !picking && loads === 0 && !scene?.riding,
  walkByKey,
);
// The dark cover over the room while the cat goes through a door; none with reduced motion.
const curtain = new Curtain(document.getElementById("curtain") ?? document.createElement("div"),
  () => matchMedia("(prefers-reduced-motion: reduce)").matches);
// Room events that arrive while the next room loads, for it once its snapshot shows.
const loading = new PendingEvents<(room: Room) => void>();
// Aiming a throw (the throw key or button), and the player's own pace of throws: the server refuses them faster.
const throwPace = new ThrowPace();
const aiming = new ThrowAim((on) => {
  overlay.setAiming(on);
  scene?.aimThrows(on ? throwHere : undefined, ownSpot());
});

/** Where the room has the player's cat: the server measures a throw's reach from there (the end of a walk under way). */
function ownSpot(): { x: number; z: number } | undefined {
  const cat = me && room?.cats.get(me.id);
  return cat && { x: cat.x, z: cat.z };
}
// The pitch's ball as last told, to know a goal when the score changes.
let lastBall: BallView | undefined;
// Whom the player has muted: their chat lines and bubbles never show here, and their music isn't played.
const mutes = new Mutes();
const heard = (music: ClubMusicView) => heardMusic(music, (playerId) => mutes.has(playerId));
// The Night Club's music, heard while the cat is in a room with a DJ booth.
const clubSound = pageClubSound(() => (room?.snapshot.music ? heard(room.snapshot.music) : undefined));

// The straight walk a tap of the right button makes, without the tap and without going through a door the spot is on:
// for the end-to-end tests, whose tap may land on a tree or a control drawn over the floor there.
let walkHook: ((x: number, z: number) => void) | undefined;

// The end-to-end tests (e2e/) read the room here, since the cats and chat are drawn on a canvas, and walk the cat (walk).
declare global {
  interface Window {
    pspsps?: {
      room(): Room | undefined;
      coins(): number;
      fishing(): Fishing;
      /** The animation a cat in the room is playing ("idle", "walk", ...), once the cat is drawn. */
      animation(playerId: string): CatAnimation | undefined;
      /** Where a spot on the floor is drawn on the canvas, in CSS pixels, to click it; undefined with no room showing. */
      screenPoint(x: number, z: number): { x: number; y: number } | undefined;
      /** Walks the cat straight towards a spot of the floor, as a tap of the right button there would (not a read). */
      walk(x: number, z: number): void;
      /** Where a cat in the room is drawn on the floor now, as it walks (not where it is walking to). */
      catDrawnAt(playerId: string): { x: number; z: number } | undefined;
      /** Whether the player's cat is drawn riding the chairlift. */
      riding(): boolean;
      /** How far the camera shows turned round and tipped from the usual view (the middle mouse button). */
      view(): { yaw: number; tilt: number } | undefined;
      /** Where the pitch's ball (or puck) is drawn in the world now; undefined where there is none. */
      ballDrawnAt(): { x: number; z: number } | undefined;
      /** Where a cat in the room is on the page, to click it. */
      catOnScreen(playerId: string): { x: number; y: number } | undefined;
      /** What a cat in the room is drawn wearing (its fur, hat and collar), once the cat is drawn. */
      wearing(playerId: string): Wearing | undefined;
      /** The home the room is, as it is now (its furniture and who may visit); undefined in a world's room. */
      home(): HomeView | undefined;
      /** The props the room is drawn with now: a home's furniture, once drawn. */
      drawnProps(): readonly PropView[];
      /** The pet frogs drawn here (walked beside their cats, or at home), each where it is on the page, to tap it. */
      frogs(): { petId: string; walked: boolean; x: number; y: number }[];
      /** What the owner is doing while decorating their home; undefined when not decorating. */
      decorating(): Decorating | undefined;
      /** How many throws show in the room, from the throw until its splash dries up. */
      throws(): number;
      /** How the garden of a room drawn is shown: its look, and each of its props' stages; undefined with no garden drawn. */
      garden(roomId: string): { look: GardenView | undefined; stages: Record<string, number | undefined> } | undefined;
      /** Whether the player is aiming a throw. */
      aiming(): boolean;
      /** The weather drawn in the room showing: what falls and how many, whether it is winter, the snow on the ground, what is thrown, the hour the outdoors is lit for. */
      weather(): { kind: string; winter: boolean; falling: number; snowy: boolean; projectile: string; hour: number } | undefined;
      /** The list of homes to visit shows <page>, whoever's homes are open: for its pictures. */
      pretendHomes(page: HomesPage): void;
      /** The lane's plots as this tab knows them, and how many houses still wait to be drawn. */
      lane(): { plots: readonly PlotView[]; waiting: number };
      /** The IDs of the players this one has muted, as this tab knows them. */
      mutes(): string[];
      /** What of the club's music is heard here now (clubSound.ts). */
      music(): ClubSound["heard"];
      /** How many times a room was drawn so far. */
      roomsDrawn(): number;
      /** What the bubble over a cat in the room says now, if anything. */
      bubble(playerId: string): string | undefined;
      /** A picture of a cat dressed in <outfit>, as the player cards show it, once a room has loaded the model. */
      portrait(outfit: Outfit): Promise<string> | undefined;
      /** The IDs of what a cat can wear in each slot (wearables.ts), for the wardrobe's contact sheet. */
      wardrobe(): Promise<{ hats: readonly string[]; collars: readonly string[]; feet: readonly string[]; bodies: readonly string[]; faces: readonly string[]; hands: readonly string[] }>;
    };
  }
}
window.pspsps = {
  room: () => room,
  coins: () => me?.coins ?? 0,
  fishing: () => fishing.state,
  animation: (playerId) => scene?.animationOf(playerId),
  screenPoint: (x, z) => scene?.screenPoint(x, z),
  walk: (x, z) => walkHook?.(x, z),
  catDrawnAt: (playerId) => scene?.positionOf(playerId),
  riding: () => scene?.riding ?? false,
  view: () => scene?.turned,
  ballDrawnAt: () => scene?.ballDrawnAt(),
  catOnScreen: (playerId) => scene?.screenPositionOf(playerId),
  wearing: (playerId) => scene?.wearingOf(playerId),
  home: () => room?.snapshot.home ?? undefined,
  drawnProps: () => scene?.drawnProps ?? [],
  roomsDrawn: () => roomsDrawn,
  frogs: () => scene?.frogsOnScreen() ?? [],
  decorating: () => decorating,
  throws: () => scene?.throwsShown() ?? 0,
  garden: (roomId) => scene?.gardenShown(roomId),
  aiming: () => aiming.on,
  weather: () => scene?.weatherShown,
  pretendHomes: (page) => {
    connection.homesToVisit = () => Promise.resolve(page);
  },
  lane: () => ({ plots: room?.snapshot.lane ?? [], waiting: scene?.housesWaiting ?? 0 }),
  mutes: () => mutes.list.map((muted) => muted.playerId),
  music: () => clubSound.heard,
  bubble: (playerId) => scene?.bubbleOf(playerId),
  portrait: (outfit) => scene?.portraits.picture(outfit),
  // A dynamic import, not a top-level one: wearables.ts pulls in Babylon's mesh builders, which the sign-in screen must
  // not load before there is a room to draw.
  wardrobe: async () => {
    const { hatIds, collarIds, feetIds, bodyIds, faceIds, handIds } = await import("./wearables");
    return { hats: hatIds, collars: collarIds, feet: feetIds, bodies: bodyIds, faces: faceIds, hands: handIds };
  },
};

const connection = new GameConnection({
  catJoined: (cat) => onRoom((here) => {
    here.join(cat);
    scene?.place(cat);
  }),
  catLeft: (playerId) => onRoom((here) => {
    here.leave(playerId);
    scene?.remove(playerId);
  }),
  ballMoved: (ball) => onRoom((here) => {
    // A goal is told to everyone on the pitch, with the score; the ball is back in the middle.
    const line = goalLine(lastBall ?? here.snapshot.ball ?? undefined, ball);
    lastBall = ball;
    if (line) {
      overlay.toast(line);
    }
    scene?.moveBall(ball);
  }),
  catMoved: (playerId, x, z) => onRoom((here) => {
    if (here.move(playerId, x, z)) {
      scene?.walk(playerId, x, z);
    }
    if (playerId === me?.id) {
      showFishButton();
      houseKeeper.look();
      scene?.moveReach({ x, z });
    }
  }),
  chatSaid: (line) => onRoom((here) => {
    if (here.say(line)) {
      scene?.speak(line.playerId, line.text);
    }
  }),
  catEmoted: (emote) => onRoom((here) => {
    here.emote(emote);
    scene?.emote(emote.playerId, emote.emote);
  }),
  // A throw is a moment, not a change to the room: drawn in the room showing, never held for the next one.
  catThrew: (thrown) => {
    if (room) scene?.thrown(thrown);
  },
  // Houses on Cat Homes Lane came, went, were painted, or their lights changed: those are drawn so, and nothing else.
  laneChanged: (plots) => onRoom((here) => {
    if (houseKeeper.changed(here, plots)) showExits(here);
  }),
  // The room's community garden changed: kept with the room, and drawn so (once a throw on its way to the tank lands).
  gardenChanged: (garden) => onRoom((here) => {
    here.tendGarden(garden);
    scene?.garden(garden);
  }),
  // A cat at the DJ booth put on a track: the floor lights up in it, and an open booth shows it, in place. The room is
  // told who (TrackAnnouncements: never a muted cat, another cat at most once a minute), not over an open dialog's words.
  clubMusicChanged: (music) => onRoom((here) => {
    here.changeMusic(music);
    if (here.snapshot.music) scene?.playMusic(here.snapshot.music);
    clubSound.tick();
    if (overlay.openDialogFor?.kind === "dj-booth") openDjBooth(here, scene);
  }),
  trackPlayed: (played) => onRoom((here) => {
    if (!here.playTrack(played)) return;
    scene?.playTrack(played.track);
    const told = trackAnnouncements.message(played, me?.id, (id) => here.heardName(id), Date.now());
    if (told) overlay.toast(told, false);
    if (overlay.openDialogFor?.kind === "dj-booth") openDjBooth(here, scene);
  }),
  // The weather over a world changed: drawn if it is this tab's world, kept with the room for when it is drawn again. A
  // turn of the season (snow on the ground, snowballs) draws the room again as it stands now.
  weatherChanged: (worldId, weather) => {
    // An older change arriving late is dropped.
    if (weatherBook.take(worldId, weather) !== weather) return;
    const here = room;
    if (!here || here.snapshot.worldId !== worldId) return;
    here.snapshot = { ...here.snapshot, weather };
    if (scene?.setWeather(weather)) redraw(here, scene);
  },
  catDressed: (outfit) => {
    onRoom((here) => {
      if (here.dress(outfit)) {
        scene?.dress(outfit);
      }
    });
    if (outfit.playerId === me?.id) overlay.setTourGuide(showsGiveTour(outfit, Boolean(room?.snapshot.home)));
    void dressed(outfit);
  },
  catRenamed: (rename) => {
    onRoom((here) => {
      if (here.rename(rename)) {
        scene?.rename(rename.playerId, rename.displayName);
      }
    });
    void refreshCard(rename.playerId);
  },
  // This room is a home whose owner (not necessarily our cat) was renamed: shown as their new name's home.
  homeRenamed: (ownerName) => onRoom((here) => {
    if (here.renameHome(ownerName) && here === room) {
      document.title = pageTitle(here.snapshot.roomName);
    }
  }),
  // We renamed our own cat, from this tab or another: the own card and catalogue, if open, show it; CatRenamed (above)
  // brings the room's label (and any open card of ours) up to date on its own.
  renamed: (displayName) => {
    if (me) {
      me = { ...me, displayName };
    }
    renamingOwnCard = false;
    const open = overlay.openDialogFor;
    if (open?.kind === "own-card" || open?.kind === "catalogue" || open?.kind === "dressing") {
      void openShopSheet(open.kind, true);
    }
  },
  fishBit: () => fishing.bite(),
  fishGotAway: () => {
    if (fishing.gotAway()) {
      overlay.toast(gotAwayMessage);
    }
  },
  catFished: (caught) => onRoom(() => scene?.speak(caught.playerId, catchBubble(caught.fishName))),
  pawFourChanged: (table) => pawFour?.session.show(table),
  fireTableChanged: (table) => {
    if (fire?.table === table && fire.element.isConnected) void fire.session.news();
  },
  waterTableChanged: (table) => {
    if (water?.table === table && water.element.isConnected) void water.session.news();
  },
  snowTableChanged: (table) => {
    if (snow?.table === table && snow.element.isConnected) void snow.session.news();
  },
  slideChanged: (run) => {
    if (slide?.run === run && slide.element.isConnected) void slide.session.news();
  },
  dojoMatChanged: () => void dojo?.session.news(),
  replaced: () => {
    isReplaced = true;
    connectionNote.over();
    loading.cancel();
    room = undefined;
    overlay.showReplaced(() => window.location.reload());
  },
  reconnected: () => backAgain(),
  // However it came up (a start after the connection closed, too), nothing is down any more.
  connected: () => connectionNote.over(),
  // The room no longer has our cat; we are still in the world: go back to the room.
  roomLost: () => rejoin("roomLost"),
  // The world has no room for us any more: pick another.
  worldLost: (message) => {
    loading.cancel();
    room = undefined;
    const player = me;
    if (player) {
      // The world list, with why: a toast over the room would go with it.
      void reach(() => pickWorld(player, undefined, { text: message, error: true }));
    } else {
      overlay.toast(message);
    }
  },
  friendsChanged: (playerId) => void friendsChanged(playerId),
  homeChanged: (home) => onRoom((here) => applyHome(home, here)),
  // The home's owner stopped letting us in: back to Town Square, in the world we came from.
  sentOut: (ownerId, message) => {
    // Banned: the server takes the cat out of its room too; nothing to walk back to.
    if (isBanned) {
      return;
    }
    overlay.toast(message);
    // Gone after whatever is loading now (the home itself, just come into): the tap that loads it would drop this.
    sentOutOfHome = { ownerId, message };
    leaveHomeIfSentOut();
  },
  mutesChanged: (list) => applyMutes(list),
  // An admin banned the player: this tab has stopped; it says why and until when, and nothing more.
  banned: (ban) => {
    isBanned = true;
    loading.cancel();
    room = undefined;
    connectionNote.over();
    overlay.showBanned(ban);
  },
  muted: (mute) => {
    setChatMute(mute);
    if (mute) {
      overlay.toast(mutedToast(mute));
    }
  },
  warned: () => void showWarning(),
  // The connection dropped, or couldn't come back: a ban (refused at the door) shows why; anything else, as before.
  reconnecting: () => {
    connectionNote.dropped();
    debug.stats.note("connection dropped, reconnecting", performance.now());
    void showBanIfBanned();
  },
  refused: () => void showBanIfBanned(),
  closed: () => {
    connectionNote.dropped();
    debug.stats.note("connection closed", performance.now());
    void showBanIfBanned();
    void openAgain();
  },
});

// The player's pet frogs: the Pet Shop's stand and machine, and each frog's sheet. What they cost is shown at once.
const petKeeper = new PetKeeper(connection, overlay, () => scene, (coins) => {
  if (me) {
    me = { ...me, coins };
    overlay.setCoins(coins);
  }
});
// A frog moved between the home and the backyard: the player's own home, if it is showing, draws its frogs again.
petKeeper.onHomeChanged = () => {
  const shown = room;
  const home = shown?.snapshot.home ?? undefined;
  if (!home || !isOwnHome(home, me?.id)) return;
  connection.homePets(home.ownerId)
    .then((pets) => {
      if (room === shown) scene?.setHomePets(home.ownerId, pets);
    })
    .catch((error: unknown) => appLog.warn("The frogs at home couldn't be loaded", error));
};

// F3 (or ?debug) shows the room, frame rate and connection health in a corner, and hit boxes over the room and the games.
const debugWritten = debugBox();
const debug = new DebugOverlay(
  () => {
    if (!room) {
      return undefined;
    }
    const cat = me && room.cats.get(me.id);
    return {
      roomName: room.snapshot.roomName, roomId: room.snapshot.roomId, spot: cat, cats: room.cats.size, connection: connection.state,
    };
  },
  () => connection.ping(),
  localStorage,
  window.location.search,
  debugWritten,
  window,
  {
    changed: setHitboxes,
    // A sheet open over the room (a game fills the screen with one) is above the page: the box goes into it, and back.
    tick: () => {
      const over = document.querySelector("dialog[open]") ?? document.body;
      if (debugWritten.parentElement !== over) over.append(debugWritten);
    },
  },
);

/** The connection is back after a drop. The server dropped us from the room with the old one: walk back in. */
function backAgain(): void {
  connectionNote.over();
  debug.stats.note("connection back", performance.now());
  // Muted or unmuted elsewhere while the connection was down, maybe.
  void loadMutes();
  // And by an admin: a mute or lift, or a warning, sent while the connection was down never came.
  void refreshStanding();
  void rejoinOnceSeen();
  void offerUpdate();
}

/**
 * A page left open over an update runs the old code: once back, it loads anew by itself where nobody sees it and nothing is
 * lost by it, and says that a new version is ready otherwise, never over a game or a sheet.
 */
async function offerUpdate(): Promise<void> {
  const back = returns;
  if (!(await isUpdated())) return;
  if (document.hidden && !overlay.openDialogFor && !overlay.isWriting) {
    window.location.reload();
    return;
  }
  while (overlay.openDialogFor) await new Promise((later) => setTimeout(later, 5000));
  // Down again meanwhile, or stopped: the note is for that, and the next time back asks anew.
  if (back === returns && connection.up && !isBanned && !isReplaced) overlay.offerUpdate(() => window.location.reload());
}

// Counts the times the connection came back: only the last one walks back in.
let returns = 0;

/** Walks back in once the player looks: a tab nobody sees (a phone in a pocket) leaves the game to where they play now. */
async function rejoinOnceSeen(): Promise<void> {
  const mine = ++returns;
  await whenSeen();
  // Down again meanwhile: the next time it comes back does this anew.
  if (mine === returns && connection.up && !isBanned && !isReplaced) rejoin("reconnected");
}

/** Opens a connection the server closed again, after a while and for as long as it takes, unless this tab has stopped. */
async function openAgain(): Promise<void> {
  const stopped = () => isBanned || isReplaced;
  await new Promise((later) => setTimeout(later, spread(closedFor)));
  await keepTrying(() => connection.start(), (_, again) => {
    tryNow = again;
    void showBanIfBanned();
  }, stopped);
  if (!stopped()) backAgain();
}

// Set once the player is banned in this tab: it has stopped, and does nothing more.
let isBanned = false;
// Set once the player went on in another tab: this one has stopped too.
let isReplaced = false;

/** The player's mute and warnings as the server has them now (after a dropped connection, which missed any news). */
async function refreshStanding(): Promise<void> {
  try {
    const player = await fetchMe();
    if (player?.ban) {
      await showBanIfBanned();
      return;
    }
    setChatMute(player?.mute ?? null);
  } catch {
    // Not answered: what the page knew stays.
  }
  await showWarning();
}

/** Asks the server whether the player is banned (a dropped connection may be why), and if so stops and shows why. */
async function showBanIfBanned(): Promise<void> {
  try {
    const player = await fetchMe();
    // Signed in no longer (the cat was deleted): the page starts afresh.
    if (!player && me) {
      connection.stop();
      window.location.reload();
      return;
    }
    if (player?.ban && !isBanned) {
      isBanned = true;
      loading.cancel();
      room = undefined;
      connection.stop();
      connectionNote.over();
      overlay.showBanned(player.ban);
    }
  } catch {
    // Not answered: the connection's own retries go on.
  }
}

// The mute the player is under (why, until when), if any: the chat box is off until it ends, by itself or lifted.
let chatMute: Sanction | null = null;
let unmuteTimer: number | undefined;

function setChatMute(mute: Sanction | null): void {
  window.clearTimeout(unmuteTimer);
  unmuteTimer = undefined;
  chatMute = inForce(mute) ? mute : null;
  // Kept on the player too: a world picked again (after worldLost) starts from it, not from the page load's.
  if (me) {
    me = { ...me, mute: chatMute };
  }
  overlay.setChatMute(chatMute);
  if (chatMute?.until) {
    // A timeout of more than about 24.8 days fires at once: a long mute is checked again in a day.
    const left = Math.min(new Date(chatMute.until).getTime() - Date.now(), 24 * 60 * 60 * 1000);
    unmuteTimer = window.setTimeout(() => setChatMute(chatMute), left);
  }
}

// Warnings from the admins, each shown until the player closes it; only then is the server told it was seen.
const notices = new Notices();

/** The warnings admins left the player that they haven't seen, shown over whatever shows until closed. */
async function showWarning(): Promise<void> {
  try {
    for (const warning of await connection.getWarnings()) {
      notices.show(warning);
    }
    showNotice();
  } catch {
    // Not read: they are still there, for the next time.
  }
}

/** Shows the warning waiting, unless it shows already: again after a change of view (a room loading) closed it. */
function showNotice(): void {
  const warning = notices.current;
  if (warning !== undefined && overlay.openDialogFor?.kind !== "notice") {
    overlay.showNotice("A word from the admins", warning.text, () => {
      const seen = notices.closed();
      if (seen) {
        // Not told (the connection dropped): it shows again next time, which is better than never.
        connection.sawWarning(seen.id).catch(() => {});
      }
      showNotice();
    });
  }
}

/**
 * The box of debug mode, out of the way of the page's own controls and of screen readers: the words the overlay writes, and
 * under them what the outlines' colours mean.
 */
function debugBox(): HTMLElement & { words: HTMLElement } {
  const words = document.createElement("pre");
  const box = document.createElement("div");
  box.id = "debug-overlay";
  box.setAttribute("aria-hidden", "true");
  box.append(words, debugLegend());
  document.body.append(box);
  return Object.assign(box, { words });
}

/** The tap aimed at the spot (<x>, <z>): the cat throws there; a tap a moment after its last throw keeps it aiming. */
function throwHere(x: number, z: number): void {
  if (room && aimedTap(aiming, throwPace, performance.now())) {
    connection.throwAt(x, z).catch((error: unknown) => overlay.problem(messageOf(error)));
  }
}

/** Applies a room event to the room showing, or holds it for the one loading. */
function onRoom(apply: (room: Room) => void): void {
  if (!loading.hold(apply) && room) {
    apply(room);
  }
}

/** Shows the Fish button only while the player's cat stands within reach of a pond. */
function showFishButton(): void {
  const cat = me && room?.cats.get(me.id);
  const chunks = room?.snapshot.chunks;
  const ponds = chunks?.length ? chunks.map(place).flatMap((chunk) => (chunk.pond ? [chunk.pond] : [])) : [];
  if (!chunks?.length && room?.snapshot.pond) {
    ponds.push(room.snapshot.pond);
  }
  overlay.setPondNear(cat ? inReachOfPond(ponds, cat) : false);
}

/** Walks the player's cat to the pond's edge (or to <stand>, the foot of a jetty) and casts: once, however many clicks. */
async function fish(stand?: { x: number; z: number }): Promise<void> {
  if (scene?.riding) return;
  const cat = me && room?.cats.get(me.id);
  const chunks = room?.snapshot.chunks;
  const pond = chunks && cat ? nearestPond(chunks.map(place), cat) : room?.snapshot.pond;
  if (!pond || !cat) {
    return;
  }
  const cast = fishing.startCast();
  if (cast === undefined) {
    return;
  }
  doorWalks.callOff();
  try {
    const spot = stand ?? pondEdge(pond, cat);
    const onTheWay = await sendCat(spot.x, spot.z);
    // Not if a floor click meanwhile walked the cat off (and dropped this cast).
    if (!fishing.isCasting(cast)) {
      return;
    }
    if (!onTheWay) {
      // The cat didn't get round to the pond: no cast from where it stopped.
      fishing.castFailed(cast);
      return;
    }
    // Cast once it is seen to stand there, or as far as it gets: the server says whether that is near enough.
    if (me) await scene?.reached(me.id, spot.x, spot.z);
    if (!fishing.isCasting(cast)) {
      return;
    }
    await connection.cast();
    // Waiting only if still casting: a floor click meanwhile walked off, and the server dropped the line.
    fishing.castDone(cast);
  } catch (error) {
    fishing.castFailed(cast);
    overlay.problem(messageOf(error));
  }
}

/** A game closed part-way was paid for what it had scored: said in the room, its own result being gone. */
function leftWith(coins: number): void {
  overlay.toast(`You left with ${coins} ${coins === 1 ? "coin" : "coins"} earned.`);
}

function markWalk(x: number, z: number): void {
  const goal = new WalkGoal(x, z);
  overlay.markWalk(() => scene?.screenPoint(x, z), () => goal.wanted(me && scene?.positionOf(me.id), walker.count, performance.now()));
}

// The player's walk going, leg by leg, when something stands in the straight way.
const walker = new Walker();

/**
 * Sends the player's cat to a spot, round whatever stands in the way: one straight walk after another (the server walks
 * a cat straight, and stops it at the first thing it meets). True once the cat is on the last of them; false when
 * another walk took over meanwhile.
 */
async function sendCat(x: number, z: number, way?: { x: number; z: number }[], straight = false): Promise<boolean> {
  const view = scene;
  const cat = me && room?.cats.get(me.id);
  if (!room || !me || !view || !cat) {
    walker.callOff();
    await connection.move(x, z);
    return true;
  }
  const id = me.id;
  const drawn = view.positionOf(id) ?? cat;
  // Straight there, when that was asked for (the right button); else the way a tap found already (for its mark), or
  // found now, after a stop where the cat is drawn if it is still walking and the server would walk it wrong from
  // where it was sent.
  const legs = straight ? [{ x, z }] : legsFrom(room.snapshot, drawn, cat, { x, z }, way);
  return walker.walk(legs, { move: (legX, legZ) => connection.move(legX, legZ), reached: (legX, legZ) => view.reached(id, legX, legZ) });
}

/** One step by the keyboard: straight, never round a thing (a key held against a wall slides along it, or stays). */
async function stepCat(x: number, z: number): Promise<void> {
  doorWalks.callOff();
  walker.callOff();
  if (fishing.state !== "idle") {
    fishing.drop();
  }
  try {
    await connection.move(x, z);
  } catch (error) {
    walkKeys.stop();
    overlay.problem(messageOf(error));
  }
}

async function moveCat(x: number, z: number, way?: { x: number; z: number }[], straight = false): Promise<void> {
  doorWalks.callOff();
  // Walking off reels the line in (the server drops it), with nothing on it.
  if (fishing.state !== "idle") {
    fishing.drop();
  }
  try {
    await sendCat(x, z, way, straight);
  } catch (error) {
    walkKeys.stop();
    overlay.problem(messageOf(error));
  }
}

async function walkByKey(dx: number, dz: number): Promise<void> {
  const here = room;
  const cat = me && here?.cats.get(me.id);
  if (!here || !cat) {
    return;
  }
  const position = scene?.positionOf(cat.playerId) ?? cat;
  // The keys go the way they look: on a turned view, round with it.
  const [across, along] = scene?.stepDirection(dx, dz) ?? [dx, dz];
  const target = here.snapshot.chunks?.length
    ? stepInWorld(here.snapshot.chunks, position, across, along)
    : stepInRoom(position, across, along, here.snapshot);
  if (target.x === cat.x && target.z === cat.z) {
    return;
  }
  const door = doorWalks.doorTaken(worldDoors(here.snapshot, me?.id), position, target);
  if (door) {
    await goThrough(door);
  } else {
    await stepCat(target.x, target.z);
  }
}

/**
 * Walks the player's cat onto a door and, once it is drawn standing there, through it: the server checks the cat is on
 * it. Called off by any other walk meanwhile.
 */
async function goThrough(door: DoorView): Promise<void> {
  const view = scene;
  if (!room || !me || !view || view.riding) {
    return;
  }
  walkKeys.stop();
  const walk = doorWalks.start(door);
  // Walking off reels the line in, as any walk does.
  fishing.drop();
  try {
    // On the door, or beside a hatch the cat can't walk into, within reach of it.
    const from = view.positionOf(me.id) ?? room.cats.get(me.id) ?? door;
    const stand = doorStand(room.snapshot, door, from);
    const there = await sendCat(stand.x, stand.z) && await view.reached(me.id, stand.x, stand.z);
    if (there && doorWalks.arrived(walk)) {
      doorWalks.stoodOn(door);
      const here = room;
      pick(() => throughDoor(door, here, view).finally(() => doorWalks.through()));
    }
  } catch (error) {
    overlay.problem(messageOf(error));
  } finally {
    doorWalks.stopped(walk);
  }
}

/**
 * Through <door> from <here>, under the curtain: it comes down as the server moves the cat, the next room is drawn once
 * it covers the old one, and it lifts on the first frame of whichever room then shows. A door that refuses the cat (or
 * a full room past it, which sends it back in) keeps it in this room, which the curtain lifts off again. The next pick
 * waits only for the room, not for the curtain to lift.
 */
async function throughDoor(door: DoorView, here: Room | undefined, view: RoomScene): Promise<void> {
  // With reduced motion the lift is gone through like any door, and the cat is there at once.
  if (isChairlift(door) && !matchMedia("(prefers-reduced-motion: reduce)").matches) return rideLift(door, here, view);
  const { token, down } = curtain.close();
  try {
    const owner = houseOwnerOf(door);
    await load(() => (owner === undefined ? connection.goThroughDoor(door.id) : connection.visitHome(owner)), here, down);
  } finally {
    void view.drawn().then(() => curtain.lift(token));
  }
}

/**
 * Up or down the chairlift from <here>: the server moves the cat, the world is drawn round where it now is, and the ride
 * from the chair it left is drawn over that. No curtain: the ride is the way there. A lift that refuses the cat draws none.
 */
async function rideLift(door: DoorView, here: Room | undefined, view: RoomScene): Promise<void> {
  const from = here?.snapshot.roomId;
  await load(() => connection.goThroughDoor(door.id), here);
  const arrived = room;
  if (!arrived || !from || !me || arrived.snapshot.roomId !== door.toRoomId) return;
  const chair = arrivalChair(worldDoors(arrived.snapshot, me.id), from);
  if (chair) view.ride(me.id, door, chair);
}

/** Reels the line in, once however many clicks and keys: the catch (or why not) as a toast, and the coins it paid. */
async function reel(): Promise<void> {
  if (!fishing.startReel()) {
    return;
  }
  try {
    const result = await connection.reel();
    overlay.toast(reelMessage(result));
    if (me) {
      // Kept on the player: a world picked again (after worldLost) shows these coins, not the page load's.
      me = paid(me, result);
      overlay.setCoins(me.coins);
    }
  } catch (error) {
    overlay.problem(messageOf(error));
  } finally {
    fishing.reeled();
  }
}

// What the player has been told of tracks put on, for telling another cat's at most once a minute.
const trackAnnouncements = new TrackAnnouncements();

/** The cat has walked up to <prop>: picks the mushroom patch, opens the DJ booth, or tends the garden. */
async function arrivedAt(prop: PropView, view: RoomScene, here: Room): Promise<void> {
  const soon = notOpenYet(prop.kind);
  if (soon) {
    overlay.toast(soon);
    return;
  }
  if (prop.kind === "field-mushrooms") return pickMushrooms(view);
  if (prop.kind === "petshop-adopt-stand") return petKeeper.openAdoption();
  if (prop.kind === "petshop-food-machine") return petKeeper.openFood();
  const station = careStationOf(prop.kind);
  if (station) return petKeeper.useStation(station);
  if (prop.kind === "club-dj-stage") return openDjBooth(here, view);
  if (prop.kind === "village2-tour-booth") return startTourBooth();
  overlay.toast(view.tend(prop));
}

/**
 * The tour booth's sheet: the tour guide quiz, one question at a time, marked by the server, or (for a cat too young, or a
 * guide) what the booth says. A step that arrives after the sheet was closed (the marking) doesn't open it again.
 */
async function startTourBooth(): Promise<void> {
  let opened = false;
  await openTourBooth({
    open: () => connection.openTourBooth(),
    answer: (answers) => connection.answerTourQuiz(answers),
    show: (step, choose) => {
      if (opened && overlay.openDialogFor?.kind !== "tour-booth") return;
      opened = true;
      const sheet = tourSheet(step);
      overlay.showTourBooth(sheet, choose, () => {
        if (sheet.action?.kind === "again") {
          startTourBooth().catch((error: unknown) => overlay.problem(messageOf(error)));
        } else {
          wearTourHat();
        }
      });
    },
    said: (error) => overlay.problem(messageOf(error)),
  });
}

/** Puts on the tour guide hat, from the booth's sheet: the room sees it (CatDressed), and Give a tour shows under Emotes. */
function wearTourHat(): void {
  connection.shop("wear", tourGuideHat)
    .then(() => {
      overlay.closeDialog();
      overlay.toast("You put on your Tour guide hat.");
    })
    .catch((error: unknown) => overlay.problem(messageOf(error)));
}

// A tour being given, so a second tap doesn't say it twice.
let touring = false;

/** Gives a tour of the room the cat is in: its line, said in the room's chat. */
function giveTour(): void {
  if (touring) return;
  touring = true;
  connection.giveTour()
    .catch((error: unknown) => overlay.problem(messageOf(error)))
    .finally(() => {
      touring = false;
    });
}

/**
 * Picks the mushroom patch the cat stands beside: the server says which patch, what it paid (nothing for one picked lately,
 * in any world) and when it grows back.
 */
async function pickMushrooms(view: RoomScene): Promise<void> {
  const pick = await connection.pickMushrooms();
  view.picked(pick);
  overlay.toast(forageMessage(pick));
  if (me) {
    me = { ...me, coins: coinsAfterPick(me.coins, pick) };
    overlay.setCoins(me.coins);
  }
}

/**
 * The DJ booth's sheet: the mixer, for a song of the player's own; or a track picked goes on for the whole room
 * (TrackPlayed tells everyone, this tab too).
 */
function openDjBooth(here: Room, view: RoomScene | undefined): void {
  // While loops are mixed, none of the tracks is the one playing.
  const playing = mixedCount(here.snapshot.music) > 0 ? "mix" : here.snapshot.track;
  overlay.showDjBooth(trackChoices(playing), (track) => {
    overlay.closeDialog();
    connection.playTrack(track).catch((error: unknown) => overlay.problem(messageOf(error)));
  }, () => {
    if (view) void openDjMixer(view);
  }, clubSound);
}

// The DJ mixer open, if one is: told the rows playing again when the connection comes back (the server stopped its song
// as the old connection closed), and the room drawn again lit to them.
let djMixer: MixSession | undefined;
/** The surfing run on screen, if any: what it kept through a dropped connection goes again once the connection is back. */
let surfer: { resend(): void } | undefined;
/** The jetpack flight on screen, if any: the same. */
let flyer: { resend(): void } | undefined;

// A refused call's error, with the server's own words as its message.
async function asked<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    throw new Error(messageOf(error), { cause: error });
  }
}

const soloGames = new SoloGames(connection, isAway, () => connectionNote.asked());

/** The server's side of a sitting at a game of the player's own; what it pays is shown in the room bar. */
function soloBank(kind: SoloKind) {
  const { away, start, finish } = soloGames.sitting(kind);
  return {
    away, start, left: leftWith,
    finish: async (score?: number, left?: number): Promise<SoloPaid> => {
      const paid = await finish(score, left);
      if (me) {
        me = { ...me, coins: paid.totalCoins };
        overlay.setCoins(me.coins);
      }
      return paid;
    },
  };
}

/**
 * The DJ mixer, docked under the room: its pads change what everyone in the room hears, from the next bar, and it stays
 * when the cat leaves the booth. The server times the loops of a song recorded and pays for them; the room sees the cat
 * dance at the booth.
 */
async function openDjMixer(view: RoomScene): Promise<void> {
  const { djMixPanel } = await import("./djMixDialog");
  const bank = soloBank("mix");
  const panel = djMixPanel({
    start: () => asked(bank.start()),
    loops: (count) => connection.mixLoops(count),
    finish: () => asked(bank.finish()),
    left: leftWith,
  }, {
    level: (level) => view.mixLevel(level),
    inset: (share) => view.insetBottom(share),
    dance: () => {
      connection.emote("dance").catch(() => undefined);
    },
  }, roomDecks(() => room?.snapshot.music ?? undefined, () => me?.id, (row, loop) => asked(connection.clubLoop(row, loop)), () => performance.now()), musicButton(clubSound));
  djMixer = panel.session;
  overlay.showDjMixer(panel);
}

// The Dojo panel open, if one is: news of the mat goes to it.
let dojo: DojoPanel | undefined;

/** Opens the Dojo's card duels over the screen, with each cat dressed as it is in the room. */
function openDojo(view: RoomScene): void {
  if (!me) return;
  const outfitOf = (id: string): Outfit => {
    return outfitOfDrawn(view.wearingOf(id), "Black");
  };
  void import("./dojoDialog").then(({ dojoPanel }) => {
    if (!me) return;
    const id = me.id;
    // Beating the Sensei makes the player a ninja: the doors only ninjas pass open at once.
    const noted = async (asked: Promise<DojoScreen>): Promise<DojoScreen> => {
      const screen = await asked;
      if (screen.isNinja && me && !me.isNinja) {
        me = { ...me, isNinja: true };
        view.setNinja(true);
      }
      return screen;
    };
    dojo = dojoPanel({
      open: () => noted(connection.openDojo()),
      sit: (kind) => noted(connection.sitAtDuel(kind)),
      look: () => noted(connection.lookAtDuel()),
      play: (card) => noted(connection.playDuelCard(card)),
      leave: () => connection.leaveDuel(),
    }, async (canvas) => {
      const [{ dojoView }, { catModelFor }] = await Promise.all([import("./dojoScene"), import("./scene")]);
      return dojoView(canvas, id, outfitOf, catModelFor);
    });
    overlay.showDojo(dojo);
  }).catch((error: unknown) => overlay.problem(messageOf(error)));
}

// The Paw Four table open, if one is: news of the room's tables goes to it.
let pawFour: PawFourPanel | undefined;

/** Opens the room's game table <table> over the screen, with each seated cat dressed as it is in the room. */
function playPawFour(table: number, view: RoomScene): void {
  if (!me) return;
  const outfitOf = (id: string): Outfit => {
    return outfitOfDrawn(view.wearingOf(id), "Orange");
  };
  void import("./pawFourDialog").then(({ pawFourPanel }) => {
    if (!me) return;
    pawFour = pawFourPanel(me.id, table, {
      sit: () => connection.sitAtPawFour(table),
      invite: () => connection.invitePawFourTableCat(table),
      drop: (column) => connection.dropPawFour(table, column),
      leave: () => connection.leavePawFour(),
    }, (coins) => {
      if (me) {
        me = { ...me, coins: me.coins + coins };
        overlay.setCoins(me.coins);
      }
    }, async (canvas) => {
      const [{ pawFourView }, { catModelFor }] = await Promise.all([import("./pawFourScene"), import("./scene")]);
      return pawFourView(canvas, outfitOf, catModelFor);
    });
    overlay.showPawFour(pawFour);
  }).catch((error: unknown) => overlay.problem(messageOf(error)));
}

/**
 * Sits at an element dojo's table if <prop> is one (Fire Stones, Cascade Run, Summit Siege), or on a sled of the Alpine
 * Slide, or opens the fire or water dojo's Sensei's menu from his dais; whether it was.
 */
function playElementTable(prop: PropView, props: readonly PropView[], view: RoomScene): boolean {
  const slideRun = slideRunOf(prop.kind);
  if (slideRun !== undefined) {
    playSlide(slideRun, view);
    return true;
  }
  if (prop.kind === senseiDais) {
    openFireSensei(view);
    return true;
  }
  if (prop.kind === waterSenseiDais) {
    openWaterSensei(view);
    return true;
  }
  const fireTable = fireTableOf(prop, props);
  if (fireTable !== undefined) {
    playFire(fireTable, view);
    return true;
  }
  const waterTable = waterTableOf(prop, props);
  if (waterTable !== undefined) {
    playWater(waterTable, view);
    return true;
  }
  const tuskTable = tuskTableOf(prop, props);
  if (tuskTable !== undefined) {
    playSnow(tuskTable, view, true);
    return true;
  }
  const snowTable = snowTableOf(prop, props);
  if (snowTable === undefined) return false;
  playSnow(snowTable, view);
  return true;
}

// The table of Summit Siege open, if one is: news of that table goes to it.
let snow: SnowPanel | undefined;

/**
 * Opens the room's table of Summit Siege <table> (or, <tusk>, its place to fight Tusk), over the screen, with each cat at it
 * dressed as it is in the room, and the Sensei in his robes.
 */
function playSnow(table: number, view: RoomScene, tusk = false): void {
  if (!me) return;
  const outfitOf = (id: string): Outfit => {
    return id === snowSenseiId ? senseiOutfit : outfitOfDrawn(view.wearingOf(id), "Orange");
  };
  // Reaching the snow gem's level at the table opens the way into Tusk's cave at once.
  const noted = async (asked: Promise<SnowScreen>): Promise<SnowScreen> => {
    const screen = await asked;
    if (screen.hasSnowGem === true && me && !holdsSnowGem(me.gems)) {
      me = { ...me, gems: [me.gems, "snow"].filter(Boolean).join(",") };
      view.setSnowGem(true);
    }
    return screen;
  };
  void import("./snowDialog").then(({ snowPanel }) => {
    snow = snowPanel(table, {
      sit: (role) => noted(tusk ? connection.sitAtTusk(table, role) : connection.sitAtSnow(table, role)),
      start: () => noted(connection.startTusk()),
      look: () => noted(connection.lookAtSnow()),
      plan: (plan, ready, turn) => noted(connection.planOnSnow(plan, ready, turn)),
      leave: () => connection.leaveSnow(),
    }, async (canvas) => {
      const [{ summitView }, { catModelFor }] = await Promise.all([import("./snowScene"), import("./scene")]);
      return summitView(canvas, outfitOf, catModelFor);
    }, (coins) => {
      // A game pays at the table: the counter shows the coins the server has.
      if (me) {
        me = { ...me, coins };
        overlay.setCoins(coins);
      }
    });
    overlay.showSnow(snow);
  }).catch((error: unknown) => overlay.problem(messageOf(error)));
}

// The Alpine Slide open, if it is: news of its run goes to it.
let slide: SlidePanel | undefined;

/** Sits on a sled at the start of the Alpine Slide's run <run>, over the screen, each cat on it dressed as in the room. */
function playSlide(run: number, view: RoomScene): void {
  if (!me) return;
  const outfitOf = (id: string): Outfit => outfitOfDrawn(view.wearingOf(id), "Orange");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  void import("./slideDialog").then(({ slidePanel }) => {
    slide = slidePanel(run, {
      sit: () => connection.sitAtSlide(run),
      look: () => connection.lookAtSlide(),
      steer: (steer, tick) => connection.steerOnSlide(steer, tick),
      leave: () => connection.leaveSlide(),
    }, async (canvas) => {
      const [{ slideView, slideLookFor }, { catModelFor }] = await Promise.all([import("./slideScene"), import("./scene")]);
      // The course in the season's look: snowy in winter.
      return slideView(canvas, outfitOf, catModelFor, still, slideLookFor(isWinter(shownWeather(room?.snapshot.weather))));
    }, (total, coins) => {
      // A race pays on the slide: the counter shows the server's count, or adds the place's coins.
      if (me) {
        me = { ...me, coins: total ?? me.coins + coins };
        overlay.setCoins(me.coins);
      }
    });
    overlay.showSlide(slide);
  }).catch((error: unknown) => overlay.problem(messageOf(error)));
}

// The table of Cascade Run open, if one is: news of that table goes to it.
let water: WaterPanel | undefined;

/** Sits at the room's table of Cascade Run <table>, over the screen, with each cat at it dressed as it is in the room. */
function playWater(table: number, view: RoomScene): void {
  if (!me) return;
  const outfitOf = (id: string): Outfit => {
    return id === waterSenseiId ? senseiOutfit : outfitOfDrawn(view.wearingOf(id), "Orange");
  };
  // What the server says beside the race (a water gem won but not saved yet) is a toast, over the race as it ended.
  const told = <T extends { notice?: string | null }>(asked: Promise<T>) => sayingNotice(asked, (notice) => overlay.toast(notice));
  void import("./cascadeDialog").then(({ waterPanel }) => {
    water = waterPanel(table, {
      sit: () => told(table < 0 ? connection.challengeWaterSensei() : connection.sitAtWater(table)),
      look: () => told(connection.lookAtWater()),
      move: (row, column) => told(connection.moveOnWater(row, column)),
      throwCard: (card, row, column) => told(connection.throwWaterCard(card, row, column)),
      leave: () => connection.leaveWater(),
    }, async (canvas) => {
      const [{ riverView }, { catModelFor }] = await Promise.all([import("./cascadeScene"), import("./scene")]);
      return riverView(canvas, outfitOf, catModelFor);
    });
    overlay.showWater(water);
  }).catch((error: unknown) => overlay.problem(messageOf(error)));
}

// The table of Fire Stones open, if one is: news of that table goes to it.
let fire: FirePanel | undefined;

/** How long a table of Fire Stones is ringed after the Sensei points to the tables. */
const pointedFor = 4000;

/**
 * The fire dojo's Sensei's menu (he gives the cat its amulet the first time): how to play, the tables for games against
 * other cats (the nearest is ringed a moment), and his challenge.
 */
function openFireSensei(view: RoomScene): void {
  connection.openFireSensei().then((screen) => {
    overlay.showFireSensei(screen, {
      challenge: () => playFire(-1, view),
      playOthers: () => pointToTables(view, playOthersLine, fireTableOf),
    });
  }).catch((error: unknown) => overlay.problem(messageOf(error)));
}

/**
 * The water dojo's Sensei's menu (he gives the cat its amulet the first time it comes to either Sensei): how to race, the
 * tables for races against other cats (the nearest is ringed a moment), and his challenge.
 */
function openWaterSensei(view: RoomScene): void {
  connection.openWaterSensei().then((screen) => {
    overlay.showWaterSensei(screen, {
      challenge: () => playWater(-1, view),
      raceOthers: () => pointToTables(view, raceOthersLine, waterTableOf),
    });
  }).catch((error: unknown) => overlay.problem(messageOf(error)));
}

/** A Sensei points to his dojo's tables (those <tableOf> knows): his menu closes, <said> is said, the nearest is ringed a moment. */
function pointToTables(view: RoomScene, said: string, tableOf: (prop: PropView, props: readonly PropView[]) => number | undefined): void {
  overlay.closeDialog();
  overlay.toast(said);
  const props = room?.snapshot.props ?? [];
  const tables = props.filter((prop) => tableOf(prop, props) !== undefined);
  pointAt(view, nearestTable(tables, me ? view.positionOf(me.id) : undefined), (clear) => setTimeout(clear, pointedFor));
}

/**
 * Sits at the room's table of Fire Stones <table>, or with <table> -1 down to a game against the fire dojo's Sensei, over
 * the screen, with each cat at it dressed as it is in the room (the Sensei as he sits on his dais).
 */
function playFire(table: number, view: RoomScene): void {
  if (!me) return;
  const outfitOf = (id: string): Outfit => {
    return id === fireSenseiId ? senseiOutfit : outfitOfDrawn(view.wearingOf(id), "Orange");
  };
  // What the server says beside the game (a fire gem won but not saved yet) is a toast, over the game as it ended.
  const told = <T extends { notice?: string | null }>(asked: Promise<T>) => sayingNotice(asked, (notice) => overlay.toast(notice));
  void import("./fireDialog").then(({ firePanel }) => {
    fire = firePanel(table, {
      sit: () => told(table < 0 ? connection.challengeFireSensei() : connection.sitAtFire(table)),
      look: () => told(connection.lookAtFire()),
      move: (stone) => told(connection.moveOnFire(stone)),
      pickStone: (stone) => told(connection.pickFireStone(stone)),
      chooseElement: (element) => told(connection.chooseFireElement(element)),
      chooseOpponent: (seat) => told(connection.chooseFireOpponent(seat)),
      play: (card) => told(connection.playFireCard(card)),
      leave: () => connection.leaveFire(),
    }, async (canvas) => {
      const [{ fireView }, { catModelFor }] = await Promise.all([import("./fireScene"), import("./scene")]);
      return fireView(canvas, outfitOf, catModelFor);
    });
    overlay.showFire(fire);
  }).catch((error: unknown) => overlay.problem(messageOf(error)));
}

/**
 * The room showing drawn again as it stands (its look or its meshes came late, or the season turned). The picture alone: the
 * page round it stays, so a game or a sheet open over the room stays open.
 */
function redraw(here: Room, view: RoomScene): void {
  aiming.cancel();
  view.show({ ...here.snapshot, cats: [...here.cats.values()], ball: here.snapshot.ball && (lastBall ?? here.snapshot.ball) });
  view.editing = decorating !== undefined;
  roomsDrawn++;
  if (here.snapshot.home) drawHomePets(here, view, here.snapshot.home.ownerId);
}

/** The keyboard's buttons for the ways out of where the cat is, the houses on the lane among them. */
function showExits(here: Room): void {
  overlay.setExits(exitsOf(here.snapshot, here.snapshot.roomId, me?.id), (door) => void goThrough(door));
}

/** The frogs that live in a home, wandering about it. */
function drawHomePets(here: Room, view: RoomScene, ownerId: string): void {
  connection.homePets(ownerId)
    .then((pets) => {
      if (room === here) view.setHomePets(ownerId, pets);
    })
    .catch((error: unknown) => appLog.warn("The frogs at home couldn't be loaded", error));
}

// How many times a room was drawn (window.pspsps, for the end-to-end tests).
let roomsDrawn = 0;

/** Shows the room <arrived>; for a tab going <back> to where it was, under the game it is in, if one is open. */
function show(arrived: RoomSnapshot, view: RoomScene, back?: Place): Room {
  // The world's newest weather, which may be newer than the snapshot's.
  const snapshot = { ...arrived, weather: weatherBook.take(arrived.worldId, arrived.weather) ?? null };
  const shown = new Room(snapshot, (playerId) => mutes.has(playerId));
  room = shown;
  // A cat that comes back in standing on a door (the page loaded anew there) can walk off it.
  const own = me && shown.cats.get(me.id);
  doorWalks.stoodOn(own && doorAt(worldDoors(snapshot, me?.id), own.x, own.z));
  // Decorating is for the home it started in, and a throw aimed for the room it was aimed in.
  decorating = undefined;
  decoratingShop = undefined;
  aiming.cancel();
  houseKeeper.leave();
  const home = snapshot.home;
  view.playerId = me?.id;
  view.setNinja(me?.isNinja === true);
  view.setSnowGem(holdsSnowGem(me?.gems));
  view.show(snapshot);
  roomsDrawn++;
  if (home) drawHomePets(shown, view, home.ownerId);
  // The patches the player picked, wherever: the server's word, so a reload or another world draws them right.
  if (hasMushrooms(snapshot)) {
    connection.mushroomPicks()
      .then((picks) => {
        if (room === shown) view.showPicks(picks);
      })
      .catch((error: unknown) => appLog.warn("The mushroom patches picked couldn't be loaded", error));
  }
  view.onRoomEntered((chunk) => {
    if (room === shown) {
      shown.enter(chunk.roomId, chunk.name);
      overlay.setHere(chunk.roomId, chunk.name);
      document.title = pageTitle(chunk.name);
      showExits(shown);
      overlay.setActivities(chunk.props, useActivity);
    }
  });
  const travel = (roomId: string) => {
    if (room !== shown || picking) return;
    doorWalks.callOff();
    fishing.drop();
    overlay.closeDialog();
    pick(() => goTo(roomId, shown));
  };
  // The first of the map's list of homes: the player's own.
  const goHomeFromMap = () => {
    if (room !== shown || picking) return;
    doorWalks.callOff();
    fishing.drop();
    goHome();
  };
  // And the lane, once it is open: to the player's own front yard, or its start.
  const goToYard = () => {
    if (room !== shown || picking) return;
    doorWalks.callOff();
    fishing.drop();
    overlay.closeDialog();
    pick(() => load(() => connection.goToMyYard(), shown));
  };
  const homes: HomesActions = {
    find: (name, from) => connection.homesToVisit(name, from),
    // The list stays until the home shows: one that won't have the cat after all says why there.
    visit: (ownerId, refused) => {
      if (room !== shown || picking) return;
      doorWalks.callOff();
      fishing.drop();
      pick(() => load(() => connection.visitHome(ownerId), shown, undefined, { refused: (error) => refused(messageOf(error)) }));
    },
    yourHome: goHomeFromMap,
    walkTheLane: hasLane(snapshot) ? goToYard : undefined,
    message: messageOf,
  };
  // The herding pen opens the herding game over the whole screen, as the other arcade games open.
  const herdingActivity = (prop: PropView): (() => void) | undefined => {
    if (prop.kind !== "petpark-herding-pen" || !me) return undefined;
    const outfit = outfitOfDrawn(view.wearingOf(me.id), "Orange");
    const make = async (canvas: HTMLCanvasElement) => {
      const [{ herdView }, { catModelFor }] = await Promise.all([import("./herdingScene"), import("./scene")]);
      return herdView(canvas, outfit, catModelFor);
    };
    return () => overlay.showHerding({
      ...soloBank("herding"),
    }, make);
  };
  // The activities that are only the player's own screen: no walk to them, nothing from the server.
  const aloneActivity = (prop: PropView): (() => void | Promise<void>) | undefined => {
    if (prop.kind === "cove-binoculars") return () => overlay.showBinoculars();
    if (prop.kind !== "piano") return undefined;
    return async () => {
      overlay.toast("♪ A little café waltz ♪");
      await playPiano();
    };
  };
  // The surf spot: the surfing game over the whole screen, which starts at its card of four ways to surf.
  const surfActivity = (prop: PropView): (() => void) | undefined => {
    if (prop.kind !== "cove-surf-spot" || !me) return undefined;
    const outfit = outfitOfDrawn(view.wearingOf(me.id), "Orange");
    return () => {
      const make = async (canvas: HTMLCanvasElement, still: boolean) => {
        const [{ surfView }, { catModelFor }] = await Promise.all([import("./surfScene"), import("./scene")]);
        return surfView(canvas, outfit, catModelFor, still);
      };
      surfer = overlay.showSurf({
        start: (mode) => connection.startSurfing(mode),
        moves: (run, packed) => connection.surfMoves(run, packed),
        left: leftWith,
        finish: async (run, ticks) => {
          const paid = await connection.finishSurfing(run, ticks);
          if (me) {
            me = { ...me, coins: paid.totalCoins };
            overlay.setCoins(me.coins);
          }
          return paid;
        },
      }, make);
    };
  };
  // The Beacon's jetpack: Island Flight over the whole screen, which starts at its card.
  const flightActivity = (prop: PropView): (() => void) | undefined => {
    if (prop.kind !== "beacon-jetpack" || !me) return undefined;
    const outfit = outfitOfDrawn(view.wearingOf(me.id), "Orange");
    return () => {
      const make = async (canvas: HTMLCanvasElement, still: boolean) => {
        const [{ flightView }, { catModelFor }] = await Promise.all([import("./flightScene"), import("./scene")]);
        return flightView(canvas, outfit, catModelFor, still);
      };
      flyer = overlay.showFlight({
        start: () => connection.startFlight(),
        moves: (flight, packed) => connection.flightMoves(flight, packed),
        left: leftWith,
        finish: async (flight, ticks) => {
          const paid = await connection.finishFlight(flight, ticks);
          if (me) {
            me = { ...me, coins: paid.totalCoins };
            overlay.setCoins(me.coins);
          }
          return paid;
        },
      }, make);
    };
  };
  // The activities at a spot in the room: the cat walks up first, and the player is told when it can't get there.
  const walkUpTo = async (prop: PropView, id: string) => {
    const cat = view.positionOf(id) ?? shown.cats.get(id);
    const way = cat && view.approach(prop, snapshot, cat);
    const spot = way?.at(-1);
    if (!spot) {
      overlay.toast(cannotReach);
      return;
    }
    fishing.drop();
    const walk = doorWalks.start();
    const there = await sendCat(spot.x, spot.z, way) && await view.reached(id, spot.x, spot.z);
    // Another walk since, or another room: the cat is about something else.
    if (room !== shown || !doorWalks.isGoing(walk)) return;
    doorWalks.callOff();
    if (there) {
      await arrivedAt(prop, view, shown);
    } else {
      overlay.toast(cannotReach);
    }
  };
  const activity = async (prop: PropView) => {
    if (room !== shown || picking || !me || view.riding) return;
    walkKeys.stop();
    doorWalks.callOff();
    if (prop.kind === "map-board") return overlay.showMap(shown.snapshot, travel, homes);
    if (prop.kind === "mirror") return openDressingRoom();
    if (prop.kind === "rod-rack") return fish();
    if (prop.kind === "dojo-new-gate") return openDojo(view);
    if (playElementTable(prop, shown.snapshot.props ?? [], view)) return;
    const pawFourTable = pawFourTableOf(prop, shown.snapshot.props ?? []);
    if (pawFourTable !== undefined) return playPawFour(pawFourTable, view);
    if (prop.kind === "pizza-conveyor") {
      const outfit = outfitOfDrawn(view.wearingOf(me.id), "Orange");
      const make = async (canvas: HTMLCanvasElement) => {
        const [{ pizzaView }, { catModelFor }] = await Promise.all([import("./pizzaScene"), import("./scene")]);
        return pizzaView(canvas, outfit, catModelFor);
      };
      return overlay.showPizza({
        ...soloBank("pizza"),
      }, make);
    }
    if (prop.kind === "dock2-speedboat") {
      const outfit = outfitOfDrawn(view.wearingOf(me.id), "Orange");
      const make = async (canvas: HTMLCanvasElement) => {
        const [{ tubeView }, { catModelFor }] = await Promise.all([import("./tubeScene"), import("./scene")]);
        return tubeView(canvas, outfit, catModelFor);
      };
      return overlay.showTube({
        ...soloBank("tube"),
      }, make);
    }
    if (prop.kind === "cafe2-sack-trolley") {
      const outfit = outfitOfDrawn(view.wearingOf(me.id), "Orange");
      const make = async (canvas: HTMLCanvasElement) => {
        const [{ haulView }, { catModelFor }] = await Promise.all([import("./catnipScene"), import("./scene")]);
        return haulView(canvas, outfit, catModelFor);
      };
      return overlay.showCatnip({
        ...soloBank("haul"),
      }, make);
    }
    if (prop.kind === "tunnel-cart") {
      const outfit = outfitOfDrawn(view.wearingOf(me.id), "Orange");
      const ride = async (canvas: HTMLCanvasElement) => {
        const [{ rideView }, { catModelFor }] = await Promise.all([import("./cartRunScene"), import("./scene")]);
        return rideView(canvas, outfit, catModelFor);
      };
      return overlay.showCartRun({
        ...soloBank("cart"),
      }, ride);
    }
    // The surf spot opens its own screen, as the binoculars do: no walk to it first.
    const alone = surfActivity(prop) ?? flightActivity(prop) ?? herdingActivity(prop) ?? aloneActivity(prop);
    if (alone) return alone();
    await walkUpTo(prop, me.id);
  };
  const useActivity = (prop: PropView) => void activity(prop).catch((error: unknown) => overlay.problem(messageOf(error)));
  view.onActivityClicked(useActivity);
  overlay.showRoom(
    snapshot,
    (text) => connection.say(text).catch((error: unknown) => overlay.problem(messageOf(error))),
    // Between rooms (room undefined while the next one loads) an emote would only be refused.
    (emote) => {
      if (room) {
        connection.emote(emote).catch((error: unknown) => overlay.problem(messageOf(error)));
      }
    },
    (door) => void goThrough(door),
    toWorlds,
    me?.coins ?? 0,
    {
      yourCat: () => void openOwnCard(),
      music: clubSound,
      catalogue: catalogueStand(snapshot.props) ? () => void readCatalogue() : undefined,
      // The button has the prop as its room does; the scene has it where it is drawn.
      activity: (prop) => useActivity(view.drawnProp(prop, snapshot)),
      travel,
      homes,
      ownHome: isOwnHome(home, me?.id),
      // Not while decorating, whose taps place furniture.
      aim: { toggle: () => { if (!decorating) aiming.toggle(); }, cancel: () => aiming.cancel(), on: () => aiming.on },
      tour: giveTour,
    },
    snapshot.pond || snapshot.chunks?.some((chunk) => chunk.pond) ? { fish: () => void fish(), reel: () => void reel(), state: () => fishing.state } : undefined,
    // In their own home, the owner decorates it and chooses who may visit.
    home && isOwnHome(home, me?.id)
      ? { decorate: () => void startDecorating(), visitors: home.visitors, letIn: (visitors) => void letIn(visitors), ...lightsOf(home, snapshot) }
      : undefined,
    back && { game: keepsGame(overlay.openDialogFor, back, snapshot) },
  );
  overlay.setChatMute(chatMute);
  overlay.setTourGuide(showsGiveTour(snapshot.cats.find((cat) => cat.playerId === me?.id) ?? me, Boolean(snapshot.home)));
  if (home && !snapshot.notice && isOwnHome(home, me?.id) && tellsOpenHome(home, localStorage)) overlay.toast(openHomeNote, false, 9000);
  showNotice();
  showFishButton();
  // Whose house is whose: the player's own is "your house" (the bars don't know who the player is).
  showExits(shown);
  houseKeeper.look();
  fishing.drop();
  return shown;
}

let picking = false;

/**
 * Goes where the player picked, one pick at a time: taps while one loads (the first room downloads the scene) are
 * ignored, rather than loading two rooms over each other.
 */
function pick(go: () => Promise<void>): void {
  if (picking) {
    return;
  }
  picking = true;
  void go().finally(() => {
    picking = false;
    leaveHomeIfSentOut();
  });
}

// The home the cat was last sent out of, and why, until a room shows with nothing loading.
let sentOutOfHome: { ownerId: string; message: string } | undefined;

/**
 * Back to Town Square, in the world the cat is in, once nothing is loading, if the home showing is the one that sent the
 * cat out. Any other room (the player's own home, say) stays.
 */
function leaveHomeIfSentOut(): void {
  const out = sentOutOfHome;
  if (out === undefined || picking || loads > 0) {
    return;
  }
  // Looked at once, when whatever was loading has finished, room or not: never later, in a home that lets the cat in.
  sentOutOfHome = undefined;
  if (room?.snapshot.home?.ownerId === out.ownerId) {
    pick(async () => {
      await goTo("town-square");
      // Said again once out in Town Square; a cat that landed elsewhere was told where and why, and a walk that failed
      // has said why instead.
      if (saysSentOutAgain(room?.snapshot)) {
        overlay.toast(out.message);
      }
    });
  }
}

/** Where the tab is now; undefined with no room showing. */
function placeNow(): Place | undefined {
  return room && placeOf(room.snapshot, ownSpot(), connection.knownAs);
}

/** Whether the server doesn't have the cat where the page shows it: the connection is down, or the tab is on its way back. */
function isAway(): boolean {
  return !connection.up || goingBackSince !== undefined || !room;
}

/** A tab going back by itself: where to, and what is done when it can't. */
interface WayBack { place: Place; refused: (error: unknown) => void }

function rejoin(reason: "roomLost" | "reconnected"): void {
  // Lost while the page shows no room (a way back that failed after a load cleared it): the one it showed last.
  const place = placeNow() ?? (picking ? undefined : lastPlace);
  if (!place) return;
  goingBackSince = performance.now();
  const ask = () => askTwice(() => connection.returnTo(place), () => connection.up);
  void load(ask, undefined, undefined, { place, refused: (error) => noWayBack(reason, error) }).finally(() => {
    goingBackSince = undefined;
    djMixer?.resend();
    surfer?.resend();
    flyer?.resend();
  });
}

/** The tab couldn't go back to where it was. Down again (or stopped), it goes once it is back, and there is nothing to say yet. */
function noWayBack(reason: "roomLost" | "reconnected", error: unknown): void {
  const stopped = () => !connection.up || isBanned || isReplaced;
  if (stopped()) return;
  const player = me;
  if (reason === "reconnected" && player) {
    // In no world: the list of them, with why.
    void reach(() => pickWorld(player, undefined, { text: messageOf(error), error: true }));
    return;
  }
  // A room lost as its server stops: the connection goes a moment later, and coming back from that mends it.
  window.setTimeout(() => {
    if (!stopped() && !room && goingBackSince === undefined) overlay.problem(messageOf(error));
  }, quietFor);
}

/** Goes into a player's home, if it lets this player in: the cat stays where it is otherwise, and is told why. */
function visitHome(ownerId: string): void {
  const stay = room;
  pick(() => load(() => connection.visitHome(ownerId), stay));
}

async function enter(worldId: string): Promise<void> {
  await load(() => connection.enterWorld(worldId));
}

/**
 * Goes to a room of the world; refused (the server lands the cat in the next place on its way out, which shows instead,
 * unless nothing answered), the page shows <stay>, where the server still has the cat, or no room.
 */
async function goTo(roomId: string, stay?: Room): Promise<void> {
  await load(() => connection.goToRoom(roomId), stay);
}

/**
 * Leaves the room showing and loads the next. The server sends the new room's events (our own join among them) from
 * just before it takes the snapshot, so they are held until the snapshot shows and then replayed onto it, in order;
 * the room's updates are idempotent, so those already in the snapshot change nothing. A room that refused the cat can
 * send its own events in that same window (chat, another cat's moves): the snapshot's notice says the cat landed
 * somewhere else, so those are dropped rather than replayed onto the room that shows.
 * A load that fails leaves the page in `stay` (with what it said meanwhile) when the server kept the cat there.
 * The next room is drawn only once <covered> (the curtain over the old one) has settled too.
 */
async function load(
  request: () => Promise<RoomSnapshot>, stay?: Room, covered?: Promise<void>, back?: Pick<WayBack, "refused"> & Partial<WayBack>,
): Promise<void> {
  walkKeys.stop();
  lastPlace = placeNow() ?? lastPlace;
  // Going anywhere else ends a ride under way.
  scene?.endRide();
  room = undefined;
  loads++;
  try {
    // The 3D scene before the room (the first room loads it): had it failed after, the server would have the cat in a
    // room the page can't show.
    const shown = await loadRoom(loading, async () => {
      const view = await stage();
      const snapshot = await whenCovered(request(), covered);
      // The admins' preview world draws rooms in their draft looks, any other world in the published ones: wherever the cat came from.
      const looks = await import("./looks");
      await looks.syncLooks(snapshot.worldId);
      // And as they are now, where rooms were published since this page read them.
      return drawRoom<Room>({
        looks: (late) => looks.keepLooksFresh(snapshot.looks, late),
        // The big meshes only some rooms have, behind the curtain: drawn without them only when they won't come.
        models: (late) => within(import("./meshes").then(({ loadModels }) => loadModels(looks.modelsOf(snapshot))), modelPatience, late),
        draw: () => show(snapshot, view, back?.place),
        redraw: (here) => redraw(here, view),
        showing: () => room,
      });
    }, stay, (room) => !room.snapshot.notice);
    // Not where it was going (that room was full): where it landed instead, and why.
    if (shown.snapshot.notice) {
      overlay.toast(shown.snapshot.notice);
    }
  } catch (error) {
    // Still in `stay` if the server kept the cat there (a door that refused it, a Go to that couldn't); in no room
    // otherwise.
    room = stay;
    if (back) back.refused(error);
    else overlay.problem(messageOf(error));
  } finally {
    loads--;
  }
  leaveHomeIfSentOut();
}

/** How long a room waits for its big meshes (meshes.ts) before it is drawn without them, in milliseconds. */
const modelPatience = 8000;

// How many rooms are loading (taps go through pick; a rejoin doesn't).
let loads = 0;

/** The world list; `providers` when they're already known (a guest who just signed in from the sign-in panel). */
async function pickWorld(player: Player, providers?: string[], note?: Note): Promise<void> {
  me = player;
  lastPlace = undefined;
  await connection.start();
  setChatMute(player.mute ?? null);
  // A guest can save their cat with any provider the server offers.
  const [saveWith, worlds, , wardrobe] = await Promise.all([
    providers ?? (player.isGuest ? fetchProviders() : []),
    connection.getWorlds(),
    // Before any room: its chat history then comes without the lines of the cats the player muted.
    loadMutes(),
    // The furs to choose between, before any cat sees theirs; without them the list still shows.
    connection.getShop().catch(() => undefined),
  ]);
  // Banned, or gone on in another tab, meanwhile: the page says that, and nothing more.
  if (isBanned || isReplaced) return;
  showWorldList(player, worlds, saveWith, note, wardrobe);
  showNotice();
  // A warning left while the player was away: shown once, now.
  void showWarning();
}

/** The world list as it is now; drawn again when the player chooses a fur on it (<chose>: the focus stays on the fur). */
function showWorldList(player: Player, worlds: WorldSummary[], saveWith: string[], note: Note | undefined, wardrobe: Shop | undefined, chose = false): void {
  const fur = wardrobe && {
    furs: fursToChoose(wardrobe),
    focus: chose,
    choose: (id: string) => {
      connection.shop("wear", id).then((after) => {
        // Only while the list is still what shows: a world may have been picked meanwhile.
        if (room || picking || !me) return;
        me = { ...me, furColor: after.furColor };
        showWorldList(me, worlds, saveWith, note, after, true);
      }).catch((error: unknown) => overlay.problem(messageOf(error)));
    },
  };
  overlay.showWorlds(
    player,
    worlds,
    (worldId) => pick(() => enter(worldId)),
    () => void signOut().then(() => window.location.reload()),
    { providers: saveWith, link: (provider) => postTo(linkUrl(provider)) },
    note,
    {
      value: frameRate,
      change: (value) => {
        frameRate = value;
        try {
          localStorage.setItem(FRAME_RATE_KEY, value);
        } catch {
          // Storage refused (private browsing): the choice holds until the page closes.
        }
      },
    },
    fur,
  );
}

/** A page loaded anew goes back to where the tab was, as one whose connection dropped does: once it is looked at. */
async function goBack(player: Player): Promise<void> {
  me = player;
  await connection.start();
  setChatMute(player.mute ?? null);
  await loadMutes();
  void showWarning();
  void rejoinOnceSeen();
}

async function start(): Promise<void> {
  // As the page was opened: another try, after the game couldn't be reached, still has it to say.
  const search = openedWith;
  const player = await fetchMe();
  // How signing in or saving the cat went, said once: a reload doesn't say it again.
  const note = addressNote(search, player !== null);
  if (note) {
    window.history.replaceState(null, "", window.location.pathname);
  }

  // Nobody to go back as.
  if (!player || player.ban) lastPlace = undefined;

  // A banned player is shown why and until when, not the game (the server would refuse it anyway).
  if (player?.ban) {
    overlay.showBanned(player.ban);
    return;
  }

  // A sign-in refused because the network is banned: why and until when, as for a banned cat.
  if (!player && new URLSearchParams(search).get("signin") === "banned") {
    const ban = await fetchNetworkBan();
    if (ban) {
      overlay.showBanned(ban);
      return;
    }
  }

  if (player) {
    await (lastPlace ? goBack(player) : pickWorld(player, undefined, note));
    return;
  }

  const providers = await fetchProviders();
  overlay.showSignIn(
    providers,
    (provider) => window.location.assign(loginUrl(provider)),
    // The cat once made is kept by its cookie: only its worlds are asked for again, never another cat.
    () => void playAsGuest().then((guest) => reach(() => pickWorld(guest, providers))).catch((error: unknown) => {
      if (error instanceof NetworkBannedError) {
        overlay.showBanned(error.ban);
      } else {
        overlay.problem(messageOf(error));
      }
    }),
    note,
  );
}

/** Shows another cat's player card, as the server has it now. */
async function openCard(playerId: string): Promise<void> {
  try {
    showCard(await connection.getPlayerCard(playerId));
  } catch (error) {
    overlay.problem(messageOf(error));
  }
}

// The card showing (or last shown), to show again as it changes (a mute from another tab).
let cardShown: PlayerCard | undefined;

function showCard(card: PlayerCard): void {
  cardShown = card;
  // "Visit home", unless the player is in that home already.
  const visit = canVisitFromCard(card, room?.snapshot.home?.ownerId) ? () => {
    overlay.closeDialog();
    visitHome(card.playerId);
  } : undefined;
  const outfit = outfitFrom(card);
  overlay.showPlayerCard(card, pictureOf(card.displayName, outfit, card.hatName, card.collarName, ...(card.clothesNames ?? [])),
    (action) => void changeFriendship(action, card.playerId), visit, mutes.has(card.playerId),
    (action) => safety(action, card),
    // An admin moderates from the card (the server sends its standing only to admins).
    card.moderation ? (request) => void moderate(card.playerId, card.displayName, request) : undefined);
}

/** Mute, Unmute or Report, from a cat's card. */
function safety(action: SafetyAction, card: PlayerCard): void {
  if (action === "report") {
    overlay.showReport(card.playerId, card.displayName, (draft) => void sendReport(card, draft), () => showCard(card));
  } else {
    void setMuted(card.playerId, card.displayName, action === "mute");
  }
}

/** The player's mutes, as the server has them now; a failure only leaves the ones known. */
async function loadMutes(): Promise<void> {
  try {
    applyMutes(await connection.getMutes());
  } catch (error) {
    appLog.warn("The muted players couldn't be read", error);
  }
}

/**
 * The player's mutes as they are now (changed in this tab or another): what newly muted cats said goes from the room and
 * from over them, and the card or friends list open shows it.
 */
function applyMutes(list: MutedView[]): void {
  const { added, changed } = mutes.set(list);
  for (const playerId of added) {
    room?.hush(playerId);
    scene?.hush(playerId);
  }
  if (!changed) {
    return;
  }
  // A muted cat's music goes too (an unmuted one's comes back).
  if (room?.snapshot.music) scene?.playMusic(room.snapshot.music);
  const open = overlay.openDialogFor;
  if (open?.kind === "card" && cardShown?.playerId === open.playerId) {
    showCard(cardShown);
  } else if (open?.kind === "friends") {
    void openFriends(true);
  }
}

/** Mutes or unmutes a cat, and says so. */
async function setMuted(playerId: string, name: string, muted: boolean): Promise<void> {
  try {
    applyMutes(await connection.setMuted(playerId, muted));
    overlay.toast(muteMessage(name, muted));
  } catch (error) {
    overlay.problem(messageOf(error));
  }
}

// The cats a report is on its way about: a second tap on Send doesn't send it twice (a report about another cat goes).
const reporting = new Set<string>();

/** Sends the report form as filled in (or says what it still needs), then goes back to the cat's card. */
async function sendReport(card: PlayerCard, draft: ReportDraft): Promise<void> {
  const request = reportRequest(draft);
  if ("problem" in request) {
    overlay.problem(request.problem);
    return;
  }
  if (reporting.has(card.playerId)) {
    return;
  }
  reporting.add(card.playerId);
  try {
    const receipt = await connection.report(card.playerId, request);
    applyMutes(receipt.mutes);
    const open = overlay.openDialogFor;
    if (open?.kind === "report" && open.playerId === card.playerId) {
      showCard(card);
    }
    overlay.toast(reportSentMessage(card.displayName, receipt.muted, request.alsoMute));
  } catch (error) {
    overlay.problem(messageOf(error));
  } finally {
    reporting.delete(card.playerId);
  }
}

/**
 * A picture of a cat dressed in <outfit> for its card, described for a screen reader: the one taken already, or one
 * being taken (the room's scene takes them; none before a room has shown).
 */
function pictureOf(name: string, outfit: Outfit, ...names: (string | null | undefined)[]): CatPicture {
  const portraits = scene?.portraits;
  return {
    description: describeCat(name, outfit.fur, ...names),
    src: portraits ? portraits.cached(outfit) ?? portraits.picture(outfit) : undefined,
  };
}

/**
 * The friends list, with where each friend is now. A refresh (`refresh`) of the open list updates it in place, and does
 * nothing if the player closed it meanwhile.
 */
async function openFriends(refresh = false): Promise<void> {
  try {
    const list = await connection.getFriends();
    if (refresh && overlay.openDialogFor?.kind !== "friends") {
      return;
    }
    const home = room?.snapshot.home ?? undefined;
    const here = room ? { worldId: room.snapshot.worldId, roomId: room.snapshot.roomId, homeOwnerId: home?.ownerId } : undefined;
    overlay.showFriends(list, here, {
      card: (playerId) => void openCard(playerId),
      goTo: (playerId) => {
        overlay.closeDialog();
        // The server goes only once it can: a full world or room, or a friend gone, leaves the cat where it is.
        const stay = room;
        pick(() => load(() => connection.goToFriend(playerId), stay));
      },
      act: (action, playerId) => void changeFriendship(action, playerId),
      goHome,
      visitHome: (playerId) => {
        overlay.closeDialog();
        visitHome(playerId);
      },
      unmute: (playerId) => {
        const name = mutes.list.find((muted) => muted.playerId === playerId)?.displayName ?? "That cat";
        void setMuted(playerId, name, false);
      },
    }, isOwnHome(home, me?.id), mutes.list);
  } catch (error) {
    overlay.problem(messageOf(error));
  }
}

/** Adds, answers, takes back or ends a friendship, then shows the card or list that is open as it is after. */
async function changeFriendship(action: FriendAction, playerId: string): Promise<void> {
  try {
    const card = await connection.changeFriendship(action, playerId);
    const open = overlay.openDialogFor;
    if (open?.kind === "card" && open.playerId === playerId) {
      showCard(card);
    } else if (open?.kind === "friends") {
      await openFriends(true);
    }
  } catch (error) {
    overlay.problem(messageOf(error));
  }
}

/** An admin's action on another cat, from its card: the card as it is after, and what was done; or why not. */
async function moderate(playerId: string, name: string, request: ModerationRequest): Promise<void> {
  try {
    // The cat's own action first (unless a lift finds only its networks banned, or only its networks are to be banned),
    // then its networks'.
    let card = (request.action === "lift" && request.liftCat === false) || request.networksOnly
      ? undefined
      : await connection.moderate(playerId, request);
    if (request.action === "ban" && request.networks?.length) {
      card = await connection.banNetworks(playerId, request.networks, request.networkLength ?? "24h");
    } else if (request.action === "lift" && request.liftNetworks) {
      card = await connection.liftNetworkBans(playerId);
    }
    if (!card) {
      return;
    }
    const open = overlay.openDialogFor;
    if (open?.kind === "card" && open.playerId === playerId) {
      showCard(card);
    }
    overlay.toast(doneMessage(request, name));
  } catch (error) {
    overlay.problem(messageOf(error));
    // The cat's part may have been done before its networks' was refused: the card shows what holds now.
    const open = overlay.openDialogFor;
    if (open?.kind === "card" && open.playerId === playerId) {
      await connection.getPlayerCard(playerId).then(showCard, () => undefined);
    }
  }
}

/**
 * Another player changed their friendship with this one: the card or list showing it is brought up to date, and a new
 * request is said.
 */
async function friendsChanged(playerId: string): Promise<void> {
  const open = overlay.openDialogFor;
  if (open?.kind === "friends") {
    await openFriends(true);
    return;
  }
  try {
    const card = await connection.getPlayerCard(playerId);
    const now = overlay.openDialogFor;
    if (now?.kind === "card" && now.playerId === playerId) {
      showCard(card);
    } else if (card.friendState === "RequestReceived") {
      overlay.toast(friendAsks(card.displayName, room !== undefined));
    }
  } catch {
    // Only a notice: the list shows it when opened.
  }
}

/** The dialogs that show the player's side of the shop: the catalogue, their own card (their wardrobe), and the mirror. */
type ShopSheet = "catalogue" | "own-card" | "dressing";

/** The player's frogs as their own card last listed them (asked for each time it opens). */
let ownFrogs: CardFrog[] = [];

/**
 * Opens the catalogue or the player's own card, as the server has the shop now. A refresh (`refresh`) of the one open
 * updates it in place, and does nothing if the player closed it.
 */
async function openShopSheet(sheet: ShopSheet, refresh = false): Promise<void> {
  try {
    // The own card lists the player's frogs too: asked for with the shop, and the card shown without them if that fails.
    const [shop, frogs] = await Promise.all([connection.getShop(), sheet === "own-card" ? connection.getPets().catch(() => undefined) : undefined]);
    if (frogs) ownFrogs = cardFrogs(frogs);
    if (refresh && overlay.openDialogFor?.kind !== sheet) {
      return;
    }
    showShopSheet(sheet, shop);
  } catch (error) {
    overlay.problem(messageOf(error));
  }
}

/** The player's own card: a tap on their own cat (or "Your cat"), anywhere. */
function openOwnCard(): Promise<void> {
  return openShopSheet("own-card");
}

/** The shop's mirror: the dressing room, starting from what the cat has on. */
function openDressingRoom(): Promise<void> {
  dressingPick = undefined;
  return openShopSheet("dressing");
}

/** Walks the player's cat up to the shop's catalogue stand, and opens the catalogue once it's there. */
/** Goes to the stand <tapped> (the Mall has two); asked for without one, to the room's first. */
async function readCatalogue(tapped?: PropView): Promise<void> {
  const stand = tapped ?? catalogueStand(room?.snapshot.props);
  const here = room;
  const cat = me && here?.cats.get(me.id);
  const view = scene;
  if (!stand || !here || !cat || !me || !view) {
    return;
  }
  const id = me.id;
  let way: { x: number; z: number }[] | undefined;
  // Walking off reels the line in, as any walk does.
  fishing.drop();
  try {
    // From where the cat is drawn, not where it was sent: near the stand on screen, the catalogue opens at once.
    await goRead(stand, view.positionOf(id) ?? cat, {
      walks: doorWalks,
      move: async (x, z) => {
        await sendCat(x, z, way);
      },
      reached: (x, z) => view.reached(id, x, z),
      open: () => openShopSheet("catalogue"),
      stand: (spot) => {
        way = view.approach(stand, here.snapshot, view.positionOf(id) ?? cat, spot);
        return way?.at(-1);
      },
      outOfReach: () => overlay.toast(cannotReach),
    });
  } catch (error) {
    overlay.problem(messageOf(error));
  }
}

// The shop showing (in the catalogue or the player's own card), as last drawn, and how many of this tab's shop buttons
// are still waiting for the server (each draws the shop as it is after, so a CatDressed of this tab's own change, which
// comes back first, needs no fetch).
let shopShown: Shop | undefined;
let shopping = 0;
// The outfit picked at the mirror, kept while it is brought up to date; none until something is picked (what the cat has on).
let dressingPick: Dressing | undefined;

function showShopSheet(sheet: ShopSheet, shop: Shop): void {
  shopShown = shop;
  // Furniture just bought is there to put out.
  if (decorating) {
    decoratingShop = shop;
    drawDecorating();
  }
  if (me) {
    // The shop's count is the saved one: the room bar shows it too, and a world picked again starts from it.
    me = { ...me, coins: shop.coins };
    overlay.setCoins(me.coins);
  }
  const act = (action: ShopAction, itemId: string) => void shopAction(action, itemId, shop);
  if (sheet === "catalogue") {
    // Each hat, collar and fur is pictured on the player's own cat.
    const name = me?.displayName ?? "Your cat";
    overlay.showCatalogue(shop, act, picturesOf(shop, name));
    return;
  }
  if (sheet === "dressing") {
    // The cat pictured in the outfit picked, bought or not: each pick draws the mirror again, in place.
    const name = me?.displayName ?? "Your cat";
    const picked = dressingPick ?? wornNow(shop);
    const worn = wornNames(shop, picked);
    overlay.showDressingRoom(
      dressingRoom(shop, picked), shop.coins, pictureOf(name, withGems(picked, shop.gems), worn.hat, worn.collar, ...worn.clothes),
      (part, value) => {
        dressingPick = pickOutfit(shop, picked, part, value);
        showShopSheet("dressing", shop);
      },
      () => void dress(shop, picked));
    return;
  }
  const outfit = wornOutfit(shop);
  const worn = wornNames(shop, outfit);
  const rename: OwnCardRename = {
    editing: renamingOwnCard,
    start: startRename,
    cancel: cancelRename,
    save: (name) => void saveRename(name),
  };
  overlay.showOwnCard(
    me?.displayName ?? "Your cat", shop, pictureOf(me?.displayName ?? "Your cat", withGems(outfit, shop.gems), worn.hat, worn.collar, ...worn.clothes),
    act, rename, me?.id, isOwnHome(room?.snapshot.home ?? undefined, me?.id) ? undefined : goHome, { rows: ownFrogs, open: openOwnFrog },
    (item) => wardrobePicture(shop, item));
}

/**
 * The picture of a thing there is to put on, on the player's own card: on their own cat, as the catalogue has it; a coat is
 * shown by its colours. Its name is beside it, and the card's own picture says what the cat has on: it says nothing itself.
 */
function wardrobePicture(shop: Shop, item: ShopItem): CatPicture | undefined {
  const picture = item.kind === "Fur" ? undefined : picturesOf(shop, "")(item);
  return picture && { ...picture, description: "" };
}

/** The picture of each thing the shop sells: a thing to wear on the player's own cat, a piece of furniture as it is. */
function picturesOf(shop: Shop, name: string): (item: ShopItem) => CatPicture | undefined {
  return (item) => {
    if (item.kind === "Furniture") {
      // The piece itself, drawn from its design. Its name is written beside it: the picture says nothing more to a
      // screen reader, which would only hear the name twice.
      return { description: "", src: () => scene?.portraits.furniture(item.id) };
    }
    const outfit = tryOn(shop, item);
    if (!outfit) return undefined;
    // Said as it is drawn: everything the cat has on, not only the item. Taken when its row is scrolled to: a
    // picture queued for a row never looked at would hold up the ones that are.
    const worn = wornNames(shop, outfit);
    return { description: describeCat(name, outfit.fur, worn.hat, worn.collar, ...worn.clothes), src: () => pictureOf(name, outfit).src as string | Promise<string> | undefined };
  };
}

/** One of the player's frogs, from their own card: its sheet, docked over the room, in place of the card. */
function openOwnFrog(petId: string): void {
  overlay.closeDialog();
  petKeeper.openPet(petId).catch((error: unknown) => overlay.problem(messageOf(error)));
}

/** Takes the cat home, from the friends list or its own card. */
function goHome(): void {
  overlay.closeDialog();
  const stay = room;
  pick(() => load(() => connection.goHome(), stay));
}

/** Buys, puts on or takes off an item, then shows the catalogue or card open as it is after, and says what happened. */
async function shopAction(action: ShopAction, itemId: string, before: Shop): Promise<void> {
  shopping++;
  try {
    const after = await connection.shop(action, itemId);
    const open = overlay.openDialogFor?.kind;
    if (open === "catalogue" || open === "own-card") {
      showShopSheet(open, after);
    } else if (me) {
      me = { ...me, coins: after.coins };
      overlay.setCoins(me.coins);
    }
    overlay.toast(shopMessage(action, before.items.find((item) => item.id === itemId)));
  } catch (error) {
    overlay.problem(messageOf(error));
  } finally {
    shopping--;
  }
}

/**
 * The mirror's button: buys what of the outfit is missing, then puts it on, one change after another; then the mirror
 * (if still open) shows the shop as it is after, and what happened is said. A change the server refuses stops it there:
 * what was done before it stands, and the mirror shows the shop as the server has it now.
 */
async function dress(before: Shop, outfit: Dressing): Promise<void> {
  if (shopping > 0) {
    // Pressed again while the first press is still going.
    return;
  }
  shopping++;
  try {
    const done = await putOn(before, outfit, { shop: (action, itemId) => connection.shop(action, itemId), getShop: () => connection.getShop() });
    overlay.toast(done.message);
    if (overlay.openDialogFor?.kind === "dressing") {
      showShopSheet("dressing", done.shop);
    } else if (me) {
      me = { ...me, coins: done.shop.coins };
      overlay.setCoins(me.coins);
    }
  } finally {
    shopping--;
  }
}

/**
 * A cat changed what it wears: the card showing it (its picture too) is brought up to date; when it's the player's own,
 * the catalogue or their own card open, unless it shows that already (this tab's own change).
 */
async function dressed(outfit: OutfitView): Promise<void> {
  const open = overlay.openDialogFor;
  if ((open?.kind === "catalogue" || open?.kind === "own-card" || open?.kind === "dressing") && outfit.playerId === me?.id) {
    if (shopping > 0 || (shopShown && showsOutfit(shopShown, outfit))) {
      return;
    }
    await openShopSheet(open.kind, true);
  } else {
    await refreshCard(outfit.playerId);
  }
}

/** The player card over the room, if it's open and showing <playerId>, brought up to date (a name, an outfit). */
async function refreshCard(playerId: string): Promise<void> {
  const open = overlay.openDialogFor;
  if (open?.kind !== "card" || open.playerId !== playerId) {
    return;
  }

  try {
    const card = await connection.getPlayerCard(playerId);
    const now = overlay.openDialogFor;
    if (now?.kind === "card" && now.playerId === playerId) {
      showCard(card);
    }
  } catch {
    // Only a refresh: the card shows it when opened again.
  }
}

/** Opens the inline Rename box on the player's own card. */
function startRename(): void {
  renamingOwnCard = true;
  if (shopShown) {
    showShopSheet("own-card", shopShown);
  }
}

/** Closes the own card's inline Rename box without saving. */
function cancelRename(): void {
  renamingOwnCard = false;
  if (shopShown) {
    showShopSheet("own-card", shopShown);
  }
}

/** Saves the name typed into the own card's Rename box; stays open, with what was typed, if the server refuses it. */
async function saveRename(name: string): Promise<void> {
  try {
    const displayName = await connection.rename(name);
    if (me) {
      me = { ...me, displayName };
    }
    renamingOwnCard = false;
    if (shopShown) {
      showShopSheet("own-card", shopShown);
    }
  } catch (error) {
    overlay.problem(messageOf(error));
  }
}

/**
 * Starts decorating the player's own home: the room takes taps for its furniture (scene.editing), and a panel takes the
 * place of the chat with the furniture the player has, from the shop.
 */
async function startDecorating(): Promise<void> {
  const home = room?.snapshot.home;
  if (!home || !isOwnHome(home, me?.id) || decorating) {
    return;
  }
  try {
    decoratingShop = await connection.getShop();
  } catch (error) {
    overlay.problem(messageOf(error));
    return;
  }
  // Not if the cat left the home meanwhile.
  if (room?.snapshot.home?.ownerId !== home.ownerId) {
    return;
  }
  decorating = {};
  aiming.cancel();
  if (scene) {
    scene.editing = true;
  }
  drawDecorating();
}

/** Shows the decorating panel and the ring round the piece selected as they are now. */
function drawDecorating(): void {
  const home = room?.snapshot.home;
  const shop = decoratingShop;
  if (!decorating || !home || !shop) {
    return;
  }
  const left = furnitureLeft(shop, home);
  // A piece put away (in another tab, say) is no longer selected; furniture with none left to put out, no longer picked.
  const selected = home.furniture.find((piece) => piece.id === decorating?.selected);
  const picked = left.find((row) => row.item.id === decorating?.picked && row.left > 0)?.item.id;
  decorating = { selected: selected?.id, picked: selected ? undefined : picked };
  scene?.ring(selected ? propOf(selected) : undefined);
  overlay.showDecorating(
    { hint: decoratingHint(decorating, left, home), left, placed: home.furniture, picked: decorating.picked, selected },
    decorateActions,
  );
}

const decorateActions: DecorateActions = {
  pick: (itemId) => {
    decorating = { picked: decorating?.picked === itemId ? undefined : itemId };
    drawDecorating();
  },
  putAnywhere: (itemId) => void putOut(itemId, undefined),
  select: (pieceId) => {
    decorating = { selected: decorating?.selected === pieceId ? undefined : pieceId };
    drawDecorating();
  },
  turn: (pieceId) => void changeHome(() => connection.turnFurniture(pieceId)),
  putAway: (pieceId) => void changeHome(() => connection.putAwayFurniture(pieceId)),
  done: () => stopDecorating(),
};

function stopDecorating(): void {
  decorating = undefined;
  decoratingShop = undefined;
  if (scene) {
    scene.editing = false;
    scene.ring(undefined);
  }
  overlay.stopDecorating();
}

/**
 * A tap on the room while decorating: on a piece of furniture, selects it; on the floor, puts the furniture picked
 * there, or (with none picked) drops the selection.
 */
function editTap(x: number, z: number): void {
  const home = room?.snapshot.home;
  if (!decorating || !home) {
    return;
  }
  const piece = pieceAt(home.furniture, x, z);
  if (piece) {
    decorating = { selected: piece.id };
    drawDecorating();
  } else if (decorating.picked) {
    void putOut(decorating.picked, { x, z });
  } else {
    decorating = {};
    drawDecorating();
  }
}

/** Puts out a piece of the furniture <itemId> at <spot> (or wherever it fits), then selects it, to turn it. */
async function putOut(itemId: string, spot: { x: number; z: number } | undefined): Promise<void> {
  const before = new Set(room?.snapshot.home?.furniture.map((piece) => piece.id));
  const home = await changeHome(() => connection.placeFurniture(itemId, spot));
  const added = home?.furniture.find((piece) => !before.has(piece.id));
  if (added && decorating) {
    decorating = { selected: added.id };
    drawDecorating();
  }
}

/** Changes the player's home (the server checks the change), then shows it as it is after; or says why not. */
async function changeHome(change: () => Promise<HomeView>): Promise<HomeView | undefined> {
  try {
    const home = await change();
    applyHome(home);
    return home;
  } catch (error) {
    overlay.problem(messageOf(error));
    return undefined;
  }
}

/** A home as its owner just changed it: drawn, if it is the room showing, and the decorating panel brought up to date. */
function applyHome(home: HomeView, here: Room | undefined = room): void {
  if (here?.furnish(home)) {
    if (here === room) {
      scene?.furnish(propsOf(home));
    }
    overlay.setVisitors(home.visitors);
    overlay.setLightsOff(here.snapshot.home?.lightsOff === true);
  }
  drawDecorating();
}

/** Whether there is a lane for houses to stand on. */
const hasLane = (snapshot: RoomSnapshot | undefined): boolean =>
  snapshot?.worldMap?.places.some((place) => place.id === HOMES_PLACE && place.roomId !== null) === true;

/** The switch for the lights of the player's house, once there is a lane for it to stand on. */
function lightsOf(home: HomeView, snapshot: RoomSnapshot): { lightsOff?: boolean; keepLightsOff?: (off: boolean) => void } {
  return hasLane(snapshot) ? { lightsOff: home.lightsOff === true, keepLightsOff: (off) => void keepLightsOff(off) } : {};
}

/** Keeps the lights of the player's house off, so that it tells nobody they are online, or no longer. */
async function keepLightsOff(off: boolean): Promise<void> {
  const home = await changeHome(() => connection.keepLightsOff(off));
  if (home) {
    overlay.toast(off ? "Your house stays dark while you are online." : "Your windows are lit while you are online.");
  } else {
    overlay.setLightsOff(room?.snapshot.home?.lightsOff === true);
  }
}

/** Changes who may visit the player's home; whoever may no longer stay is sent out. */
async function letIn(visitors: HomeVisitors): Promise<void> {
  const before = room?.snapshot.home?.visitors ?? visitors;
  const lane = hasLane(room?.snapshot);
  const home = await changeHome(() => connection.letIntoHome(visitors));
  if (home) {
    overlay.toast(visitorsMessage(home.visitors, before, lane));
  } else if (room?.snapshot.home) {
    overlay.setVisitors(room.snapshot.home.visitors);
  }
}

/** Leaves the page with a form post to `url` (the browser marks it as from this site), as a submit button would. */
function postTo(url: string): void {
  const form = document.createElement("form");
  form.method = "post";
  form.action = url;
  document.body.append(form);
  form.submit();
}

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`index.html has no ${selector}`);
  }
  return element;
}

/** Does <work> once the game answers; until then a page of its own says that it can't be reached, and tries again. */
function reach(work: () => Promise<void>): Promise<void> {
  return keepTrying(work, (error, again) => {
    appLog.error("The game couldn't be reached", error);
    // Refused, maybe: a ban says so in place of the trouble page.
    void showBanIfBanned();
    tryNow = again;
    overlay.showTrouble("The town can't be reached just now. Trying again…", again);
  }, () => isBanned || isReplaced);
}

/** Leaves the world for the list of them. */
function toWorlds(): void {
  leavingWorld = true;
  window.location.reload();
}

// However the page goes, it leaves word of where the tab was, for a page loaded anew (leavesNote says when not).
window.addEventListener("pagehide", () => {
  const goingFor = goingBackSince === undefined ? undefined : performance.now() - goingBackSince;
  leaveNote(() => window.sessionStorage, leavesNote(leavingWorld || isBanned || isReplaced, goingFor) ? placeNow() ?? lastPlace : undefined);
});

// A page a phone shuts down for its memory leaves no word: it is kept while a room shows (rejoin.ts).
keepWhileShown(
  { place: () => placeNow(), over: () => leavingWorld || isBanned || isReplaced },
  () => window.sessionStorage, window, document,
);

void reach(start);

/** The player looks at the page again, or the network is back: no more waiting, but not every tab in the same moment. */
function tryAgainSoon(): void {
  window.setTimeout(() => {
    connection.stopWaiting();
    tryNow?.();
  }, spread(500));
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) tryAgainSoon();
});
window.addEventListener("online", tryAgainSoon);

function readFrameRate(): FrameRate {
  try {
    return savedFrameRate(localStorage);
  } catch {
    return "auto";
  }
}
