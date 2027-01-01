// What the server sends (src/Pspsps.Server/Game/Contracts.cs), as JSON.

import type { CardModeration, Sanction } from "./moderation";
import type { Climate, WeatherView } from "./weather";

export type FurColor = "Orange" | "Black" | "White" | "Grey" | "Cream" | "Brown" | "Calico" | "Tuxedo";

export interface Player {
  id: string;
  displayName: string;
  furColor: FurColor;
  coins: number;
  isGuest: boolean;
  /** The hat and collar the cat wears (shop item IDs), if any. */
  hat: string | null;
  collar: string | null;
  /** What it wears on its feet, body and face (item IDs), if anything (missing from an older server: nothing). */
  feet?: string | null;
  body?: string | null;
  face?: string | null;
  /** The gems in its amulet ("fire", "water" or "fire,water": the Senseis it beat), drawn on it when worn; none from an older server. */
  gems?: string | null;
  /** What it wears on or holds in its front paws (an item ID), if anything (missing from an older server: nothing). */
  hand?: string | null;
  /** Whether the player is an admin (listed by player ID in the server's settings; missing from an older server). */
  isAdmin?: boolean;
  /** Whether the player is a ninja (they beat the Sensei): the doors only ninjas pass are open to them (missing from an older server). */
  isNinja?: boolean;
  /** The ban the player is under now, if any: the page shows why, not the game. */
  ban?: Sanction | null;
  /** The mute the player is under now, if any: their chat is off until then. */
  mute?: Sanction | null;
}

export interface CatView {
  playerId: string;
  displayName: string;
  furColor: FurColor;
  x: number;
  z: number;
  /** Sitting or asleep (held until it walks), or null when standing. */
  pose: Pose | null;
  /** The hat and collar it wears (shop item IDs), if any. */
  hat: string | null;
  collar: string | null;
  /** What it wears on its feet, body and face (item IDs), if anything (missing from an older server: nothing). */
  feet?: string | null;
  body?: string | null;
  face?: string | null;
  /** The gems in its amulet ("fire", "water" or "fire,water": the Senseis it beat), drawn on it when worn; none from an older server. */
  gems?: string | null;
  /** What it wears on or holds in its front paws (an item ID), if anything (missing from an older server: nothing). */
  hand?: string | null;
  /** The pet frog out on a walk with it, hopping beside it, if one is (missing from an older server: none). */
  pet?: PetView | null;
}

/** A pet frog as every cat sees it: out on a walk, or at home (Contracts.cs, PetView). Its colour: "Green". */
export interface PetView {
  id: string;
  colour: string;
  name: string;
  /** The hat it wears (a frog hat's ID), if any; none from a server before hats. */
  hat?: string | null;
}

/** One of the player's own pets, with its four needs, each 0 to 100, and its own toy (PetViews.cs, PetStateView). */
export interface PetState {
  id: string;
  colour: string;
  name: string;
  food: number;
  play: number;
  rest: number;
  clean: number;
  toy: string;
  toyName: string;
  /** Its favourite food (one of PetsView.foundFoods): every need met when it eats one. */
  favouriteFood: string;
  /** Whether it lives in the backyard (its needs kept as they are there) rather than at home. */
  inBackyard: boolean;
  /** The hat it wears (one of PetsView.hats), if any. */
  hat: string | null;
}

/** A food the Pet Shop's machine sells: one's price (0: only in tens), ten's, and what one does to each need. */
export interface PetFood {
  id: string;
  name: string;
  price: number;
  priceOfTen: number;
  food: number;
  play: number;
  rest: number;
  clean: number;
}

/** The player's pets as they see them (PetViews.cs, PetsView). */
export interface PetsView {
  coins: number;
  pets: PetState[];
  /** The pet out on a walk, if one is. */
  walking: string | null;
  /** The food and toys the player has, by ID, and how many. */
  supplies: Record<string, number>;
  /** The care just given left every need of its pet met. */
  celebrating: boolean;
  foods: PetFood[];
  /** The frogs' colours, in the adoption stand's order. */
  colours: string[];
  adoptionPrice: number;
  maxPets: number;
  maxOfEachFood: number;
  maxNameLength: number;
  /** The foods only a walked frog digs up, never sold. */
  foundFoods: PetFood[];
  /** What the walked frog just dug up: only in answer to a dig. */
  dug: PetDig | null;
  /** The super toys the Pet Shop's machine sells, one per colour, and what one costs. */
  superToys: SuperToy[];
  superToyPrice: number;
  /** The frog hats the machine sells, and what one costs. */
  hats: PetHat[];
  hatPrice: number;
  /** The frog furniture the Pet Shop's machine sells (none from a server before it), and how many of each the player has. */
  furniture?: { id: string; name: string; price: number }[];
  furnitureOwned?: Record<string, number>;
}

/** A frog hat (PetViews.cs, PetHatView). */
export interface PetHat {
  id: string;
  name: string;
}

/** A colour's super toy (PetViews.cs, SuperToyView). */
export interface SuperToy {
  colour: string;
  id: string;
  name: string;
}

/** What a walked frog dug up (PetViews.cs, PetDigView): coins, or a food only found by digging. */
export interface PetDig {
  find: "Coins" | "Food";
  coins: number;
  foodId: string | null;
  foodName: string | null;
}

/** What a cat wears, sent when it changes (Contracts.cs, OutfitView). */
export interface OutfitView {
  playerId: string;
  furColor: FurColor;
  hat: string | null;
  collar: string | null;
  /** What it wears on its feet, body and face (item IDs), if anything (missing from an older server: nothing). */
  feet?: string | null;
  body?: string | null;
  face?: string | null;
  /** The gems in its amulet ("fire", "water" or "fire,water": the Senseis it beat), drawn on it when worn; none from an older server. */
  gems?: string | null;
  /** What it wears on or holds in its front paws (an item ID), if anything (missing from an older server: nothing). */
  hand?: string | null;
  /** The pet frog out on a walk with it, if one is (missing from an older server: none). */
  pet?: PetView | null;
}

/** A cat's new name, sent when it's renamed (Contracts.cs, RenameView). */
export interface RenameView {
  playerId: string;
  displayName: string;
}

/** Where a shop item goes: on the head, round the neck, on the paws, the body, the face or the front paws, or the coat itself; or in a home. */
export type ItemKind = "Hat" | "Collar" | "Feet" | "Body" | "Face" | "Hand" | "Fur" | "Furniture";

/** Something in the shop (Contracts.cs, ShopItemView); a fur item has its colour. */
export interface ShopItem {
  id: string;
  name: string;
  kind: ItemKind;
  price: number;
  furColor: FurColor | null;
  /** Whether the catalogue where the player's cat is sells it (absent from an older server: everything is). */
  soldHere?: boolean;
  /** Never sold, earned instead (the fire suit's pieces, at Fire Stones). */
  earned?: boolean;
  /** Furniture for frogs: no catalogue sells it, the Pet Shop's machine does. */
  forPets?: boolean;
}

/**
 * The shop as the player sees it (Contracts.cs, ShopView): what's in it, their coins, what they have (and how many) and
 * wear.
 */
export interface Shop {
  items: ShopItem[];
  coins: number;
  /** The item IDs the player has. */
  owned: string[];
  furColor: FurColor;
  hat: string | null;
  collar: string | null;
  /** What it wears on its feet, body and face (item IDs), if anything (missing from an older server: nothing). */
  feet?: string | null;
  body?: string | null;
  face?: string | null;
  /** The gems in its amulet ("fire", "water" or "fire,water": the Senseis it beat), drawn on it when worn; none from an older server. */
  gems?: string | null;
  /** What it wears on or holds in its front paws (an item ID), if anything (missing from an older server: nothing). */
  hand?: string | null;
  /** How many of each item the player has (furniture can be had more than once). */
  counts: Record<string, number>;
  /** How many of one piece of furniture a player can have. */
  maxOfEachFurniture: number;
}

export interface ChatView {
  playerId: string;
  text: string;
  at: string;
}

export interface RoomLink {
  id: string;
  name: string;
}

/** A place on the island; roomId is null while it can't be entered yet. */
export interface MapPlaceView {
  id: string;
  name: string;
  category: string;
  landmark: string;
  x: number;
  z: number;
  blurb: string;
  roomId: string | null;
}

export interface WorldMapView {
  places: MapPlaceView[];
}

export interface RoomSnapshot {
  worldId: string;
  roomId: string;
  roomName: string;
  width: number;
  depth: number;
  cats: CatView[];
  chat: ChatView[];
  rooms: RoomLink[];
  /** The room's pond, if it has one. */
  pond: PondView | null;
  /** The doors out of the room. */
  doors: DoorView[];
  /** The room's decoration, which cats walk through; null from a server older than props (during a deploy). */
  props: PropView[] | null;
  /** The player's home this room is, if it is one (missing from an older server). */
  home?: HomeView | null;
  /**
   * Why the cat is here, when it isn't where it was going: that room was full (or closed to it), and it landed in the
   * next place on its way out ("Town Square is full. You went to Cat Café instead."). Missing from an older server.
   */
  notice?: string | null;
  /** The island's outdoor places. Older pods send the destination list only. */
  worldMap?: WorldMapView | null;
  /** The look an overlay gives the room for now (a named variant of its own look); missing when it has none, or from an older server. */
  look?: string | null;
  /**
   * Set in the open world: every outdoor room, in place. Cat positions in the snapshot and from then on are world metres
   * (east, south), not metres from this room's middle, and the room named above is the one the cat is in now.
   */
  chunks?: ChunkView[] | null;
  /** The outlines of the ground cats may walk on in this room (one with no chunks), in metres from its middle; none means all of it. */
  walkable?: OutlineView[] | null;
  /** The outlines of what stands in a cat's way in this room. */
  blocked?: OutlineView[] | null;
  /** The pitch's ball (a puck on the ice) and where it is rolling, in world metres; missing when the world has none. */
  ball?: BallView | null;
  /** The track the room's DJ booth plays (djTracks.ts); missing in a room without one, or from an older server. */
  track?: string | null;
  /** The raised stretches of a room off the map's ground, drawn with it (a room of the open world sends them in its chunk). */
  terraces?: TerraceView[] | null;
  /** The community gardens of the rooms drawn (garden.ts); missing where there are none, or from an older server. */
  gardens?: GardenView[] | null;
  /** The plots of Cat Homes Lane, out in the open world; missing where there is no lane, or from an older server. */
  lane?: readonly PlotView[] | null;
  /** What the room's DJ booth plays; missing in a room without one, or from an older server. */
  music?: ClubMusicView | null;
  /** The weather over the world (weather.ts), indoors too; missing from an older server, or when it couldn't be read: clear skies. */
  weather?: WeatherView | null;
  /** The version of the published looks the room goes with (looks.ts, keepLooksFresh); none in a home or the preview, or from an older server. */
  looks?: string | null;
  /** What the server knows this tab's connection by: named to come back after a drop (GameConnection.returnToWorld). */
  tab?: string | null;
}

/**
 * A room's community garden as everyone there sees it (Contracts.cs, GardenView): the water in its tank (a step for each
 * throw, more while it overflows), whether it overflows into the pipes, whether the sprinklers spray, its crop's stage
 * (0 sown, 1 seedling, 2 half grown, 3 grown, 4 harvested), whether the crop droops for want of water, and how many crops
 * went to the shed.
 */
export interface GardenView {
  roomId: string;
  level: number;
  flowing: boolean;
  spraying: boolean;
  stage: number;
  wilted: boolean;
  harvests: number;
}

/** The ball (or puck) the cats kick about (Contracts.cs, BallView): world metres, and metres a second. */
export interface BallView {
  kind: string;
  x: number;
  z: number;
  velocityX: number;
  velocityZ: number;
  /** The goals scored so far in the net at the west end and at the east end; missing from an older server. */
  westGoals?: number;
  eastGoals?: number;
}

/** One outdoor room of the open world (Contracts.cs, ChunkView): its middle in world metres, and the rest in metres from it. */
export interface ChunkView {
  roomId: string;
  name: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  pond: PondView | null;
  doors: DoorView[];
  props: PropView[];
  look: string | null;
  /** The narrow strips of floor out of its edges, in metres from its middle. */
  paths?: PathView[] | null;
  /** The raised stretches of its ground, in metres from its middle. */
  terraces?: TerraceView[] | null;
  /** The outlines of the ground cats may walk on, in metres from its middle; none means the whole rectangle. */
  walkable?: OutlineView[] | null;
  /** The outlines of what stands in a cat's way on that ground. */
  blocked?: OutlineView[] | null;
  /** The plots houses stand on (lanePlot.ts), in metres from the room's middle; none but on Cat Homes Lane. */
  plots?: readonly PlotSpotView[] | null;
}

/** An outline on a room's floor: a polygon's corners. */
export interface OutlineView {
  corners: { x: number; z: number }[];
}

/** A raised stretch of ground: its middle, size and height. */
export interface TerraceView {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  colour?: string | null;
  round?: boolean;
  /** The side it rises toward, evenly from the ground at the other side: a ramp, with no steps. */
  slope?: "west" | "east" | "north" | "south" | null;
  base?: number;
  /** What a ramp's top is made into: a mountainside with ridges, gullies, rock and tracks, or the top of the island (summit.ts). */
  surface?: "mountain" | "summit" | null;
  /** The colour its steps' edges are lit in, their faces darkened under them; plain steps without. */
  edge?: string | null;
}

/** A narrow strip of floor between two rooms: its middle and size. */
export interface PathView {
  x: number;
  z: number;
  width: number;
  depth: number;
}

/** Who may come into a player's home, besides its owner (the Domain's HomeVisitors). */
export type HomeVisitors = "Friends" | "Anyone" | "Nobody";

/**
 * A player's home (Contracts.cs, HomeView): whose it is, who may visit, the furniture in it, and its version (of two,
 * the newer is kept).
 */
/** How a house looks from outside (LaneViews.cs, HouseLookView): its colours by name (housePaint.ts), and what stands on each spot of its yard. */
export interface HouseLook {
  style: string;
  walls: string;
  roof: string;
  door: string;
  trim: string;
  fence: string;
  yard: readonly (string | null)[];
}

/** Where a plot is in its room (PlotSpotView): the middle of the house on it. */
export interface PlotSpotView {
  id: string;
  x: number;
  z: number;
}

/** A plot of Cat Homes Lane as it is now (PlotView): whose house stands there and how it looks, or nobody's. */
export interface PlotView {
  plot: string;
  ownerId: string | null;
  ownerName: string | null;
  look: HouseLook | null;
  /** Its owner is about, and does not keep the lights off. */
  lit: boolean;
  /** Of two views of one plot, the higher is the newer. */
  version: number;
}

/** Something the outside of a house can be made of (OutsideItemView): a style, a fence, or a thing for the yard, and the yard's spots it fits. */
export interface OutsideItem {
  id: string;
  name: string;
  kind: "HouseStyle" | "Fence" | "YardThing";
  price: number;
  owned: boolean;
  spots: readonly number[] | null;
}

/** What the player can make of the outside of their house (OutsideView): everything there is, their coins, and how it looks now. */
export interface Outside {
  items: readonly OutsideItem[];
  coins: number;
  look: HouseLook;
}

export interface HomeView {
  ownerId: string;
  ownerName: string;
  visitors: HomeVisitors;
  furniture: FurnitureView[];
  version: number;
  /** The owner keeps the lights of their house on the lane off: told to the owner alone, and not with every change. */
  lightsOff?: boolean | null;
}

/**
 * A piece of furniture in a home (Contracts.cs, FurnitureView): its ID, the shop item it is (also the kind of prop it's
 * drawn as) and its name, where it stands, its circle, and which way it faces in quarter turns.
 */
export interface FurnitureView {
  id: string;
  itemId: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  quarterTurns: number;
}

/** A door out of a room: a round spot on the floor to walk onto, and the room it leads to. */
export interface DoorView {
  id: string;
  x: number;
  z: number;
  radius: number;
  toRoomId: string;
  toRoomName: string;
  /** The chosen side of the floor. Homes and older pods send no edge. */
  edge?: "north" | "east" | "south" | "west" | null;
  /** A door drawn as a hatch in the floor or a ladder (hatches.ts): the prop design it is drawn as; none for a doorway or a path. */
  hatch?: string | null;
  /** Which way the hatch faces, in radians about the vertical. */
  hatchFacing?: number;
  /** A flight of stairs (painted on the room's wall or going down past its edge, drawn as its mat alone; or, with a hatch, drawn as that prop, like the Mall's escalators). */
  stairs?: boolean;
  /** What the door asks of a cat before the server lets it through: "ninja" for the doors only ninjas pass; none for any other (or from an older server). */
  requires?: string | null;
  /**
   * How far behind its spot (out towards its edge) a cat is still on the door: up to the drawn door. None for a secret hatch,
   * which is only the round spot and is never walked into, and from an older server (Door.Back).
   */
  back?: number | null;
  /** How wide the door and its mat are; none for the usual width, twice the radius. */
  width?: number | null;
}

/**
 * A piece of a room's decoration (Contracts.cs, PropView): what it is, where it stands, the circle round there it is
 * drawn inside, and which way it faces (radians about the vertical; 0 faces the front, where the camera is).
 */
export interface PropView {
  kind: string;
  x: number;
  z: number;
  radius: number;
  facing: number;
  /** The radius round it, in metres, no cat may stand inside; missing or 0 when cats walk through it. */
  block?: number;
}

export interface PondView {
  x: number;
  z: number;
  radius: number;
}

/**
 * A patch the player picked (Contracts.cs, ForageView): the coins the pick paid (none for one still growing back, or one
 * listed by MushroomPicks), the player's coins after one that paid, in how many seconds it has grown back of how many in
 * all, and the patch: its room, and its spot in that room's own frame.
 */
export interface ForageView {
  coins: number;
  totalCoins: number | null;
  growsBackIn: number;
  growBack: number;
  roomId: string;
  x: number;
  z: number;
}

/**
 * What a DJ booth's room plays (Contracts.cs, ClubMusicView): its track, or the loops mixed over it, who put each on, and
 * where the music is (`at`, seconds). `origin` is set as it arrives (net.ts): the performance.now() when it was at 0.
 */
export interface ClubMusicView {
  trackBy?: string | null;
  beatBy?: string | null;
  bassBy?: string | null;
  melodyBy?: string | null;
  track: string;
  beat?: string | null;
  bass?: string | null;
  melody?: string | null;
  at: number;
  origin?: number;
}

/** A cat at the DJ booth put on a track (one of djTracks.ts's) for the whole room. */
export interface TrackView {
  playerId: string;
  track: string;
}

/** How a reel went (src/Pspsps.Server/Game/Contracts.cs, ReelView). */
export interface ReelView {
  outcome: "caught" | "too-early" | "too-late";
  fishId: string | null;
  fishName: string | null;
  coins: number;
  /** The player's coins after a catch; null when nothing was caught. */
  totalCoins: number | null;
}

/** A catch, shown to the room. */
export interface CatchView {
  playerId: string;
  fishId: string;
  fishName: string;
  coins: number;
}

export interface WorldSummary {
  id: string;
  name: string;
  population: number;
  capacity: number;
  /** What the season, daylight and weather there never change from (WorldClimate); none for the calendar's, or from an older server. */
  climate?: Climate | null;
}

/** The emotes a cat can do (RoomState.Emotes on the server). */
export type Emote = "sit" | "meow" | "wave" | "sleep" | "dance";

/** The tricks a cat asks of its walked frog (Emotes.FrogTricks on the server), sent and heard as emotes. */
export type FrogTrick = "frog-jump" | "frog-nuzzle" | "frog-headstand" | "frog-roll" | "frog-spin" | "frog-speak";

/** The emotes a cat holds until it walks. */
export type Pose = "sit" | "sleep" | "dance";

/** A cat threw something from where it stood to a spot (Contracts.cs, ThrowView): in the room's metres, or the world's out in the open. */
export interface ThrowView {
  playerId: string;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
}

export interface EmoteView {
  playerId: string;
  emote: Emote | FrogTrick;
  at: string;
}

/** Where one player stands with another, as the first sees it (Domain FriendState). */
export type FriendState = "None" | "RequestSent" | "RequestReceived" | "Friends";

/** Another cat's player card (Contracts.cs, PlayerCardView). */
export interface PlayerCard {
  playerId: string;
  displayName: string;
  furColor: FurColor;
  friendState: FriendState;
  /** The names of the hat and collar the cat wears, if any (not sent with a friends list). */
  hatName?: string | null;
  collarName?: string | null;
  /** Whether the cat's home would let the player in now. */
  canVisitHome?: boolean;
  /** The hat and collar it wears (shop item IDs), for its picture (missing from an older server). */
  hat?: string | null;
  collar?: string | null;
  /** What it wears on its feet, body and face (item IDs), if anything (missing from an older server: nothing). */
  feet?: string | null;
  body?: string | null;
  face?: string | null;
  /** The names of what it wears on its feet, body, face and front paws, in that order (none sent when it wears none). */
  clothesNames?: string[] | null;
  /** The gems in its amulet ("fire", "water" or "fire,water": the Senseis it beat), drawn on it when worn; none from an older server. */
  gems?: string | null;
  /** What it wears on or holds in its front paws (an item ID), if anything (missing from an older server: nothing). */
  hand?: string | null;
  /** For an admin only: the cat's ban and mute, and whether it is an admin too. */
  moderation?: CardModeration | null;
}

/** Where a friend is (Contracts.cs, FriendPlaceView). */
export interface FriendPlace {
  worldId: string;
  worldName: string;
  roomId: string;
  roomName: string;
  /** Whose home it is, when the friend is in one (which is in no world: worldId and worldName are empty). */
  homeOwnerId?: string | null;
}

/** A friend or a friend request (Contracts.cs, FriendView); a friend in a room has its place, null otherwise. */
export interface Friend extends PlayerCard {
  place: FriendPlace | null;
}

/** A home the player may go into (Contracts.cs, HomeToVisitView): whose, whether they are a friend, and online where anyone may know. */
export interface HomeToVisit {
  playerId: string;
  displayName: string;
  furColor: FurColor;
  isFriend: boolean;
  isOnline: boolean;
}

/** A page of them (HomesToVisitView): how many there are in all, and where the next page starts. */
export interface HomesPage {
  homes: readonly HomeToVisit[];
  total: number;
  next: number | null;
}

/** A player this one has muted (Contracts.cs, MutedView): their chat is hidden here. */
export interface MutedView {
  playerId: string;
  displayName: string;
  furColor: FurColor;
}

/** Why a player reports another (the Domain's ReportReason). */
export type ReportReason = "MeanChat" | "InappropriateName" | "Spam" | "SomethingElse";

/** A report sent (Contracts.cs, ReportReceipt): whether the cat reported is muted now, and the player's mutes after. */
export interface ReportReceipt {
  muted: boolean;
  mutes: MutedView[];
}

/** What a ride in the mine cart paid, and the player's coins after. */
export interface CartRunPaidView {
  coins: number;
  totalCoins: number;
}

/** What a jetpack flight paid, the player's coins after, and the score the server counted flying its moves. */
export interface FlightPaidView {
  coins: number;
  totalCoins: number;
  score: number;
  levels: number;
  completed: boolean;
  /** The server ended the flight itself, and paid it, while the tab was away. */
  alreadyPaid: boolean;
  /** The game was updated during the flight, which ended it: its finished levels were paid then, and how much is no longer known. */
  updated?: boolean;
}

/** What a run at the surf spot paid, the player's coins after, and the score the server counted riding its moves. */
export interface SurfPaidView {
  /** The game was updated during the run, which ended it: whether and what it was paid then is no longer known. */
  updated?: boolean;
  coins: number;
  totalCoins: number;
  score: number;
  place: number;
  completed: boolean;
  alreadyPaid: boolean;
}

/** A table of Paw Four: its seats, the board row by row from the bottom ('.', 'r', 'y') and how the game stands. */
export interface PawFourView {
  table: number;
  redId: string | null;
  redName: string | null;
  yellowId: string | null;
  yellowName: string | null;
  cells: string;
  turn: string;
  state: "waiting" | "playing" | "won" | "drawn";
  winnerId: string | null;
  line: number[];
  version: number;
  idleSeconds: number;
  pays: { playerId: string; coins: number }[];
}

/** A card of a duel: an element, a number, a colour, and a power ("" for none). */
export interface CardView {
  id: number;
  element: "fire" | "water" | "snow";
  value: number;
  colour: "red" | "orange" | "yellow" | "green" | "blue" | "purple";
  power: "" | "raise" | "lower" | "lowWins" | "discard" | "wipe" | "change" | "block";
}

/** A finished round as this player sees it. */
export interface RoundView {
  number: number;
  mine: CardView;
  mineElement: CardView["element"];
  mineValue: number;
  theirs: CardView;
  theirElement: CardView["element"];
  theirValue: number;
  result: number;
  /** Whether a card was chosen for this player, or the other, out of time: it loses the round. */
  mineLate: boolean;
  theirsLate: boolean;
}

/** How a table's game stands: none yet, waiting for its seats to fill, being played, or over. */
export type TableState = "none" | "waiting" | "playing" | "over";

/** A duel as this player may see it: their own hand only. */
export interface DuelView {
  state: TableState;
  kind: "mat" | "practice" | "sensei";
  opponentId: string | null;
  opponentName: string | null;
  hand: CardView[];
  won: CardView[];
  theirWon: CardView[];
  picked: boolean;
  theyPicked: boolean;
  round: number;
  secondsLeft: number;
  last: RoundView | null;
  result: number;
  barred: "" | CardView["element"];
  lowWins: boolean;
  changed: boolean;
  version: number;
  /** What this player's card, and the other's, count more (or less) this round. */
  bonus: number;
  theirBonus: number;
}

/** A cat at a table of Fire Stones (Contracts.cs, FireCatView): never its cards. */
export interface FireCatView {
  playerId: string;
  name: string;
  energy: number;
  stone: number;
  out: boolean;
  /** In the battle going, and whether it has chosen its card. */
  fighting: boolean;
  picked: boolean;
}

/** A card played in a finished battle: by which seat, played for them out of time, the energy it won or lost (1, -1, 0), and whether it won the battle. */
export interface FirePlayView {
  seat: number;
  card: CardView;
  late: boolean;
  change: number;
  won: boolean;
}

/** The last inner stone picked (Contracts.cs, FireDrawView): the how-manyth pick, by which seat, which stone (0 to 5), and the numbers under all six. */
export interface FireDrawView {
  number: number;
  seat: number;
  stone: number;
  numbers: number[];
}

export interface FireBattleView {
  number: number;
  kind: "duel" | "element";
  element: "" | CardView["element"];
  stone: number;
  plays: FirePlayView[];
}

/** A table of Fire Stones as this player may see it (Contracts.cs, FireView): their own hand only. */
export interface FireView {
  table: number;
  seats: number;
  state: TableState;
  /** What the cat whose turn it is chooses: an inner stone, the way round, the element (all-elements stone), the cat to duel (card-duel stone); or a battle. */
  phase: "" | "stone" | "move" | "element" | "opponent" | "battle";
  cats: FireCatView[];
  turn: number;
  /** How far the cat whose turn it is moves: the number under its inner stone, 0 before it picks. */
  spin: number;
  /** The two stones the cat whose turn it is may move to: on round the ring, and back. */
  choices: number[];
  secondsLeft: number;
  /** This player's seat, -1 watching. */
  yourSeat: number;
  hand: CardView[];
  battle: "" | "duel" | "element";
  battleElement: "" | CardView["element"];
  last: FireBattleView | null;
  winnerId: string | null;
  turnsLeft: number;
  version: number;
  /** The outer ring, a letter a stone: f fire, w water, s snow, a all elements, d card duel. */
  stones: string;
  /** The last inner stone picked, with every number turned up; null before the first. */
  drawn: FireDrawView | null;
  /** The seats the cat whose turn it is may duel, on a card-duel stone. */
  opponents: number[];
}

/** A cat in a race of Cascade Run (Contracts.cs, WaterCatView): its stone, and whether it is out, and swept off. */
export interface WaterCatView {
  playerId: string;
  name: string;
  row: number;
  column: number;
  out: boolean;
  swept: boolean;
}

/** A card of Cascade Run: an element and a number, or a power card (no element). */
export interface WaterCardView {
  id: number;
  element: "" | CardView["element"];
  value: number;
  power: boolean;
}

/** A card of the player's stream: milliseconds until it floats in (0 once it has), and until it is gone. */
export interface WaterFloatView {
  card: WaterCardView;
  msIn: number;
  msLeft: number;
}

/** The last card thrown: by which seat, at which stone, and what it did. */
export interface WaterThrowView {
  number: number;
  seat: number;
  card: WaterCardView;
  row: number;
  column: number;
  outcome: "cleared" | "grew" | "tooSmall" | "washed" | "power";
}

/** A cat on a run of the Alpine Slide (Contracts.cs, SlideCatView): how it steered, flattened [tick, steer, ...], and its place once final. */
export interface SlideCatView {
  playerId: string;
  name: string;
  seat: number;
  steers: number[];
  /** The tick it crossed the finish line, once that is final; -1 till then. */
  finishTick: number;
  /** Its place (1 first) and the coins it paid, once final; 0 till then. */
  place: number;
  coins: number;
  left: boolean;
}

/** A run of the Alpine Slide as this player may see it (Contracts.cs, SlideView). */
export interface SlideView {
  run: number;
  seats: number;
  state: "waiting" | "racing" | "over";
  /** The course: each of its 90 segments' kind (slide.ts). */
  track: number[];
  cats: SlideCatView[];
  /** This player's seat, -1 not in the race. */
  yourSeat: number;
  /** Milliseconds since the start, when the server answered: negative while counting down. */
  msFromStart: number;
  /** The ticks whose riding is final. */
  settledTicks: number;
}

/** A run of the Alpine Slide, and the player's coins when this call paid it. */
export interface SlideScreen {
  view: SlideView;
  totalCoins?: number | null;
}

/** A table of Cascade Run as this player may see it (Contracts.cs, WaterView): their own stream only. */
export interface WaterView {
  table: number;
  seats: number;
  state: TableState;
  cats: WaterCatView[];
  /** The rows in sight, from the back one (the next to fall) to the front: two letters a stone, f/w/s or - then the size 0 to 3. */
  back: number;
  front: number;
  rows: string[];
  msToFall: number;
  /** This player's seat, -1 watching. */
  yourSeat: number;
  stream: WaterFloatView[];
  last: WaterThrowView | null;
  winnerId: string | null;
  version: number;
}

/** The water dojo's table: the race, and this player's wins at it. */
export interface WaterScreen {
  view: WaterView;
  wins: number;
  isNinja: boolean;
  /** How far the player is toward the water suit: missing from an older server. */
  suit?: SuitView | null;
  /** Whether the player has the water gem: they beat the Sensei at Cascade Run (missing from an older server). */
  hasWaterGem?: boolean;
  /** Whether the race is the player's own against the Sensei. */
  sensei?: boolean;
  /** Something to tell the player beside the race (the water gem won, but not saved yet), if anything. */
  notice?: string | null;
}

/**
 * The water dojo's Sensei's menu (Contracts.cs, WaterSenseiScreen): whether he gave the cat its amulet just now, whether it
 * owns the whole water suit (only then can it beat him), whether it has the water gem, and its progress toward the suit.
 */
export interface WaterSenseiScreen {
  amuletGiven: boolean;
  suitComplete: boolean;
  hasWaterGem: boolean;
  suit: SuitView;
}

/** The fire dojo's table: the game, this player's wins at it, and how far they are toward the fire suit. */
export interface FireScreen {
  view: FireView;
  wins: number;
  isNinja: boolean;
  /** Missing from an older server. */
  suit?: FireSuitView | null;
  /** Whether the player has the fire gem: they beat the Sensei (missing from an older server). */
  hasFireGem?: boolean;
  /** Whether the game is the player's own against the Sensei. */
  sensei?: boolean;
  /** Something to tell the player beside the game (the fire gem won, but not saved yet), if anything. */
  notice?: string | null;
}

/** A question of the tour guide quiz (TourViews.cs, TourQuestionView): its text and four choices, never which is right. */
export interface TourQuestionView {
  id: number;
  text: string;
  choices: string[];
}

/**
 * The tour booth for this player (TourViews.cs, TourBoothView): whether their cat is a tour guide, how many more days it waits
 * before it may take the quiz (0 when it may), the age it must be, how many answers must be right, and its quiz.
 */
export interface TourBoothView {
  isGuide: boolean;
  daysLeft: number;
  minimumAgeDays: number;
  passMark: number;
  questions: TourQuestionView[];
}

/** An answer handed in (TourViews.cs, TourAnswerView): the question's ID and the choice picked (0 to 3). */
export interface TourAnswerView {
  question: number;
  choice: number;
}

/** How the quiz went (TourViews.cs, TourResultView): how many of how many were right, whether it passed, whether that gave the hat. */
export interface TourResultView {
  correct: number;
  total: number;
  passed: boolean;
  hatGiven: boolean;
}

/**
 * The fire dojo's Sensei's menu (Contracts.cs, FireSenseiScreen): whether he gave the cat its amulet just now, whether it
 * owns the whole fire suit (only then can it beat him), whether it has the fire gem, and its progress toward the suit.
 */
export interface FireSenseiScreen {
  amuletGiven: boolean;
  suitComplete: boolean;
  hasFireGem: boolean;
  suit: FireSuitView;
}

/**
 * A player's progress toward the fire suit (Contracts.cs, FireSuitView): the pieces earned (item IDs, in order), the one
 * being earned (null once complete) and its bar in percent, every piece in order with its name, and whether it is complete.
 */
export interface FireSuitView {
  earned: string[];
  working: string | null;
  percent: number;
  pieces: string[];
  names: string[];
  complete: boolean;
}

/** A player's progress toward a suit earned piece by piece (Contracts.cs, SuitView: the water suit's), as FireSuitView. */
export type SuitView = FireSuitView;

/** The Dojo: the duel, this player's wins and belts, and whether the Sensei will duel them. */
export interface DojoScreen {
  view: DuelView;
  wins: number;
  isNinja: boolean;
  belt: string | null;
  nextBelt: string | null;
  nextAt: number;
  senseiOpen: boolean;
}

/** A ninja's role at Summit Siege: its element. */
export type SnowRole = "fire" | "water" | "snow";

/** A ninja at a table of Summit Siege (Contracts.cs, SnowNinjaView): never its plan, only whether it is ready. */
export interface SnowNinjaView {
  playerId: string;
  name: string;
  role: SnowRole;
  x: number;
  y: number;
  health: number;
  maxHealth: number;
  /** The power meter, 0 to 10: full, it gives a power card. */
  meter: number;
  cards: number;
  reviveCard: boolean;
  shield: boolean;
  rage: boolean;
  stuck: boolean;
  left: boolean;
  ready: boolean;
}

/** A snowman of Summit Siege, or Tusk in his cave (Contracts.cs, SnowmanView). */
export interface SnowmanView {
  id: number;
  kind: "slinger" | "lobber" | "brute" | "tusk";
  x: number;
  y: number;
  health: number;
  maxHealth: number;
  stunned: boolean;
  burning: number;
}

/** A step of the last turn (Contracts.cs, SnowStepView): about a ninja (its role) or a snowman (its ID, else -1). */
export interface SnowStepView {
  /** Against Tusk also: the Sensei's "charge" and "beam" (its element as the ninja), Tusk's "push" and each "icicle". */
  kind: "move" | "throw" | "card" | "hit" | "shielded" | "heal" | "revive" | "stuck" | "melted" | "round" | "spawn" | "charge" | "beam" | "push" | "icicle";
  ninja: "" | SnowRole;
  snowman: number;
  x: number;
  y: number;
  amount: number;
}

/** This player's plan for the turn (Contracts.cs, SnowPlanView). */
export interface SnowPlanView {
  x: number;
  y: number;
  action: "none" | "target" | "card" | "revive";
  targetX: number;
  targetY: number;
  ready: boolean;
}

/** A table of Summit Siege as this player may see it (Contracts.cs, SnowView): their own plan only. */
export interface SnowView {
  table: number;
  state: TableState;
  round: number;
  turns: number;
  ninjas: SnowNinjaView[];
  freeRoles: SnowRole[];
  snowmen: SnowmanView[];
  /** Milliseconds until the turn plays out, counting the time the last turn is shown first. */
  msLeft: number;
  /** This player's role, "" watching. */
  yourRole: "" | SnowRole;
  yourPlan: SnowPlanView | null;
  last: SnowStepView[];
  won: boolean;
  version: number;
  /** Once over, whether the game pays its cats: it lasted a minute, with a round cleared (missing from an older server). */
  pays?: boolean;
  /** Whether this is the fight against Tusk in his cave (missing from an older server: Summit Siege). */
  boss?: boolean;
  /** Against Tusk: the Sensei's element (his beam's) and his power, 1 to 3 (3 the turn his beam lands; 0 before the first turn). */
  senseiElement?: "" | SnowRole;
  senseiPower?: number;
  /** Against Tusk: how many ninjas started the fight (Tusk's health is by it). */
  team?: number;
  /** Against Tusk: the experience and coins the fight pays each ninja as it stands (by the share of his health taken). */
  experience?: number;
  coins?: number;
  /** Whether the snowmen win if this turn runs out with nobody planning a thing: nobody has for a while, and no snowman can get to them (missing from an older server). */
  lastChance?: boolean;
}

/**
 * A player's way along the snow track (Contracts.cs, SnowTrackView): the level reached of the top, the bar toward the next
 * (percent, the experience into it and what it needs), the suit's pieces earned and every piece with its name and level, the
 * next reward on the way ("snow-gem" for the gem) with its name and level (null and 0 when nothing is left to earn yet), the
 * gem's level, and whether the top is reached.
 */
export interface SnowTrackView {
  level: number;
  topLevel: number;
  percent: number;
  into: number;
  needed: number;
  earned: string[];
  pieces: string[];
  names: string[];
  pieceLevels: number[];
  nextReward: string | null;
  nextRewardName: string | null;
  nextRewardLevel: number;
  gemLevel: number;
  top: boolean;
}

/** The snow dojo's table: the game, this player's wins at it, and their way along the snow track. */
export interface SnowScreen {
  view: SnowView;
  wins: number;
  isNinja: boolean;
  /** Missing from an older server. */
  track?: SnowTrackView | null;
  /** Whether the player has the snow gem (missing from an older server). */
  hasSnowGem?: boolean;
  /** Something to tell the player beside the table (the snow gem reached, but not saved yet), if anything. */
  notice?: string | null;
  /** The player's coins (a game pays them, often in another cat's call), missing from an older server. */
  coins?: number | null;
}
