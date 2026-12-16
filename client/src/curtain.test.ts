import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Curtain, whenCovered } from "./curtain";

/** A stand-in for the curtain's element: only its classes matter. */
function element(): { classList: Set<string> & { remove(name: string): void } } {
  const classes = new Set<string>();
  return { classList: Object.assign(classes, { remove: (name: string) => void classes.delete(name) }) };
}

describe("Curtain", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("is drawn over the room and lifted again", () => {
    const shown = element();
    const curtain = new Curtain(shown, () => false);

    const { token } = curtain.close();
    expect(shown.classList.has("drawn")).toBe(true);

    curtain.lift(token);
    expect(shown.classList.has("drawn")).toBe(false);
  });

  // The next room is drawn only once the curtain covers the old one: never swapped under a half-drawn curtain.
  it("says when it is all the way down", async () => {
    const curtain = new Curtain(element(), () => false, { closing: 160, longest: 4000 });
    let down = false;
    void curtain.close().down.then(() => (down = true));

    await vi.advanceTimersByTimeAsync(150);
    expect(down).toBe(false);
    await vi.advanceTimersByTimeAsync(10);
    expect(down).toBe(true);
  });

  // Reduced motion: no curtain at all (no fading, and no dark flash in its place), and nothing waits for it.
  it("isn't drawn when motion is reduced, and keeps nothing waiting", async () => {
    const shown = element();
    const curtain = new Curtain(shown, () => true);
    let down = false;

    void curtain.close().down.then(() => (down = true));
    await vi.advanceTimersByTimeAsync(0);

    expect(down).toBe(true);
    expect(shown.classList.has("drawn")).toBe(false);
  });

  // Whatever happens to the room it covers (a call that never answers, a frame that never comes), the screen clears.
  it("lifts itself when nothing lifts it", () => {
    const shown = element();
    const curtain = new Curtain(shown, () => false, { closing: 160, longest: 4000 });

    curtain.close();
    vi.advanceTimersByTime(3999);
    expect(shown.classList.has("drawn")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(shown.classList.has("drawn")).toBe(false);
  });

  // A door gone through, then another: the first one's lift (late) or its own time running out doesn't lift the
  // curtain the second has down.
  it("is lifted only by the door that drew it last", () => {
    const shown = element();
    const curtain = new Curtain(shown, () => false, { closing: 160, longest: 4000 });

    const first = curtain.close();
    vi.advanceTimersByTime(3000);
    const second = curtain.close();
    curtain.lift(first.token);
    expect(shown.classList.has("drawn")).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(shown.classList.has("drawn")).toBe(true);

    curtain.lift(second.token);
    expect(shown.classList.has("drawn")).toBe(false);
  });

  it("stays up when lifted twice", () => {
    const shown = element();
    const curtain = new Curtain(shown, () => false);
    const { token } = curtain.close();

    curtain.lift(token);
    curtain.lift(token);
    vi.runAllTimers();

    expect(shown.classList.has("drawn")).toBe(false);
  });
});

describe("whenCovered", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  // A door refused at once: the curtain finishes coming down before it lifts again, rather than blinking half dark.
  it("passes a refusal on only once the curtain is down", async () => {
    const curtain = new Curtain(element(), () => false, { closing: 160, longest: 4000 });
    const { down } = curtain.close();
    let refused: unknown;
    void whenCovered(Promise.reject(new Error("The door is stuck.")), down).catch((error: unknown) => (refused = error));

    await vi.advanceTimersByTimeAsync(100);
    expect(refused).toBeUndefined();
    await vi.advanceTimersByTimeAsync(60);
    expect(refused).toEqual(new Error("The door is stuck."));
  });

  // A door that lets the cat through waits for nothing more than before: the answer and the curtain, together.
  it("answers once both the answer and the curtain are in", async () => {
    const curtain = new Curtain(element(), () => false, { closing: 160, longest: 4000 });
    const { down } = curtain.close();
    let answer: string | undefined;
    void whenCovered(new Promise<string>((resolve) => setTimeout(() => resolve("cafe"), 300)), down).then((room) => (answer = room));

    await vi.advanceTimersByTimeAsync(299);
    expect(answer).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toBe("cafe");
  });

  it("answers at once with no curtain", async () => {
    await expect(whenCovered(Promise.resolve("cafe"))).resolves.toBe("cafe");
  });
});
