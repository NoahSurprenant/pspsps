using Orleans.Runtime;
using Pspsps.Application.Homes;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Worlds;

namespace Pspsps.Server.Game;

/// <summary>
/// Keeps the lane in memory as the database has it, and looks again every <see cref="LookEvery"/>: at the houses, at the plots
/// the content has, and at who is online, which the worlds say (one call each). A look also gives plots: to everyone online whose
/// home is open to anyone and who has none, the first to come first; and takes the houses of homes no longer open away. Whatever
/// happens between looks (a cat comes, a home opens, a plot goes free) only brings the next look forward (<see cref="Together"/>):
/// a crowd coming at once is one look and one message, and whatever a missed call left wrong is right within a look. An owner's lights stay on for <see cref="StayLit"/> after they were last found, or a page loading again would blink.
/// </summary>
[KeepAlive]
internal sealed partial class LaneGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time,
    IRoomLibrary library,
    IServiceScopeFactory scopes,
    ILaneBroadcaster broadcaster,
    ILogger<LaneGrain> logger) : Grain, ILaneGrain
{
    internal static readonly TimeSpan LookEvery = TimeSpan.FromSeconds(30);
    internal static readonly TimeSpan StayLit = TimeSpan.FromSeconds(60);

    /// <summary>How often an owner who stays online is noted as seen: well under the time that lets a plot go (LaneRoom.AwayAtLeast).</summary>
    internal static readonly TimeSpan NoteEvery = TimeSpan.FromMinutes(1);

    /// <summary>How long what happens is gathered before the look that sees to it.</summary>
    internal static readonly TimeSpan Together = TimeSpan.FromSeconds(1);

    // How long a world is waited for: one that doesn't answer leaves its cats as they were.
    private static readonly TimeSpan AskFor = TimeSpan.FromSeconds(2);

    private readonly Dictionary<Guid, DateTimeOffset> _online = [];
    private readonly Dictionary<Guid, DateTimeOffset> _noted = [];
    private List<PlotView> _plots = [];
    private IReadOnlyList<LaneHouse> _houses = [];
    private long _version;

    // Who is in one of the worlds everyone plays, and which of those with an open home still wait for a plot, the first first.
    private HashSet<Guid> _playing = [];
    private readonly List<Guid> _waiting = [];

    // When each of those who keep their lights off may get theirs, by then online or not: neither their coming nor their going shows.
    private readonly Dictionary<Guid, DateTimeOffset> _dark = [];
    private DateTimeOffset _upSince;

    // Whether every world said who is in it, a while after the lane came up: an update takes the worlds down with it, whose
    // cats are counted in again within moments. Nobody has to make room for another until then.
    private bool _sure;

    private IGrainTimer? _soon;

    // Whether it was found out who is online since the lane came up here.
    private bool _looked;

    private IReadOnlyList<string> PlotIds => [.. HomePlot.LaneOf(library.All).SelectMany(room => room.Plots).Select(plot => plot.Id)];

    public override async Task OnActivateAsync(CancellationToken cancellationToken)
    {
        _upSince = time.GetUtcNow();
        this.RegisterGrainTimer(
            static (grain, _) => grain.LookAgain(),
            this,
            // The first at once, but not before the lane answers: finding out who is online can take a while.
            new GrainTimerCreationOptions { DueTime = TimeSpan.Zero, Period = LookEvery });
        try
        {
            Keep(await ReadHouses());
        }
        catch (Exception e)
        {
            LogNotLooked(logger, e);
        }
    }

    // Gone from this pod (an update): whoever is about now was seen now, for the next lane to go by.
    public override async Task OnDeactivateAsync(DeactivationReason reason, CancellationToken cancellationToken)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await Lane(scope).SeenAsync(OnlineNow(), TimeSpan.Zero, cancellationToken);
        }
        catch (Exception e)
        {
            LogNotLooked(logger, e);
        }
    }

    public Task<IReadOnlyList<PlotView>> Current() => Task.FromResult<IReadOnlyList<PlotView>>(_plots);

    public Task<PlotView?> Give(Guid ownerId, string? wanted) => Task.FromResult(_plots.Find(plot => plot.OwnerId == ownerId));

    public Task Came(Guid ownerId)
    {
        _online[ownerId] = time.GetUtcNow();
        if (!_waiting.Contains(ownerId))
        {
            // Their place among those who wait; the look finds out whether they need a plot.
            _waiting.Add(ownerId);
        }

        LookSoon();
        return Task.CompletedTask;
    }

    public async Task Changed(Guid ownerId)
    {
        if (_houses.Any(house => house.OwnerId == ownerId))
        {
            await Show(await ReadHouses());
        }
    }

    public async Task VisitorsChanged(Guid ownerId)
    {
        LookSoon();
        await Changed(ownerId);
    }

    public async Task Free(Guid ownerId)
    {
        await using (var scope = scopes.CreateAsyncScope())
        {
            await Lane(scope).FreeAsync(ownerId, CancellationToken.None);
        }

        _online.Remove(ownerId);
        _waiting.Remove(ownerId);
        LookSoon();
        await Show(await ReadHouses());
    }

    // One look for all that happens within a moment.
    private void LookSoon()
    {
        if (PlotIds.Count > 0)
        {
            _soon ??= this.RegisterGrainTimer(
                static (grain, _) =>
                {
                    grain._soon?.Dispose();
                    grain._soon = null;
                    return grain.LookAgain();
                },
                this,
                new GrainTimerCreationOptions { DueTime = Together, Period = Timeout.InfiniteTimeSpan });
        }
    }

    // The timers': a look that fails (the database is away) leaves the lane as it is until the next.
    private async Task LookAgain()
    {
        try
        {
            if (PlotIds.Count == 0 && _plots.Count == 0)
            {
                return;
            }

            await FindWhoIsOnline();
            var houses = await ReadHouses();
            if (await Settle(houses))
            {
                houses = await ReadHouses();
            }

            await NoteWhoIsOnline([.. houses.Select(house => house.OwnerId)]);
            var changed = Keep(houses);
            // Tabs hold the lane of whoever had it before: the first time all of it is told, whatever it says.
            await Tell(_looked ? changed : _plots);
            _looked = true;
        }
        catch (Exception e)
        {
            LogNotLooked(logger, e);
        }
    }

    private async Task<IReadOnlyList<LaneHouse>> ReadHouses()
    {
        await using var scope = scopes.CreateAsyncScope();
        return await Lane(scope).ListAsync(CancellationToken.None);
    }

    private static ILaneService Lane(AsyncServiceScope scope) => scope.ServiceProvider.GetRequiredService<ILaneService>();

    // The cats in the admins' preview world are about too, but that world's lane is another: being there gets nobody a plot.
    private async Task FindWhoIsOnline()
    {
        var found = await Task.WhenAll(WorldCatalog.All.Append(WorldCatalog.Preview).Select(async world => (World: world, Players: await PlayersIn(world))));
        var now = time.GetUtcNow();
        foreach (var player in found.SelectMany(world => world.Players ?? []))
        {
            _online[player] = now;
        }

        _playing = [.. found.Where(world => !world.World.AdminOnly).SelectMany(world => world.Players ?? [])];
        _sure = found.All(world => world.Players is not null) && now - _upSince >= StayLit;
    }

    // Null when the world doesn't say.
    private async Task<IReadOnlyList<Guid>?> PlayersIn(WorldDefinition world)
    {
        try
        {
            return await GrainFactory.GetGrain<IWorldGrain>(world.Id).GetPlayers().WaitAsync(AskFor);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogWorldNotAsked(logger, e, world.Id);
            return null;
        }
    }

    // Takes the houses of homes no longer open away, and gives everyone who waits a plot while there is room. Whether the
    // houses are others now.
    private async Task<bool> Settle(IReadOnlyList<LaneHouse> houses)
    {
        await using var scope = scopes.CreateAsyncScope();
        var lane = Lane(scope);
        var closed = houses.Any(house => !house.IsOpen);
        if (closed)
        {
            await lane.ClearClosedAsync(CancellationToken.None);
        }

        var plots = PlotIds;
        var online = OnlineNow();
        var housed = houses.Where(house => house.IsOpen && plots.Contains(house.PlotId)).Select(house => house.OwnerId).ToHashSet();
        var known = _waiting.ToHashSet();
        _waiting.AddRange(_playing.Where(player => !known.Contains(player)));
        _waiting.RemoveAll(player => housed.Contains(player) || !(online.Contains(player) || _dark.ContainsKey(player)));
        var open = await lane.OpenAsync(_waiting, CancellationToken.None);
        _waiting.RemoveAll(player => !open.ContainsKey(player));
        HideTheDark(open);
        var now = time.GetUtcNow();
        var ready = _waiting.Where(player => !_dark.TryGetValue(player, out var when) || now >= when).Take(plots.Count).ToLookup(player => _playing.Contains(player));
        // One whose page loads again keeps their place, and gets a plot once they are back.
        List<Guid> here = [.. ready[true]];
        var given = here.Count > 0 && await lane.GiveAsync(here, plots, _sure ? online : null, CancellationToken.None);
        // The dark ones whose time came after they left: only where there is room, and not asked for again.
        List<Guid> gone = [.. ready[false].Where(_dark.ContainsKey)];
        if (gone.Count > 0)
        {
            given |= await lane.GiveAsync(gone, plots, null, CancellationToken.None);
            gone.ForEach(player => _dark.Remove(player));
            _waiting.RemoveAll(gone.Contains);
        }

        return given || closed;
    }

    // Sets, for each of the <open> homes' owners who wait and keep their lights off, when they get a plot; forgets the others.
    private void HideTheDark(IReadOnlyDictionary<Guid, bool> open)
    {
        foreach (var player in _dark.Keys.Where(player => !open.GetValueOrDefault(player)).ToList())
        {
            _dark.Remove(player);
        }

        foreach (var (player, _) in open.Where(home => home.Value && _playing.Contains(home.Key)))
        {
            _dark.TryAdd(player, time.GetUtcNow() + LaneRoom.DarkWait(Random.Shared.NextDouble()));
        }
    }

    // Owners online are seen now, every minute: what says later who was away longest. Whoever is gone was seen until then: a
    // plot is safe for a while from that moment, not from the last time it was noted.
    private async Task NoteWhoIsOnline(HashSet<Guid> owners)
    {
        var now = time.GetUtcNow();
        var gone = _online.Where(entry => now - entry.Value >= StayLit).ToList();
        var due = _online
            .Where(entry => now - entry.Value < StayLit && owners.Contains(entry.Key))
            .Select(entry => entry.Key)
            .Where(owner => !_noted.TryGetValue(owner, out var last) || now - last >= NoteEvery).ToList();
        await using var scope = scopes.CreateAsyncScope();
        foreach (var together in gone.Where(entry => owners.Contains(entry.Key)).GroupBy(entry => entry.Value, entry => entry.Key))
        {
            await Lane(scope).SeenAsync([.. together], now - together.Key, CancellationToken.None);
        }

        await Lane(scope).SeenAsync(due, TimeSpan.Zero, CancellationToken.None);
        gone.ForEach(entry => _online.Remove(entry.Key));
        due.ForEach(owner => _noted[owner] = now);
        foreach (var left in _noted.Keys.Where(owner => !_online.ContainsKey(owner)).ToList())
        {
            _noted.Remove(left);
        }
    }

    private HashSet<Guid> OnlineNow()
    {
        var now = time.GetUtcNow();
        return [.. _online.Where(entry => now - entry.Value < StayLit).Select(entry => entry.Key)];
    }

    // The lane is <houses> from now on, those of homes no longer open left out; the plots that show otherwise than before are told.
    private Task Show(IReadOnlyList<LaneHouse> houses) => Tell(Keep(houses));

    // The plots that show otherwise than before.
    private List<PlotView> Keep(IReadOnlyList<LaneHouse> houses)
    {
        _houses = houses;
        // Later than any this lane gave, also before it moved here from another pod.
        _version = Math.Max(_version + 1, time.GetUtcNow().ToUnixTimeMilliseconds());
        var online = OnlineNow();
        var before = _plots.ToDictionary(plot => plot.Plot, StringComparer.Ordinal);
        var taken = houses.Where(house => house.IsOpen).ToDictionary(house => house.PlotId, StringComparer.Ordinal);
        var changed = new List<PlotView>();
        var plots = new List<PlotView>();
        foreach (var id in PlotIds)
        {
            var next = taken.TryGetValue(id, out var house)
                ? PlotView.From(house, online.Contains(house.OwnerId), _version)
                : PlotView.Empty(id, _version);
            var was = before.GetValueOrDefault(id);
            if (!next.ShowsAs(was))
            {
                changed.Add(next);
            }

            plots.Add(next.ShowsAs(was) ? was! : next);
        }

        _plots = plots;
        return changed;
    }

    private async Task Tell(List<PlotView> changed)
    {
        if (changed.Count == 0)
        {
            return;
        }

        try
        {
            await broadcaster.LaneChanged(changed);
        }
        catch (Exception e)
        {
            LogNotTold(logger, e);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "The lane couldn't be looked at; it stays as it was until the next look")]
    private static partial void LogNotLooked(ILogger logger, Exception exception);

    [LoggerMessage(Level = LogLevel.Warning, Message = "World {World} didn't say who is in it; the lane takes them to be as they were")]
    private static partial void LogWorldNotAsked(ILogger logger, Exception exception, string world);

    [LoggerMessage(Level = LogLevel.Warning, Message = "The lane changed but couldn't be told; tabs see it with their next room")]
    private static partial void LogNotTold(ILogger logger, Exception exception);
}
