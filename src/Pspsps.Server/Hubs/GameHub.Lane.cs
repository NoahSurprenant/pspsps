using Microsoft.AspNetCore.SignalR;
using Pspsps.Application.Shop;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Worlds;
using Pspsps.Server.Game;

namespace Pspsps.Server.Hubs;

// Cat Homes Lane: the player's plot and front yard, and the outside of their house. The lane is there once a room with plots
// is published; until then a home's door leads to Town Square, as it always did.
public sealed partial class GameHub
{
    // How long anything waits for the lane: past this a cat goes on without it, to where it would without a lane.
    internal static readonly TimeSpan LaneWait = TimeSpan.FromSeconds(2);

    // How soon after one change of the house, or of its lights, another may come: every tab outdoors is told of each.
    internal static readonly TimeSpan BetweenLooks = TimeSpan.FromSeconds(1);

    private const string DressedHouseAt = "dressed-house-at";
    private const string SwitchedLightsAt = "switched-lights-at";

    /// <summary>What a player whose house found no plot is told, at the start of the lane.</summary>
    public const string LaneIsFull = "Every plot on Cat Homes Lane is taken just now, so your house isn't on it yet.";

    private ILaneGrain Lane => grains.GetGrain<ILaneGrain>(ILaneGrain.Key);

    /// <summary>Goes to the player's own front yard on the lane, with a plot from then on if they had none; to the start of the lane when it is full.</summary>
    public async Task<RoomSnapshot> GoToMyYard()
    {
        if (Here is null)
        {
            throw new HubException("Pick a world first.");
        }

        await EnsureCurrentTab();
        // Read after the wait: the heartbeat may have moved it meanwhile (a lost room or world).
        var place = Here ?? throw new HubException("Pick a world first.");
        var yard = await YardOfAsync(place.WorldId, PlayerId) ?? throw new HubException("Cat Homes Lane couldn't be reached. Try again.");
        var snapshot = await MoveInto(place, RoomKey.For(place.WorldId, yard.RoomId), yard.At);
        return yard.Notice is null ? snapshot : snapshot with { Notice = snapshot.Notice ?? yard.Notice };
    }

    /// <summary>Takes the empty plot <paramref name="plotId"/> for the player's house, unless it stands on the lane already: the plot it stands on.</summary>
    public async Task<PlotView> TakePlot(string plotId)
    {
        await EnsureCurrentTab();
        try
        {
            return await Lane.Give(PlayerId, plotId) ?? throw new HubException(LaneIsFull);
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }
    }

    /// <summary>What the outside of the player's house can be made of, what they have of it, and how it looks.</summary>
    public async Task<OutsideView> MyHouse()
    {
        var wardrobe = await PlayersRule(() => shop.GetAsync(PlayerId, Context.ConnectionAborted));
        return await OutsideOfAsync(wardrobe);
    }

    /// <summary>Buys a style, fence or yard thing, on the lane.</summary>
    public async Task<OutsideView> BuyForMyHouse(string itemId)
    {
        await EnsureCurrentTab();
        var roomId = await RoomIdHereAsync();
        var wardrobe = await PlayersRule(() => shop.BuyForTheYardAsync(PlayerId, roomId, itemId, Context.ConnectionAborted));
        return await OutsideOfAsync(wardrobe);
    }

    /// <summary>Gives the outside of the player's house another look, and shows it to everyone.</summary>
    public async Task<HouseLookView> DressMyHouse(HouseLookView look)
    {
        ArgumentNullException.ThrowIfNull(look);
        await EnsureCurrentTab();
        EnsureNotTooSoon(DressedHouseAt, "The paint is still wet. Try again in a moment.");
        var saved = await PlayersRule(() => homes.DressAsync(PlayerId, look.ToLook(), Context.ConnectionAborted));
        await TellLaneAsync(lane => lane.Changed(PlayerId));
        return HouseLookView.From(saved);
    }

    /// <summary>Keeps the lights of the player's house off on the lane, so that it tells nobody they are online, or no longer.</summary>
    public async Task<HomeView> KeepLightsOff(bool off)
    {
        EnsureNotTooSoon(SwitchedLightsAt, "Not so fast with the switch. Try again in a moment.");
        var home = await Furnish(() => homes.KeepLightsOffAsync(PlayerId, off, Context.ConnectionAborted));
        await TellLaneAsync(lane => lane.Changed(PlayerId));
        return home;
    }

    // Refuses, with <why>, what this connection did less than a moment ago (<what>, kept with the connection).
    private void EnsureNotTooSoon(string what, string why)
    {
        var now = time.GetUtcNow();
        if (Context.Items.TryGetValue(what, out var last) && last is DateTimeOffset before && now - before < BetweenLooks)
        {
            throw new HubException(why);
        }

        Context.Items[what] = now;
    }

    private async Task<OutsideView> OutsideOfAsync(Wardrobe wardrobe) =>
        OutsideView.From(await homes.LookAsync(PlayerId, Context.ConnectionAborted), wardrobe.Coins, [.. wardrobe.Owned]);

    /// <summary>A front yard to stand in: which room, where in the world, and what the player is told there.</summary>
    private sealed record Yard(string RoomId, Position? At, string? Notice);

    // The front yard of <owner>'s house in <worldId>, where a cat that comes out of it stands; their own player gets a plot if
    // they have none. The start of the lane when there is no plot for them; null when there is no lane, or it doesn't answer.
    private async Task<Yard?> YardOfAsync(string worldId, Guid owner)
    {
        var world = rooms.OfWorld(worldId);
        if (HomePlot.LaneOf(world.All).FirstOrDefault() is not { } start)
        {
            return null;
        }

        string? plotId;
        try
        {
            var plot = owner == PlayerId && worldId != WorldCatalog.PreviewId
                ? await Lane.Give(owner, null).WaitAsync(LaneWait, time)
                : (await Lane.Current().WaitAsync(LaneWait, time)).FirstOrDefault(plot => plot.OwnerId == owner);
            plotId = plot?.Plot;
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogLaneNotAsked(logger, e, PlayerId);
            return null;
        }

        foreach (var room in HomePlot.LaneOf(world.All))
        {
            if (room.Plots.FirstOrDefault(plot => plot.Id == plotId) is { } plot)
            {
                // Another spot of the four each time, so that a party leaving together doesn't stand on one another.
                return new Yard(room.Id, new WorldSpace(world.All).ToWorld(room.Id, plot.Step(Random.Shared.Next(4))), null);
            }
        }

        return new Yard(start.Id, null, owner == PlayerId && worldId != WorldCatalog.PreviewId ? LaneIsFull : null);
    }

    // The lane's plots for a cat coming into the open world of <worldId>; none where there is no lane, or it doesn't answer
    // within a moment: the tab is told of it once it does. Never holds up the way in.
    private async Task<IReadOnlyList<PlotView>?> LaneOfAsync(string worldId, string key)
    {
        var all = rooms.OfWorld(worldId).All;
        if (!RoomKey.IsOverworld(key) || !all.Any(room => room.HasPlots))
        {
            return null;
        }

        if (worldId == WorldCatalog.PreviewId)
        {
            return LaneExamples.On(all);
        }

        var asked = Lane.Current();
        try
        {
            return await asked.WaitAsync(LaneWait, time);
        }
        catch (TimeoutException e) when (!asked.IsCompleted)
        {
            LogLaneNotAsked(logger, e, PlayerId);
            _ = TellOnceItAnswersAsync(asked, Clients.Caller, logger, PlayerId);
            return null;
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogLaneNotAsked(logger, e, PlayerId);
            return null;
        }
    }

    // The whole lane, for the tab that came in without it. Outlives the call, and so the hub: it is given all it needs.
    private static async Task TellOnceItAnswersAsync(Task<IReadOnlyList<PlotView>> asked, IGameClient tab, ILogger logger, Guid playerId)
    {
        try
        {
            await tab.LaneChanged(await asked);
        }
        catch (Exception e)
        {
            LogLaneNotAsked(logger, e, playerId);
        }
    }

    // Tells the lane of a change saved already: one that isn't told finds out at its next look.
    private async Task TellLaneAsync(Func<ILaneGrain, Task> tell)
    {
        if (!rooms.All.Any(room => room.HasPlots))
        {
            return;
        }

        try
        {
            await tell(Lane).WaitAsync(LaneWait, time);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogLaneNotAsked(logger, e, PlayerId);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "The lane didn't answer for player {PlayerId}; they go on without it")]
    private static partial void LogLaneNotAsked(ILogger logger, Exception exception, Guid playerId);
}
