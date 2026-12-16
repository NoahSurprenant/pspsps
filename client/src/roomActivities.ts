import type { ForageView, PropView } from "./types";

const actions: Record<string, string> = {
  "map-board": "Read the town map",
  piano: "Play the café piano",
  "potting-bench": "Water the seedlings",
  "rod-rack": "Take a fishing rod",
  "pear-tree": "Pick a pear",
  "packing-crate": "Pack the pears",
  mirror: "Try on an outfit",
  "tunnel-cart": "Ride the mine cart",
  "dock2-speedboat": "Ride a tube behind the boat",
  "dojo-new-gate": "Duel with cards",
  "pizza-conveyor": "Make pizzas",
  "books2-game-table": "Play Paw Four",
  "cafe2-sack-trolley": "Unload the catnip truck",
  "field-mushrooms": "Pick mushrooms",
  "club-dj-stage": "Play a track",
};

export function activityName(prop: PropView): string | undefined {
  return Object.hasOwn(actions, prop.kind) ? actions[prop.kind] : undefined;
}

const numbering: Record<string, string> = { "pear-tree": "from tree", "books2-game-table": "at table", "field-mushrooms": "from patch" };

/** What the activity's keyboard button says: its action, with its number among the room's like props when there are several. */
export function activityLabel(prop: PropView, props: readonly PropView[]): string | undefined {
  const name = activityName(prop);
  if (!name) return undefined;
  const same = props.filter((p) => p.kind === prop.kind);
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

/**
 * The mushroom patches this tab's cat picked, and when each grows back (the server decides; this only draws them): a
 * picked patch shows bare stalks (stage 1), small caps from halfway (stage 2), and full caps once grown back (stage 0).
 * Kept by spot, across rooms, for as long as the page is open.
 */
export class MushroomPicks {
  private readonly growing = new Map<string, { picked: number; back: number }>();

  /** The patch <prop> was picked at <now> (page milliseconds), and grows back in <growsBackIn> seconds. */
  picked(prop: PropView, growsBackIn: number, now: number): void {
    this.growing.set(spotOf(prop), { picked: now, back: now + growsBackIn * 1000 });
  }

  stage(prop: PropView, now: number): number {
    const growing = this.growing.get(spotOf(prop));
    if (!growing || now >= growing.back) return 0;
    return now >= (growing.picked + growing.back) / 2 ? 2 : 1;
  }

  /** Milliseconds from <now> until a picked patch next looks different; undefined when none will. */
  nextChange(now: number): number | undefined {
    const ahead = [...this.growing.values()].flatMap(({ picked, back }) => [(picked + back) / 2, back]).filter((at) => at > now);
    return ahead.length > 0 ? Math.min(...ahead) - now : undefined;
  }
}

const spotOf = (prop: PropView) => `${prop.x.toFixed(2)},${prop.z.toFixed(2)}`;

/** What the player is told when a pick of mushrooms is paid. */
export function forageMessage(pick: ForageView): string {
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
