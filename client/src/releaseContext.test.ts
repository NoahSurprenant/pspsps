import { describe, expect, it, vi } from "vitest";
import { releaseContext } from "./releaseContext";

describe("releaseContext", () => {
  it("gives the canvas's graphics context back at once", () => {
    const loseContext = vi.fn();
    const getContext = vi.fn(() => ({ getExtension: () => ({ loseContext }) }));

    releaseContext({ getContext } as unknown as HTMLCanvasElement);

    expect(getContext).toHaveBeenCalledWith("webgl2");
    expect(loseContext).toHaveBeenCalledOnce();
  });

  it("does nothing where there is no context or no way to give it back", () => {
    expect(() => releaseContext({ getContext: () => null } as unknown as HTMLCanvasElement)).not.toThrow();
    expect(() => releaseContext({ getContext: () => ({ getExtension: () => null }) } as unknown as HTMLCanvasElement)).not.toThrow();
    expect(() => releaseContext({} as HTMLCanvasElement)).not.toThrow();
  });
});
