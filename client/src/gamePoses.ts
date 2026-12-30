// Every mini-game's scene in the poses its moving parts really take, built and moved by the game's own code: what the tests of flicker (gameFights.test.ts) look
// at. Each pose is shown in turn, from the start.
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Camera } from "@babylonjs/core/Cameras/camera";
import type { Engine } from "@babylonjs/core/Engines/engine";
import type { Scene } from "@babylonjs/core/scene";
import mapSource from "../../src/Pspsps.Domain/Rooms/IslandMap.json?raw";
import type { Outfit } from "./cat";
import { CartRun, type CartKey } from "./cartRun";
import { RideScene } from "./cartRunScene";
import { carryLimit, CatnipHaul, leftmost } from "./catnip";
import { CatnipScene, flightSpot } from "./catnipScene";
import { DojoScene } from "./dojoScene";
import { DojoSession } from "./dojoSession";
import { elementSetUps } from "./elementPoses";
import { IslandFlight, metre, right, up } from "./flight";
import { flightLevels } from "./flightLevels";
import { FlightScene } from "./flightScene";
import { HerdRound, lineups } from "./herding";
import { HerdingScene } from "./herdingScene";
import { drawIsland } from "./islandScene";
import { PawFourScene, tableCatId } from "./pawFourScene";
import { PawFourSession } from "./pawFourSession";
import { ingredients, type Pizza } from "./pizza";
import { PizzaScene } from "./pizzaScene";
import { PizzaSession } from "./pizzaSession";
import { crashTicks, finishLine, segment, segments, startSled } from "./slide";
import { SlideScene, summer, winter } from "./slideScene";
import { sledColours, type SledNow } from "./slideSession";
import { hold, keyA, keyD, keyS, keyW, SurfRide, type Mode } from "./surf";
import { topOf } from "./surfControls";
import { SurfScene } from "./surfScene";
import { type Floater, TubeRide, widths } from "./tube";
import { TubeScene } from "./tubeScene";
import type { CardView, DojoScreen, DuelView, MapPlaceView, PawFourView } from "./types";

export interface GamePose {
  name: string;
  /** The scene it is shown in, when the game makes one of its own. */
  scene?: Scene;
  show(): void | Promise<void>;
}

export type GameSetUp = (scene: Scene, model: AssetContainer, aspect: number) => GamePose[];

const plain: Outfit = { fur: "Orange", hat: null, collar: null };

/** Every cat in <scene> stopped <part> of the way through the clip it plays (0 to 1). */
export function stopCats(scene: Scene, part: number): void {
  for (const group of scene.animationGroups) {
    if (!group.isStarted) continue;
    group.goToFrame(group.from + (group.to - group.from) * part);
    group.pause();
  }
}

function steps(step: (seconds: number) => void, seconds: number): void {
  for (let t = 0; t < seconds - 1e-9; t += 0.02) step(0.02);
}

const cartRun: GameSetUp = (scene, model) => {
  const ride = new RideScene(scene, model, plain);
  const pose = (name: string, keys: readonly CartKey[], after: number, { seed = 7, before = 0.1, still = true } = {}): GamePose => ({
    name,
    show: () => {
      const run = new CartRun(seed);
      steps((s) => run.step(s), before);
      for (const key of keys) run.press(key);
      steps((s) => run.step(s), after);
      ride.update(run, still);
    },
  });
  const nearBend = (seed: number): number => (new CartRun(seed).nextBend?.inSeconds ?? 0) - 0.7;
  return [
    pose("at the start", [], 0), pose("rattling along", [], 0.35, { still: false }), pose("before a left bend", [], 0, { seed: 7, before: nearBend(7) }),
    pose("before a right bend", [], 0, { seed: 3, before: nearBend(3) }),
    pose("leaning left", ["left"], 0.5), pose("leaning right", ["right"], 0.6), pose("leaning on", ["up"], 0.6), pose("leaning back", ["down"], 0.6),
    pose("jumping", ["jump"], 0.3), pose("spinning", ["jump", "left"], 0.3), pose("half spun", ["jump", "right"], 0.42), pose("flipping", ["down", "jump"], 0.24), pose("upside down", ["down", "jump"], 0.52),
    pose("in a handstand", ["up", "up"], 0.5), pose("running on the rails", ["down", "down"], 0.5), pose("leaping", ["jump", "up"], 0.3), pose("slamming", ["jump", "down"], 0.5),
    pose("surfing round", ["up", "left"], 0.4), pose("grinding", ["down", "right"], 0.4),
    pose("thrown sideways", ["right"], 2.8), pose("lying over", ["left"], 3.6), pose("pitched on", ["up"], 3.1), pose("fallen back", ["down"], 3.4), pose("climbing back", ["right"], 4.1),
  ];
};

const pizzaRush: GameSetUp = (scene, model, aspect) => {
  const kitchen = new PizzaScene(scene, model, plain);
  kitchen.fit(aspect);
  const calls = { start: () => Promise.resolve(undefined), finish: () => Promise.resolve({ coins: 0, totalCoins: 0 }) };
  const session = new PizzaSession(calls, { getItem: () => null, setItem: () => undefined }, () => 1);
  session.act();
  steps((s) => session.tick(s), 1.2);
  let id = 100;
  const spots = [[-0.45, -0.3], [0.1, -0.5], [0.5, -0.1], [-0.2, 0.15], [0.35, 0.45], [-0.55, 0.4], [0, 0], [0.6, 0.35]] as const;
  const kinds = ["seaweed", "shrimp", "squid", "fish"] as const;
  const pose = (name: string, elapsed: number, pizza: Partial<Pizza>, held?: (typeof ingredients)[number], over = false): GamePose => ({
    name,
    show: () => {
      session.shift.elapsed = elapsed;
      session.shift.pizza = { id: id++, sauce: undefined, amount: 0, cheese: false, placed: [], progress: 0.5, ...pizza };
      session.held = held && { kind: held, at: over ? { x: -9 + session.shift.pizza.progress * 18, z: 0.9 } : { x: -3, z: -0.8 } };
      kitchen.update(session);
    },
  });
  const all = spots.map(([x, y], n) => ({ kind: kinds[n % kinds.length] ?? "fish", x, y }));
  // Every kind on every kind, whichever came first, on up to five of it.
  const heaps = (deep: number): Pizza["placed"] => kinds.flatMap((low, row) => kinds.flatMap((high, column) =>
    [...Array.from({ length: deep }, () => low), high].map((kind, n) => ({ kind, x: column * 0.42 - 0.63 + n * 0.02, y: row * 0.42 - 0.63 + n * 0.015 }))));
  return [
    pose("dough alone", 0, { progress: 0.2 }), pose("sauce poured", 0.31, { sauce: "sauce", amount: 0.5 }, "sauce", true), pose("a finished pizza", 0.77, { sauce: "sauce", amount: 1, cheese: true, placed: all, progress: 0.55 }),
    ...[1, 2, 5].map((deep) => pose(`each topping on ${deep} of each`, 0.5, { sauce: "sauce", amount: 1, cheese: true, placed: heaps(deep), progress: 0.5 })),
    pose("one with hot sauce", 1.13, { sauce: "hot", amount: 1, cheese: true, placed: all.toReversed(), progress: 0.8 }),
    ...ingredients.map((kind, n) => pose(`${kind} in the paw`, 1.5 + n * 0.17, { sauce: "sauce", amount: 1, cheese: n % 2 === 0, placed: all.slice(0, n), progress: 0.3 + n * 0.08 }, kind)),
  ];
};

const tubeTow: GameSetUp = (scene, model) => {
  const wake = new TubeScene(scene, model, plain);
  const kinds = Object.keys(widths) as Floater[];
  const pose = (name: string, change: (ride: TubeRide) => void, turn = 0): GamePose => ({
    name,
    show: () => {
      const ride = new TubeRide(7);
      ride.elapsed = 0.4 + turn * 0.23;
      ride.travelled = 3.1 + turn * 7.7;
      ride.items = kinds.map((kind, n) => ({ id: n + 1, kind, x: ((n * 2 + turn * 3) % 9) - 4, z: 7 + ((n * 4 + turn) % 9) * 1.6, done: false }));
      change(ride);
      wake.update(ride);
    },
  });
  return [
    pose("towed along", () => undefined), pose("swung left", (ride) => (ride.angle = -0.7), 1), pose("swung right", (ride) => (ride.angle = 0.85), 2),
    pose("jumping", (ride) => (ride.jumping = 0.37), 3), pose("jumping, swung out", (ride) => { ride.jumping = 0.2; ride.angle = 0.5; }, 4),
    pose("spilled", (ride) => (ride.safe = 1.3), 5), pose("out past the wake", (ride) => (ride.angle = 0.35), 6),
  ];
};

/** The course's kinds of segment, each once and then over again. */
const everyKind = Array.from({ length: segments }, (_, n) => (n % 24));

const alpineSlide = (look: typeof summer): GameSetUp => (scene, model, aspect) => {
  const slide = new SlideScene(scene, model, () => plain, true, look);
  slide.camera.fovMode = aspect < 1 ? Camera.FOVMODE_HORIZONTAL_FIXED : Camera.FOVMODE_VERTICAL_FIXED;
  const pose = (name: string, at: number, change: (sled: SledNow["sled"], seat: number) => void = () => undefined, tick = 0): GamePose => ({
    name,
    show: () => {
      slide.setTrack(everyKind);
      const sleds = [0, 1, 2, 3].map((seat): SledNow => {
        const sled = { ...startSled(seat, 4), s: at * segment + seat * 420 };
        change(sled, seat);
        return { cat: { playerId: `cat${seat}`, name: "", seat, steers: [], finishTick: -1, place: 0, coins: 0, left: false }, sled, colour: sledColours[seat] ?? "#d9453c", you: seat === 1 };
      });
      // Each sled is eased to where it is.
      for (let n = 0; n < 40; n++) slide.update(sleds, 1.3, tick);
    },
  });
  return [
    pose("at the start", 0), ...[1.2, 4.4, 7.3, 10.6, 13.4, 16.4, 19.3, 22.6, 37.2, 58.7].map((at) => pose(`${at} segments down`, at)),
    pose("thrown off", 30.5, (sled, seat) => { if (seat < 3) sled.down = crashTicks - seat * 9; }),
    pose("nearing the finish", segments - 5.5), pose("over the line", segments - 3, (sled) => { sled.s = finishLine + 30; sled.finishTick = 100; }, 160),
  ];
};

const surfing: GameSetUp = (scene, model, aspect) => {
  const surf = new SurfScene(scene, model, plain);
  const pose = (name: string, mode: Mode, ticks: number, move: (tick: number) => { x: number; y: number; buttons: number }, change: (ride: SurfRide) => void = () => undefined): GamePose => ({
    name,
    show: () => {
      const ride = new SurfRide(mode, 7);
      for (let tick = 0; tick < ticks; tick++) ride.step({ tick, ...move(tick) });
      change(ride);
      surf.frame(aspect, ride.px / 100, topOf(ride));
      surf.update(ride);
    },
  });
  const along = () => ({ x: 560, y: 300, buttons: hold });
  const riding = (ride: SurfRide): void => { ride.phase = "riding"; };
  const trick = (type: string, frame = 3) => (ride: SurfRide): void => { riding(ride); ride.trickType = type; ride.trickFrame = frame; };
  const inTheAir = (type: string, frame: number) => (ride: SurfRide): void => { trick(type, frame)(ride); ride.onWater = false; ride.py = ride.waterY - 7000; ride.rotation = 6000; };
  const ice = (ride: SurfRide): void => {
    riding(ride);
    ride.ice.forEach((block, n) => { block.shown = true; block.x = 56000 + n * 26000 - ride.ripplesX; block.y = 27000 + n * 4000 - ride.ripplesY; });
    ride.sharkOn = true;
    ride.sharkX = ride.px - 22000;
  };
  return [
    pose("dropping in", "freestyle", 12, along), pose("riding the face", "freestyle", 60, along), pose("low on the face", "freestyle", 48, () => ({ x: 480, y: 420, buttons: hold })),
    pose("in the barrel", "freestyle", 60, along, (ride) => { riding(ride); ride.waveX = ride.px - 48000 - 9000; ride.inTube = true; }),
    pose("the curl near", "freestyle", 60, along, (ride) => { riding(ride); ride.waveX = ride.px - 48000 - 30000; }),
    pose("waving", "lesson", 60, along, trick("wave")), pose("lying back", "lesson", 60, along, trick("lie")), pose("in a handstand", "lesson", 60, along, trick("hand")), pose("dancing", "lesson", 60, along, trick("dance")),
    pose("spinning in the air", "freestyle", 60, along, inTheAir("wave^", 3)), pose("a flip", "freestyle", 60, along, inTheAir("none", 1)),
    pose("wiping out", "freestyle", 60, along, (ride) => { ride.phase = "wipeout"; ride.phaseFrame = 9; }), pose("wiped out", "freestyle", 60, along, (ride) => { ride.phase = "wipeout"; ride.phaseFrame = 22; }),
    pose("among the ice", "survival", 90, along, ice), pose("tricks on the way", "competition", 160, (tick) => ({ x: 600, y: 200 + (tick % 50) * 5, buttons: hold | ([keyW, keyA, keyS, keyD][Math.floor(tick / 40)] ?? 0) }), riding),
  ];
};

const islandFlight = (level: number): GameSetUp => (scene, model, aspect) => {
  const picture = new FlightScene(scene, model, plain);
  const place = flightLevels[level];
  if (!place) throw new RangeError(`no level ${level}`);
  const flight = new IslandFlight([...flightLevels]);
  // The level's own start: a flight begins at the first, and the next from its pad.
  (flight as unknown as { begin(level: number): void }).begin(level);
  let seconds = 0;
  const pose = (name: string, x: number, change: (flight: IslandFlight) => void = () => undefined): GamePose => ({
    name,
    show: () => {
      flight.x = x * metre;
      flight.y = 5.5 * metre;
      flight.vx = 900;
      flight.vy = 300;
      flight.onGround = false;
      flight.phase = "flying";
      flight.burning = up | right;
      flight.levelTick = Math.round(x * 3);
      change(flight);
      seconds += 1;
      picture.update(flight, flight, 1, aspect, seconds, []);
    },
  });
  const length = place.length / 10;
  return [
    pose("before take-off", place.start[0] / 10, (now) => { now.y = (place.start[1] / 10) * metre; now.onGround = true; now.burning = 0; now.vx = 0; now.vy = 0; }),
    ...Array.from({ length: Math.ceil(length / 13) }, (_, n) => pose(`${n * 13 + 8} metres on`, n * 13 + 8)),
    pose("under the parachute", length / 2, (now) => { now.phase = "chute"; now.burning = 0; }), pose("over the pad", (place.pad[0] + place.pad[1]) / 20, (now) => { now.y = (place.pad[2] / 10 + 1.5) * metre; now.vx = -900; }),
  ];
};

const herding: GameSetUp = (scene, model, aspect) => {
  const field = new HerdingScene(scene, model, plain);
  field.fit(aspect);
  const seen = new Set<string>();
  // A round of every mix of frogs.
  const seeds = Array.from({ length: 60 }, (_, n) => n + 1).filter((seed) => {
    const mix = new HerdRound(seed).frogs.map(({ kind }) => kind).sort((a, b) => a.localeCompare(b)).join();
    return seen.has(mix) ? false : seen.add(mix);
  }).slice(0, lineups.length);
  const pose = (name: string, seed: number, hopped: number): GamePose => ({
    name,
    show: () => {
      const round = new HerdRound(seed);
      round.ticks = 20;
      round.elapsed = 1.1;
      round.moveCat({ x: 300 + seed * 9, y: 190 + seed * 7 });
      round.frogs.forEach((frog, n) => {
        frog.facing = n * 0.7;
        if (n % 2 === 0) frog.hoppedAt = 20 - ((n + hopped) % 6);
        // Two are home.
        if (n >= 8) Object.assign(frog, { x: 285 + n * 3, y: 262 - (n - 8) * 24 });
      });
      field.update(round, 0.02);
    },
  });
  return seeds.map((seed, n) => pose(`mix ${n + 1}`, seed, n));
};

const catnipHaul: GameSetUp = (scene, model, aspect) => {
  const yard = new CatnipScene(scene, model, plain);
  yard.fit(aspect);
  const kinds = ["sack", "anvil", "fish", "pot", "life"] as const;
  const pose = (name: string, x: number, carrying: number, total: number, change: (game: CatnipHaul) => void = () => undefined): GamePose => ({
    name,
    show: () => {
      const game = new CatnipHaul(1);
      Object.assign(game, { x, carrying, total, elapsed: 3 + carrying * 0.31 });
      change(game);
      yard.update({ ...game, x: x - 0.05 } as CatnipHaul);
      yard.update(game);
    },
  });
  const flying = (from: number) => (game: CatnipHaul): void => {
    game.inAir = kinds.map((kind, id) => ({ id: id + from * 10, kind, land: id * 1.6 - 3.4, thrownAt: game.elapsed - 0.15 - ((id + from) % 5) * 0.36, flight: 2 }));
  };
  return [
    pose("waiting", 0, 0, 0), pose("running with one", 2, 1, 3, flying(1)), pose("with two", -1, 2, 8, flying(2)), pose("with three", 1, 3, 14, flying(3)), pose("with four", -3, 4, 22, flying(4)),
    pose("a full load", 0.5, carryLimit, 30, flying(0)),
    // Each of four in turn, for they fly at four depths, across the second sack in the cat's paws.
    ...[4, 5, 6, 7].map((id) => pose(`a sack flying by the load, ${id}`, 0, 4, 5, (game) => {
      const thing = { id, kind: "sack" as const, land: 1, thrownAt: game.elapsed - 1.45, flight: 2 };
      game.inAir = [thing];
      game.x = flightSpot(thing, game.elapsed).x;
    })), pose("stacking", leftmost, 3, 29), pose("flat out", 1, 0, 9, (game) => { game.down = 1; }),
  ];
};

const pawFour: GameSetUp = (scene, model, aspect) => {
  const table = new PawFourScene(scene, model, () => plain);
  table.fit(aspect);
  const empty = ".".repeat(42);
  const view = (more: Partial<PawFourView> = {}): PawFourView => ({
    table: 0, redId: "me", redName: "Me", yellowId: tableCatId, yellowName: "Table Cat", cells: empty, turn: "r", state: "playing", winnerId: null, line: [], version: 1, idleSeconds: 0, pays: [], ...more,
  });
  const calls = { sit: () => Promise.resolve(view()), invite: () => Promise.resolve(view()), drop: () => Promise.resolve(view()), leave: () => Promise.resolve(undefined) };
  let version = 1;
  const pose = (name: string, shown: Partial<PawFourView>, before?: Partial<PawFourView>, seconds = 1, column = 3): GamePose => ({
    name,
    show: () => {
      const session = new PawFourSession("me", 0, calls);
      if (before) session.show(view({ ...before, version: version++ }));
      session.show(view({ ...shown, version: version++ }));
      session.column = column;
      session.tick(seconds);
      table.update(session);
    },
  });
  const some = `ryyrryr${"yrryyry"}${"r.yrr.y"}${"..ry..."}${".".repeat(14)}`;
  const full = "rryyrryyyrryyrrryyrryyyrryyrrryyrryyyrryyr";
  return [
    pose("an empty board", {}), pose("a few pieces", { cells: some }, undefined, 0.4, 1), pose("a full board", { cells: full, turn: "y" }),
    ...[0.12, 0.25, 0.38].map((t) => pose(`a piece ${t} seconds into its fall`, { cells: `r${empty.slice(1)}`, turn: "y" }, {}, t)),
    pose("won", { cells: some, state: "won", winnerId: "me", line: [0, 3, 4, 6] }, undefined, 0.2), pose("lost", { cells: some, state: "won", winnerId: tableCatId, line: [1, 2, 5, 7] }, undefined, 0.6),
  ];
};

const dojoDuel: GameSetUp = (scene, model) => {
  const hall = new DojoScene(scene, model, "me", () => plain);
  const card = (id: number, element: CardView["element"], colour: CardView["colour"] = "blue"): CardView => ({ id, element, value: 5, colour, power: "" });
  const duel = (more: Partial<DuelView>): DuelView => ({
    state: "playing", kind: "mat", opponentId: "bo", opponentName: "Bo", hand: [], won: [], theirWon: [], picked: false, theyPicked: false, round: 1, secondsLeft: 20, last: null, result: 0, barred: "",
    lowWins: false, changed: false, version: 1, bonus: 0, theirBonus: 0, ...more,
  });
  let next = duel({});
  const screen = (): Promise<DojoScreen> => Promise.resolve({ view: next, wins: 0, isNinja: false, belt: null, nextBelt: "White", nextAt: 5, senseiOpen: false });
  const pose = (name: string, more: Partial<DuelView>, seconds = 0): GamePose => ({
    name,
    show: async () => {
      const session = new DojoSession({ open: screen, sit: screen, look: screen, play: screen, leave: () => Promise.resolve(undefined) });
      next = duel({ ...more, last: null });
      await session.sit("mat");
      next = duel(more);
      await session.news();
      session.tick(seconds);
      hall.update(session);
    },
  });
  const round = (mine: CardView, theirs: CardView, result: number) => ({
    round: 2, last: { number: 1, mine, mineElement: mine.element, mineValue: 5, theirs, theirElement: theirs.element, theirValue: 9, result, mineLate: false, theirsLate: false },
  });
  return [
    pose("sitting", {}), pose("cards face down", { picked: true, theyPicked: true }), pose("the student", { kind: "practice", opponentId: "student" }), pose("the Sensei", { kind: "sensei", opponentId: "sensei", theyPicked: true }),
    pose("cards turning", round(card(1, "fire", "red"), card(2, "snow"), 1), 0.2), pose("cards nearly turned", round(card(1, "water", "yellow"), card(2, "fire", "green"), 1), 0.4),
    pose("fire bursting", round(card(1, "fire", "orange"), card(2, "snow", "purple"), 1), 0.8), pose("water bursting", round(card(1, "water", "green"), card(2, "fire", "red"), 1), 1.1),
    pose("snow bursting", round(card(1, "water", "blue"), card(2, "snow", "yellow"), -1), 1.7), pose("a tie", round(card(1, "snow", "red"), card(2, "snow", "orange"), 0), 1),
  ];
};

const worldMap: GameSetUp = (given) => {
  const places = (JSON.parse(mapSource) as (Omit<MapPlaceView, "roomId" | "name"> & { room: string | null })[]).map((place): MapPlaceView => ({ ...place, name: place.id, roomId: place.room }));
  const engine = given.getEngine() as Engine;
  const island = drawIsland({ engine, frame: () => undefined, fresh: () => undefined, stale: () => false, dispose: () => undefined }, places);
  engine.stopRenderLoop();
  const scene = engine.scenes.at(-1);
  const pose = (name: string, zoom: number, cx: number, cy: number): GamePose => ({ name, scene, show: () => island.view({ zoom, cx, cy }) });
  return [pose("the whole island", 1, 50, 50), ...[1, 3, 5].flatMap((down) => [1, 3, 5].map((across) => pose(`zoomed in at ${across}, ${down}`, 3, (across * 100) / 6, (down * 100) / 6)))];
};

/** The games drawn in 3D and the world map, by name. The binoculars are drawn flat on a 2D canvas, back to front, and the DJ mixer is the page's own buttons: neither has depth to fight over. */
export const gameSetUps: Readonly<Record<string, GameSetUp>> = {
  "Mine Cart Run": cartRun, "Pizza Rush": pizzaRush, "Tube Tow": tubeTow, "Alpine Slide": alpineSlide(summer), "Alpine Slide in winter": alpineSlide(winter), Surfing: surfing,
  ...Object.fromEntries(flightLevels.map(({ id }, level) => [`Island Flight, ${id}`, islandFlight(level)])),
  Herding: herding, "Catnip Haul": catnipHaul, "Paw Four": pawFour, "the Dojo's duel": dojoDuel, ...elementSetUps, "the world map": worldMap,
};
