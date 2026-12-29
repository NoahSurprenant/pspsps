import { describe, expect, it } from "vitest";
import { isNewer } from "./newVersion";

const page = (script: string) => `<!doctype html><head><script type="module" crossorigin src="${script}"></script></head>`;

describe("a page left open over an update", () => {
  it("is out of date once the game's page runs another script", () => {
    expect(isNewer(page("/assets/game-B.js"), "/assets/game-A.js")).toBe(true);
    expect(isNewer(page("/assets/game-A.js"), "/assets/game-A.js")).toBe(false);
  });

  it("is not told so by a page that isn't the game's", () => {
    expect(isNewer("<h1>502 Bad Gateway</h1>", "/assets/game-A.js")).toBe(false);
  });
});
