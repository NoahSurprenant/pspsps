import {
  HttpTransportType, HubConnectionBuilder, HubConnectionState, LogLevel, type HubConnection, type IHttpConnectionOptions,
} from "@microsoft/signalr";
import { MusicClock } from "./clubMusic";
import type { FriendAction } from "./friends";
import { droppedWords } from "./connectionNote";
import { reconnectPolicy } from "./reconnect";
import type { Place } from "./rejoin";
import { appLog, hubTracer, serverFetch } from "./telemetry";
import type { ModerationRequest, Sanction, Warning } from "./moderation";
import type { ReportRequest } from "./safety";
import type { CareAction, CareStation } from "./pets";
import type { ShopAction } from "./shop";
import type { SoloKind } from "./soloGames";
import type { WeatherView } from "./weather";
import type {
  BallView, CatchView, CatView, ChatView, Emote, EmoteView, FrogTrick, Friend, GardenView, HomeView, HomeVisitors, HouseLook, MutedView, OutfitView, Outside, Player, PlayerCard,
  CartRunPaidView, DojoScreen, FireScreen, FireSenseiScreen, FlightPaidView, ForageView, HomesPage, PawFourView, PlotView, ReelView, RenameView, ReportReceipt, RoomSnapshot, SurfPaidView, Shop, SnowPlanView, SnowScreen,
  PetsView, PetView, SlideScreen, ThrowView, TourAnswerView, TourBoothView, TourResultView, TrackView, ClubMusicView, WaterScreen, WaterSenseiScreen, WorldSummary,
} from "./types";

export interface GameEvents {
  catJoined(cat: CatView): void;
  catLeft(playerId: string): void;
  catMoved(playerId: string, x: number, z: number): void;
  /** The pitch's ball was kicked or is rolling. */
  ballMoved(ball: BallView): void;
  chatSaid(line: ChatView): void;
  catEmoted(emote: EmoteView): void;
  /** A cat in the room threw something: it flies there, and splashes. */
  catThrew(thrown: ThrowView): void;
  /** A cat at the room's DJ booth put on a track: the dance floor lights up in it. */
  /** What the room's DJ booth plays changed. */
  clubMusicChanged(music: ClubMusicView): void;
  trackPlayed(track: TrackView): void;
  /** The weather over a world changed: every tab hears it, and one in that world draws it. */
  weatherChanged(worldId: string, weather: WeatherView): void;
  /** A room's community garden changed (its tank, sprinklers, crop or shed). */
  gardenChanged(garden: GardenView): void;
  /** Plots of Cat Homes Lane changed, wherever this tab is. */
  laneChanged(plots: PlotView[]): void;
  /** A cat in the room put on or took off a hat or collar, or changed its fur. */
  catDressed(outfit: OutfitView): void;
  /** A cat in the room was renamed. */
  catRenamed(rename: RenameView): void;
  /** This room is a home whose owner (not necessarily our cat) was renamed: shown as their new name's home. */
  homeRenamed(ownerName: string): void;
  /** We renamed our own cat, from this tab or another: the own card and anywhere else we show our name. */
  renamed(displayName: string): void;
  /** Something bit our line: reel now. */
  fishBit(): void;
  fishGotAway(): void;
  /** A cat in the room caught something. */
  catFished(caught: CatchView): void;
  /** A table of Paw Four in the room changed. */
  pawFourChanged(table: PawFourView): void;
  /** The duel at the room's mat changed. */
  dojoMatChanged(): void;
  /** A cat did something at the room's table of Fire Stones numbered <table>. */
  fireTableChanged(table: number): void;
  /** A cat did something at the room's table of Cascade Run numbered <table>. */
  waterTableChanged(table: number): void;
  /** A cat did something at the room's table of Summit Siege numbered <table>. */
  snowTableChanged(table: number): void;
  /** A cat sat on or got up from a sled at the start of the Alpine Slide's run <run>. */
  slideChanged(run: number): void;
  /** The connection came back after a drop; the server forgot where we were, so the game re-enters. */
  reconnected(): void;
  /** The room lost our cat (its lease ran out, or the room restarted); the game walks back in. */
  roomLost(): void;
  /** The world no longer has room for us (it restarted and filled up); the game goes back to the world picker. */
  worldLost(message: string): void;
  /** The player opened the game in another tab, which plays now; this one has stopped. */
  replaced(): void;
  /** Another player asked this one to be friends, answered, took a request back or ended a friendship. */
  friendsChanged(playerId: string): void;
  /** The owner of the home our cat is in changed its furniture, or who may visit. */
  homeChanged(home: HomeView): void;
  /** Our cat was sent out of <ownerId>'s home (its owner no longer lets it in): go back to Town Square. */
  sentOut(ownerId: string, message: string): void;
  /** The player muted or unmuted someone, from this tab or another: everyone muted now. */
  mutesChanged(mutes: MutedView[]): void;
  /** An admin banned the player: this tab has stopped; show why and until when. */
  banned(ban: Sanction): void;
  /** An admin muted the player (why, until when), or lifted it (null). */
  muted(mute: Sanction | null): void;
  /** An admin left the player a warning: fetch the warnings (getWarnings) and show them. */
  warned(): void;
  /** The connection was closed by the server (not this tab stopping it), which may have refused it: SignalR tries no more. */
  closed(): void;
  /** A try to come back failed: the server may be refusing the player (banned meanwhile), which is asked and told each time. */
  refused(): void;
  /** A start went through: the connection is up. */
  connected(): void;
  /** The connection dropped, and the tab is trying to come back: a banned player is refused, and is told why. */
  reconnecting(): void;
}

/**
 * The player signed in on this browser, or null when the server says nobody is (204). Any other answer is a failure, not
 * "signed out": the page would offer a new guest cat, whose cookie takes the place of the player's own.
 */
export async function fetchMe(): Promise<Player | null> {
  const response = await serverFetch("/api/me");
  if (response.status === 204) return null;
  if (response.status !== 200) throw new Error(`The server couldn't say who is signed in (${response.status}).`);
  return (await response.json()) as Player;
}

/** The configured providers; none when the request fails, which only hides the sign-in and save buttons. */
export async function fetchProviders(): Promise<string[]> {
  try {
    const response = await serverFetch("/auth/providers");
    return response.ok ? ((await response.json()) as string[]) : [];
  } catch {
    return [];
  }
}

/** A guest or sign-in refused because the network the player is on is banned: the ban, to show as a banned cat's. */
export class NetworkBannedError extends Error {
  readonly ban: Sanction;

  constructor(ban: Sanction) {
    super("This network is banned.");
    this.ban = ban;
  }
}

export async function playAsGuest(): Promise<Player> {
  const response = await serverFetch("/auth/guest", { method: "POST" });
  if (response.status === 403) {
    // The network is banned (Contracts.cs, BannedView): said as a banned cat's is.
    const refused = (await response.json().catch(() => null)) as { ban?: Sanction } | null;
    if (refused?.ban) {
      throw new NetworkBannedError(refused.ban);
    }
  }
  if (!response.ok) {
    throw new Error("Couldn't make a guest cat. Try again.");
  }
  return (await response.json()) as Player;
}

/** The ban on the network the page is on (asked after a sign-in was refused for it), or null. */
export async function fetchNetworkBan(): Promise<Sanction | null> {
  try {
    const response = await serverFetch("/auth/ban");
    return response.status === 200 ? ((await response.json()) as Sanction) : null;
  } catch {
    return null;
  }
}

export async function signOut(): Promise<void> {
  await serverFetch("/auth/logout", { method: "POST" });
}

/** The hub method for each change to a friendship. */
export const friendMethods: Record<FriendAction, string> = {
  add: "AddFriend",
  accept: "AcceptFriend",
  decline: "DeclineFriend",
  cancel: "CancelFriendRequest",
  remove: "RemoveFriend",
};

/** The hub method for each shop button. */
export const shopMethods: Record<ShopAction, string> = {
  buy: "Buy",
  wear: "Wear",
  takeOff: "TakeOff",
};

/**
 * How the hub connects, in order. First a WebSocket straight away, with no negotiate request: everything the connection
 * sends goes over that one socket, so it stays on the pod it opened on, and several pods behind one Service need no
 * sticky sessions (ASP.NET Core's "SignalR hosting and scaling": sticky sessions aren't required when clients use
 * WebSockets only and skip negotiation). Then, where a WebSocket can't open (a proxy without them), SignalR's
 * negotiation with every transport, which needs sticky sessions at the proxy once there are several pods.
 */
export const hubTransports: readonly IHttpConnectionOptions[] = [
  { transport: HttpTransportType.WebSockets, skipNegotiation: true },
  {},
];

/** Makes the hub connection for one of hubTransports, which tells <refused> of each try to come back that failed. */
export type HubFactory = (options: IHttpConnectionOptions, refused: () => void) => HubConnection;

const buildHub: HubFactory = (options, refused) => new HubConnectionBuilder()
  .withUrl("/hubs/game", options)
  .withHubProtocol(hubTracer.protocol)
  .withAutomaticReconnect(reconnectPolicy(refused))
  .configureLogging(LogLevel.Warning)
  .build();

/**
 * The one realtime connection (src/Pspsps.Server/Hubs/GameHub.cs). With telemetry on, each call is traced (its trace
 * context in the call's headers, which the server's hub span continues), and the connection's life is logged: up,
 * dropped and reconnecting, back, closed, and taken over by another tab.
 */
const musicClock = new MusicClock();

/** The music, with the moment on this page's clock when it was at 0. */
function stamped(music: ClubMusicView): ClubMusicView {
  music.origin = musicClock.read(music.at, performance.now());
  return music;
}

/** What a refused change to the mix says: a server from before the mixing (during an update) is said plainly. */
export function decksRefusal(error: unknown): unknown {
  return isUnknown(error) ? new Error("Mixing for the room isn't ready yet: try again in a minute.") : error;
}

export class GameConnection {
  private hub: HubConnection;
  // Which of hubTransports the hub uses: the next is tried once if this one can't connect.
  private transport = 0;
  // Set once this tab stops the connection itself (replaced, banned): its close is no surprise.
  private stopping = false;
  // What the server knew the connection by as it last entered a world: what a tab that comes back names as its own.
  private tab: string | undefined;
  // The start under way, if one is.
  private starting: Promise<void> | undefined;

  constructor(private readonly events: GameEvents, private readonly build: HubFactory = buildHub) {
    this.hub = this.connect(this.transport);
  }

  /** The hub connection for hubTransports[transport], with the game's handlers on it. */
  private connect(transport: number): HubConnection {
    const events = this.events;
    // Only the connection in use speaks for the tab: one that couldn't connect is dropped.
    const current = () => hub === this.hub;
    const hub: HubConnection = this.build(hubTransports[transport] ?? {}, () => {
      if (current() && !this.stopping) events.refused();
    });
    hub.onreconnecting((error) => appLog.warn("The hub connection dropped; reconnecting", error));
    // Closed for good: stop() (a tab taken over), or a drop the reconnects couldn't get past.
    hub.onclose((error) => error === undefined
      ? appLog.info("The hub connection closed")
      : appLog.warn("The hub connection closed", error));
    hub.on("CatJoined", (cat: CatView) => events.catJoined(cat));
    hub.on("CatLeft", (playerId: string) => events.catLeft(playerId));
    hub.on("BallMoved", (ball: BallView) => events.ballMoved(ball));
    hub.on("CatMoved", (playerId: string, x: number, z: number) => events.catMoved(playerId, x, z));
    hub.on("ChatSaid", (line: ChatView) => events.chatSaid(line));
    hub.on("CatEmoted", (emote: EmoteView) => events.catEmoted(emote));
    hub.on("CatThrew", (thrown: ThrowView) => events.catThrew(thrown));
    hub.on("TrackPlayed", (track: TrackView) => events.trackPlayed(track));
    hub.on("ClubMusicChanged", (music: ClubMusicView) => events.clubMusicChanged(stamped(music)));
    hub.on("WeatherChanged", (worldId: string, weather: WeatherView) => events.weatherChanged(worldId, weather));
    hub.on("LaneChanged", (plots: PlotView[]) => events.laneChanged(plots));
    hub.on("GardenChanged", (garden: GardenView) => events.gardenChanged(garden));
    hub.on("CatDressed", (outfit: OutfitView) => events.catDressed(outfit));
    hub.on("CatRenamed", (rename: RenameView) => events.catRenamed(rename));
    hub.on("HomeRenamed", (ownerName: string) => events.homeRenamed(ownerName));
    hub.on("Renamed", (displayName: string) => events.renamed(displayName));
    hub.on("FishBit", () => events.fishBit());
    hub.on("FishGotAway", () => events.fishGotAway());
    hub.on("CatFished", (caught: CatchView) => events.catFished(caught));
    hub.on("PawFourChanged", (table: PawFourView) => events.pawFourChanged(table));
    hub.on("DojoMatChanged", () => events.dojoMatChanged());
    hub.on("FireTableChanged", (table: number) => events.fireTableChanged(table));
    hub.on("WaterTableChanged", (table: number) => events.waterTableChanged(table));
    hub.on("SnowTableChanged", (table: number) => events.snowTableChanged(table));
    hub.on("SlideChanged", (run: number) => events.slideChanged(run));
    hub.onreconnected(() => {
      appLog.info("The hub connection is back");
      events.reconnected();
    });
    hub.on("RoomLost", () => events.roomLost());
    hub.on("WorldLost", (message: string) => events.worldLost(message));
    hub.on("FriendsChanged", (playerId: string) => events.friendsChanged(playerId));
    hub.on("HomeChanged", (home: HomeView) => events.homeChanged(home));
    hub.on("SentOut", (ownerId: string, message: string) => events.sentOut(ownerId, message));
    hub.on("MutesChanged", (mutes: MutedView[]) => events.mutesChanged(mutes));
    hub.on("SessionReplaced", () => {
      appLog.info("Joined from another tab: this one stopped");
      this.stopping = true;
      void hub.stop().then(() => events.replaced());
    });
    hub.on("Banned", (ban: Sanction) => {
      // Shown at once, before anything else the server sends as the connection stops (the cat sent out of its room).
      this.stopping = true;
      events.banned(ban);
      void hub.stop();
    });
    // Dropped: a ban decided on another pod closes the connection, and every try to come back is refused (403). The page
    // asks why at once, rather than after every retry.
    hub.onreconnecting(() => {
      if (current()) {
        events.reconnecting();
      }
    });
    hub.on("Muted", (mute: Sanction | null) => events.muted(mute));
    hub.on("Warned", () => events.warned());
    hub.onclose(() => {
      if (current() && !this.stopping) {
        events.closed();
      }
    });
    return hub;
  }

  /**
   * Gives up a wait for the next try to come back, which SignalR can't cut short: the connection closes instead (closed), and
   * the page opens it again.
   */
  stopWaiting(): void {
    if (this.hub.state === HubConnectionState.Reconnecting) void this.hub.stop();
  }

  /** Stops the connection for good (the player is banned): no retries. */
  stop(): void {
    this.stopping = true;
    void this.hub.stop();
  }

  /** Connects, if it isn't; asked for twice at once, both wait for the one start. */
  start(): Promise<void> {
    this.starting ??= this.open().finally(() => (this.starting = undefined));
    return this.starting;
  }

  private async open(): Promise<void> {
    if (this.hub.state !== HubConnectionState.Disconnected) {
      return;
    }

    // Each start tries the WebSocket first: a failure that made the last one negotiate (a pod restarting, a dropped
    // network) needn't have been the WebSocket's fault, and negotiation needs sticky sessions with several pods.
    if (this.transport !== 0) {
      this.transport = 0;
      this.hub = this.connect(this.transport);
    }

    try {
      await this.hub.start();
    } catch (error) {
      if (this.stopping || this.transport + 1 >= hubTransports.length) {
        appLog.error("The hub connection failed", error);
        throw error;
      }

      // No WebSocket (a proxy without them, say): SignalR's negotiation, which picks a transport that works.
      appLog.warn("The hub's WebSocket didn't open; negotiating a transport", error);
      this.transport += 1;
      this.hub = this.connect(this.transport);
      try {
        await this.hub.start();
      } catch (fallbackError) {
        appLog.error("The hub connection failed", fallbackError);
        throw fallbackError;
      }
    }
    appLog.info("The hub connection is up");
    this.events.connected();
  }

  /** Calls a hub method, traced when telemetry is on. */
  private call<T = void>(method: string, ...args: unknown[]): Promise<T> {
    return hubTracer.invoke(method, () => this.hub.invoke<T>(method, ...args));
  }

  // A call a room answers. One with music says where it is in it: noted now, before the room is drawn.
  private async arrive(method: string, ...args: unknown[]): Promise<RoomSnapshot> {
    const room = await this.call<RoomSnapshot>(method, ...args);
    const music = (room as RoomSnapshot | undefined)?.music;
    if (music) stamped(music);
    return room;
  }

  /** What the server knows this tab by, once it has entered a world. */
  get knownAs(): string | undefined {
    return this.tab;
  }

  get up(): boolean {
    return this.hub.state === HubConnectionState.Connected;
  }

  /** The connection's state now, for the debug overlay. */
  get state(): string {
    return this.hub.state;
  }

  /** A round trip to the server and back, for the debug overlay. */
  ping(): Promise<void> {
    return this.call("Ping");
  }

  getWorlds(): Promise<WorldSummary[]> {
    return this.call<WorldSummary[]>("GetWorlds");
  }

  /**
   * Into a world the player picked: this tab is the one they play in now, and any other of theirs stops.
   */
  async enterWorld(worldId: string): Promise<RoomSnapshot> {
    return this.entered(await this.arrive("EnterWorld", worldId));
  }

  /**
   * Back into the world this tab was in, by itself after a drop. When the player went on in another tab or on another
   * device meanwhile the server refuses, and tells this one it was replaced.
   */
  async returnToWorld(worldId: string): Promise<RoomSnapshot> {
    try {
      return this.entered(await this.arrive("ReturnToWorld", worldId, this.tab ?? null));
    } catch (error) {
      // A server from before it, during an update: as that server has a tab come back.
      if (isUnknown(error)) return this.enterWorld(worldId);
      throw error;
    }
  }

  /**
   * Back to where this tab was, by itself after a drop, after its room lost the cat, or on a page loaded anew: into the world
   * as returnToWorld, and straight to the spot of the room the cat stood on, as far as the server lets it.
   */
  async returnTo(place: Place): Promise<RoomSnapshot> {
    const { worldId, roomId, home, spot } = place;
    try {
      return this.entered(await this.arrive("ReturnToPlace", worldId, this.tab ?? place.tab ?? null, roomId, home ?? null, spot?.x ?? null, spot?.z ?? null,
      ));
    } catch (error) {
      // A server from before it, during an update: through the world's first room, as that server has a tab come back.
      if (!isUnknown(error)) throw error;
      this.tab ??= place.tab;
      const landed = await this.returnToWorld(worldId);
      if (home === undefined && landed.roomId === roomId) return landed;
      return await (home === undefined ? this.goToRoom(roomId) : this.visitHome(home)).catch(() => landed);
    }
  }

  private entered(snapshot: RoomSnapshot): RoomSnapshot {
    this.tab = snapshot.tab ?? undefined;
    return snapshot;
  }

  goToRoom(roomId: string): Promise<RoomSnapshot> {
    return this.arrive("GoToRoom", roomId);
  }

  /** Goes through a door the cat stands on, into the room it leads to. */
  goThroughDoor(doorId: string): Promise<RoomSnapshot> {
    return this.arrive("GoThroughDoor", doorId);
  }

  move(x: number, z: number): Promise<void> {
    return this.call("Move", x, z);
  }

  say(text: string): Promise<void> {
    return this.call("Say", text);
  }

  cast(): Promise<void> {
    return this.call("Cast");
  }

  /** Starts a game of the player's own (soloGames.ts): the page's run <run> of it. */
  async startGame(kind: SoloKind, run: number): Promise<void> {
    try {
      await this.call("StartGame", kind, run);
    } catch (error) {
      if (!isUnknown(error)) throw error;
      await this.call(beforeRuns[kind][0]);
    }
  }

  /** Ends the page's run <run>, and is paid for it. */
  async finishGame(kind: SoloKind, run: number, score: number, left: number): Promise<CartRunPaidView> {
    try {
      return await this.call<CartRunPaidView>("FinishGame", kind, run, score, left);
    } catch (error) {
      if (!isUnknown(error)) throw error;
      return await this.call<CartRunPaidView>(beforeRuns[kind][1], ...[score, left].slice(0, beforeRuns[kind][2]));
    }
  }

  sitAtPawFour(table: number): Promise<PawFourView> {
    return this.call<PawFourView>("SitAtPawFour", table);
  }

  invitePawFourTableCat(table: number): Promise<PawFourView> {
    return this.call<PawFourView>("InvitePawFourTableCat", table);
  }

  dropPawFour(table: number, column: number): Promise<PawFourView> {
    return this.call<PawFourView>("DropPawFour", table, column);
  }

  leavePawFour(): Promise<void> {
    return this.call("LeavePawFour");
  }

  /** The song recording has <loops> loops playing from now. */
  mixLoops(loops: number): Promise<void> {
    return this.call("MixLoops", loops);
  }

  openDojo(): Promise<DojoScreen> {
    return this.call<DojoScreen>("OpenDojo");
  }

  sitAtDuel(kind: string): Promise<DojoScreen> {
    return this.call<DojoScreen>("SitAtDuel", kind);
  }

  lookAtDuel(): Promise<DojoScreen> {
    return this.call<DojoScreen>("LookAtDuel");
  }

  playDuelCard(cardId: number): Promise<DojoScreen> {
    return this.call<DojoScreen>("PlayDuelCard", cardId);
  }

  leaveDuel(): Promise<void> {
    return this.call("LeaveDuel");
  }

  sitAtFire(table: number): Promise<FireScreen> {
    return this.call<FireScreen>("SitAtFire", table);
  }

  lookAtFire(): Promise<FireScreen> {
    return this.call<FireScreen>("LookAtFire");
  }

  moveOnFire(stone: number): Promise<FireScreen> {
    return this.call<FireScreen>("MoveOnFire", stone);
  }

  pickFireStone(stone: number): Promise<FireScreen> {
    return this.call<FireScreen>("PickFireStone", stone);
  }

  chooseFireElement(element: string): Promise<FireScreen> {
    return this.call<FireScreen>("ChooseFireElement", element);
  }

  chooseFireOpponent(seat: number): Promise<FireScreen> {
    return this.call<FireScreen>("ChooseFireOpponent", seat);
  }

  playFireCard(cardId: number): Promise<FireScreen> {
    return this.call<FireScreen>("PlayFireCard", cardId);
  }

  leaveFire(): Promise<void> {
    return this.call("LeaveFire");
  }

  /** The tour booth of the room the cat is in: whether it is a guide, how long it waits, and a quiz of its own. */
  openTourBooth(): Promise<TourBoothView> {
    return this.call<TourBoothView>("OpenTourBooth");
  }

  /** Hands in the tour guide quiz: the server marks it, and gives the hat once it passes. */
  answerTourQuiz(answers: readonly TourAnswerView[]): Promise<TourResultView> {
    return this.call<TourResultView>("AnswerTourQuiz", answers);
  }

  /** In the tour guide hat: says the room's tour line in its chat, for everyone there. */
  giveTour(): Promise<void> {
    return this.call("GiveTour");
  }

  /** Opens the fire dojo's Sensei's menu: he gives the cat its amulet the first time. */
  openFireSensei(): Promise<FireSenseiScreen> {
    return this.call<FireSenseiScreen>("OpenFireSensei");
  }

  /** Sits down to Fire Stones against the Sensei; the game goes on with the tables' calls (lookAtFire, pickFireStone...). */
  challengeFireSensei(): Promise<FireScreen> {
    return this.call<FireScreen>("ChallengeFireSensei");
  }

  /** Opens the water dojo's Sensei's menu: he gives the cat its amulet the first time it comes to either Sensei. */
  openWaterSensei(): Promise<WaterSenseiScreen> {
    return this.call<WaterSenseiScreen>("OpenWaterSensei");
  }

  /** Sits down to Cascade Run against the Sensei; the race goes on with the tables' calls (lookAtWater, moveOnWater...). */
  challengeWaterSensei(): Promise<WaterScreen> {
    return this.call<WaterScreen>("ChallengeWaterSensei");
  }

  sitAtWater(table: number): Promise<WaterScreen> {
    return this.call<WaterScreen>("SitAtWater", table);
  }

  lookAtWater(): Promise<WaterScreen> {
    return this.call<WaterScreen>("LookAtWater");
  }

  moveOnWater(row: number, column: number): Promise<WaterScreen> {
    return this.call<WaterScreen>("MoveOnWater", row, column);
  }

  throwWaterCard(cardId: number, row: number, column: number): Promise<WaterScreen> {
    return this.call<WaterScreen>("ThrowWaterCard", cardId, row, column);
  }

  leaveWater(): Promise<void> {
    return this.call("LeaveWater");
  }

  /** Sits on a sled at the start of the Alpine Slide's run <run> (1 to 4). */
  sitAtSlide(run: number): Promise<SlideScreen> {
    return this.call<SlideScreen>("SitAtSlide", run);
  }

  lookAtSlide(): Promise<SlideScreen> {
    return this.call<SlideScreen>("LookAtSlide");
  }

  /** Holds <steer> keys (-2 to 2, left negative) from <tick> of the race on: the server works out where the sled is. */
  steerOnSlide(steer: number, tick: number): Promise<SlideScreen> {
    return this.call<SlideScreen>("SteerOnSlide", steer, tick);
  }

  leaveSlide(): Promise<void> {
    return this.call("LeaveSlide");
  }

  /** Opens a table of Summit Siege, taking the role named while it is free; with none, only watching. */
  sitAtSnow(table: number, role: string): Promise<SnowScreen> {
    return this.call<SnowScreen>("SitAtSnow", table, role);
  }

  /** Opens the fight against Tusk at his cave's dais <table>, taking the role named while it is free; with none, only watching. */
  sitAtTusk(table: number, role: string): Promise<SnowScreen> {
    return this.call<SnowScreen>("SitAtTusk", table, role);
  }

  /** Starts the fight against Tusk this player sits at with the ninjas there, fewer than three. */
  startTusk(): Promise<SnowScreen> {
    return this.call<SnowScreen>("StartTusk");
  }

  lookAtSnow(): Promise<SnowScreen> {
    return this.call<SnowScreen>("LookAtSnow");
  }

  /** Plans the turn after <turn> turns played (as the table showed it): a plan for a turn already played is refused. */
  planOnSnow(plan: Omit<SnowPlanView, "ready">, ready: boolean, turn: number): Promise<SnowScreen> {
    return this.call<SnowScreen>("PlanOnSnow", plan.x, plan.y, plan.action, plan.targetX, plan.targetY, ready, turn);
  }

  leaveSnow(): Promise<void> {
    return this.call("LeaveSnow");
  }

  startSurfing(mode: string): Promise<number> {
    return this.call<number>("StartSurfing", mode);
  }

  surfMoves(run: number, moves: number[]): Promise<boolean> {
    return this.call<boolean>("SurfMoves", run, moves);
  }

  finishSurfing(run: number, ticks: number): Promise<SurfPaidView> {
    return this.call<SurfPaidView>("FinishSurfing", run, ticks);
  }

  /** Takes the jetpack at the Beacon: the flight's number. */
  startFlight(): Promise<number> {
    return this.call<number>("StartFlight");
  }

  flightMoves(flight: number, moves: number[]): Promise<boolean> {
    return this.call<boolean>("FlightMoves", flight, moves);
  }

  finishFlight(flight: number, ticks: number): Promise<FlightPaidView> {
    return this.call<FlightPaidView>("FinishFlight", flight, ticks);
  }

  reel(): Promise<ReelView> {
    return this.call<ReelView>("Reel");
  }

  /** Picks the mushroom patch the cat stands beside: what it paid, and when it grows back. */
  pickMushrooms(): Promise<ForageView> {
    return this.call<ForageView>("PickMushrooms");
  }

  /** The patches the player picked, in any world, still growing back: the truth for drawing them. */
  mushroomPicks(): Promise<ForageView[]> {
    return this.call<ForageView[]>("MushroomPicks");
  }

  /** Puts <loop> into a row of the mix at the DJ booth the cat stands at (null: the row off), for the whole room. */
  async clubLoop(row: string, loop: string | null): Promise<void> {
    try {
      await this.call("ClubLoop", row, loop);
    } catch (error) {
      throw decksRefusal(error);
    }
  }

  /** Puts on <track> at the DJ booth the cat stands at, for the whole room. */
  playTrack(track: string): Promise<void> {
    return this.call("PlayTrack", track);
  }

  emote(emote: Emote | FrogTrick): Promise<void> {
    return this.call("Emote", emote);
  }

  /** Throws at the spot (<x>, <z>) of the room's floor (out in the open, of the world's): everyone who sees the cat sees it fly. */
  throwAt(x: number, z: number): Promise<void> {
    return this.call("Throw", x, z);
  }

  getPlayerCard(playerId: string): Promise<PlayerCard> {
    return this.call<PlayerCard>("GetPlayerCard", playerId);
  }

  /** Renames the player's own cat, from their own card; the new name, as the server has it. */
  rename(displayName: string): Promise<string> {
    return this.call<string>("Rename", displayName);
  }

  /** A change to the friendship with another cat; the card as it is after. */
  changeFriendship(action: FriendAction, playerId: string): Promise<PlayerCard> {
    return this.call<PlayerCard>(friendMethods[action], playerId);
  }

  getShop(): Promise<Shop> {
    return this.call<Shop>("GetShop");
  }

  /** Buys, puts on or takes off a shop item; the shop as it is after. */
  shop(action: ShopAction, itemId: string): Promise<Shop> {
    return this.call<Shop>(shopMethods[action], itemId);
  }

  /** The player's pets, with their needs as of now. */
  getPets(): Promise<PetsView> {
    return this.call<PetsView>("GetPets");
  }

  /** Adopts a frog at the Pet Shop's stand (colour: "Green"; key: the adoption's own ID, the same on a retry); the pets as they are after. */
  adoptPet(colour: string, name: string, key: string): Promise<PetsView> {
    return this.call<PetsView>("AdoptPet", colour, name, key);
  }

  /** Buys one (or ten) of a pet food from the Pet Shop's machine. */
  buyPetFood(foodId: string, ten: boolean): Promise<PetsView> {
    return this.call<PetsView>("BuyPetFood", foodId, ten);
  }

  /** A free act of care for one of the player's own pets. */
  carePet(petId: string, action: CareAction): Promise<PetsView> {
    return this.call<PetsView>("CarePet", petId, action);
  }

  /** Buys a frog hat from the Pet Shop's machine. */
  buyPetHat(hatId: string): Promise<PetsView> {
    return this.call<PetsView>("BuyPetHat", hatId);
  }

  /** Puts a hat the player has on one of their frogs, or takes its hat off (null). */
  putHatOnPet(petId: string, hatId: string | null): Promise<PetsView> {
    return this.call<PetsView>("PutHatOnPet", petId, hatId);
  }

  /** Moves one of the player's frogs to the backyard, or home (which holds ten). */
  movePet(petId: string, toBackyard: boolean): Promise<PetsView> {
    return this.call<PetsView>("MovePet", petId, toBackyard);
  }

  /** Buys a piece of frog furniture from the Pet Shop's machine. */
  buyPetFurniture(itemId: string): Promise<PetsView> {
    return this.call<PetsView>("BuyPetFurniture", itemId);
  }

  /** Lets one of the player's frogs go, for good (nothing is paid back). */
  letPetGo(petId: string): Promise<PetsView> {
    return this.call<PetsView>("LetPetGo", petId);
  }

  /** Buys the super toy of a colour ("Green") from the Pet Shop's machine. */
  buySuperToy(colour: string): Promise<PetsView> {
    return this.call<PetsView>("BuySuperToy", colour);
  }

  /** The frog out on a walk digs for treasure (once every two minutes); what it found is the answer's dug. */
  digWithPet(): Promise<PetsView> {
    return this.call<PetsView>("DigWithPet");
  }

  /** The frog out on a walk uses a care station of the room the cat is in. */
  useCareStation(station: CareStation): Promise<PetsView> {
    return this.call<PetsView>("UseCareStation", station);
  }

  /** Feeds one of the player's own pets a food they have. */
  feedPet(petId: string, foodId: string): Promise<PetsView> {
    return this.call<PetsView>("FeedPet", petId, foodId);
  }

  /** Takes one of the player's own pets out on a walk, or (none) the one out home. */
  walkPet(petId: string | null): Promise<PetsView> {
    return petId === null ? this.call<PetsView>("StopWalkingPet") : this.call<PetsView>("WalkPet", petId);
  }

  /** The frogs at home in the home the cat is in. */
  homePets(ownerId: string): Promise<PetView[]> {
    return this.call<PetView[]>("HomePets", ownerId);
  }

  getFriends(): Promise<Friend[]> {
    return this.call<Friend[]>("GetFriends");
  }

  /** The players this one has muted. */
  getMutes(): Promise<MutedView[]> {
    return this.call<MutedView[]>("GetMutes");
  }

  /** Mutes (or unmutes) a cat; everyone muted after. */
  setMuted(playerId: string, muted: boolean): Promise<MutedView[]> {
    return this.call<MutedView[]>(muted ? "Mute" : "Unmute", playerId);
  }

  /** Reports a cat (the server adds what was said in the room), and mutes it too with `request.alsoMute`. */
  report(playerId: string, request: ReportRequest): Promise<ReportReceipt> {
    return this.call<ReportReceipt>("Report", playerId, request.reason, request.note, request.alsoMute);
  }

  /** Goes to the friend's room, in whichever world it is. */
  goToFriend(playerId: string): Promise<RoomSnapshot> {
    return this.arrive("GoToFriend", playerId);
  }

  /** Goes into the player's own home. */
  goHome(): Promise<RoomSnapshot> {
    return this.arrive("GoHome");
  }

  /** Goes into another player's home, if they let this player in. */
  visitHome(ownerId: string): Promise<RoomSnapshot> {
    return this.arrive("VisitHome", ownerId);
  }

  /** The homes the player may go into, with <name> in their owners' names: a page of them, from <from> on. */
  homesToVisit(name: string, from: number): Promise<HomesPage> {
    return this.call<HomesPage>("HomesToVisit", name, from);
  }

  /** Goes to the player's own front yard on Cat Homes Lane, or to its start while their house isn't on it. */
  goToMyYard(): Promise<RoomSnapshot> {
    return this.arrive("GoToMyYard");
  }

  /** What the outside of the player's house can be made of, and how it looks. */
  myHouse(): Promise<Outside> {
    return this.call<Outside>("MyHouse");
  }

  buyForMyHouse(itemId: string): Promise<Outside> {
    return this.call<Outside>("BuyForMyHouse", itemId);
  }

  /** Gives the player's house another look, for everyone to see. */
  dressMyHouse(look: HouseLook): Promise<HouseLook> {
    return this.call<HouseLook>("DressMyHouse", look);
  }

  /** Keeps the lights of the player's house off, or no longer. */
  keepLightsOff(off: boolean): Promise<HomeView> {
    return this.call<HomeView>("KeepLightsOff", off);
  }

  /** Puts out a piece of the player's furniture at (x, z), or with no spot wherever it fits; the home as it is after. */
  placeFurniture(itemId: string, spot: { x: number; z: number } | undefined, quarterTurns = 0): Promise<HomeView> {
    return this.call<HomeView>("PlaceFurniture", itemId, spot?.x ?? null, spot?.z ?? null, quarterTurns);
  }

  turnFurniture(pieceId: string): Promise<HomeView> {
    return this.call<HomeView>("TurnFurniture", pieceId);
  }

  putAwayFurniture(pieceId: string): Promise<HomeView> {
    return this.call<HomeView>("PutAwayFurniture", pieceId);
  }

  /** Changes who may visit the player's home; whoever may no longer stay is sent out. */
  letIntoHome(visitors: HomeVisitors): Promise<HomeView> {
    return this.call<HomeView>("LetIntoHome", visitors);
  }

  /** An admin's action on another cat (warn, mute, ban, lift); its card as it is after. */
  moderate(playerId: string, request: ModerationRequest): Promise<PlayerCard> {
    return this.call<PlayerCard>(
      "Moderate", playerId, request.action, request.reason || null, request.length ?? null);
  }

  /** An admin bans networks (their keys) the cat, banned, played from lately, for "24h" or "7d"; its card after. */
  banNetworks(playerId: string, networks: string[], length: string): Promise<PlayerCard> {
    return this.call<PlayerCard>("BanNetworks", playerId, networks, length);
  }

  /** An admin lifts the bans on the networks banned with the cat; its card after. */
  liftNetworkBans(playerId: string): Promise<PlayerCard> {
    return this.call<PlayerCard>("LiftNetworkBans", playerId);
  }

  /** The warnings admins left this player that they haven't seen yet, oldest first. */
  getWarnings(): Promise<Warning[]> {
    return this.call<Warning[]>("GetWarnings");
  }

  /** The player closed the warning: it isn't shown again. */
  sawWarning(id: string): Promise<void> {
    return this.call("SawWarning", id);
  }
}

/** Whether the server doesn't know the method: one from before it, during an update. */
function isUnknown(error: unknown): boolean {
  return error instanceof Error && error.message.includes("Method does not exist");
}

/** What a server from before runs had numbers calls the start and the end of each game, and how many numbers its end takes. */
const beforeRuns: Readonly<Record<SoloKind, readonly [start: string, finish: string, takes: number]>> = {
  cart: ["StartCartRun", "FinishCartRun", 1], haul: ["StartCatnipHaul", "FinishCatnipHaul", 1], pizza: ["StartPizzaShift", "FinishPizzaShift", 1],
  tube: ["StartTubeRide", "FinishTubeRide", 1], herding: ["StartHerding", "FinishHerding", 2], mix: ["StartMixing", "FinishMixing", 0],
};

/** What SignalR says of a call made without a connection, or cut off with it. */
const cutOff = /connection is not in the 'Connected' State|underlying connection being closed|WebSocket closed with status/;

/** The server's message from a refused call (or that the connection is down, for one that never got there), without SignalR's "An unexpected error occurred invoking..." prefix. */
export function messageOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const marker = "HubException: ";
  const at = text.lastIndexOf(marker);
  if (at >= 0) return text.slice(at + marker.length);
  return cutOff.test(text) ? droppedWords : text;
}
