using Orleans.Runtime;
using Pspsps.Application.Homes;
using Pspsps.Application.Rooms;
using Pspsps.Domain;
using Pspsps.Domain.Fishing;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Server.Telemetry;

namespace Pspsps.Server.Game;

/// <summary>
/// Holds a room's <see cref="RoomState"/> in memory and broadcasts every change. Calls run one at a time. Kept alive while
/// cats are in it (idle cats are still there), deactivated by the last one leaving. Takes out cats whose session stopped
/// renewing its lease (<see cref="SessionLease"/>). A world's room comes from the room catalogue; a player's home
/// (<see cref="RoomKey.HomeOwner"/>) is read from the database, its furniture and all, when it activates.
/// </summary>
[KeepAlive]
internal sealed partial class RoomGrain(
    IRoomBroadcaster broadcaster,
    ChatFilters chatFilters,
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time,
    Random random,
    GameMetrics metrics,
    IServiceScopeFactory scopes,
    IRoomLibrary library,
    ILogger<RoomGrain> logger) : Grain, IRoomGrain
{
    private string _key = "";

    // The rooms this grain's world plays on: the published ones, or each room's newest draft in the admins' preview world.
    private IRoomLibrary Library => library.OfWorld(RoomKey.Parse(_key).WorldId);
    private RoomState _state = null!;

    // The room's doors and props as the browser sees them: catalogue data, the same for every join.
    private IReadOnlyList<DoorView> _doors = [];
    private IReadOnlyList<PropView> _props = [];

    // A home's owner, furniture and who may visit; null for a world's room.
    private HomeView? _home;

    // Counted in pspsps.rooms.active once a cat joins, not on activation: a renewal can wake an empty room for a moment.
    private bool _counted;

    // Each cat's pending fishing timer (the bite, then the getaway): one at a time.
    private readonly Dictionary<Guid, IGrainTimer> _fishingTimers = [];

    // How long after the bite window closes the getaway timer fires, so it never beats a reel at the window's edge.
    private static readonly TimeSpan GetAwayGrace = TimeSpan.FromMilliseconds(50);

    public override async Task OnActivateAsync(CancellationToken cancellationToken)
    {
        _key = this.GetPrimaryKeyString();
        if (RoomKey.IsOverworld(_key))
        {
            ActivateOverworld();
            return;
        }

        RoomDefinition room;
        if (RoomKey.HomeOwner(_key) is { } owner)
        {
            await using var scope = scopes.CreateAsyncScope();
            var plan = await scope.ServiceProvider.GetRequiredService<IHomeService>().GetAsync(owner, cancellationToken);
            room = Home.RoomOf(plan.OwnerName, plan.Furniture);
            _home = HomeView.From(plan);
        }
        else
        {
            var (_, roomId) = RoomKey.Parse(_key);
            room = Library.Find(roomId) ?? throw new InvalidOperationException($"No room '{roomId}'.");
        }

        _state = new RoomState(room, _home?.OwnerId);
        await RestoreMusic(cancellationToken);
        _doors = [.. room.Doors.Select(door => DoorView.From(door, Library))];
        // A home's door leads to the lane once there is one: to its own front yard, if its house stands there (GameHub.Lane.cs).
        if (_home is not null && HomePlot.LaneOf(Library.All).FirstOrDefault() is { } lane)
        {
            _doors = [.. _doors.Select(door => door with { ToRoomId = lane.Id, ToRoomName = lane.Name })];
        }
        // A home's furniture is its room's props (Home.PropOf, as every change to it after: HomeView.Props).
        _props = [.. room.Props.Select(PropView.From)];
        if (_home is null)
        {
            ActivateGardens(Gardens.InRoom(room, time.GetUtcNow()));
        }

        this.RegisterGrainTimer(
            static (grain, _) => grain.RemoveExpired(),
            this,
            new GrainTimerCreationOptions { DueTime = SessionLease.RenewEvery, Period = SessionLease.RenewEvery });
    }

    public override async Task OnDeactivateAsync(DeactivationReason reason, CancellationToken cancellationToken)
    {
        if (_counted)
        {
            metrics.RoomDeactivated();
        }

        // Going with cats in it (only the last cat leaving deactivates it otherwise): its pod is stopping (a rolling
        // update), or Orleans replaces this activation (one an upgraded pod's call can't use, say). The room starts over
        // empty at its next call; its tabs, on whichever pods, walk back in now, not at their next renewal (up to
        // SessionLease.RenewEvery from now).
        if (_state is { Cats.Count: > 0 })
        {
            await TellLost(_state.Sessions, broadcaster, cancellationToken);
        }
        else if (_world is { Cats.Count: > 0 })
        {
            await TellLost(_world.Sessions, broadcaster, cancellationToken);
        }
    }

    /// <summary>
    /// Tells each tab its room is lost, all at once, giving up when <paramref name="cancellationToken"/> is (the
    /// deactivation's time is up); a tab that isn't told finds out at its next renewal.
    /// </summary>
    internal static async Task TellLost(
        IEnumerable<string> sessions, IRoomBroadcaster broadcaster, CancellationToken cancellationToken)
    {
        try
        {
            await Task.WhenAll(sessions.Select(async session =>
            {
                try
                {
                    await broadcaster.RoomLost(session);
                }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    // Its renewal tells it instead.
                }
            })).WaitAsync(cancellationToken);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            // Out of time: the renewals tell the rest.
        }
    }

    public Task<RoomSnapshot> Join(PlayerCard player, string session, string? throughDoor) =>
        Arrive(player, session, throughDoor, at: null);

    public Task<RoomSnapshot> JoinAt(PlayerCard player, string session, string? throughDoor, double x, double z) =>
        Arrive(player, session, throughDoor, new Position(x, z));

    private async Task<RoomSnapshot> Arrive(PlayerCard player, string session, string? throughDoor, Position? at)
    {
        if (_world is not null)
        {
            return await JoinOverworld(player, session, throughDoor, at);
        }

        var fur = Enum.Parse<FurColor>(player.FurColor);
        var cat = Rule(() => _state.Join(
            player.PlayerId, player.DisplayName, fur, session, time.GetUtcNow(), throughDoor, player.Hat, player.Collar,
            player.OutfitVersion, player.Clothes, at));
        if (!_counted)
        {
            _counted = true;
            metrics.RoomActivated();
        }

        await broadcaster.CatJoined(_key, CatView.From(cat));

        var (worldId, _) = RoomKey.Parse(_key);
        return new RoomSnapshot(
            worldId,
            _state.Room.Id,
            // A home is called after its owner as they are called now (Furnish brings the name), not when it opened.
            _home is null ? _state.Room.Name : Home.NameOf(_home.OwnerName),
            _state.Room.Width,
            _state.Room.Depth,
            [.. _state.Cats.Select(CatView.From)],
            [.. _state.RecentChat.Select(ChatView.From)],
            // A home is in no world: its door is the way out.
            _home is null ? [.. Library.All.Where(r => r.Id != _state.Room.Id).Select(r => new RoomLink(r.Id, r.Name))] : [],
            _state.Room.Pond is { } pond ? new PondView(pond.Center.X, pond.Center.Z, pond.Radius) : null,
            _doors,
            _props,
            _home,
            // Drawn up as the cat comes in, not kept: a place named by its room changes name with the season, while this
            // room's grain may live on through it (it only starts again when its own room changes).
            // A home has the map too, to go anywhere from it as from any room: its pin is Cat Homes Lane.
            WorldMap: WorldMapView.From(Library.All),
            Look: _home is null ? _state.Room.Look : null,
            Walkable: OutlineView.From(_state.Room.Walkable),
            Blocked: OutlineView.From(_state.Room.Blocked),
            Track: _state.Track,
            // A room off the map is drawn alone, from this: its raised ground comes with it, as a chunk's does.
            Terraces: TerraceView.From(_state.Room.Terraces),
            Gardens: GardenViews(),
            Music: MusicView(),
            Looks: _home is null ? Library.Looks : null);
    }

    public async Task Leave(Guid playerId, string session)
    {
        if (_world is not null)
        {
            await LeaveOverworld(playerId, session);
            return;
        }

        if (_state.Leave(playerId, session))
        {
            await broadcaster.CatLeft(_key, playerId);
        }

        GoIfEmpty();
    }

    public async Task<DoorTarget> LeaveThrough(Guid playerId, string session, string doorId)
    {
        if (_world is not null)
        {
            return await LeaveOverworldThrough(playerId, session, doorId);
        }

        var door = Rule(() => _state.LeaveThrough(playerId, session, doorId));
        await broadcaster.CatLeft(_key, playerId);
        GoIfEmpty();
        return new DoorTarget(door.ToRoom, door.ToDoor);
    }

    public Task<IReadOnlyList<string>> Renew(IReadOnlyList<PlayerSession> sessions)
    {
        var now = time.GetUtcNow();
        if (_world is not null)
        {
            var world = _world;
            var gone = sessions
                .Where(s => world.Renew(s.PlayerId, s.Session, now) == CatRenewal.Gone)
                .Select(s => s.Session)
                .ToList();
            GoIfEmpty();
            return Task.FromResult<IReadOnlyList<string>>(gone);
        }

        var lost = sessions
            .Where(s => _state.Renew(s.PlayerId, s.Session, now) == CatRenewal.Gone)
            .Select(s => s.Session)
            .ToList();

        // A renewal can be what activated this room (it came back empty after its pod died): the tabs are told and stop
        // renewing here, so an empty room goes again rather than waiting for its timer.
        if (_state.Cats.Count == 0)
        {
            DeactivateOnIdle();
        }

        return Task.FromResult<IReadOnlyList<string>>(lost);
    }

    public async Task<string?> WhereIs(Guid playerId, string session)
    {
        if (!await Has(playerId, session))
        {
            return null;
        }

        return _world is { } world && world.Find(playerId) is { } cat
            ? world.Space.RoomAt(cat.Position)?.Id
            : RoomKey.Parse(_key).RoomId;
    }

    public Task<bool> Has(Guid playerId, string session)
    {
        if (_world is not null)
        {
            GoIfEmpty();
            return Task.FromResult(_world.Has(playerId, session));
        }

        // Asking can be what activated this room (it came back empty after its pod died): an empty room goes again.
        if (_state.Cats.Count == 0)
        {
            DeactivateOnIdle();
        }

        return Task.FromResult(_state.Has(playerId, session));
    }

    public async Task Move(Guid playerId, double x, double z)
    {
        if (_world is not null)
        {
            await MoveInOverworld(playerId, x, z);
            return;
        }

        var position = Rule(() => _state.Move(playerId, new Position(x, z)));
        await broadcaster.CatMoved(_key, playerId, position.X, position.Z);
    }

    public async Task Say(Guid playerId, string text)
    {
        if (_world is not null)
        {
            await SayInOverworld(playerId, text);
            return;
        }

        var line = Rule(() => _state.Say(playerId, text, chatFilters.Current, time.GetUtcNow()));
        await broadcaster.ChatSaid(_key, ChatView.From(line));
    }

    public async Task GiveTour(Guid playerId)
    {
        if (_world is { } world)
        {
            var (toured, heard) = Rule(() => world.GiveTour(playerId, chatFilters.Current, time.GetUtcNow()));
            await broadcaster.ChatSaid(SessionsOf(heard), ChatView.From(toured));
            return;
        }

        var line = Rule(() => _state.GiveTour(playerId, chatFilters.Current, time.GetUtcNow()));
        await broadcaster.ChatSaid(_key, ChatView.From(line));
    }

    public async Task Emote(Guid playerId, string emote)
    {
        if (_world is not null)
        {
            await EmoteInOverworld(playerId, emote);
            return;
        }

        var done = Rule(() => _state.Emote(playerId, emote, time.GetUtcNow()));
        await broadcaster.CatEmoted(_key, EmoteView.From(done));
    }

    public async Task ThrowAt(Guid playerId, double x, double z)
    {
        var target = new Position(x, z);
        if (_world is { } world)
        {
            var open = Rule(() => world.Throw(playerId, target, time.GetUtcNow()));
            await broadcaster.CatThrew(WatchersOf(playerId), ThrowView.From(open));
            await WaterGardens(open.To);
            return;
        }

        var thrown = Rule(() => _state.Throw(playerId, target, time.GetUtcNow()));
        await broadcaster.CatThrew(_key, ThrowView.From(thrown));
        await WaterGardens(thrown.To);
    }

    public async Task Dress(OutfitView outfit)
    {
        ArgumentNullException.ThrowIfNull(outfit);
        if (_world is not null)
        {
            await DressInOverworld(outfit);
            return;
        }

        var fur = Enum.Parse<FurColor>(outfit.FurColor);
        if (_state.Dress(outfit.PlayerId, fur, outfit.Hat, outfit.Collar, outfit.Version, outfit.Clothes) is { } cat)
        {
            await broadcaster.CatDressed(_key, OutfitView.From(cat));
        }
        else
        {
            // Not here, or an older outfit than it has. Asking can be what activated this room (the cat's tab just left
            // it): an empty room goes again.
            GoIfEmpty();
        }
    }

    public Task Cast(Guid playerId)
    {
        var now = time.GetUtcNow();
        var line = Rule(() => _world is { } world ? world.Cast(playerId, now, random.NextDouble()) : _state.Cast(playerId, now, random.NextDouble()));
        // One shot, at the bite. The grain timer runs on the grain clock and inside the grain, like every call here; it
        // can fire late (a busy room), and the reel window runs from when it does.
        Schedule(playerId, line.BiteAt - now, async () =>
        {
            // Nobody to tell when the line is gone (reeled early, walked off, left, or taken over by another tab).
            if ((_world is { } world ? world.Bite(playerId, line, time.GetUtcNow()) : _state.Bite(playerId, line, time.GetUtcNow())) is { } controlling)
            {
                await broadcaster.FishBit(controlling);
                // Then, a little after the window closes (a timer can fire early by a tick), a bite not reeled in
                // gets away.
                Schedule(playerId, FishingLine.BiteWindow + GetAwayGrace, async () =>
                {
                    if ((_world is { } open ? open.LetGetAway(playerId, line, time.GetUtcNow()) : _state.LetGetAway(playerId, line, time.GetUtcNow())) is { } told)
                    {
                        await broadcaster.FishGotAway(told);
                    }
                });
            }
        });
        return Task.CompletedTask;
    }

    public Task<ReelView> Reel(Guid playerId)
    {
        var result = Rule(() => _world is { } world
            ? world.Reel(playerId, time.GetUtcNow(), random.NextDouble())
            : _state.Reel(playerId, time.GetUtcNow(), random.NextDouble()));
        Unschedule(playerId);
        return Task.FromResult(ReelView.From(result));
    }

    public Task<IReadOnlyList<PatchView>> MushroomsInReach(Guid playerId)
    {
        var patches = Rule(() => _world is { } world ? world.MushroomsInReach(playerId) : _state.MushroomsInReach(playerId));
        return Task.FromResult<IReadOnlyList<PatchView>>([.. patches.Select(PatchView.From)]);
    }

    public async Task PlayTrack(Guid playerId, string track)
    {
        if (_world is not null)
        {
            throw new GameRuleException("There's no DJ booth here.");
        }

        var playing = Rule(() => _state.PlayTrack(playerId, track, time.GetUtcNow()));
        await broadcaster.TrackPlayed(_key, new TrackView(playerId, playing));
        await MusicChanged();
    }

    public async Task PutClubLoop(Guid playerId, string row, string? loopId)
    {
        if (_world is not null)
        {
            throw new GameRuleException("There's no DJ booth here.");
        }

        if (Rule(() => _state.PutLoop(playerId, row, loopId, time.GetUtcNow())))
        {
            await MusicChanged();
        }
    }

    public async Task Furnish(HomeView home)
    {
        ArgumentNullException.ThrowIfNull(home);
        if (_world is not null)
        {
            GoIfEmpty();
            return;
        }

        // A home only, and not an older change than it has (two changes told out of order).
        if (_home is not null && home.OwnerId == _home.OwnerId && home.Version >= _home.Version)
        {
            // Lights kept off are the owner's business: visitors aren't told, nor that anything changed.
            var shown = !home.ShowsAs(_home);
            _home = home;
            _props = home.Props();
            if (shown)
            {
                await broadcaster.HomeChanged(_key, home.ForVisitors());
            }
        }

        // Telling a home nobody is in can be what activated it: it goes again.
        GoIfEmpty();
    }

    public Task<IReadOnlyList<Guid>> CatsHere()
    {
        if (_world is not null)
        {
            IReadOnlyList<Guid> inWorld = [.. _world.Cats.Select(cat => cat.PlayerId)];
            GoIfEmpty();
            return Task.FromResult(inWorld);
        }

        IReadOnlyList<Guid> here = [.. _state.Cats.Select(cat => cat.PlayerId)];
        GoIfEmpty();
        return Task.FromResult(here);
    }

    public Task<IReadOnlyList<ChatView>> RecentChat()
    {
        if (_world is not null)
        {
            GoIfEmpty();
            return Task.FromResult<IReadOnlyList<ChatView>>([]);
        }

        IReadOnlyList<ChatView> chat = [.. _state.RecentChat.Select(ChatView.From)];
        // Asked of a room nobody is in (it came back empty, say): it goes again.
        GoIfEmpty();
        return Task.FromResult(chat);
    }

    public Task<IReadOnlyList<ChatView>> RecentChatHeardBy(Guid playerId)
    {
        IReadOnlyList<ChatView> heard = _world is { } world ? [.. world.HeardBy(playerId).Select(h => ChatView.From(h.Line))] : [];
        GoIfEmpty();
        return Task.FromResult(heard);
    }

    public async Task<RoomSnapshot?> GoToCat(PlayerCard player, string session, Guid friendId)
    {
        ArgumentNullException.ThrowIfNull(player);
        if (_world is not { } world)
        {
            throw new GameRuleException("You can only go to a cat out in the open from there.");
        }

        if (!world.Has(player.PlayerId, session))
        {
            throw new GameRuleException("You aren't in the world.");
        }

        if (Rule(() => world.GoTo(player.PlayerId, friendId, GoToNear)) is null)
        {
            return null;
        }

        return await ReseenFrom(world, player.PlayerId);
    }

    public async Task SendOut(IReadOnlyList<Guid> playerIds, string message)
    {
        ArgumentNullException.ThrowIfNull(playerIds);
        if (_world is not null)
        {
            await SendOutOfOverworld(playerIds, message);
            return;
        }

        foreach (var playerId in playerIds)
        {
            if (_state.SendOut(playerId) is { } session)
            {
                Unschedule(playerId);
                // The tab first, which takes it out of the room's group: it never hears its own cat leave a room it shows.
                await broadcaster.SentOut(_key, session, message);
                await broadcaster.CatLeft(_key, playerId);
            }
        }

        GoIfEmpty();
    }

    public async Task Rename(Guid playerId, string displayName)
    {
        if (_world is not null)
        {
            await RenameInOverworld(playerId, displayName);
            return;
        }

        if (_state.Rename(playerId, displayName) is { } cat)
        {
            await broadcaster.CatRenamed(_key, RenameView.From(cat));
        }
        else
        {
            // Not here: asking can be what activated this room (the cat's tab just left it). An empty room goes again.
            GoIfEmpty();
        }

        // Whoever visits sees the home named after its owner as they're called now, whether or not their cat is in it:
        // not through Furnish (HomeChanged), whose Version guards furniture changes racing each other, which this isn't.
        if (_home is { } home && home.OwnerId == playerId && !string.Equals(home.OwnerName, displayName, StringComparison.Ordinal))
        {
            _home = home with { OwnerName = displayName };
            await broadcaster.HomeRenamed(_key, displayName);
        }
    }

    // At most one pending fishing timer per cat: a new one replaces (disposes) the cat's last.
    private void Schedule(Guid playerId, TimeSpan due, Func<Task> callback)
    {
        Unschedule(playerId);
        IGrainTimer? timer = null;
        timer = this.RegisterGrainTimer(
            async ct =>
            {
                if (_fishingTimers.TryGetValue(playerId, out var current) && ReferenceEquals(current, timer))
                {
                    _fishingTimers.Remove(playerId);
                }

                timer?.Dispose();
                await callback();
            },
            new GrainTimerCreationOptions { DueTime = due, Period = Timeout.InfiniteTimeSpan });
        _fishingTimers[playerId] = timer;
    }

    private void Unschedule(Guid playerId)
    {
        if (_fishingTimers.Remove(playerId, out var timer))
        {
            timer.Dispose();
        }
    }

    // Cats whose pod died without closing their connections: nothing renews their leases.
    private async Task RemoveExpired()
    {
        if (_world is not null)
        {
            await RemoveExpiredFromOverworld();
            return;
        }

        if (_home is null && !(Library.Find(RoomKey.Parse(_key).RoomId)?.SameAs(_state.Room) ?? false))
        {
            // Published again or an overlay changed: start over, and the tabs walk back in to the new room (OnDeactivateAsync).
            DeactivateOnIdle();
            return;
        }

        var expired = _state.RemoveExpired(time.GetUtcNow());
        if (expired.Count > 0)
        {
            metrics.LeasesExpired("room", expired.Count);
        }

        await Task.WhenAll(expired.Select(playerId => broadcaster.CatLeft(_key, playerId)));

        if (_state.Cats.Count == 0)
        {
            DeactivateOnIdle();
        }
    }

    // The last cat out: the room goes, and forgets everything.
    private void GoIfEmpty()
    {
        if ((_world?.Cats.Count ?? _state.Cats.Count) == 0)
        {
            DeactivateOnIdle();
        }
    }

    // DomainException stays in this pod; callers get a GameRuleException, which Orleans knows how to copy.
    private static T Rule<T>(Func<T> change)
    {
        try
        {
            return change();
        }
        catch (DomainException e)
        {
            throw new GameRuleException(e.Message);
        }
    }
}
