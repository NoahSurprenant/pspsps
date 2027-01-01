import { afterEach, describe, expect, it, vi } from "vitest";
import { NetworkBannedError, decksRefusal, fetchMe, fetchNetworkBan, fetchProviders, messageOf, playAsGuest } from "./net";

describe("messageOf", () => {
  it("keeps only the server's message from a hub error", () => {
    const error = new Error("An unexpected error occurred invoking 'Say' on the server. HubException: Say something.");

    expect(messageOf(error)).toBe("Say something.");
  });

  it("passes other errors through", () => {
    expect(messageOf(new Error("Network down"))).toBe("Network down");
    expect(messageOf(new Error("Cannot send data if the connection is not in the 'Connected' State."))).toBe("Connection lost. Getting you back…");
    expect(messageOf(new Error("Invocation canceled due to the underlying connection being closed."))).toBe("Connection lost. Getting you back…");
    expect(messageOf("odd")).toBe("odd");
  });
});

describe("a refused change to the mix", () => {
  it("is said plainly by a server from before the mixing, and as the server says it otherwise", () => {
    const old = new Error("Failed to invoke 'ClubLoop' due to an error on the server. HubException: Method does not exist.");
    const refused = new Error("HubException: Step up to the DJ booth to mix.");

    expect(messageOf(decksRefusal(old))).toBe("Mixing for the room isn't ready yet: try again in a minute.");
    expect(decksRefusal(refused)).toBe(refused);
  });
});

describe("fetchProviders", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("offers no providers when the request fails, so the world list still shows", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(fetchProviders()).resolves.toEqual([]);
  });

  it("returns the server's providers", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(["Discord", "Google"]))));

    await expect(fetchProviders()).resolves.toEqual(["Discord", "Google"]);
  });
});

describe("who the player is", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const answer = (body: string | null, status: number) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { status })));

  it("is the player the server knows, or nobody signed in when it says so", async () => {
    answer(JSON.stringify({ id: "tom" }), 200);
    await expect(fetchMe()).resolves.toEqual({ id: "tom" });

    answer(null, 204);
    await expect(fetchMe()).resolves.toBeNull();
  });

  it("isn't known when the server fails: never taken for signed out, which would offer a new cat in place of the player's", async () => {
    for (const status of [500, 502, 503, 429]) {
      answer("", status);
      await expect(fetchMe(), String(status)).rejects.toThrow();
    }
  });
});

describe("a banned network", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const ban = { reason: "Spam", until: "2026-11-20T12:00:00Z" };

  it("gets no guest: the refusal carries the ban, to show as a banned cat's", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ message: "Your cat is banned until 20 Nov 2026 12:00 UTC. Why: Spam", ban }), { status: 403 })));

    const refused = await playAsGuest().catch((error: unknown) => error);

    expect(refused).toBeInstanceOf(NetworkBannedError);
    expect((refused as NetworkBannedError).ban).toEqual(ban);
  });

  it("is asked about after a refused sign-in: its ban, or none", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(ban), { status: 200 })));
    await expect(fetchNetworkBan()).resolves.toEqual(ban);

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(fetchNetworkBan()).resolves.toBeNull();
  });
});
