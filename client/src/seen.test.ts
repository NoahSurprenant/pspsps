import { describe, expect, it } from "vitest";
import { whenSeen } from "./seen";

class Page extends EventTarget {
  constructor(public hidden: boolean) {
    super();
  }
  turn(hidden: boolean): void {
    this.hidden = hidden;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

const seenBy = (page: Page) => {
  const state = { seen: false };
  void whenSeen(page as unknown as Document).then(() => (state.seen = true));
  return state;
};
const soon = () => new Promise((done) => setTimeout(done));

describe("waiting to be looked at", () => {
  it("is over at once for a page that is", async () => {
    const waiting = seenBy(new Page(false));
    await soon();
    expect(waiting.seen).toBe(true);
  });

  it("lasts for as long as the tab is hidden", async () => {
    const page = new Page(true);
    const waiting = seenBy(page);
    page.turn(true);
    await soon();
    expect(waiting.seen).toBe(false);
    page.turn(false);
    await soon();
    expect(waiting.seen).toBe(true);
  });
});
