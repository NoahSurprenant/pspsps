import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];

vi.mock("./sharpEngine", () => ({ sharpEngine: () => ({ engine: {}, frame: () => undefined, fresh: () => undefined }) }));
vi.mock("./scene", () => ({ RoomScene: class {
  show(): void { calls.push("show"); }
} }));
vi.mock("./looks", () => ({
  loadContent: async (preview?: boolean) => { calls.push(preview ? "loadContent preview" : "loadContent"); },
  setDraftLook: (id: string) => { calls.push(`draftLook ${id}`); },
  modelsOf: () => [],
}));

import { previewUrl, roomPreview } from "./roomPreview";

describe("previewUrl", () => {
  it("asks for the room, and for an overlay when one is chosen", () => {
    expect(previewUrl("garden")).toBe("/api/admin/rooms/garden/preview");
    expect(previewUrl("town-square", "winter party")).toBe("/api/admin/rooms/town-square/preview?overlay=winter%20party");
  });
});

describe("roomPreview", () => {
  beforeEach(() => {
    calls.length = 0;
    vi.stubGlobal("window", { addEventListener: () => {} });
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ roomId: "shop", draftLook: { sky: "#123456" } })));
  });

  it("sets the draft's look after the looks and prop designs are read, so reading them cannot wipe it", async () => {
    await roomPreview({} as HTMLCanvasElement).show("shop");

    expect(calls.lastIndexOf("loadContent preview")).toBeLessThan(calls.indexOf("draftLook shop"));
    expect(calls.indexOf("draftLook shop")).toBeLessThan(calls.indexOf("show"));
  });
});

describe("roomPreview looks", () => {
  beforeEach(() => {
    calls.length = 0;
    vi.stubGlobal("window", { addEventListener: () => {} });
  });

  it("reads every room's draft look, so neighbours that are only drafts are drawn as themselves, not as plain walled rooms", async () => {
    await roomPreview({} as HTMLCanvasElement).draw("shop", { roomId: "shop" } as never, undefined);

    expect(calls).toContain("loadContent preview");
    expect(calls).not.toContain("loadContent");
  });
});

describe("roomPreview.draw", () => {
  beforeEach(() => {
    calls.length = 0;
    vi.stubGlobal("window", { addEventListener: () => {} });
  });

  it("draws a snapshot it is given, with its look, without asking the server", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);

    await roomPreview({} as HTMLCanvasElement).draw("shop", { roomId: "shop" } as never, { sky: "#123456" } as never);

    expect(calls).toContain("draftLook shop");
    expect(calls).toContain("show");
    expect(fetched).not.toHaveBeenCalled();
  });
});
