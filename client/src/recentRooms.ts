/**
 * What drawing a room made that a room seen again can use again (its paintings, its props' meshes), kept by what it shows:
 * the same key is always the same thing. Only what the last <rooms> different rooms shown used is kept (the one showing
 * among them), so going out through a door and back in makes nothing anew, while a cat wandering the whole world holds
 * no more than a few rooms' worth.
 */
export class RecentRooms<T> {
  private readonly kept = new Map<string, T>();
  // The keys each of the last rooms shown used, by room, the one showing last.
  private readonly used = new Map<string, Set<string>>();
  private showing: Set<string> | undefined;

  constructor(private readonly rooms: number) {}

  /** Room <roomId> starts showing: what none of the last rooms shown (it among them) used is let go. */
  room(roomId: string): void {
    this.showing = this.used.get(roomId) ?? new Set();
    this.used.delete(roomId);
    this.used.set(roomId, this.showing);
    for (const [oldest] of this.used) {
      if (this.used.size <= this.rooms) break;
      this.used.delete(oldest);
    }
    const recent = new Set([...this.used.values()].flatMap((keys) => [...keys]));
    for (const key of [...this.kept.keys()]) {
      if (!recent.has(key)) {
        this.kept.delete(key);
      }
    }
  }

  /** What is kept under <key>, made by <make> if nothing is; the room showing uses it. */
  get(key: string, make: () => T): T {
    let kept = this.kept.get(key);
    if (kept === undefined) {
      kept = make();
      this.kept.set(key, kept);
    }
    this.showing?.add(key);
    return kept;
  }

  /** How many things are kept. */
  get size(): number {
    return this.kept.size;
  }
}
