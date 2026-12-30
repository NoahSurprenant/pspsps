using Orleans.Runtime;
using Pspsps.Domain;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Worlds;

namespace Pspsps.Server.Game;

// The open-world mode of the room grain (RoomKey.Overworld): every outdoor room's cats in one OverworldState, at world
// positions. Each tab is told only about the cats near its own, so what a tab knows is tracked per player (_views).
internal sealed partial class RoomGrain
{
    private OverworldState? _world;
    private IReadOnlyList<ChunkView> _chunks = [];

    // The pitch's ball (a puck on the ice), when the world has one, and when it last moved.
    private PitchBall? _ball;
    private string _ballKind = "";
    private string _ballRoom = "";
    private DateTimeOffset _ballAt;
    // Where the cats are on their way, as they are drawn: the ball is kicked when one gets to it, not when it is sent.
    private PitchWalks? _ballWalks;
    private static readonly TimeSpan BallTick = TimeSpan.FromMilliseconds(100);

    // The cats each player's tab has been told about (and the reverse), so it is told what comes into view and what leaves it.
    private readonly ViewLedger _views = new();

    private void ActivateOverworld()
    {
        var (worldId, _) = RoomKey.Parse(_key);
        var space = new WorldSpace(Library.All);
        _world = new OverworldState(space, WorldCatalog.Find(worldId)?.Capacity ?? 300);
        _chunks = ChunkViews.Of(Library.All);
        this.RegisterGrainTimer(
            static (grain, _) => grain.RemoveExpired(),
            this,
            new GrainTimerCreationOptions { DueTime = SessionLease.RenewEvery, Period = SessionLease.RenewEvery });
        ActivateBall();
        ActivateGardens(Gardens.InWorld(space, time.GetUtcNow()));
    }

    private void ActivateBall()
    {
        var space = _world!.Space;
        foreach (var room in space.Rooms)
        {
            if (PitchBall.Of(room, spot => space.ToWorld(room.Id, spot)) is not { } ball)
            {
                continue;
            }

            _ball = ball;
            _ballKind = PitchBall.BallOf(room)!.Kind;
            _ballRoom = room.Id;
            _ballAt = time.GetUtcNow();
            _ballWalks = new PitchWalks(spot => ball.OnIce && space.RoomAt(spot)?.Id == room.Id);
            this.RegisterGrainTimer(
                static (grain, _) => grain.StepBall(),
                this,
                new GrainTimerCreationOptions { DueTime = BallTick, Period = BallTick });
            return;
        }
    }

    private async Task StepBall()
    {
        var ball = _ball;
        if (ball is null)
        {
            return;
        }

        var now = time.GetUtcNow();
        var rolled = ball.Moving;
        ball.Step(Math.Clamp((now - _ballAt).TotalSeconds, 0, 0.25));
        _ballAt = now;
        if (_ballWalks!.Kick(ball, now) || rolled)
        {
            await BroadcastBall();
        }
    }

    private async Task BroadcastBall()
    {
        var world = _world!;
        // Those on the pitch, and those still seen there, on their way off it.
        bool OnPitch(Position spot) => world.Space.RoomAt(spot)?.Id == _ballRoom;
        var here = world.Cats
            .Where(cat => OnPitch(cat.Position) || (_ballWalks!.SpotOf(cat.PlayerId) is { } spot && OnPitch(spot)))
            .Select(cat => cat.PlayerId);
        var sessions = SessionsOf(here);
        if (sessions.Count > 0)
        {
            await broadcaster.BallMoved(sessions, BallView.From(_ballKind, _ball!));
        }
    }

    private async Task<RoomSnapshot> JoinOverworld(PlayerCard player, string session, string? arrival, Position? at)
    {
        var world = _world!;
        var (roomId, doorId) = RoomKey.ParseArrival(arrival);
        var fur = Enum.Parse<FurColor>(player.FurColor);
        var cat = Rule(() => world.Join(
            player.PlayerId, player.DisplayName, fur, session, time.GetUtcNow(), roomId, doorId, player.Hat, player.Collar,
            player.OutfitVersion, player.Clothes, at));
        if (!_counted)
        {
            _counted = true;
            metrics.RoomActivated();
        }

        return await ReseenFrom(world, player.PlayerId, roomId);
    }

    // How near counts as "already with" a friend: they are in sight and a few steps away.
    private const double GoToNear = 4;

    // The world as the cat sees it now: a tab that comes (back), or whose cat was put somewhere, is shown everything
    // afresh, so it is told nothing as news; the cats around its old and new spot are brought up to date.
    private async Task<RoomSnapshot> ReseenFrom(OverworldState world, Guid playerId, string? fallbackRoom = null)
    {
        _ballWalks?.Forget(playerId);
        var cat = world.Find(playerId)!;
        var visible = world.VisibleTo(playerId);
        _views.Set(playerId, cat.Position, visible);
        await SyncNear(cat);

        var here = world.Space.RoomAt(cat.Position) ?? world.Space.Rooms.First(r => fallbackRoom is null || r.Id == fallbackRoom);
        var (worldId, _) = RoomKey.Parse(_key);
        return new RoomSnapshot(
            worldId,
            here.Id,
            here.Name,
            here.Width,
            here.Depth,
            [CatView.From(cat), .. visible.Select(CatView.From)],
            [.. world.HeardBy(playerId).Select(h => ChatView.From(h.Line))],
            [.. Library.All.Where(r => r.Id != here.Id).Select(r => new RoomLink(r.Id, r.Name))],
            here.Pond is { } pond ? new PondView(pond.Center.X, pond.Center.Z, pond.Radius) : null,
            [.. here.Doors.Select(door => DoorView.From(door, Library))],
            [.. here.Props.Select(PropView.From)],
            null,
            WorldMap: WorldMapView.From(Library.All),
            Look: here.Look,
            Chunks: _chunks,
            Ball: _ball is null ? null : BallView.From(_ballKind, _ball),
            Gardens: GardenViews(),
            Looks: Library.Looks);
    }

    private async Task LeaveOverworld(Guid playerId, string session)
    {
        if (_world!.Leave(playerId, session))
        {
            await Departed(playerId);
        }

        GoIfEmpty();
    }

    private async Task<DoorTarget> LeaveOverworldThrough(Guid playerId, string session, string doorId)
    {
        var world = _world!;
        var cat = world.Find(playerId) ?? throw new GameRuleException("You aren't in the world.");
        var room = world.Space.RoomAt(cat.Position) ?? throw new GameRuleException("Walk up to the door to go through it.");
        var door = Rule(() => world.LeaveThrough(playerId, session, room.Id, doorId));
        await Departed(playerId);
        GoIfEmpty();
        return new DoorTarget(door.ToRoom, door.ToDoor);
    }

    private async Task MoveInOverworld(Guid playerId, double x, double z)
    {
        var world = _world!;
        var from = world.Find(playerId)?.Position;
        var position = Rule(() => world.Move(playerId, new Position(x, z), time.GetUtcNow()));
        var now = time.GetUtcNow();
        var kicked = from is { } before && _ball is { } ball && _ballWalks!.Send(playerId, before, position, ball, now);

        var cat = world.Find(playerId)!;
        await SyncNear(cat);
        await broadcaster.CatMoved(WatchersOf(playerId), playerId, position.X, position.Z);
        await ShowGardensComingIntoSight(playerId, from, position);
        if (kicked)
        {
            _ballAt = now;
            await BroadcastBall();
        }
    }

    private async Task SayInOverworld(Guid playerId, string text)
    {
        var world = _world!;
        var (line, heard) = Rule(() => world.Say(playerId, text, chatFilters.Current, time.GetUtcNow()));
        await broadcaster.ChatSaid(SessionsOf(heard), ChatView.From(line));
    }

    private async Task EmoteInOverworld(Guid playerId, string emote)
    {
        var done = Rule(() => _world!.Emote(playerId, emote, time.GetUtcNow()));
        await broadcaster.CatEmoted(WatchersOf(playerId), EmoteView.From(done));
    }

    private async Task DressInOverworld(OutfitView outfit)
    {
        var fur = Enum.Parse<FurColor>(outfit.FurColor);
        if (_world!.Dress(outfit.PlayerId, fur, outfit.Hat, outfit.Collar, outfit.Version, outfit.Clothes) is { } cat)
        {
            await broadcaster.CatDressed(WatchersOf(cat.PlayerId), OutfitView.From(cat));
        }
        else
        {
            GoIfEmpty();
        }
    }

    private async Task RenameInOverworld(Guid playerId, string displayName)
    {
        if (_world!.Rename(playerId, displayName) is { } cat)
        {
            await broadcaster.CatRenamed(WatchersOf(playerId), RenameView.From(cat));
        }
        else
        {
            GoIfEmpty();
        }
    }

    private async Task SendOutOfOverworld(IReadOnlyList<Guid> playerIds, string message)
    {
        var world = _world!;
        foreach (var playerId in playerIds)
        {
            if (world.SessionOf(playerId) is { } session)
            {
                var cat = world.Find(playerId);
                if (cat is not null)
                {
                    world.Leave(playerId, session);
                    await broadcaster.SentOut(_key, session, message);
                    await Departed(playerId);
                }
            }
        }

        GoIfEmpty();
    }

    private async Task RemoveExpiredFromOverworld()
    {
        var world = _world!;
        var placed = new WorldSpace(Library.All).Rooms;
        if (placed.Count != world.Space.Rooms.Count || placed.Zip(world.Space.Rooms).Any(p => !p.First.SameAs(p.Second)))
        {
            // The map was published again or an overlay changed: start over, and the tabs walk back in to the new map.
            DeactivateOnIdle();
            return;
        }

        var expired = world.RemoveExpired(time.GetUtcNow());
        if (expired.Count > 0)
        {
            metrics.LeasesExpired("room", expired.Count);
        }

        // Forget them all before telling anyone, so a failure telling about one leaves none of the others half-forgotten.
        var forgotten = expired.Select(playerId => (playerId, Viewers: _views.Forget(playerId))).ToList();
        foreach (var (playerId, viewers) in forgotten)
        {
            await Departed(playerId, viewers);
        }

        GoIfEmpty();
    }

    // The cat is out of the world already: everyone who knew it is told it is gone.
    private Task Departed(Guid playerId) => Departed(playerId, _views.Forget(playerId));

    // The ledger has forgotten the cat already (see RemoveExpiredFromOverworld, which forgets every expired cat before telling anyone).
    private async Task Departed(Guid playerId, List<Guid> viewers)
    {
        _ballWalks?.Forget(playerId);
        var watchers = SessionsOf(viewers);
        if (watchers.Count > 0)
        {
            await broadcaster.CatLeft(watchers, playerId);
        }

        // The freed place on each screen goes to the next nearest cat, if there is one.
        foreach (var viewer in viewers)
        {
            await Sync(viewer);
        }
    }

    // Brings the tabs of every cat near this one, and its own, up to date with who is in view: after it moved or joined.
    private async Task SyncNear(CatInRoom cat)
    {
        var world = _world!;
        var affected = _views.Affected(world, cat);
        foreach (var viewer in affected)
        {
            await Sync(viewer);
        }
    }

    private async Task Sync(Guid viewer)
    {
        var world = _world!;
        if (world.SessionOf(viewer) is not { } session)
        {
            return;
        }

        var visible = world.VisibleTo(viewer);
        var (gone, appeared) = _views.Changes(viewer, visible);
        var toSession = new[] { session };
        // Each tell is recorded as it succeeds: a failure part-way leaves the viewer stale with exactly what its tab was told,
        // and the next move carries on from there without repeating what the tab already handled.
        foreach (var id in gone)
        {
            await broadcaster.CatLeft(toSession, id);
            _views.Untold(viewer, id);
        }

        foreach (var cat in appeared)
        {
            await broadcaster.CatJoined(toSession, CatView.From(cat));
            _views.Told(viewer, cat.PlayerId);
        }

        _views.Settle(viewer, world.Find(viewer)!.Position, visible);
    }

    // The tabs to tell about a cat: its own, and every tab that has been told about it.
    private List<string> WatchersOf(Guid playerId)
    {
        var world = _world!;
        var sessions = _views.Watching(playerId)
            .Select(viewer => world.SessionOf(viewer))
            .Append(world.SessionOf(playerId))
            .OfType<string>()
            .Distinct()
            .ToList();
        return sessions;
    }

    private List<string> SessionsOf(IEnumerable<Guid> playerIds) =>
        [.. playerIds.Select(id => _world!.SessionOf(id)).OfType<string>().Distinct()];
}
