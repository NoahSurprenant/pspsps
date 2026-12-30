using Orleans.Runtime;
using Pspsps.Application.Homes;
using Pspsps.Application.Rooms;
using Pspsps.Domain;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Game;

/// <summary>
/// Keeps the lane in memory as the database has it, and looks again every <see cref="LookEvery"/>: at the houses, at the plots
/// the content has, and at who is online, which each owner's session says. So whatever a missed call left wrong is right within a
/// look. An owner's lights stay on for <see cref="StayLit"/> after they were last found, or a page loading again would blink.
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
    internal static readonly TimeSpan NoteEvery = TimeSpan.FromMinutes(5);

    // How long an owner's session is waited for: one that doesn't answer is taken to be as it was.
    private static readonly TimeSpan AskFor = TimeSpan.FromSeconds(2);

    private readonly Dictionary<Guid, DateTimeOffset> _online = [];
    private readonly Dictionary<Guid, DateTimeOffset> _noted = [];
    private List<PlotView> _plots = [];
    private IReadOnlyList<LaneHouse> _houses = [];
    private long _version;

    // Whether it was found out who is online since the lane came up here.
    private bool _looked;

    private IReadOnlyList<string> PlotIds => [.. HomePlot.LaneOf(library.All).SelectMany(room => room.Plots).Select(plot => plot.Id)];

    public override async Task OnActivateAsync(CancellationToken cancellationToken)
    {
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

    public async Task<PlotView?> Give(Guid ownerId, string? wanted)
    {
        // The asker is online, whatever their session says yet.
        _online[ownerId] = time.GetUtcNow();
        if (_plots.FirstOrDefault(plot => plot.OwnerId == ownerId) is { } own)
        {
            return own;
        }

        var plots = PlotIds;
        if (plots.Count == 0)
        {
            return null;
        }

        await FindWhoIsOnline();
        string? given;
        await using (var scope = scopes.CreateAsyncScope())
        {
            try
            {
                given = await Lane(scope).GiveAsync(ownerId, plots, wanted, OnlineNow(), CancellationToken.None);
            }
            catch (DomainException e)
            {
                throw new GameRuleException(e.Message);
            }
        }

        await Show(await ReadHouses());
        return given is null ? null : _plots.FirstOrDefault(plot => plot.Plot == given && plot.OwnerId == ownerId);
    }

    public async Task Came(Guid ownerId)
    {
        if (_houses.Any(house => house.OwnerId == ownerId))
        {
            _online[ownerId] = time.GetUtcNow();
            await Show(_houses);
        }
    }

    public async Task Changed(Guid ownerId)
    {
        if (_houses.Any(house => house.OwnerId == ownerId))
        {
            await Show(await ReadHouses());
        }
    }

    public async Task Free(Guid ownerId)
    {
        await using (var scope = scopes.CreateAsyncScope())
        {
            await Lane(scope).FreeAsync(ownerId, CancellationToken.None);
        }

        _online.Remove(ownerId);
        await Show(await ReadHouses());
    }

    // The timer's: a look that fails (the database is away) leaves the lane as it is until the next.
    private async Task LookAgain()
    {
        try
        {
            if (PlotIds.Count == 0 && _plots.Count == 0)
            {
                return;
            }

            _houses = await ReadHouses();
            await FindWhoIsOnline();
            await NoteWhoIsOnline();
            var changed = Keep(_houses);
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

    private async Task FindWhoIsOnline()
    {
        var found = await Task.WhenAll(_houses.Select(async house =>
        {
            try
            {
                var place = await GrainFactory.GetGrain<IPlayerSessionGrain>(house.OwnerId).Locate().WaitAsync(AskFor);
                return (house.OwnerId, Here: place is not null);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                // Not known: as they were a moment ago.
                return (house.OwnerId, Here: _online.TryGetValue(house.OwnerId, out var last) && time.GetUtcNow() - last < StayLit);
            }
        }));
        var now = time.GetUtcNow();
        foreach (var (owner, _) in found.Where(owner => owner.Here))
        {
            _online[owner] = now;
        }

        // Whoever is gone was seen until then: a plot is safe for a while from that moment, not from the last time it was noted.
        foreach (var (gone, last) in _online.Where(entry => now - entry.Value >= StayLit).ToList())
        {
            await using var scope = scopes.CreateAsyncScope();
            await Lane(scope).SeenAsync([gone], now - last, CancellationToken.None);
            _online.Remove(gone);
        }
    }

    // Those online are seen now, every few minutes: what says later who was away longest.
    private async Task NoteWhoIsOnline()
    {
        var now = time.GetUtcNow();
        var due = _online.Keys.Where(owner => !_noted.TryGetValue(owner, out var last) || now - last >= NoteEvery).ToList();
        foreach (var left in _noted.Keys.Where(owner => !_online.ContainsKey(owner)).ToList())
        {
            _noted.Remove(left);
        }

        if (due.Count == 0)
        {
            return;
        }

        await using var scope = scopes.CreateAsyncScope();
        await Lane(scope).SeenAsync(due, TimeSpan.Zero, CancellationToken.None);
        due.ForEach(owner => _noted[owner] = now);
    }

    private HashSet<Guid> OnlineNow()
    {
        var now = time.GetUtcNow();
        return [.. _online.Where(entry => now - entry.Value < StayLit).Select(entry => entry.Key)];
    }

    // The lane is <houses> from now on; the plots that show otherwise than before are told.
    private Task Show(IReadOnlyList<LaneHouse> houses) => Tell(Keep(houses));

    // The plots that show otherwise than before.
    private List<PlotView> Keep(IReadOnlyList<LaneHouse> houses)
    {
        _houses = houses;
        // Later than any this lane gave, also before it moved here from another pod.
        _version = Math.Max(_version + 1, time.GetUtcNow().ToUnixTimeMilliseconds());
        var online = OnlineNow();
        var before = _plots.ToDictionary(plot => plot.Plot, StringComparer.Ordinal);
        var taken = houses.ToDictionary(house => house.PlotId, StringComparer.Ordinal);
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

    private async Task Tell(IReadOnlyList<PlotView> changed)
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

    [LoggerMessage(Level = LogLevel.Warning, Message = "The lane changed but couldn't be told; tabs see it with their next room")]
    private static partial void LogNotTold(ILogger logger, Exception exception);
}
