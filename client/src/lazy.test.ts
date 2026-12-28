import { describe, expect, it, vi } from "vitest";
import { lazily, within } from "./lazy";

describe("within", () => {
  const late = vi.fn();

  it("waits for work done in time, or that fails", async () => {
    expect(await within(Promise.resolve(), 1000, late)).toBe(true);
    expect(await within(Promise.reject(new Error("offline")), 1000, late)).toBe(true);
    expect(late).not.toHaveBeenCalled();
  });

  it("goes on without work that takes longer, and tells once it is done", async () => {
    let finish = (): void => undefined;
    const work = new Promise<void>((resolve) => {
      finish = resolve;
    });

    expect(await within(work, 5, late)).toBe(false);
    expect(late).not.toHaveBeenCalled();
    finish();
    await vi.waitFor(() => expect(late).toHaveBeenCalledTimes(1));
  });
});

describe("lazily", () => {
  it("makes the thing once, however many ask", async () => {
    const make = vi.fn(() => Promise.resolve("scene"));
    const get = lazily(make);

    expect(await Promise.all([get(), get()])).toEqual(["scene", "scene"]);
    expect(await get()).toBe("scene");
    expect(make).toHaveBeenCalledTimes(1);
  });

  it("tries again after a failure, rather than failing for good", async () => {
    const make = vi.fn()
      .mockReturnValueOnce(Promise.reject(new Error("chunk failed to load")))
      .mockReturnValueOnce(Promise.resolve("scene"));
    const get = lazily(make);

    await expect(get()).rejects.toThrow("chunk failed to load");
    expect(await get()).toBe("scene");
    expect(make).toHaveBeenCalledTimes(2);
  });
});
