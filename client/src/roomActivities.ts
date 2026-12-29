import type { ForageView, PropView } from "./types";

const actions: Record<string, string> = {
  "map-board": "Read the town map",
  piano: "Play the café piano",
  "potting-bench": "Water the seedlings",
  "rod-rack": "Take a fishing rod",
  "cove-binoculars": "Look through the binoculars",
  "pear-tree": "Pick a pear",
  "packing-crate": "Pack the pears",
  mirror: "Try on an outfit",
  "tunnel-cart": "Ride the mine cart",
  "dock2-speedboat": "Ride a tube behind the boat",
  "cove-surf-spot": "Go surfing",
  "beacon-jetpack": "Fly the jetpack",
  "dojo-new-gate": "Duel with cards",
  "pizza-conveyor": "Make pizzas",
  "books2-game-table": "Play Paw Four",
  "agents-briefing-table": "Play Paw Four",
  "agents-grid-table": "Play Paw Four",
  "glade-feast-table": "Play Paw Four",
  "cafe2-sack-trolley": "Unload the catnip truck",
  "field-mushrooms": "Pick mushrooms",
  "club-dj-stage": "Play at the DJ booth",
  "dojo-fire-closed": "Try the Fire Dojo's door",
  "dojo-water-closed": "Try the Water Dojo's door",
  "snow-forts-table": "Play Snow Forts",
  "fire-stones-table-2": "Play Fire Stones for two",
  "fire-stones-table-3": "Play Fire Stones for three",
  "fire-stones-table-4": "Play Fire Stones for four",
  "fire-stones-board-2": "Play Fire Stones for two",
  "fire-stones-board-3": "Play Fire Stones for three",
  "fire-stones-board-4": "Play Fire Stones for four",
  "cascade-table-2": "Race Cascade Run for two",
  "cascade-table-3": "Race Cascade Run for three",
  "cascade-table-4": "Race Cascade Run for four",
  "peaks-slide-start-1": "Ride the alpine slide, run 1 (for two)",
  "peaks-slide-start-2": "Ride the alpine slide, run 2 (for two)",
  "peaks-slide-start-3": "Ride the alpine slide, run 3 (for three)",
  "peaks-slide-start-4": "Ride the alpine slide, run 4 (for four)",
  "peaks3-start-1": "Ride the alpine slide, run 1 (for two)",
  "peaks3-start-2": "Ride the alpine slide, run 2 (for two)",
  "peaks3-start-3": "Ride the alpine slide, run 3 (for three)",
  "peaks3-start-4": "Ride the alpine slide, run 4 (for four)",
  "summit-table": "Play Summit Siege",
  "tusk-table": "Fight Tusk",
  "fire-sensei-dais": "Talk to the Sensei",
  "water-cave-dais": "Talk to the Sensei",
  "petshop-adopt-stand": "Adopt a frog",
  "petshop-food-machine": "Buy pet food",
  "petpark-trough": "Let your frog eat at the trough",
  "petpark-slide": "Send your frog down the slide",
  "petpark-zip-tower": "Send your frog down the zip line",
  "petpark-tree-house": "Let your frog nap in the hollow tree",
  "petpark-hydrant": "Wash your frog at the hydrant",
  "hotel-snack-table": "Let your frog eat at the snack table",
  "hotel-pet-bed": "Let your frog nap in the bed",
  "hotel-step-board": "Send your frog up on the step board",
  "hotel-treadmill": "Let your frog run on the treadmill",
  "hotel-grooming-chair": "Groom your frog in the chair",
  "hotel-grooming-recliner": "Groom your frog in the recliner",
  "hotel-roof-booth": "Let your frog eat at the booth",
  "hotel-roof-bench": "Let your frog eat at the long table",
  "hotel-roof-daybed": "Let your frog nap on the sofa bed",
  "hotel-roof-pool": "Let your frog wash in the pool",
  "hotel-roof-dj-table": "Let your frog play at the DJ table",
  "petpark-herding-pen": "Herd frogs into the pen",
  "village2-tour-booth": "Visit the tour booth",
};

/** The kinds of the tables of Paw Four: the game tables, the Command Room's briefing tables (the old one, and the one up its blue steps) and the Wildpaw Glade's feast table (RoomDefinition.GameTables). */
const pawFourTables = new Set(["books2-game-table", "agents-briefing-table", "agents-grid-table", "glade-feast-table"]);

/** Which of the room's tables of Paw Four <prop> is, as the server numbers them (RoomDefinition.GameTables): its place among them in the room's order. Undefined for anything else. */
export function pawFourTableOf(prop: PropView, props: readonly PropView[]): number | undefined {
  if (!pawFourTables.has(prop.kind)) return undefined;
  const index = props.filter((p) => pawFourTables.has(p.kind)).findIndex((p) => p.x === prop.x && p.z === prop.z);
  return Math.max(0, index);
}

/** The kinds of the fire dojo's tables of Fire Stones, for two, three and four cats, and the older tables (RoomDefinition.FireTableSeats). */
const fireTables = new Set([
  "fire-stones-board-2", "fire-stones-board-3", "fire-stones-board-4", "fire-stones-table-2", "fire-stones-table-3", "fire-stones-table-4",
]);

/**
 * Which of the room's tables of Fire Stones <prop> is, as the server numbers them (RoomDefinition.FireTables): its place
 * among the room's tables of any size, in the room's order. Undefined for anything else.
 */
export function fireTableOf(prop: PropView, props: readonly PropView[]): number | undefined {
  if (!fireTables.has(prop.kind)) return undefined;
  const index = props.filter((p) => fireTables.has(p.kind)).findIndex((p) => p.x === prop.x && p.z === prop.z);
  return Math.max(0, index);
}

/** The kinds of the water dojo's tables of Cascade Run, for two, three and four cats (RoomDefinition.WaterTableSeats). */
const waterTables = new Set(["cascade-table-2", "cascade-table-3", "cascade-table-4"]);

/** Which of the room's tables of Cascade Run <prop> is, as the server numbers them (RoomDefinition.WaterTables). Undefined for anything else. */
export function waterTableOf(prop: PropView, props: readonly PropView[]): number | undefined {
  if (!waterTables.has(prop.kind)) return undefined;
  const index = props.filter((p) => waterTables.has(p.kind)).findIndex((p) => p.x === prop.x && p.z === prop.z);
  return Math.max(0, index);
}

/** Which run of the Alpine Slide starts at a prop of <kind> (1 to 4: RoomDefinition.SlideRunOf); undefined for anything else. */
export function slideRunOf(kind: string): number | undefined {
  const run = /^peaks(?:-slide|3)-start-([1-4])$/.exec(kind)?.[1];
  return run === undefined ? undefined : Number(run);
}

/** Which of the room's tables of Summit Siege <prop> is, as the server numbers them (RoomDefinition.SnowTables). Undefined for anything else. */
export function snowTableOf(prop: PropView, props: readonly PropView[]): number | undefined {
  if (prop.kind !== "summit-table") return undefined;
  const index = props.filter((p) => p.kind === "summit-table").findIndex((p) => p.x === prop.x && p.z === prop.z);
  return Math.max(0, index);
}

/** Which of the room's places to fight Tusk <prop> is, as the server numbers them (RoomDefinition.TuskTables). Undefined for anything else. */
export function tuskTableOf(prop: PropView, props: readonly PropView[]): number | undefined {
  if (prop.kind !== "tusk-table") return undefined;
  const index = props.filter((p) => p.kind === "tusk-table").findIndex((p) => p.x === prop.x && p.z === prop.z);
  return Math.max(0, index);
}

// The things there that are not open yet, and what a cat that tries one is told: the same for every cat.
const comingSoon: Record<string, string> = {
  "dojo-fire-closed": "The Fire Dojo opens soon.",
  "dojo-water-closed": "The Water Dojo opens soon.",
  "snow-forts-table": "Snow Forts opens soon.",
};

/** What a cat that tries <kind> is told when it is not open yet (the Dojo's shut fire and water doors, the Snow Forts table); none for anything else. */
export function notOpenYet(kind: string): string | undefined {
  return Object.hasOwn(comingSoon, kind) ? comingSoon[kind] : undefined;
}

/**
 * How far past a prop's edge the server lets a cat use it, in metres, where it has a rule (MushroomPatches.Reach); the rest
 * it lets a cat use from anywhere in their room.
 */
export const serverReach: Record<string, number> = {
  "field-mushrooms": 1.5,
};

/** How far past <prop>'s edge a cat may be sent to use it: a hair inside the server's reach, which it measures itself; undefined where it has none. */
export function usedFrom(prop: PropView): number | undefined {
  return Object.hasOwn(serverReach, prop.kind) ? (serverReach[prop.kind] ?? 0) - 0.01 : undefined;
}

export function activityName(prop: PropView): string | undefined {
  return Object.hasOwn(actions, prop.kind) ? actions[prop.kind] : undefined;
}

const numbering: Record<string, string> = {
  "pear-tree": "from tree", "books2-game-table": "at table", "agents-briefing-table": "at table", "agents-grid-table": "at table", "glade-feast-table": "at table", "field-mushrooms": "from patch", "summit-table": "at table",
};

/** Whether <a> and <b> are numbered together: the same kind, or both tables of Paw Four. */
const alike = (a: string, b: string) => a === b || (pawFourTables.has(a) && pawFourTables.has(b));

/** What the activity's keyboard button says: its action, with its number among the room's like props when there are several. */
export function activityLabel(prop: PropView, props: readonly PropView[]): string | undefined {
  const name = activityName(prop);
  if (!name) return undefined;
  const same = props.filter((p) => alike(p.kind, prop.kind));
  if (same.length < 2) return name;
  const word = Object.hasOwn(numbering, prop.kind) ? numbering[prop.kind] : "no.";
  return `${name} ${word} ${same.indexOf(prop) + 1}`;
}

/** The player's planting and harvest during this room visit. Neither activity spends or awards currency. */
export class RoomActivities {
  private picked = new Set<PropView>();
  private carrying = false;
  private packed = 0;
  private blossoms = 0;

  stage(prop: PropView): number {
    if (prop.kind === "pear-tree") return Number(this.picked.has(prop));
    if (prop.kind === "packing-crate") return this.packed;
    if (prop.kind === "potting-bench") return this.blossoms;
    return 0;
  }

  tend(prop: PropView, treeCount: number): string {
    if (prop.kind === "potting-bench") {
      this.blossoms = (this.blossoms + 1) % 4;
      switch (this.blossoms) {
        case 1: return "The first daisy opened.";
        case 2: return "Two daisies in bloom.";
        case 3: return "All three daisies are in bloom!";
        default: return "Fresh seedlings are ready to water.";
      }
    }
    if (prop.kind === "pear-tree") {
      if (this.carrying) return "Put your pear in the wooden crate first.";
      if (this.picked.has(prop)) return "This tree is picked. Try another tree.";
      this.picked.add(prop);
      this.carrying = true;
      return "One ripe pear! Carry it to the packing crate.";
    }
    if (prop.kind !== "packing-crate") throw new Error("Unknown gardening activity");
    if (this.packed === treeCount && treeCount > 0) {
      this.packed = 0;
      this.picked.clear();
      return "Crate shipped! A new harvest is ready.";
    }
    if (!this.carrying) return "Pick a golden pear for the crate.";
    this.carrying = false;
    this.packed++;
    return this.packed === treeCount ? "The crate is full! Tap it to ship the harvest." : `Pears packed: ${this.packed} of ${treeCount}.`;
  }
}

/** A spot on the floor, as the room draws it. */
interface Spot {
  x: number;
  z: number;
}

/**
 * The mushroom patches the player picked, and when each grows back, by where the room draws them (the server decides;
 * this only draws them): a picked patch shows bare stalks (stage 1), small caps from halfway (stage 2), and full caps once
 * grown back (stage 0). The server's list (replace) is the truth: it holds what was picked in any world or tab.
 */
export class MushroomPicks {
  private readonly growing = new Map<string, { picked: number; back: number }>();

  /**
   * The patch at <spot> grows back in <growsBackIn> seconds from <now> (page milliseconds), of <growBack> in all (its
   * pick was that much earlier).
   */
  picked(spot: Spot, growsBackIn: number, now: number, growBack = growsBackIn): void {
    const back = now + growsBackIn * 1000;
    this.growing.set(spotOf(spot), { picked: back - growBack * 1000, back });
  }

  /** Every patch growing back, as the server says at <now>: in place of what this page knew. */
  replace(picks: readonly { spot: Spot; growsBackIn: number; growBack: number }[], now: number): void {
    this.growing.clear();
    for (const pick of picks) this.picked(pick.spot, pick.growsBackIn, now, pick.growBack);
  }

  stage(spot: Spot, now: number): number {
    const growing = this.growing.get(spotOf(spot));
    if (!growing || now >= growing.back) return 0;
    return now >= (growing.picked + growing.back) / 2 ? 2 : 1;
  }

  /** Milliseconds from <now> until a picked patch next looks different; undefined when none will. */
  nextChange(now: number): number | undefined {
    const ahead = [...this.growing.values()].flatMap(({ picked, back }) => [(picked + back) / 2, back]).filter((at) => at > now);
    return ahead.length > 0 ? Math.min(...ahead) - now : undefined;
  }
}

const spotOf = (spot: Spot) => `${spot.x.toFixed(2)},${spot.z.toFixed(2)}`;

/**
 * Where the room draws the patch the server names (its room, its spot in that room): that room's middle in the world
 * (<rooms>: each room drawn, at its place) plus the spot; nowhere when the room isn't drawn here.
 */
export function patchSpot(patch: { roomId: string; x: number; z: number }, rooms: readonly { roomId: string; x: number; z: number }[]): Spot | undefined {
  const room = rooms.find((r) => r.roomId === patch.roomId);
  return room && { x: room.x + patch.x, z: room.z + patch.z };
}

/** Whether a room (alone, or the open world's rooms) has mushroom patches: then the player's picks are asked for. */
export function hasMushrooms(room: { props?: readonly PropView[] | null; chunks?: readonly { props: readonly PropView[] }[] | null }): boolean {
  return [...(room.props ?? []), ...(room.chunks ?? []).flatMap((chunk) => chunk.props)].some((prop) => prop.kind === "field-mushrooms");
}

/** What the player is told of a pick: what it paid, or, for a patch picked lately, when it grows back. */
export function forageMessage(pick: ForageView): string {
  if (pick.coins === 0) return `You picked these already. They grow back in ${Math.ceil(pick.growsBackIn)} seconds.`;
  return `You picked a handful of mushrooms! +${pick.coins} ${pick.coins === 1 ? "coin" : "coins"}`;
}

/** The player's coins after a pick: the server's count, or (from a server that didn't say) <coins> and the pick. */
export function coinsAfterPick(coins: number, pick: ForageView): number {
  return pick.totalCoins ?? coins + pick.coins;
}

/** Play a short original phrase only when someone touches the piano. Release its audio device after the last note. */
let playing = false;
export async function playPiano(): Promise<void> {
  if (playing || typeof AudioContext === "undefined") return;
  const audio = new AudioContext();
  playing = true;
  try {
    await audio.resume();
    const melody = [261.63, 329.63, 392, 440, 392, 329.63];
    await new Promise<void>((done) => {
      melody.forEach((hz, i) => {
        const start = audio.currentTime + i * 0.16;
        const voice = audio.createOscillator();
        const gain = audio.createGain();
        voice.type = "triangle";
        voice.frequency.value = hz;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.1, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
        voice.connect(gain).connect(audio.destination);
        if (i === melody.length - 1) voice.onended = () => done();
        voice.start(start);
        voice.stop(start + 0.31);
      });
    });
  } finally {
    playing = false;
    await audio.close();
  }
}
