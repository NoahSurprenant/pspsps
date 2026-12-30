import { HttpTransportType, HubConnectionState, type HubConnection, type IHttpConnectionOptions } from "@microsoft/signalr";
import { describe, expect, it, vi } from "vitest";
import { GameConnection, hubTransports, type GameEvents } from "./net";

/** The part of a HubConnection GameConnection uses: it records its handlers, and start does what the test says. */
class FakeHub {
  state = HubConnectionState.Disconnected;
  readonly closeHandlers: ((error?: Error) => void)[] = [];
  readonly reconnectingHandlers: ((error?: Error) => void)[] = [];
  readonly handlers = new Map<string, (...args: unknown[]) => void>();

  constructor(readonly options: IHttpConnectionOptions, private readonly opens: boolean) {}

  /** What the server answers to each call, and what it was asked. */
  readonly asked: unknown[][] = [];
  answer: (method: string) => unknown = () => undefined;

  invoke(...call: unknown[]): Promise<unknown> {
    this.asked.push(call);
    try {
      return Promise.resolve(this.answer(String(call[0])));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  start(): Promise<void> {
    if (!this.opens) return Promise.reject(new Error("WebSocket failed to connect."));
    this.state = HubConnectionState.Connected;
    return Promise.resolve();
  }

  stop(): Promise<void> {
    this.state = HubConnectionState.Disconnected;
    return Promise.resolve();
  }

  on(name: string, handler: (...args: unknown[]) => void): void {
    this.handlers.set(name, handler);
  }
  onreconnected(): void {}
  onreconnecting(handler: (error?: Error) => void): void {
    this.reconnectingHandlers.push(handler);
  }
  onclose(handler: (error?: Error) => void): void {
    this.closeHandlers.push(handler);
  }
}

function events(): GameEvents {
  return new Proxy({}, { get: (target: Record<string, unknown>, name: string) => (target[name] ??= vi.fn()) }) as unknown as GameEvents;
}

/** The nth hub made. */
function hub(hubs: FakeHub[], n: number): FakeHub {
  const made = hubs[n];
  if (!made) throw new Error(`no hub ${n}`);
  return made;
}

/** A GameConnection on fake hubs, the nth of which opens when `opens[n]`. */
function connection(opens: boolean[], on = events()) {
  const hubs: FakeHub[] = [];
  const refused: (() => void)[] = [];
  const game = new GameConnection(on, (options, told) => {
    refused.push(told);
    const hub = new FakeHub(options, opens[hubs.length] ?? false);
    hubs.push(hub);
    return hub as unknown as HubConnection;
  });
  return { game, hubs, on, refused };
}

describe("what the server tells the tab", () => {
  it("passes a world's change of weather on, with the world", async () => {
    const { game, hubs, on } = connection([true]);
    await game.start();
    const weather = { kind: "storm", winter: false, since: "2027-06-01T12:00:00Z", until: "2027-06-01T12:05:00Z", seed: 3 };

    hub(hubs, 0).handlers.get("WeatherChanged")?.("tabby", weather);

    expect(on.weatherChanged).toHaveBeenCalledWith("tabby", weather);
  });
});

describe("coming back to a world after a drop", () => {
  it("names the tab as the server knew it, so it never takes the game from another", async () => {
    const { game, hubs } = connection([true]);
    await game.start();
    hub(hubs, 0).answer = (method) => ({ tab: method === "EnterWorld" ? "first" : "second" });

    await game.enterWorld("tabby");
    await game.returnToWorld("tabby");
    await game.returnToWorld("tabby");

    expect(hub(hubs, 0).asked).toEqual([["EnterWorld", "tabby"], ["ReturnToWorld", "tabby", "first"], ["ReturnToWorld", "tabby", "second"]]);
  });

  it("stays out when the server says the player is playing elsewhere", async () => {
    const { game, hubs } = connection([true]);
    await game.start();
    hub(hubs, 0).answer = () => {
      throw new Error("You've joined from another tab.");
    };

    await expect(game.returnToWorld("tabby")).rejects.toThrow("another tab");
    expect(hub(hubs, 0).asked).toEqual([["ReturnToWorld", "tabby", null]]);
  });

  it("enters as before on a server that doesn't know of it yet, during an update", async () => {
    const { game, hubs } = connection([true]);
    await game.start();
    hub(hubs, 0).answer = (method) => {
      if (method === "ReturnToWorld") throw new Error("HubException: Method does not exist.");
      return { roomId: "town-square" };
    };

    expect(await game.returnToWorld("tabby")).toEqual({ roomId: "town-square" });
  });
});

describe("going back to where the tab was", () => {
  const place = { worldId: "tabby", roomId: "cafe", spot: { x: 2, z: -1 }, tab: "before" };

  it("asks for the room and the spot, as the tab the page before it was, then as itself", async () => {
    const { game, hubs } = connection([true]);
    await game.start();
    hub(hubs, 0).answer = () => ({ roomId: "cafe", tab: "now" });

    await game.returnTo(place);
    await game.returnTo({ worldId: "tabby", roomId: "home", home: "owner" });

    expect(hub(hubs, 0).asked).toEqual([
      ["ReturnToPlace", "tabby", "before", "cafe", null, 2, -1],
      ["ReturnToPlace", "tabby", "now", "home", "owner", null, null],
    ]);
    expect(game.knownAs).toBe("now");
  });

  it("goes by the world's first room on a server that doesn't know of it yet, during an update", async () => {
    const { game, hubs } = connection([true]);
    await game.start();
    hub(hubs, 0).answer = (method) => {
      if (method === "ReturnToPlace") throw new Error("HubException: Method does not exist.");
      return { roomId: method === "GoToRoom" ? "cafe" : "town-square" };
    };

    expect(await game.returnTo(place)).toEqual({ roomId: "cafe" });
    expect(hub(hubs, 0).asked.slice(1)).toEqual([["ReturnToWorld", "tabby", "before"], ["GoToRoom", "cafe"]]);
  });

  it("stays in that first room when the old server refuses the room it was in", async () => {
    const { game, hubs } = connection([true]);
    await game.start();
    hub(hubs, 0).answer = (method) => {
      if (method === "ReturnToPlace") throw new Error("HubException: Method does not exist.");
      if (method === "VisitHome") throw new Error("HubException: That home is closed.");
      return { roomId: "town-square" };
    };

    expect(await game.returnTo({ worldId: "tabby", roomId: "home", home: "owner" })).toEqual({ roomId: "town-square" });
  });

  it("says why when it is refused", async () => {
    const { game, hubs } = connection([true]);
    await game.start();
    hub(hubs, 0).answer = () => {
      throw new Error("HubException: Tabby is full. Try another world.");
    };

    await expect(game.returnTo(place)).rejects.toThrow("full");
  });
});

describe("the hub's transport", () => {
  it("is a WebSocket straight away, with no negotiate request: it stays on the pod it opened on", async () => {
    const { game, hubs } = connection([true]);

    await game.start();

    expect(hubs).toHaveLength(1);
    expect(hub(hubs, 0).options).toEqual({ transport: HttpTransportType.WebSockets, skipNegotiation: true });
  });

  it("falls back once to SignalR's negotiation, with every transport, when the WebSocket can't open", async () => {
    const { game, hubs } = connection([false, true]);

    await game.start();

    expect(hubs.map((hub) => hub.options)).toEqual([...hubTransports]);
    expect(hub(hubs, 1).options).toEqual({});
    expect(hub(hubs, 1).state).toBe(HubConnectionState.Connected);
  });

  it("fails when neither opens (a banned player is refused both ways)", async () => {
    const { game, hubs } = connection([false, false]);

    await expect(game.start()).rejects.toThrow("WebSocket failed to connect.");
    expect(hubs).toHaveLength(2);
  });

  it("doesn't let the connection it gave up on tell the page it closed", async () => {
    const { game, hubs, on } = connection([false, true]);
    await game.start();

    hub(hubs, 0).closeHandlers.forEach((handler) => handler(new Error("gone")));
    hub(hubs, 0).reconnectingHandlers.forEach((handler) => handler(new Error("gone")));
    expect(on.closed).not.toHaveBeenCalled();
    expect(on.reconnecting).not.toHaveBeenCalled();

    hub(hubs, 1).closeHandlers.forEach((handler) => handler(new Error("gone")));
    expect(on.closed).toHaveBeenCalledOnce();
  });

  it("tries the WebSocket first again on the next start: one failure (a pod restarting, say) doesn't stick", async () => {
    const { game, hubs } = connection([false, true, true]);
    await game.start();
    hub(hubs, 1).state = HubConnectionState.Disconnected;

    await game.start();

    expect(hubs).toHaveLength(3);
    expect(hub(hubs, 2).options).toEqual({ transport: HttpTransportType.WebSockets, skipNegotiation: true });
    expect(hub(hubs, 2).state).toBe(HubConnectionState.Connected);
  });

  it("tells of each try to come back that failed, until this tab stops it", async () => {
    const { game, on, refused } = connection([true]);
    await game.start();
    refused[0]?.();
    refused[0]?.();
    game.stop();
    refused[0]?.();
    expect(on.refused).toHaveBeenCalledTimes(2);
  });

  it("closes a connection that waits for its next try when asked not to wait, and leaves one that is up", async () => {
    const { game, hubs } = connection([true]);
    await game.start();
    game.stopWaiting();
    expect(hub(hubs, 0).state).toBe(HubConnectionState.Connected);

    hub(hubs, 0).state = HubConnectionState.Reconnecting;
    game.stopWaiting();
    expect(hub(hubs, 0).state).toBe(HubConnectionState.Disconnected);
  });

  it("says that it is up after every start that goes through, so a word on a lost connection goes", async () => {
    const { game, hubs, on } = connection([true]);
    await game.start();
    hub(hubs, 0).state = HubConnectionState.Disconnected;

    await game.start();

    expect(on.connected).toHaveBeenCalledTimes(2);
  });

  it("doesn't say so of a start that fails", async () => {
    const { game, on } = connection([false, false]);
    await expect(game.start()).rejects.toThrow();
    expect(on.connected).not.toHaveBeenCalled();
  });

  it("has one start for two asked for at once: both wait for it", async () => {
    const { game, hubs, on } = connection([false, true]);

    await Promise.all([game.start(), game.start()]);

    expect(hubs).toHaveLength(2);
    expect(on.connected).toHaveBeenCalledTimes(1);
  });

  it("isn't connected again while it is up", async () => {
    const { game, hubs } = connection([true]);
    await game.start();

    await game.start();

    expect(hubs).toHaveLength(1);
  });
});
