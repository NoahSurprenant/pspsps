// Fire Stones, Cascade Run and Summit Siege in the poses their moving parts really take, as gamePoses.ts has the other games: moved by what the server sends.
import type { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";
import { RiverScene, windowRows } from "./cascadeScene";
import { CascadeSession, columns, gongRow } from "./cascadeSession";
import type { Outfit } from "./cat";
import { drawnNumerals, FireScene } from "./fireScene";
import { FireSession } from "./fireSession";
import type { GamePose, GameSetUp } from "./gamePoses";
import { SnowScene } from "./snowScene";
import { roleStats, SnowSession } from "./snowSession";
import type {
  CardView, FireCatView, FirePlayView, FireScreen, FireView, SnowmanView, SnowNinjaView, SnowScreen, SnowStepView, SnowView, WaterCatView, WaterScreen, WaterView,
} from "./types";

const plain: Outfit = { fur: "Orange", hat: null, collar: null };
const names = ["Ann", "Bo", "Cy", "Di"];

/** A game's scene and session, as far as a pose needs them. */
interface Played<View> { tell(view: View): Promise<void>; tick(seconds: number): void; draw(): void }

/** A pose <seconds> after the server says <more>, having said <before> for long enough that all had come to rest. */
function posesOf<View>(whole: (more: Partial<View>) => View, { tell, tick, draw }: Played<View>) {
  const settle = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 0.1) {
      tick(0.1);
      draw();
    }
  };
  return (name: string, more: Partial<View>, seconds = 0.05, before?: Partial<View>): GamePose => ({
    name,
    show: async () => {
      if (before) {
        await tell(whole(before));
        settle(4);
      }
      await tell(whole(more));
      draw();
      if (before) {
        tick(seconds);
        draw();
      } else settle(4);
    },
  });
}

const fireStones: GameSetUp = (scene, model, aspect) => {
  // No canvas to draw digits on in a test.
  const numerals = typeof document === "undefined" ? (made: Scene, n: number): Material => new StandardMaterial(`number-${n}`, made) : drawnNumerals();
  const table = new FireScene(scene, model, () => plain, numerals);
  table.fit(aspect);
  const cats = (stones: readonly number[], more: Partial<FireCatView> = {}): FireCatView[] =>
    stones.map((stone, seat) => ({ playerId: names[seat] ?? "", name: names[seat] ?? "", energy: 6, stone, out: false, fighting: false, picked: false, ...more }));
  let version = 1;
  const whole = (more: Partial<FireView>): FireView => ({
    table: 0, seats: more.cats?.length ?? 2, state: "playing", phase: "move", cats: cats([0, 8]), turn: 0, spin: 3, choices: [3, 13], secondsLeft: 99, yourSeat: 0, hand: [], battle: "", battleElement: "",
    last: null, winnerId: null, turnsLeft: 16, version: version++, stones: "dwfsafwsdfswafws", drawn: null, opponents: [], ...more,
  });
  let next = whole({});
  const screen = (): Promise<FireScreen> => Promise.resolve({ view: next, wins: 0, isNinja: true });
  const session = new FireSession({ sit: screen, look: screen, move: screen, pickStone: screen, chooseElement: screen, chooseOpponent: screen, play: screen, leave: () => Promise.resolve(undefined) });
  const pose = posesOf(whole, {
    tell: async (view) => { next = view; await (session.view ? session.news() : session.sit()); }, tick: (seconds) => { session.tick(seconds); }, draw: () => { table.update(session); },
  });
  const card: CardView = { id: 1, element: "fire", value: 5, colour: "red", power: "" };
  const play = (seat: number, change: number): FirePlayView => ({ seat, card, late: false, change, won: change > 0 });
  const four = cats([1, 5, 9, 14]);
  const drawn = (number: number, stone: number): Pick<FireView, "drawn"> => ({ drawn: { number, seat: 0, stone, numbers: [1, 2, 3, 4, 5, 6] } });
  return [
    pose("waiting", { state: "waiting", phase: "", cats: cats([0]), seats: 4 }), pose("choosing the way", {}), pose("picking a stone", { phase: "stone" }),
    pose("the stones turning over", drawn(1, 2), 0.2, { phase: "stone" }), pose("the numbers up", drawn(2, 4), 1, { phase: "stone" }),
    pose("walking on", { cats: cats([3, 8]), turn: 1, choices: [5, 11] }, 0.25, {}), pose("four at the table", { cats: four, choices: [4, 14] }), pose("sharing a stone", { cats: cats([4, 4, 12, 12]), choices: [1, 7] }),
    pose("four sharing one", { cats: cats([6, 6, 6, 6]), choices: [2, 10] }), pose("a battle", { cats: cats([1, 5, 9, 14], { fighting: true }), phase: "battle", battle: "element", battleElement: "fire", choices: [] }),
    pose("a battle won", { cats: four, last: { number: 1, kind: "element", element: "fire", stone: 1, plays: [play(0, 1), play(1, -1), play(2, 0), play(3, 0)] } }, 0.5, { cats: four }),
    pose("one out", { cats: four.map((cat, seat) => ({ ...cat, out: seat === 2 })), stones: "sdwfsafwsdfswafw" }), pose("over", { state: "over", phase: "", winnerId: "Ann", cats: four, choices: [] }),
  ];
};

const cascadeRun: GameSetUp = (scene, model, aspect) => {
  const river = new RiverScene(scene, model, () => plain);
  river.fit(aspect);
  const cats = (at: readonly (readonly [number, number])[], more: Partial<WaterCatView> = {}): WaterCatView[] =>
    at.map(([row, column], seat) => ({ playerId: names[seat] ?? "", name: names[seat] ?? "", row, column, out: false, swept: false, ...more }));
  const bank = "-0".repeat(columns);
  const stones = ["s1w2f3-0s1w1f2", "w3f1s2w1-0f3s3", "f2s3w1f1w2s2w3"];
  const rows = (back: number): string[] => Array.from({ length: windowRows }, (_, n) => (back + n === 0 || back + n === gongRow ? bank : stones[(back + n) % stones.length] ?? bank));
  let version = 1;
  const whole = (more: Partial<WaterView>): WaterView => ({
    table: 0, seats: more.cats?.length ?? 2, state: "playing", cats: cats([[0, 2], [0, 4]]), back: 0, front: windowRows - 1, rows: rows(more.back ?? 0), msToFall: 99_000, yourSeat: 0, stream: [], last: null, winnerId: null,
    version: version++, ...more,
  });
  let next = whole({});
  const screen = (): Promise<WaterScreen> => Promise.resolve({ view: next, wins: 0, isNinja: true });
  const session = new CascadeSession({ sit: screen, look: screen, move: screen, throwCard: screen, leave: () => Promise.resolve(undefined) });
  const pose = posesOf(whole, {
    tell: async (view) => { next = view; await (session.view ? session.news() : session.sit()); }, tick: (seconds) => { session.tick(seconds); }, draw: () => { river.update(session); },
  });
  const far = gongRow - windowRows + 1;
  const last = { number: 1, seat: 0, card: { id: 1, element: "water" as const, value: 9, power: false }, row: 1, column: 3, outcome: "cleared" as const };
  return [
    pose("waiting", { state: "waiting", cats: cats([[0, 2]]), seats: 4 }), pose("at the start", {}), pose("hopping", { cats: cats([[1, 3], [0, 4]]) }, 0.15, {}), pose("a splash", { last }, 0.2, {}),
    pose("a wide splash", { last: { ...last, number: 2, row: 2 } }, 0.5, {}), pose("a row falling", { back: 1, cats: cats([[2, 3], [2, 4]]) }, 0.3, { cats: cats([[2, 3], [2, 4]]) }),
    pose("the river sliding", { back: 3, cats: cats([[4, 3], [5, 5], [4, 0], [5, 6]]) }, 0.2, { back: 2, cats: cats([[4, 3], [5, 5], [4, 0], [5, 6]]) }),
    pose("nearing the gong", { back: far, cats: cats([[far + 1, 0], [far + 2, 6]]) }), pose("at the gong", { back: far, state: "over", winnerId: "Ann", cats: cats([[gongRow, 3], [far + 2, 5]]) }),
  ];
};

const summitSiege = (boss: boolean): GameSetUp => (scene, model, aspect) => {
  const summit = new SnowScene(scene, model, () => plain);
  summit.fit(aspect);
  const ninja = (role: SnowNinjaView["role"], x: number, y: number, more: Partial<SnowNinjaView> = {}): SnowNinjaView => ({
    playerId: role, name: role, role, x, y, health: roleStats[role].health, maxHealth: roleStats[role].health, meter: 0, cards: 0, reviveCard: true, shield: false, rage: false, stuck: false, left: false, ready: false, ...more,
  });
  const snowman = (id: number, kind: SnowmanView["kind"], x: number, y: number, more: Partial<SnowmanView> = {}): SnowmanView => ({ id, kind, x, y, health: 60, maxHealth: 60, stunned: false, burning: 0, ...more });
  const step = (kind: SnowStepView["kind"], by: SnowStepView["ninja"], of: number, x: number, y: number): SnowStepView => ({ kind, ninja: by, snowman: of, x, y, amount: 5 });
  const three = [ninja("fire", 1, 0), ninja("water", 1, 2), ninja("snow", 1, 4)];
  const foes = boss ? [snowman(9, "tusk", 7, 2, { health: 300, maxHealth: 400 })] : [snowman(1, "brute", 3, 2), snowman(2, "slinger", 7, 4), snowman(3, "lobber", 6, 1), snowman(4, "brute", 5, 3)];
  let version = 1, turns = 1;
  const whole = (more: Partial<SnowView>): SnowView => ({
    table: 0, state: "playing", round: 1, turns, ninjas: three, freeRoles: [], snowmen: foes, msLeft: 99_000, yourRole: "water", yourPlan: null, last: [], won: false, version: version++, ...(boss ? { boss: true } : {}), ...more,
  });
  let next = whole({});
  const screen = (): Promise<SnowScreen> => Promise.resolve({ view: next, wins: 0, isNinja: true });
  const session = new SnowSession({ sit: screen, look: screen, plan: screen, leave: () => Promise.resolve(undefined) });
  const pose = posesOf(whole, {
    tell: async (view) => { next = { ...view, turns: turns++ }; await (session.view ? session.news() : session.sit("water")); }, tick: (seconds) => { session.tick(seconds); }, draw: () => { summit.update(session); },
  });
  const planning = pose("planning", {});
  const hurt = [ninja("fire", 2, 1, { rage: true, health: 9 }), ninja("water", 2, 2, { shield: true, health: 40 }), ninja("snow", 2, 3, { stuck: true, health: 0 })];
  const targets = boss ? [[0, 1], [2, 2], [3, 3], [1, 4], [4, 0], [0, 0]] as const : [[3, 2], [7, 4], [6, 1], [5, 3], [1, 0], [1, 2]] as const;
  const steps = (kind: SnowStepView["kind"]): SnowStepView[] => targets.map(([x, y], n) => step(kind, n % 2 === 0 ? "fire" : "", n % 2 === 0 ? -1 : foes[0]?.id ?? -1, x, y));
  const replays = boss ? ["icicle", "push", "beam", "hit"] as const : ["throw", "card", "hit", "heal"] as const;
  return [
    pose("waiting", { state: "waiting" }), { ...planning, show: async () => { await planning.show(); await session.tap({ x: 2, y: 2 }); summit.update(session); } }, pose("hurt, shielded and stuck", { ninjas: hurt }),
    pose("snowmen dizzy and burning", { snowmen: foes.map((foe, n) => ({ ...foe, stunned: n % 2 === 0, burning: n % 2 })) }),
    pose("walking", { ninjas: [ninja("fire", 2, 1), ninja("water", 2, 3), ninja("snow", 1, 3)], snowmen: boss ? foes : foes.map((foe) => ({ ...foe, y: foe.y - 1 })) }, 0.2, {}),
    ...replays.flatMap((kind) => [0.15, 0.4].map((after) => pose(`${kind}, ${after} seconds on`, { last: steps(kind) }, after, {}))),
    pose("a snowman melting", { snowmen: foes.slice(1) }, 0.4, {}), pose("won", { state: "over", won: true }), pose("lost", { state: "over", won: false }),
    ...(boss ? [pose("the Sensei's power gathered", { senseiPower: 2, senseiElement: "fire" })] : []),
  ];
};

export const elementSetUps: Readonly<Record<string, GameSetUp>> = {
  "Fire Stones": fireStones, "Cascade Run": cascadeRun, "Summit Siege": summitSiege(false), "Tusk's cave": summitSiege(true),
};
