/**
 * What drawing a room made that a room seen again can use again (its paintings, its props' meshes), kept by what it shows:
 * the same key is always the same thing. Only what the latest showing of each of the last <rooms> different rooms used is
 * kept (the one showing among them), so going out through a door and back in makes nothing anew, while a cat wandering
 * the whole world, or a room shown again and again in new looks, holds no more than a few rooms' worth.
 */
export class RecentRooms<T> {
  private readonly kept = new Map<string, T>();
  // The keys each of the last rooms shown used, by room, the one showing last.
  private readonly used = new Map<string, Set<string>>();
  private showing: Set<string> | undefined;

  constructor(private readonly rooms: number) {}

  /**
   * Room <roomId> starts showing, afresh: what no recent room's latest showing used is let go. What this room's showing
   * before used is still there for it now, and let go at the next room unless it is used again.
   */
  room(roomId: string): void {
    const before = this.used.get(roomId);
    this.showing = new Set();
    this.used.delete(roomId);
    this.used.set(roomId, this.showing);
    for (const [oldest] of this.used) {
      if (this.used.size <= this.rooms) break;
      this.used.delete(oldest);
    }
    const recent = new Set([...this.used.values(), before ?? []].flatMap((keys) => [...keys]));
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

  /** Lets go of everything kept, <drop> told of each, to free what it holds at once. */
  clear(drop: (thing: T) => void): void {
    this.kept.forEach(drop);
    this.kept.clear();
  }

  /** How many things are kept. */
  get size(): number {
    return this.kept.size;
  }
}

/**
 * A short key for <text> (a room's parts as JSON can be megabytes): its length and two different 32-bit hashes of it, so
 * two texts share a key only if they are as long and collide in both, which no room's shapes come near.
 */
export function shortKey(text: string): string {
  let djb = 5381;
  let fnv = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    djb = ((djb * 33) ^ code) >>> 0;
    fnv = Math.imul(fnv ^ code, 0x01000193) >>> 0;
  }
  return `${text.length.toString(36)}.${djb.toString(36)}.${fnv.toString(36)}`;
}
