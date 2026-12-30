using System.Runtime.ExceptionServices;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Orleans.Runtime;
using Pspsps.Application.Foraging;
using Pspsps.Application.Friends;
using Pspsps.Application.Homes;
using Pspsps.Application.Moderation;
using Pspsps.Application.Pets;
using Pspsps.Application.Players;
using Pspsps.Application.Rooms;
using Pspsps.Application.Safety;
using Pspsps.Application.Shop;
using Pspsps.Domain;
using Pspsps.Domain.Friends;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Pets;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Safety;
using Pspsps.Domain.Shop;
using Pspsps.Domain.Worlds;
using Pspsps.Server.Auth;
using Pspsps.Server.Game;
using Pspsps.Server.Moderation;
using Pspsps.Server.Telemetry;

namespace Pspsps.Server.Hubs;

/// <summary>
/// The browser's one realtime connection. Thin: it finds the player and forwards to the world and room grains, which
/// may live on any pod. Each connection is in at most one world and one room; where it is, is kept by this pod's
/// <see cref="SessionHeartbeat"/>, which renews its leases there.
/// </summary>
[Authorize]
public sealed partial class GameHub(
    IGrainFactory grains,
    IPlayerService players,
    IFriendService friends,
    IShopService shop,
    IRoomLibrary rooms,
    IHomeService homes,
    IModerationService moderation,
    IModerationEffects moderationEffects,
    StandingCache standings,
    IAddressBanService networks,
    ClientAddresses addresses,
    IMuteService mutes,
    IReportService reports,
    IForagingService foraging,
    IPetService pets,
    SessionHeartbeat heartbeat,
    TimeProvider time,
    GameMetrics metrics,
    ILogger<GameHub> logger)
    : Hub<IGameClient>
{
    /// <summary>What a replaced tab is told; the client shows the same words.</summary>
    public const string ReplacedMessage = "You've joined from another tab.";

    // How long GoSomewhere's whole way-out loop may take: each place it tries can itself take about 30 s (the grains'
    // response timeout), so without a limit an unreachable silo could keep a hub call hanging for minutes. Past this, it
    // stops and falls back exactly as when every place in WayOut.For refuses: the connection keeps the room it left, and
    // the next renewal finds the cat gone and sends RoomLost.
    private static readonly TimeSpan WayOutTimeLimit = TimeSpan.FromSeconds(10);

    // How long a cat coming into a room waits for its world's weather: drawn clear past this.
    private static readonly TimeSpan WeatherWait = TimeSpan.FromSeconds(2);

    /// <summary>What a call that finishes after its connection closed answers (nobody reads it).</summary>
    public const string ClosedMessage = "This connection has closed.";

    /// <summary>What a catch that couldn't be saved answers: nothing was paid or shown.</summary>
    public const string CatchNotPaidMessage = "Your catch couldn't be counted, so it got away. Cast again.";

    /// <summary>What a player is told when a pick of mushrooms couldn't be paid.</summary>
    public const string PickNotPaidMessage = "Your mushrooms couldn't be counted. Try another patch.";

    public async Task<IReadOnlyList<WorldSummary>> GetWorlds()
    {
        var summaries = new List<WorldSummary>();
        Exception? silent = null;
        foreach (var world in WorldCatalog.All.Concat(moderation.IsAdmin(PlayerId) ? [WorldCatalog.Preview] : []))
        {
            try
            {
                var population = await grains.GetGrain<IWorldGrain>(world.Id).GetPopulation();
                summaries.Add(new WorldSummary(world.Id, world.Name, population, world.Capacity, WeatherView.NameOf(world.Climate)));
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                // A world new with this version, its grain on a pod still on the one before, which knows no such world: the
                // others are listed all the same.
                LogWorldNotListed(logger, e, world.Id);
                silent = e;
            }
        }

        // None answered: that is no list, but an outage, which the browser tries again.
        if (summaries.Count == 0 && silent is not null)
        {
            ExceptionDispatchInfo.Throw(silent);
        }

        return summaries;
    }

    public async Task<RoomSnapshot> EnterWorld(string worldId)
    {
        var world = PlayableWorld(worldId);
        var was = Here;
        MoveTo(null);
        await Leave(was);

        // Entering a world makes this tab the player's one; the tab it replaces is told, and stops.
        // Whether the cat is in a room now, as its room confirms (its lease alive): a tab it replaces then is a live one.
        var wasPlaying = await CatIsPlayingAsync();
        var replaced = await Session.Claim(Context.ConnectionId);
        // A tab taking over a live one (a phone's reconnect): the player never went offline, for the pets' clock. A tab
        // whose pod died leaves the session naming it, but its cat's lease runs out: that one is no live tab.
        Context.Items.TryAdd(TookOverALiveTab, replaced is not null && wasPlaying);
        if (heartbeat.IsClosed(Context.ConnectionId))
        {
            // The tab closed while claiming (a refresh, say): a dead connection mustn't be the player's tab, nor replace the
            // live one. The disconnect released it before the claim landed, so release it again.
            await Session.Release(Context.ConnectionId);
            throw new HubException(ClosedMessage);
        }

        if (replaced is not null)
        {
            await Clients.Client(replaced).SessionReplaced();
        }

        return await EnterAsCurrentTab(world);
    }

    /// <summary>
    /// Back into a world by itself, after this tab's connection dropped: <paramref name="tab"/> is what the server knew it by
    /// before (<see cref="RoomSnapshot.Tab"/>). Never in place of another tab or device the player went on in meanwhile: this
    /// one is told it was replaced, as if it had been there to hear it, and only the player's own tap takes the game back.
    /// </summary>
    public async Task<RoomSnapshot> ReturnToWorld(string worldId, string? tab)
    {
        var world = PlayableWorld(worldId);
        await TakeUpAgain(tab);
        return await EnterAsCurrentTab(world);
    }

    /// <summary>
    /// Back by itself to where the tab was: into the world as <see cref="ReturnToWorld"/> (or still in it, when only the room
    /// lost the cat), and straight into the room <paramref name="roomId"/> or the home of <paramref name="homeOwner"/>, where its
    /// cat stood (<paramref name="x"/>, <paramref name="z"/>), as far as a walk could have taken it there. A room that doesn't take
    /// it lands it in the next place on its way out, with why (<see cref="RoomSnapshot.Notice"/>).
    /// </summary>
    public async Task<RoomSnapshot> ReturnToPlace(string worldId, string? tab, string? roomId, Guid? homeOwner, double? x, double? z)
    {
        var world = PlayableWorld(worldId);
        // A cat its room still has is no cat to put back: it goes only where a player could send it, at a walk or by the map.
        var stillThere = Here?.RoomKey is { } playing && await grains.GetGrain<IRoomGrain>(playing).Has(PlayerId, Context.ConnectionId);
        if (Here?.WorldId == world.Id)
        {
            await EnsureCurrentTab();
        }
        else
        {
            await TakeUpAgain(tab);
            await EnterWorldAsCurrentTab(world);
        }

        var key = homeOwner is { } owner ? RoomKey.ForHome(owner) : RoomKey.For(world.Id, roomId ?? "");
        try
        {
            await EnsureStillThere(world, roomId, homeOwner);
        }
        catch (HubException e) when (Here is { } here)
        {
            // Out of the place that no longer takes it, if the hub still has the tab there (a lost room).
            if (here.RoomKey is { } was)
            {
                await Groups.RemoveFromGroupAsync(Context.ConnectionId, was);
                await BestEffortLeave(was);
            }

            if (await GoSomewhere(here with { RoomKey = null }, key, e) is { } landed)
            {
                return landed;
            }

            throw;
        }

        // Read after the waits: the heartbeat may have moved it meanwhile (a lost room or world).
        var place = Here ?? throw new HubException("Pick a world first.");
        if (stillThere && place.RoomKey == GrainKeyOf(world.Id, key))
        {
            // In the room asked for already: it answers with the cat where it is, its walk and its waits as they were.
            return await JoinRoom(world.Id, key, throughDoor: null);
        }

        Position? stood = !stillThere && x is { } atX && z is { } atZ ? new Position(atX, atZ) : null;
        return homeOwner is { } host ? await IntoHome(place, host, stood) : await MoveInto(place, key, stood);
    }

    // Refuses a room the world no longer has, or a home that no longer lets this player in.
    private async Task EnsureStillThere(WorldDefinition world, string? roomId, Guid? homeOwner)
    {
        if (homeOwner is { } owner)
        {
            await PlayersRule(() => homes.VisitAsync(PlayerId, owner, Context.ConnectionAborted));
        }
        else if (rooms.OfWorld(world.Id).Find(roomId ?? "") is null)
        {
            throw new HubException("That room doesn't exist.");
        }
    }

    // Makes this connection the player's tab again, in place of <tab>, the one it had: refused, and told so, when the player
    // went on in another meanwhile.
    private async Task TakeUpAgain(string? tab)
    {
        // The cat still in its room under the old connection: the player never went offline, for the pets' clock.
        var wasPlaying = await CatIsPlayingAsync();
        if (await Session.ClaimInsteadOf(Context.ConnectionId, tab) is not null)
        {
            await Clients.Caller.SessionReplaced();
            throw new HubException(ReplacedMessage);
        }

        Context.Items.TryAdd(TookOverALiveTab, wasPlaying);
        if (heartbeat.IsClosed(Context.ConnectionId))
        {
            await Session.Release(Context.ConnectionId);
            throw new HubException(ClosedMessage);
        }

        var was = Here;
        MoveTo(null);
        await Leave(was);
    }

    // Takes a place in the world, in no room yet.
    private async Task EnterWorldAsCurrentTab(WorldDefinition world)
    {
        var worldGrain = grains.GetGrain<IWorldGrain>(world.Id);
        if (!await worldGrain.TryEnter(PlayerId, Context.ConnectionId))
        {
            throw new HubException($"{world.Name} is full. Try another world.");
        }

        if (!MoveTo(new ConnectionPlace(PlayerId, world.Id, null)))
        {
            await worldGrain.Leave(PlayerId, Context.ConnectionId);
            throw new HubException(ClosedMessage);
        }

        metrics.EnteredWorld(world.Id);
        await TellLaneAsync(lane => lane.Came(PlayerId));
    }

    private async Task<RoomSnapshot> EnterAsCurrentTab(WorldDefinition world)
    {
        await EnterWorldAsCurrentTab(world);
        var townSquare = RoomKey.For(world.Id, rooms.OfWorld(world.Id).Start.Id);
        try
        {
            return await JoinRoom(world.Id, townSquare, throughDoor: null);
        }
        catch (Exception e) when (e is not OperationCanceledException && !heartbeat.IsClosed(Context.ConnectionId))
        {
            // Town Square is full (or couldn't answer): the next place in the world with room, not no room.
            if (await GoSomewhere(new ConnectionPlace(PlayerId, world.Id, null), townSquare, e) is { } landed)
            {
                return landed;
            }

            throw;
        }
    }

    // The world, when this player may be in it: the preview world is the admins' alone, and looks like no world at all to anyone else.
    private WorldDefinition PlayableWorld(string worldId) =>
        WorldCatalog.Find(worldId) is { } world && (!world.AdminOnly || moderation.IsAdmin(PlayerId))
            ? world
            : throw new HubException("That world doesn't exist.");

    public async Task<RoomSnapshot> GoToRoom(string roomId)
    {
        if (Here is null)
        {
            throw new HubException("Pick a world first.");
        }

        await EnsureCurrentTab();
        // Read after the wait: the heartbeat may have moved it meanwhile (a lost room or world).
        var place = Here ?? throw new HubException("Pick a world first.");
        var room = rooms.OfWorld(place.WorldId).Find(roomId) ?? throw new HubException("That room doesn't exist.");
        // A room behind a sealed door refuses the cat before it leaves where it is, so it stays just as it was
        // (JoinRoom asks again, the last word).
        await EnsureMayEnter(place.WorldId, room.Id);
        return await MoveInto(place, RoomKey.For(place.WorldId, room.Id));
    }

    /// <summary>Goes into the player's own home, from wherever in the world they are.</summary>
    public Task<RoomSnapshot> GoHome() => VisitHome(PlayerId);

    /// <summary>
    /// Goes into a player's home, if its owner lets this player in (<see cref="Home.MayVisit"/>), at its spawn point by the
    /// door. The player stays in the world they came from: the home's door leads back to its Town Square.
    /// </summary>
    public async Task<RoomSnapshot> VisitHome(Guid ownerId)
    {
        if (Here is null)
        {
            throw new HubException("Pick a world first.");
        }

        await EnsureCurrentTab();
        await PlayersRule(() => homes.VisitAsync(PlayerId, ownerId, Context.ConnectionAborted));
        // Read after the waits: the heartbeat may have moved it meanwhile (a lost room or world).
        var place = Here ?? throw new HubException("Pick a world first.");
        return await IntoHome(place, ownerId, at: null);
    }

    // Into the home of <ownerId>, which said that this player may visit.
    private async Task<RoomSnapshot> IntoHome(ConnectionPlace place, Guid ownerId, Position? at)
    {
        var key = RoomKey.ForHome(ownerId);

        // Not refused as "You're home already": a room deactivating with cats still in it tells each tab RoomLost
        // itself (RoomGrain.TellLost), which doesn't go through SessionHeartbeat.LeaveLostRoom, so the hub's place for
        // this tab can still point at that same, now-lost home. The client answers RoomLost by calling VisitHome again;
        // MoveInto treats place.RoomKey == key as already left (skips Leave) and walks it back in.
        var snapshot = await MoveInto(place, key, at);
        // Home, or not let in and landed somewhere else on the way out (the snapshot says why): nothing to check again.
        if (ownerId == PlayerId || snapshot.Home?.OwnerId != ownerId)
        {
            return snapshot;
        }

        // Checked again, now the cat is in: an owner who made the home stricter meanwhile looked at who was in it when
        // this cat was still on its way, and missed it. Either that look sees the cat, or this check sees the change.
        try
        {
            await homes.VisitAsync(PlayerId, ownerId, CancellationToken.None);
        }
        catch (DomainException e)
        {
            var refused = new HubException(e.Message);
            if (await BackOut(place, key, refused) is { } landed)
            {
                return landed;
            }

            throw refused;
        }
        catch (Exception)
        {
            // Couldn't be checked: not let in, rather than in a home the browser doesn't know it is in. The home did
            // open (the check is what failed), so BackOut is told that, rather than the generic "couldn't be opened".
            var refused = new HubException("Couldn't check that you may visit.");
            if (await BackOut(place, key, refused) is { } landed)
            {
                return landed;
            }

            throw;
        }

        return snapshot;
    }

    // Takes the cat out of the home <key> it may not stay in (<reason>): back into the room it came from (null: the browser
    // still shows it), or somewhere else on its way out (that place's snapshot, saying why).
    private async Task<RoomSnapshot?> BackOut(ConnectionPlace from, string key, Exception reason)
    {
        var now = Here;
        if (now?.RoomKey != key || !MoveTo(now with { RoomKey = null }))
        {
            return null;
        }

        await LeaveRoom(key);
        return await GoSomewhere(from, key, reason);
    }

    // Somewhere to be, for a cat coming from <from> that the room <refused> didn't take (<reason>): the first place on its
    // way out that takes it (the Domain's WayOut: back into the room it left, unless that's another player's home, which
    // may no longer let it in; then the world's rooms; then its own home, which always has room for its owner). Null when
    // that is the room it left (by the door <throughDoor> it went out of): the browser still shows it, and says why the
    // cat stayed. Otherwise the snapshot of where it landed, saying why it is there. Never in no room: when nothing
    // answers, the connection keeps the room it left as its place, whose next renewal finds the cat gone and sends
    // RoomLost, and the browser comes back in by the way it always does.
    private async Task<RoomSnapshot?> GoSomewhere(
        ConnectionPlace from, string refused, Exception reason, string? throughDoor = null)
    {
        if (heartbeat.IsClosed(Context.ConnectionId))
        {
            return null;
        }

        var cameFrom = from.RoomKey is { } was ? await WhereaboutsAsync(was) : null;
        var deadline = time.GetUtcNow() + WayOutTimeLimit;
        foreach (var place in WayOut.For(rooms.OfWorld(from.WorldId).All, PlayerId, cameFrom, RoomKey.WhereaboutsOf(refused)))
        {
            var timeLeft = deadline - time.GetUtcNow();
            if (timeLeft <= TimeSpan.Zero)
            {
                break;
            }

            var key = RoomKey.For(from.WorldId, place);
            var back = place == cameFrom;
            var joining = JoinRoom(from.WorldId, key, back ? throughDoor : null);
            try
            {
                var snapshot = await joining.WaitAsync(timeLeft, time);
                return back ? null : snapshot with { Notice = Landed(reason, snapshot) };
            }
            catch (TimeoutException) when (!joining.IsCompleted)
            {
                // Nothing answered within what's left of the time limit: stop rather than wait out every remaining
                // place's own ~30 s grain timeout too. (A join that failed with its own timeout is completed, and is
                // a real failure below.)
                LogWayOutTimedOut(logger, PlayerId, key);
                break;
            }
            catch (HubException e) when (!heartbeat.IsClosed(Context.ConnectionId))
            {
                // An ordinary refusal (the room is full, or its owner shut it, or JoinRoom didn't find a profile): the
                // rule, not a fault, so it's expected and logged quietly rather than flooding Warning.
                LogRoomRefused(logger, e, PlayerId, key);
            }
            catch (Exception e) when (e is not OperationCanceledException && !heartbeat.IsClosed(Context.ConnectionId))
            {
                // A real failure (a timeout, say) may still have gone through on the grain's side even though this call
                // didn't hear back: best effort to take the cat back out, so it isn't left there while the loop moves on.
                await BestEffortLeave(key);
                LogNotLandedIn(logger, e, PlayerId, key);
            }
        }

        MoveTo(from);
        return null;
    }

    // Best effort: leaves the room <key> after a failed join that may have gone through anyway (a timeout doesn't say
    // which). A failure here is logged and otherwise ignored: the lease will run out on its own.
    private async Task BestEffortLeave(string key)
    {
        try
        {
            await grains.GetGrain<IRoomGrain>(key).Leave(PlayerId, Context.ConnectionId);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogLeaveAfterFailedJoinFailed(logger, e, PlayerId, key);
        }
    }

    // What a cat that landed in <landed> is told: why it isn't where it was going (a rule's own words; any other failure,
    // plainly), and where it went instead.
    private string Landed(Exception reason, RoomSnapshot landed)
    {
        var why = reason is HubException or GameRuleException ? reason.Message : "That room couldn't be opened just now.";
        var where = landed.Home?.OwnerId == PlayerId ? "home" : $"to {landed.RoomName}";
        return $"{why} You went {where} instead.";
    }

    /// <summary>Puts out a piece of the player's furniture in their home, at (x, z) or, with no spot, wherever it fits.</summary>
    public Task<HomeView> PlaceFurniture(string itemId, double? x, double? z, int quarterTurns) =>
        Furnish(() => homes.PlaceAsync(PlayerId, itemId, x, z, quarterTurns, Context.ConnectionAborted));

    /// <summary>Turns a piece of furniture in the player's home a quarter.</summary>
    public Task<HomeView> TurnFurniture(Guid pieceId) =>
        Furnish(() => homes.TurnAsync(PlayerId, pieceId, Context.ConnectionAborted));

    /// <summary>Puts a piece of furniture in the player's home away.</summary>
    public Task<HomeView> PutAwayFurniture(Guid pieceId) =>
        Furnish(() => homes.PutAwayAsync(PlayerId, pieceId, Context.ConnectionAborted));

    /// <summary>
    /// Changes who may visit the player's home ("Friends", "Anyone" or "Nobody"). Cats in it who no longer may (the home's
    /// rule) are sent out, and told why: their tab takes them to Town Square in their own world (or, when it is full, the
    /// next place on their way out: WayOut).
    /// </summary>
    public async Task<HomeView> LetIntoHome(string visitors)
    {
        if (!Enum.TryParse<HomeVisitors>(visitors, out var choice) || !Enum.IsDefined(choice))
        {
            throw new HubException("That isn't a choice.");
        }

        var home = await Furnish(() => homes.LetInAsync(PlayerId, choice, Context.ConnectionAborted));
        // Saved by now: a send-out that fails leaves its cats until they leave, and the owner keeps their setting.
        await SendOutWhoMayNotStay(
            PlayerId, null, () => Task.FromResult($"{home.OwnerName} changed who can visit their home, so you had to leave."));

        return home;
    }

    // Out of the room the connection is in (if any) and into the room <key>, at its spawn point, or <at>, where the cat of a
    // tab coming back stood.
    private async Task<RoomSnapshot> MoveInto(ConnectionPlace place, string key, Position? at = null)
    {
        if (!MoveTo(place with { RoomKey = null }))
        {
            // The tab closed meanwhile; the disconnect leaves the room it was in.
            throw new HubException(ClosedMessage);
        }

        // was == key: walking back into the very room this tab's place still names (RoomGrain.TellLost told it RoomLost
        // without clearing this place; see VisitHome). Leave would only wake the fresh, empty activation that answers
        // for <key> now, whose GoIfEmpty immediately deactivates it again (nothing to leave: this tab was never in it) -
        // so treat the old place as already left instead of calling Leave at all.
        if (place.RoomKey is { } was && was != key)
        {
            try
            {
                await LeaveRoom(was);
            }
            catch (Exception e) when (e is TimeoutException or SiloUnavailableException)
            {
                // The room can't answer (its pod is stopping: the tab was told the room is lost, and is walking back in).
                // The tab is out of its group already, and nothing renews its lease there any more: it runs out. Any
                // other failure (a live room's own rule, a bug) is a real problem with a cat still in a room nobody
                // told to leave: it must stop the move here, not be swallowed into a ghost cat.
                LogLeaveRoomFailed(logger, e, PlayerId, was);
            }
        }

        try
        {
            return await JoinRoom(place.WorldId, key, throughDoor: null, at);
        }
        catch (Exception e) when (e is not OperationCanceledException && !heartbeat.IsClosed(Context.ConnectionId))
        {
            // The room is full, its owner doesn't let the cat in, or it couldn't be opened: back into the room it left, and
            // told why; or, when it can't go back, into the next place on its way out (GoSomewhere).
            if (await GoSomewhere(place, key, e) is { } landed)
            {
                return landed;
            }

            throw;
        }
    }

    // Sends each of the two out of the other's home if it no longer lets them stay (they stopped being friends). The home is
    // asked who is in it (the room is the truth), unless the other's session says they're somewhere else: a home nobody is
    // in isn't opened for nothing. A session that doesn't know (its Arrived failed, say) still has the home asked.
    private async Task SendOutOfEachOthersHomes(PlayerRelation other)
    {
        // One after the other: both read the database through this call's one context.
        await SendOutOf(
            PlayerId, other.PlayerId, async () => (await players.FindAsync(PlayerId, CancellationToken.None))?.DisplayName);
        await SendOutOf(other.PlayerId, PlayerId, () => Task.FromResult<string?>(other.DisplayName));

        async Task SendOutOf(Guid owner, Guid visitor, Func<Task<string?>> ownerName)
        {
            if (await LocateAsync(visitor) is { } at && RoomKey.HomeOwner(at.WorldId, at.RoomId) != owner)
            {
                return;
            }

            await SendOutWhoMayNotStay(owner, [visitor], async () =>
                $"You and {await ownerName() ?? "that cat"} aren't friends any more, so you had to leave their home.");
        }
    }

    // Of <who> (all the cats in it, when null), sends out of <owner>'s home those its rule no longer lets stay, each told
    // <message> (made only when someone goes). Not cancelled with the tab: a change already saved must send out whoever it
    // says must go. A failure is logged: the change stays saved, and those cats stay until they leave.
    private async Task SendOutWhoMayNotStay(Guid owner, IReadOnlyList<Guid>? who, Func<Task<string>> message)
    {
        try
        {
            var room = grains.GetGrain<IRoomGrain>(RoomKey.ForHome(owner));
            var here = await room.CatsHere();
            IReadOnlyList<Guid> asked = who is null ? here : [.. here.Where(who.Contains)];
            if (asked.Count == 0)
            {
                return;
            }

            var leaving = await homes.MustLeaveAsync(owner, asked, CancellationToken.None);
            if (leaving.Count > 0)
            {
                await room.SendOut(leaving, await message());
            }
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogSendOutFailed(logger, e, owner);
        }
    }

    // Saves a change to the player's home, then shows it to whoever is in it. Saved by then: a home that isn't told shows
    // it to whoever arrives next.
    private async Task<HomeView> Furnish(Func<Task<HomePlan>> change)
    {
        var home = HomeView.From(await PlayersRule(change));
        var key = RoomKey.ForHome(PlayerId);
        try
        {
            await grains.GetGrain<IRoomGrain>(key).Furnish(home);
        }
        catch (Exception e)
        {
            LogFurnishNotShown(logger, e, key);
        }

        return home;
    }

    /// <summary>
    /// Goes through a door of the room the cat is in, which the cat must be standing on: into the room it leads to, just
    /// inside the door there that leads back.
    /// </summary>
    public async Task<RoomSnapshot> GoThroughDoor(string doorId)
    {
        if (Here?.RoomKey is null)
        {
            throw new HubException("You aren't in a room.");
        }

        await EnsureCurrentTab();
        // Read after the wait: the heartbeat may have moved it meanwhile (a lost room or world).
        var place = Here ?? throw new HubException("You aren't in a room.");
        var key = place.RoomKey ?? throw new HubException("You aren't in a room.");
        // A sealed door refuses the cat where it stands, before the room lets it out (the room past it would refuse it too).
        await EnsureMayGoThrough(place.WorldId, key, doorId);

        // Out of the room, and its group, before the room lets the cat go, as in GoToRoom: no renewal meanwhile finds the
        // cat gone, and nothing the room says from here (the cat leaving included) reaches the tab loading the next room.
        if (!MoveTo(place with { RoomKey = null }))
        {
            throw new HubException(ClosedMessage);
        }

        await Groups.RemoveFromGroupAsync(Context.ConnectionId, key);
        DoorTarget target;
        try
        {
            target = await grains.GetGrain<IRoomGrain>(key).LeaveThrough(PlayerId, Context.ConnectionId, doorId);
        }
        catch (GameRuleException e)
        {
            // Not on the door: the cat stays where it is, and so does the tab.
            await BackInto(place, key);
            throw new HubException(e.Message);
        }
        catch
        {
            // The room couldn't answer: back in it too. Had the cat gone after all, the next renewal says so, and the tab
            // walks back in.
            await BackInto(place, key);
            throw;
        }

        await StopMixingIn(key);
        // A home's door leads to a room of the world the cat came from: to the front yard of its house on the lane, or to Town
        // Square while there is no lane.
        var yard = RoomKey.HomeOwner(key) is { } owner ? await YardOfAsync(place.WorldId, owner) : null;
        var next = RoomKey.For(place.WorldId, yard?.RoomId ?? target.RoomId);
        try
        {
            var outside = await JoinRoom(place.WorldId, next, yard is null ? target.DoorId : null, yard?.At);
            return yard?.Notice is { } notice ? outside with { Notice = notice } : outside;
        }
        catch (Exception e) when (e is not OperationCanceledException && !heartbeat.IsClosed(Context.ConnectionId))
        {
            // The room past the door is full (or couldn't answer): the cat comes back in by the door it went through, and
            // is told why; but not straight back into another player's home, which may not let it in any more: then into
            // the next place on its way out (GoSomewhere).
            if (await GoSomewhere(place, next, e, doorId) is { } landed)
            {
                return landed;
            }

            throw;
        }
    }

    // Refuses a cat that may not come into the room <roomId> of <worldId>: one behind a sealed door (DoorGates).
    private async Task EnsureMayEnter(string worldId, string roomId)
    {
        if (DoorGates.ToEnter(rooms.OfWorld(worldId).All, roomId) is { } asks)
        {
            await EnsureMayPass(asks);
        }
    }

    // Refuses a cat that does not meet <asks> with the sealed doors' words.
    private async Task EnsureMayPass(DoorRequirement asks)
    {
        var profile = await players.FindAsync(PlayerId, Context.ConnectionAborted)
            ?? throw new HubException("Your cat wasn't found. Sign in again.");
        if (!DoorGates.MayPass(asks, profile.IsNinja, profile.HasSnowGem))
        {
            throw new HubException(DoorGates.SealedMessageFor(asks));
        }
    }

    // Refuses a cat that may not pass the door <doorId> of the room <key> (a sealed door: DoorGates). In the open world the
    // door may be any outdoor room's; a home's door out is sealed to nobody.
    private async Task EnsureMayGoThrough(string worldId, string key, string doorId)
    {
        var library = rooms.OfWorld(worldId);
        var asks = RoomsWithDoorsOf(library, key).SelectMany(room => room.Doors).Where(door => door.Id == doorId)
            .Select(door => DoorGates.ToEnter(library.All, door.ToRoom)).FirstOrDefault(requirement => requirement is not null);
        if (asks is { } requirement)
        {
            await EnsureMayPass(requirement);
        }
    }

    // The rooms whose doors a cat in the grain <key> may go through: the room; in the open world, every outdoor room; none
    // for a home (its door out is no room's).
    private static IEnumerable<RoomDefinition> RoomsWithDoorsOf(IRoomLibrary library, string key)
    {
        if (RoomKey.HomeOwner(key) is not null)
        {
            return [];
        }

        if (RoomKey.IsOverworld(key))
        {
            return library.All.Where(room => room.Place is not null);
        }

        var room = library.Find(RoomKey.Parse(key).RoomId);
        return room is null ? [] : [room];
    }

    // Puts the connection back in the room it was leaving, which kept its cat. Had the tab closed meanwhile, its
    // disconnect found it in no room, so the cat is taken out here.
    private async Task BackInto(ConnectionPlace place, string key)
    {
        await Groups.AddToGroupAsync(Context.ConnectionId, key);
        if (!MoveTo(place))
        {
            await LeaveRoom(key);
            throw new HubException(ClosedMessage);
        }
    }

    /// <summary>Answers at once: the client's debug overlay times the round trip.</summary>
    public Task Ping() => Task.CompletedTask;

    public Task Move(double x, double z) => InRoom(room => room.Move(PlayerId, x, z));

    public async Task Say(string text)
    {
        // Muted everywhere: refused with why and until when (the browser has turned its chat off already). From this pod's
        // read of the player's standing, as for the ban: chat doesn't read the database every line.
        await PlayersRule(async () =>
        {
            await standings.EnsureMayChatAsync(PlayerId, Context.ConnectionAborted);
            return true;
        });

        var place = await InRoom(room => room.Say(PlayerId, text));
        metrics.Said(place.WorldId);
    }

    /// <summary>Sit, meow, wave or sleep: the room shows it to everyone in it.</summary>
    public async Task Emote(string emote)
    {
        var place = await InRoom(room => room.Emote(PlayerId, emote));
        metrics.Emoted(place.WorldId, emote);
    }

    /// <summary>Throws at a spot of the room's floor (out in the open world, a world spot): everyone who sees the cat sees it fly.</summary>
    public async Task Throw(double x, double z)
    {
        var place = await InRoom(room => room.ThrowAt(PlayerId, x, z));
        metrics.Threw(place.WorldId);
    }

    /// <summary>Casts into the room's pond; the bite comes as FishBit, to the tab playing the cat then.</summary>
    public Task Cast() => InRoom(room => room.Cast(PlayerId));

    /// <summary>
    /// Reels in. A catch is paid into the player's coins first, and only once it's saved is the room shown it; a catch
    /// that can't be paid is shown to nobody, and the player is told.
    /// </summary>
    public async Task<ReelView> Reel()
    {
        var (place, key, reel) = await InRoom<ReelView>(room => room.Reel(PlayerId));
        if (reel is not { Outcome: ReelView.Caught, FishId: { } fishId, FishName: { } fishName })
        {
            return reel;
        }

        PlayerProfile paid;
        try
        {
            // Not the connection's token: a tab that closes right after reeling (a refresh) must not cancel the payment.
            paid = await players.EarnCoinsAsync(PlayerId, reel.Coins, CancellationToken.None);
        }
        catch (Exception e)
        {
            LogCatchNotPaid(logger, e, PlayerId, fishId);
            throw new HubException(CatchNotPaidMessage);
        }

        metrics.Fished(place.WorldId, fishId);
        await Clients.Group(key).CatFished(new CatchView(PlayerId, fishId, fishName, reel.Coins));
        return reel with { TotalCoins = paid.Coins };
    }

    /// <summary>
    /// Picks the mushroom patch the cat stands beside: the room says which are in reach, and the player's own record of
    /// what they picked (kept with the player, the same in every world) decides, and pays it in the same save. A patch
    /// still growing back pays nothing and says when it is back.
    /// </summary>
    public async Task<ForageView> PickMushrooms()
    {
        var (_, _, inReach) = await InRoom<IReadOnlyList<PatchView>>(room => room.MushroomsInReach(PlayerId));
        try
        {
            // Not the connection's token: a tab that closes right after picking must not cancel the payment.
            var outcome = await foraging.PickAsync(PlayerId, [.. inReach.Select(p => p.ToPatch())], CancellationToken.None);
            return ForageView.From(outcome.Forage, outcome.TotalCoins);
        }
        catch (DomainException e)
        {
            throw new HubException(e.Message);
        }
        catch (Exception e)
        {
            LogPickNotPaid(logger, e, PlayerId);
            throw new HubException(PickNotPaidMessage);
        }
    }

    /// <summary>The mushroom patches the player picked that are still growing back, wherever picked: what the browser draws bare.</summary>
    public async Task<IReadOnlyList<ForageView>> MushroomPicks()
    {
        var growing = await foraging.GrowingAsync(PlayerId, Context.ConnectionAborted);
        return [.. growing.Select(forage => ForageView.From(forage, null))];
    }

    /// <summary>Puts on a track at the DJ booth of the room this tab's cat is in, for everyone there.</summary>
    public Task PlayTrack(string track) => InRoom(room => room.PlayTrack(PlayerId, track));

    /// <summary>Starts a ride in the mine cart of the room this tab's cat is in.</summary>
    public async Task StartCartRun()
    {
        await EnsureInRoomWith(room => room.HasMineCart, "The mine cart is in the Old Tunnels.");
        await grains.GetGrain<ICartRunGrain>(PlayerId).Start();
    }

    /// <summary>
    /// Ends the ride started and pays for its score (<see cref="Domain.CartRun.CartRunPay"/>: twenty-five points a coin, up to
    /// what the time ridden allows); the coins paid and the player's coins after.
    /// </summary>
    public async Task<CartRunPaidView> FinishCartRun(int score)
    {
        await EnsureCurrentTab();
        return await Ended(grains.GetGrain<ICartRunGrain>(PlayerId).FinishPaid(score), "That ride wasn't started.");
    }

    /// <summary>Starts unloading the catnip truck, from the sacks of the room this tab's cat is in.</summary>
    public async Task StartCatnipHaul()
    {
        await EnsureInRoomWith(room => room.HasCatnipSacks, "The catnip truck unloads at the Cat Café.");
        await grains.GetGrain<ICatnipHaulGrain>(PlayerId).Start();
    }

    /// <summary>Ends the game started and pays for its score (<see cref="Domain.Catnip.CatnipPay"/>).</summary>
    public async Task<CartRunPaidView> FinishCatnipHaul(int score)
    {
        await EnsureCurrentTab();
        return await Ended(grains.GetGrain<ICatnipHaulGrain>(PlayerId).FinishPaid(score), "That game wasn't started.");
    }

    /// <summary>The herding game's home: what starting or finishing a round away from it is told.</summary>
    internal const string HerdAtThePetPark = "Frogs are herded at the pen in the Pet Park.";

    /// <summary>Starts a round of herding frogs, at the pen of the room this tab's cat is in.</summary>
    public async Task StartHerding()
    {
        await EnsureInRoomWith(room => room.HasHerdingPen, HerdAtThePetPark);
        await grains.GetGrain<IHerdingGrain>(PlayerId).Start();
    }

    /// <summary>
    /// Ends the round started, with <paramref name="caught"/> frogs in the pen and <paramref name="halfSecondsLeft"/> on its
    /// clock, and pays for it (<see cref="Domain.Herding.HerdPay"/>).
    /// </summary>
    public async Task<CartRunPaidView> FinishHerding(int caught, int halfSecondsLeft)
    {
        await EnsureInRoomWith(room => room.HasHerdingPen, HerdAtThePetPark);
        return await Ended(grains.GetGrain<IHerdingGrain>(PlayerId).FinishPaid(caught, halfSecondsLeft), "That round wasn't started.");
    }

    /// <summary>Starts a shift at the pizza belt of the room this tab's cat is in.</summary>
    public async Task StartPizzaShift()
    {
        await EnsureInRoomWith(room => room.HasPizzaBelt, "The pizza belt is in the Pizza Parlor.");
        await grains.GetGrain<IPizzaShiftGrain>(PlayerId).Start();
    }

    /// <summary>Ends the shift started and pays for its score (<see cref="Domain.Pizza.PizzaPay"/>).</summary>
    public async Task<CartRunPaidView> FinishPizzaShift(int score)
    {
        await EnsureCurrentTab();
        return await Ended(grains.GetGrain<IPizzaShiftGrain>(PlayerId).FinishPaid(score), "That shift wasn't started.");
    }

    private const string DjBoothIsInTheClub = "The DJ booth is in the Night Club.";

    /// <summary>Starts recording a song at the DJ booth of the room this tab's cat is in, with no loops playing yet.</summary>
    public async Task StartMixing()
    {
        await EnsureInRoomWith(room => room.HasDjBooth, DjBoothIsInTheClub);
        await grains.GetGrain<IDjMixGrain>(PlayerId).Start();
    }

    /// <summary>
    /// The song recording has <paramref name="loops"/> loops playing from now: the server times them
    /// (<see cref="Domain.Mixing.DjMix"/>). Only from the booth's room: a cat that left it stopped its song (StopMixingIn).
    /// </summary>
    public async Task MixLoops(int loops)
    {
        await EnsureInRoomWith(room => room.HasDjBooth, DjBoothIsInTheClub);
        await grains.GetGrain<IDjMixGrain>(PlayerId).Play(loops);
    }

    /// <summary>Ends the song recording and pays for what it played (<see cref="Domain.Mixing.DjMix"/>), at the booth.</summary>
    public async Task<CartRunPaidView> FinishMixing()
    {
        await EnsureInRoomWith(room => room.HasDjBooth, DjBoothIsInTheClub);
        return await Ended(grains.GetGrain<IDjMixGrain>(PlayerId).FinishPaid(), "That song wasn't started.");
    }

    /// <summary>Starts a ride on the tube behind the boat moored in the room this tab's cat is in.</summary>
    public async Task StartTubeRide()
    {
        await EnsureInRoomWith(room => room.HasSpeedboat, "The boat is at the Dock.");
        await grains.GetGrain<ITubeRideGrain>(PlayerId).Start();
    }

    /// <summary>Ends the ride started and pays for its score (<see cref="Domain.Tube.TubePay"/>).</summary>
    public async Task<CartRunPaidView> FinishTubeRide(int score)
    {
        await EnsureCurrentTab();
        return await Ended(grains.GetGrain<ITubeRideGrain>(PlayerId).FinishPaid(score), "That ride wasn't started.");
    }

    private const string SurfSpotIsAtTheCove = "The surf spot is at Sunny Cove.";

    /// <summary>
    /// Starts a run at the surf spot of the room this tab's cat is in: "lesson", "freestyle", "competition" or "survival".
    /// The run's number comes back, the seed of its dice: the browser rides the run from it and sends what the player does
    /// (SurfMoves), and a connection that drops leaves the run going (the grain ends one left unheard, and pays it).
    /// </summary>
    public async Task<int> StartSurfing(string mode)
    {
        var known = mode switch
        {
            "lesson" => Domain.Surf.SurfMode.Lesson,
            "freestyle" => Domain.Surf.SurfMode.Freestyle,
            "competition" => Domain.Surf.SurfMode.Competition,
            "survival" => Domain.Surf.SurfMode.Survival,
            _ => throw new HubException("That isn't a way to surf."),
        };
        await EnsureInRoomWith(room => room.HasSurfSpot, SurfSpotIsAtTheCove);
        return await grains.GetGrain<ISurfRideGrain>(PlayerId).Start((int)known);
    }

    /// <summary>
    /// What the player did on the wave in run <paramref name="run"/> since the last call, four numbers a change: the
    /// browser's tick, the pointer on the stage, the buttons. Whether the run is still going (false: it ended, FinishSurfing says how).
    /// </summary>
    public async Task<bool> SurfMoves(int run, int[] moves)
    {
        await EnsureCurrentTab();
        try
        {
            return await grains.GetGrain<ISurfRideGrain>(PlayerId).Move(run, moves);
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }
    }

    /// <summary>
    /// Ends run <paramref name="run"/> after <paramref name="ticks"/> ticks: what the grain counted riding its moves and
    /// paid for it (<see cref="Domain.Surf.SurfPay"/>), once, however often a browser that lost the answer asks.
    /// </summary>
    public async Task<SurfPaidView> FinishSurfing(int run, int ticks)
    {
        await EnsureCurrentTab();
        SurfPaid? ride;
        try
        {
            ride = await grains.GetGrain<ISurfRideGrain>(PlayerId).FinishPaid(run, ticks);
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }

        // Paid already, by the grain: only the player's coins are read here. A run this grain doesn't know ended with the pod
        // it was on, which paid it (CountedRunGrain.OnDeactivateAsync) unless it was from before the grain did.
        var coins = await CoinsAsync();
        return ride is null
            ? new SurfPaidView(0, coins, 0, 0, false, true, Updated: true)
            : new SurfPaidView(ride.Coins, coins, ride.Score, ride.Place, ride.Completed, ride.AlreadyPaid);
    }

    /// <summary>
    /// Takes the jetpack at the Beacon and starts a flight round the island: its number. The browser flies it at once and
    /// sends what the player holds (FlightMoves); a connection that drops leaves it going (the grain ends one left unheard).
    /// </summary>
    public async Task<int> StartFlight()
    {
        await EnsureInRoomWith(room => room.HasJetpack, "The jetpack is on top of the Lighthouse.");
        return await grains.GetGrain<IFlightGrain>(PlayerId).Start();
    }

    /// <summary>
    /// What the player held in flight <paramref name="flight"/> since the last call, two numbers a change (the browser's
    /// tick, the buttons), or nothing, only to be heard. Whether the flight is still going (false: it ended, FinishFlight says how).
    /// </summary>
    public async Task<bool> FlightMoves(int flight, int[] moves)
    {
        await EnsureCurrentTab();
        try
        {
            return await grains.GetGrain<IFlightGrain>(PlayerId).Move(flight, moves);
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }
    }

    /// <summary>
    /// Ends flight <paramref name="flight"/> after <paramref name="ticks"/> ticks: what the grain counted flying its moves and
    /// paid for it (<see cref="Domain.Flight.FlightPay"/>), once, however often a browser that lost the answer asks.
    /// </summary>
    public async Task<FlightPaidView> FinishFlight(int flight, int ticks)
    {
        await EnsureCurrentTab();
        FlightPaid? flown;
        try
        {
            flown = await grains.GetGrain<IFlightGrain>(PlayerId).Finish(flight, ticks);
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }

        // Paid already, by the grain: only the player's coins are read here.
        var coins = await CoinsAsync();
        if (flown is null)
        {
            // Not a flight this grain knows: it ended with the pod it was on, and was paid there (CountedRunGrain.OnDeactivateAsync).
            return new FlightPaidView(0, coins, 0, 0, false, true, Updated: true);
        }

        return new FlightPaidView(flown.Coins, coins, flown.Score, flown.Levels, flown.Completed, flown.AlreadyPaid);
    }

    // The duel this tab is in, remembered so a closed tab leaves it.
    private const string DuelItem = "dojo-duel";

    /// <summary>What the Sensei says to a cat below the brown belt.</summary>
    private const string SenseiNotYet = "Come back when you are ready.";

    private sealed record InDuel(string GrainKey, string RoomKey, string Kind);

    /// <summary>The player's belts and wins at the Dojo, and no duel yet.</summary>
    public async Task<DojoScreen> OpenDojo()
    {
        await EnsureInRoomWith(room => room.HasDuelGate, "The card duels are in the Dojo.");
        return Screen(DuelView.From(null, PlayerId, DateTimeOffset.UnixEpoch), await players.DojoRecordAsync(PlayerId, Context.ConnectionAborted));
    }

    /// <summary>Sits down to a duel: at the room's mat ("mat"), or against the student ("practice") or the Sensei ("sensei").</summary>
    public async Task<DojoScreen> SitAtDuel(string kind)
    {
        await EnsureInRoomWith(room => room.HasDuelGate, "The card duels are in the Dojo.");
        if (kind is not ("mat" or "practice" or "sensei"))
        {
            throw new HubException("That isn't a way to duel.");
        }

        var record = await players.DojoRecordAsync(PlayerId, Context.ConnectionAborted);
        var senseiOpen = Domain.Dojo.Belt.MayChallengeSensei(record.Wins, record.IsNinja);
        if (kind == "sensei" && !senseiOpen)
        {
            throw new HubException(SenseiNotYet);
        }

        await LeaveDuel();

        var roomKey = Here!.RoomKey!;
        var duel = new InDuel(kind == "mat" ? $"{roomKey}#mat" : $"{kind}:{PlayerId}", roomKey, kind);
        var player = await players.FindAsync(PlayerId, Context.ConnectionAborted)
            ?? throw new HubException("Your cat wasn't found. Sign in again.");
        Context.Items[DuelItem] = duel;
        return await AtDuel(duel, g => g.Sit(PlayerId, player.DisplayName, kind, senseiOpen), changes: true);
    }

    /// <summary>The duel this tab is in, choosing for anyone out of time.</summary>
    public async Task<DojoScreen> LookAtDuel() => await AtDuel(TheDuel(), g => g.Look(PlayerId), changes: false);

    public async Task<DojoScreen> PlayDuelCard(int cardId)
    {
        await EnsureCurrentTab();
        return await AtDuel(TheDuel(), g => g.Play(PlayerId, cardId), changes: true);
    }

    /// <summary>Leaves the duel this tab is in, if any: one going is the other's.</summary>
    public async Task LeaveDuel()
    {
        if (Context.Items.Remove(DuelItem, out var value) && value is InDuel duel)
        {
            await AtDuel(duel, g => g.Leave(PlayerId), changes: true);
        }
    }

    private InDuel TheDuel() =>
        Context.Items.TryGetValue(DuelItem, out var value) && value is InDuel duel ? duel : throw new HubException("You aren't in a duel.");

    private async Task<DojoScreen> AtDuel(InDuel duel, Func<IDojoDuelGrain, Task<DuelAnswer>> act, bool changes)
    {
        DuelAnswer answer;
        try
        {
            answer = await act(grains.GetGrain<IDojoDuelGrain>(duel.GrainKey));
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }

        if (answer.WonBy is { } winner)
        {
            await players.WinDuelAsync(winner, answer.OverSensei, CancellationToken.None);
        }

        // A change at the mat, or a round or win another look brought about, is news to the other player.
        if (duel.Kind == "mat" && (changes || answer.WonBy is not null))
        {
            await Clients.OthersInGroup(duel.RoomKey).DojoMatChanged();
        }

        return Screen(answer.View, await players.DojoRecordAsync(PlayerId, CancellationToken.None));
    }

    private static DojoScreen Screen(DuelView view, DojoRecord record)
    {
        var next = record.IsNinja ? null : Domain.Dojo.Belt.Next(record.Wins);
        return new DojoScreen(
            view, record.Wins, record.IsNinja, Domain.Dojo.Belt.Of(record.Wins, record.IsNinja), next?.Name, next?.Wins ?? 0,
            Domain.Dojo.Belt.MayChallengeSensei(record.Wins, record.IsNinja));
    }

    // The table of Fire Stones this tab sat at (or watches), remembered so a closed tab gets up from it.
    private const string FireItem = "fire-table";

    // Sensei: the player's own game against the Sensei (no table of the room's: Table -1).
    private sealed record AtFire(string GrainKey, string RoomKey, int Table, bool Sensei = false);

    /// <summary>What a cat that isn't in the fire dojo is told when it asks for its Sensei.</summary>
    private const string NoFireSensei = "The Sensei sits in the fire dojo.";

    /// <summary>
    /// Opens the fire dojo's Sensei's menu: he gives the cat its amulet the first time (with an empty socket for each
    /// element's gem), and says whether it owns the whole fire suit (only then can it beat him) and has the fire gem.
    /// </summary>
    public async Task<FireSenseiScreen> OpenFireSensei()
    {
        await BeforeSensei(room => room.HasFireSensei, NoFireSensei);
        var given = await AmuletFromSensei();
        var record = await FireGemSaved(await players.FireRecordAsync(PlayerId, CancellationToken.None));
        return new FireSenseiScreen(given, record.SuitComplete, record.HasFireGem, FireSuitView.Of(record.SuitPoints));
    }

    /// <summary>
    /// Sits down to Fire Stones against the Sensei, one cat alone with him: a game of its own, played with the tables'
    /// calls (LookAtFire, PickFireStone, MoveOnFire...). He always holds the winning card unless the cat owns the whole fire
    /// suit; beating him earns the fire gem. No coins, no win at Fire Stones, nothing toward the suit; losing costs nothing.
    /// </summary>
    public async Task<FireScreen> ChallengeFireSensei()
    {
        var player = await BeforeSensei(room => room.HasFireSensei, NoFireSensei);
        // A game he lost whose gem isn't saved yet is saved before a new one replaces it (else the cat is told, and it stays).
        var record = await FireGemSaved(await players.FireRecordAsync(PlayerId, CancellationToken.None));
        var grainKey = FireStonesGrain.SenseiKeyOf(PlayerId, Context.ConnectionId);
        // A table this tab sat at is left first.
        if (Context.Items.TryGetValue(FireItem, out var value) && value is AtFire before && before.GrainKey != grainKey)
        {
            await LeaveFire();
        }

        var at = new AtFire(grainKey, Here!.RoomKey!, -1, Sensei: true);
        Context.Items[FireItem] = at;
        return await AtFireTable(at, g => g.SitWithSensei(PlayerId, player.DisplayName, record.SuitComplete), changes: true);
    }

    // A win over the fire dojo's Sensei, in this tab's game against him, whose gem couldn't be saved then: saved now (its
    // record as it is then), or the reason it can't be, thrown.
    private async Task<FireRecord> FireGemSaved(FireRecord record) =>
        await GemSaved(
            record.SuitComplete && !record.HasFireGem,
            async () => (await grains.GetGrain<IFireStonesGrain>(FireStonesGrain.SenseiKeyOf(PlayerId, Context.ConnectionId)).Look(PlayerId)).View,
            view => EarnFireGemIfWon(view, record),
            record);

    // When <owed> (the cat has the whole suit but not his gem): the cat's game against him as it is now (<look>), its gem
    // saved if he lost it (<earn>, which throws what can't be saved); else <record> as it is.
    private static async Task<TRecord> GemSaved<TView, TRecord>(bool owed, Func<Task<TView>> look, Func<TView, Task<TRecord>> earn, TRecord record) =>
        owed ? await earn(await look()) : record;

    // The cat before an element dojo's Sensei: in the room he sits in (else it is told <notHere>), and a ninja.
    private async Task<PlayerProfile> BeforeSensei(Func<Domain.Rooms.RoomDefinition, bool> hasHim, string notHere)
    {
        await EnsureInRoomWith(hasHim, notHere);
        var player = await players.FindAsync(PlayerId, Context.ConnectionAborted)
            ?? throw new HubException("Your cat wasn't found. Sign in again.");
        if (!player.IsNinja)
        {
            throw new HubException(DoorGates.SealedMessage);
        }

        return player;
    }

    // An element dojo's Sensei gives the cat its amulet, the first time it comes to either: whether he did now. Not the
    // connection's token: an amulet given must be saved even if the tab closes meanwhile.
    private async Task<bool> AmuletFromSensei()
    {
        var (_, given) = await PlayersRule(() => shop.ReceiveAmuletAsync(PlayerId, CancellationToken.None));
        return given;
    }

    /// <summary>
    /// Sits at table <paramref name="table"/> of the fire dojo's tables of Fire Stones (in the room's order): a seat while one is
    /// free, else watching. Only ninjas play, as only ninjas get into the fire dojo.
    /// </summary>
    public async Task<FireScreen> SitAtFire(int table)
    {
        var (grainKey, roomKey, seats) = await FireTableHere(table);
        var player = await players.FindAsync(PlayerId, Context.ConnectionAborted)
            ?? throw new HubException("Your cat wasn't found. Sign in again.");
        if (!player.IsNinja)
        {
            throw new HubException(DoorGates.SealedMessage);
        }

        // Another table this tab sat at is left first.
        if (Context.Items.TryGetValue(FireItem, out var value) && value is AtFire before && before.GrainKey != grainKey)
        {
            await LeaveFire();
        }

        var at = new AtFire(grainKey, roomKey, table);
        Context.Items[FireItem] = at;
        return await AtFireTable(at, g => g.Sit(PlayerId, player.DisplayName, seats), changes: true);
    }

    /// <summary>The table this tab sits at, moving or choosing for anyone out of time.</summary>
    public async Task<FireScreen> LookAtFire() => await AtFireTable(TheFire(), g => g.Look(PlayerId), changes: false);

    /// <summary>Moves this player's cat to <paramref name="stone"/> on its turn, one of the two its spin reaches.</summary>
    public async Task<FireScreen> MoveOnFire(int stone)
    {
        await EnsureCurrentTab();
        return await AtFireTable(TheFire(), g => g.Move(PlayerId, stone), changes: true);
    }

    /// <summary>Picks stone <paramref name="stone"/> (0 to 5) of the inner ring on this player's turn: every number is turned up.</summary>
    public async Task<FireScreen> PickFireStone(int stone)
    {
        await EnsureCurrentTab();
        return await AtFireTable(TheFire(), g => g.PickStone(PlayerId, stone), changes: true);
    }

    /// <summary>Chooses the element of the battle ("fire", "water" or "snow") on the all-elements stone, on this player's turn.</summary>
    public async Task<FireScreen> ChooseFireElement(string element)
    {
        await EnsureCurrentTab();
        return await AtFireTable(TheFire(), g => g.ChooseElement(PlayerId, element), changes: true);
    }

    /// <summary>Chooses the cat in <paramref name="seat"/> to duel on a card-duel stone, on this player's turn.</summary>
    public async Task<FireScreen> ChooseFireOpponent(int seat)
    {
        await EnsureCurrentTab();
        return await AtFireTable(TheFire(), g => g.ChooseOpponent(PlayerId, seat), changes: true);
    }

    /// <summary>Chooses a card for the battle going.</summary>
    public async Task<FireScreen> PlayFireCard(int cardId)
    {
        await EnsureCurrentTab();
        return await AtFireTable(TheFire(), g => g.Play(PlayerId, cardId), changes: true);
    }

    /// <summary>Gets up from the table of Fire Stones this tab sits at, if any: a cat leaving a game going is out of it.</summary>
    public async Task LeaveFire()
    {
        if (Context.Items.Remove(FireItem, out var value) && value is AtFire at)
        {
            await AtFireTable(at, g => g.Leave(PlayerId), changes: true);
        }
    }

    private AtFire TheFire() =>
        Context.Items.TryGetValue(FireItem, out var value) && value is AtFire at ? at : throw new HubException("You aren't at a table of Fire Stones.");

    private async Task<(string GrainKey, string RoomKey, int Seats)> FireTableHere(int table)
    {
        var place = Here ?? throw new HubException("You aren't in a room.");
        var key = place.RoomKey ?? throw new HubException("You aren't in a room.");
        await EnsureCurrentTab();
        var roomId = await CurrentRoomIdAsync(key);
        if (roomId is null || rooms.OfWorld(place.WorldId).Find(roomId) is not { } room || table < 0 || table >= room.FireTables.Count)
        {
            throw new HubException("The tables of Fire Stones are in the fire dojo.");
        }

        return ($"{key}#fire{table}", key, room.FireTables[table]);
    }

    // Makes a change at a table of Fire Stones, counts a win it ended in, and tells the others in the room to look again.
    private async Task<FireScreen> AtFireTable(AtFire at, Func<IFireStonesGrain, Task<FireAnswer>> act, bool changes)
    {
        FireAnswer answer;
        try
        {
            answer = await act(grains.GetGrain<IFireStonesGrain>(at.GrainKey));
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }

        var record = await players.FireRecordAsync(PlayerId, CancellationToken.None);
        string? notice = null;
        if (at.Sensei)
        {
            (record, notice) = await TryEarnFireGem(answer.View, record);
        }
        else if (answer.WonBy is { } placed)
        {
            var cats = answer.CatsCounted;
            await CountFirePlace(placed, (cat, ct) => players.WinFireAsync(cat, cats, ct));
            foreach (var other in answer.OthersPlaced)
            {
                // A place that adds nothing: no call for it.
                if (Domain.Dojo.FireSuit.PointsFor(cats, other.Place) > 0)
                {
                    await CountFirePlace(other.Id, (cat, ct) => players.PlaceInFireAsync(cat, other.Place, cats, ct));
                }
            }
        }

        // A game against the Sensei is the player's alone: nobody else looks at it.
        if (!at.Sensei && (changes || answer.WonBy is not null))
        {
            await Clients.OthersInGroup(at.RoomKey).FireTableChanged(at.Table);
        }

        return new FireScreen(answer.View, record.Wins, record.IsNinja, FireSuitView.Of(record.SuitPoints), record.HasFireGem, at.Sensei, notice);
    }

    /// <summary>What a player whose gem of <paramref name="element"/> couldn't be saved is told: opening the Sensei's menu tries again.</summary>
    private static string GemNotSaved(string element) =>
        $"You beat the Sensei, but the {element} gem couldn't be saved just now. Talk to him again for it.";

    // As EarnFireGemIfWon, but a gem that can't be saved is said (a notice beside the game, which shows as it ended), not thrown.
    private async Task<(FireRecord Record, string? Notice)> TryEarnFireGem(FireView view, FireRecord record)
    {
        try
        {
            return (await EarnFireGemIfWon(view, record), null);
        }
        catch (HubException e)
        {
            return (record, e.Message);
        }
    }

    // Whenever the player's game against the Sensei shows him beaten (on every look, not only the call that ended it, so a
    // gem that couldn't be saved is saved on the next: opening his menu looks again), and the cat has no fire gem yet: the
    // fire gem, set in its amulet and shown in the room the cat is in; the record as it is then.
    private async Task<FireRecord> EarnFireGemIfWon(FireView view, FireRecord record) =>
        await EarnGemIfWon(
            view.State == "over" && view.WinnerId == PlayerId && !record.HasFireGem && record.SuitComplete,
            () => shop.EarnFireGemAsync(PlayerId, CancellationToken.None), e => LogFireGemNotSaved(logger, e, PlayerId), Domain.Players.Player.FireGem)
            ? await players.FireRecordAsync(PlayerId, CancellationToken.None)
            : record;

    // When <due> (a Sensei beaten by a cat with the whole suit and no gem of his yet): the gem <earn> sets in its amulet,
    // shown in the room the cat is in; one that can't be saved is <logged> and thrown, saying so. Whether it was earned.
    private async Task<bool> EarnGemIfWon(bool due, Func<Task<(Wardrobe Wardrobe, bool Earned)>> earn, Action<Exception> logged, string element)
    {
        if (!due)
        {
            return false;
        }

        try
        {
            await Dress(async () => (await earn()).Wardrobe);
        }
        catch (Exception e)
        {
            logged(e);
            throw new HubException(GemNotSaved(element));
        }

        return true;
    }

    // Counts a cat's place in a game of Fire Stones that ended (a win, or second place's points toward the fire suit): one
    // that can't be counted is logged, and the game goes on for the others.
    private async Task CountFirePlace(Guid cat, Func<Guid, CancellationToken, Task<FireRecord>> count)
    {
        try
        {
            await count(cat, CancellationToken.None);
        }
        catch (Exception e)
        {
            LogFireWinNotCounted(logger, e, cat);
        }
    }

    // The table of Cascade Run this tab sat at (or watches), remembered so a closed tab gets up from it.
    private const string WaterItem = "water-table";

    // Sensei: the player's own race against the Sensei (no table of the room's: Table -1).
    private sealed record AtWater(string GrainKey, string RoomKey, int Table, bool Sensei = false);

    /// <summary>What a cat that isn't in the water dojo is told when it asks for its Sensei.</summary>
    private const string NoWaterSensei = "The Sensei sits in the water dojo.";

    /// <summary>
    /// Opens the water dojo's Sensei's menu: he gives the cat its amulet the first time it comes to either Sensei (with an
    /// empty socket for each element's gem), and says whether it owns the whole water suit (only then can it beat him) and
    /// has the water gem.
    /// </summary>
    public async Task<WaterSenseiScreen> OpenWaterSensei()
    {
        await BeforeSensei(room => room.HasWaterSensei, NoWaterSensei);
        var given = await AmuletFromSensei();
        var record = await WaterGemSaved(await players.WaterRecordAsync(PlayerId, CancellationToken.None));
        return new WaterSenseiScreen(given, record.SuitComplete, record.HasWaterGem, SuitView.OfWater(record.SuitPoints));
    }

    /// <summary>
    /// Sits down to Cascade Run against the Sensei, one cat alone with him: a race of its own, played with the tables' calls
    /// (LookAtWater, MoveOnWater, ThrowWaterCard). He always gets to the gong first unless the cat owns the whole water suit;
    /// beating him earns the water gem. No coins, no win at Cascade Run, nothing toward the suit; losing costs nothing.
    /// </summary>
    public async Task<WaterScreen> ChallengeWaterSensei()
    {
        var player = await BeforeSensei(room => room.HasWaterSensei, NoWaterSensei);
        // A race he lost whose gem isn't saved yet is saved before a new one replaces it (else the cat is told, and it stays).
        var record = await WaterGemSaved(await players.WaterRecordAsync(PlayerId, CancellationToken.None));
        var grainKey = CascadeRunGrain.SenseiKeyOf(PlayerId, Context.ConnectionId);
        // A table this tab sat at is left first.
        if (Context.Items.TryGetValue(WaterItem, out var value) && value is AtWater before && before.GrainKey != grainKey)
        {
            await LeaveWater();
        }

        var at = new AtWater(grainKey, Here!.RoomKey!, -1, Sensei: true);
        Context.Items[WaterItem] = at;
        return await AtWaterTable(at, g => g.SitWithSensei(PlayerId, player.DisplayName, record.SuitComplete), changes: true);
    }

    // As FireGemSaved, for this tab's race against the water dojo's Sensei.
    private async Task<WaterRecord> WaterGemSaved(WaterRecord record) =>
        await GemSaved(
            record.SuitComplete && !record.HasWaterGem,
            async () => (await grains.GetGrain<ICascadeRunGrain>(CascadeRunGrain.SenseiKeyOf(PlayerId, Context.ConnectionId)).Look(PlayerId)).View,
            view => EarnWaterGemIfWon(view, record),
            record);

    /// <summary>
    /// Sits at table <paramref name="table"/> of the water dojo's tables of Cascade Run (in the room's order): a seat while one
    /// is free, else watching. Only ninjas race, as only ninjas get into the water dojo.
    /// </summary>
    public async Task<WaterScreen> SitAtWater(int table)
    {
        var (grainKey, roomKey, seats) = await WaterTableHere(table);
        var player = await players.FindAsync(PlayerId, Context.ConnectionAborted)
            ?? throw new HubException("Your cat wasn't found. Sign in again.");
        if (!player.IsNinja)
        {
            throw new HubException(DoorGates.SealedMessage);
        }

        // Another table this tab sat at is left first.
        if (Context.Items.TryGetValue(WaterItem, out var value) && value is AtWater before && before.GrainKey != grainKey)
        {
            await LeaveWater();
        }

        var at = new AtWater(grainKey, roomKey, table);
        Context.Items[WaterItem] = at;
        return await AtWaterTable(at, g => g.Sit(PlayerId, player.DisplayName, seats), changes: true);
    }

    /// <summary>The table this tab sits at, once the waterfall has taken every row whose time came.</summary>
    public async Task<WaterScreen> LookAtWater() => await AtWaterTable(TheWater(), g => g.Look(PlayerId), changes: false);

    /// <summary>Moves this player's cat onto the clear stone at <paramref name="row"/>, <paramref name="column"/> next to it.</summary>
    public async Task<WaterScreen> MoveOnWater(int row, int column)
    {
        await EnsureCurrentTab();
        return await AtWaterTable(TheWater(), g => g.Move(PlayerId, row, column), changes: true);
    }

    /// <summary>Throws a card of this player's stream at the stone at <paramref name="row"/>, <paramref name="column"/> next to its cat.</summary>
    public async Task<WaterScreen> ThrowWaterCard(int cardId, int row, int column)
    {
        await EnsureCurrentTab();
        return await AtWaterTable(TheWater(), g => g.Play(PlayerId, cardId, row, column), changes: true);
    }

    /// <summary>Gets up from the table of Cascade Run this tab sits at, if any: a cat leaving a race going is out of it.</summary>
    public async Task LeaveWater()
    {
        if (Context.Items.Remove(WaterItem, out var value) && value is AtWater at)
        {
            await AtWaterTable(at, g => g.Leave(PlayerId), changes: true);
        }
    }

    private AtWater TheWater() =>
        Context.Items.TryGetValue(WaterItem, out var value) && value is AtWater at ? at : throw new HubException("You aren't at a table of Cascade Run.");

    private async Task<(string GrainKey, string RoomKey, int Seats)> WaterTableHere(int table)
    {
        var place = Here ?? throw new HubException("You aren't in a room.");
        var key = place.RoomKey ?? throw new HubException("You aren't in a room.");
        await EnsureCurrentTab();
        var roomId = await CurrentRoomIdAsync(key);
        if (roomId is null || rooms.OfWorld(place.WorldId).Find(roomId) is not { } room || table < 0 || table >= room.WaterTables.Count)
        {
            throw new HubException("The tables of Cascade Run are in the water dojo.");
        }

        return ($"{key}#water{table}", key, room.WaterTables[table]);
    }

    // Makes a change at a table of Cascade Run, counts the places a race ended in (a win, and the places' points toward the
    // water suit), and tells the others in the room to look again.
    private async Task<WaterScreen> AtWaterTable(AtWater at, Func<ICascadeRunGrain, Task<WaterAnswer>> act, bool changes)
    {
        WaterAnswer answer;
        try
        {
            answer = await act(grains.GetGrain<ICascadeRunGrain>(at.GrainKey));
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }

        if (at.Sensei)
        {
            // A race against the Sensei counts nothing but his gem, and nobody else looks at it.
            var (mine, notice) = await TryEarnWaterGem(answer.View, await players.WaterRecordAsync(PlayerId, CancellationToken.None));
            return new WaterScreen(answer.View, mine.Wins, mine.IsNinja, SuitView.OfWater(mine.SuitPoints), mine.HasWaterGem, Sensei: true, notice);
        }

        await CountWaterPlaces(answer);
        if (changes || answer.WonBy is not null)
        {
            await Clients.OthersInGroup(at.RoomKey).WaterTableChanged(at.Table);
        }

        var record = await players.WaterRecordAsync(PlayerId, CancellationToken.None);
        return new WaterScreen(answer.View, record.Wins, record.IsNinja, SuitView.OfWater(record.SuitPoints), record.HasWaterGem);
    }

    // Counts the places a race at a table ended in (its win first), each handed out once.
    private async Task CountWaterPlaces(WaterAnswer answer)
    {
        // An older pod's answer has the win alone.
        IReadOnlyList<Guid> places = [];
        if (answer.Places is { } placed)
        {
            places = placed;
        }
        else if (answer.WonBy is { } won)
        {
            places = [won];
        }

        var cats = answer.CatsCounted;
        var swept = answer.Swept ?? [];
        for (var place = 1; place <= places.Count; place++)
        {
            var cat = places[place - 1];
            var off = swept.Contains(cat);

            // Fourth of four adds nothing: no call for it.
            if (place == 1 || Domain.Dojo.WaterSuit.PointsFor(cats, place, off) > 0)
            {
                await CountWaterPlace(cat, place, cats, off);
            }
        }
    }

    // As EarnWaterGemIfWon, but a gem that can't be saved is said (a notice beside the race, which shows as it ended), not thrown.
    private async Task<(WaterRecord Record, string? Notice)> TryEarnWaterGem(WaterView view, WaterRecord record)
    {
        try
        {
            return (await EarnWaterGemIfWon(view, record), null);
        }
        catch (HubException e)
        {
            return (record, e.Message);
        }
    }

    // Whenever the player's race against the Sensei shows him beaten (on every look, so a gem that couldn't be saved is saved
    // on the next: opening his menu looks again), and the cat has no water gem yet: the water gem, set in its amulet and
    // shown in the room the cat is in; the record as it is then.
    private async Task<WaterRecord> EarnWaterGemIfWon(WaterView view, WaterRecord record) =>
        await EarnGemIfWon(
            view.State == "over" && view.WinnerId == PlayerId && !record.HasWaterGem && record.SuitComplete,
            () => shop.EarnWaterGemAsync(PlayerId, CancellationToken.None), e => LogWaterGemNotSaved(logger, e, PlayerId), Domain.Players.Player.WaterGem)
            ? await players.WaterRecordAsync(PlayerId, CancellationToken.None)
            : record;

    // Counts a cat's place in a race of Cascade Run that ended: one that can't be counted is logged, never lost to the others.
    private async Task CountWaterPlace(Guid cat, int place, int cats, bool swept)
    {
        try
        {
            await players.PlaceInWaterAsync(cat, place, cats, swept, CancellationToken.None);
        }
        catch (Exception e)
        {
            LogWaterPlaceNotCounted(logger, e, cat);
        }
    }

    // The run of the Alpine Slide this tab sat at (or looks at), remembered so a closed tab gets up from it.
    private const string SlideItem = "slide-run";

    private sealed record AtSlide(string GrainKey, string RoomKey, int Run);

    /// <summary>
    /// Sits on a free sled at the start of run <paramref name="run"/> of the Alpine Slide (1 to 4, its start in this room):
    /// the race starts as soon as every sled of the run is taken. A cat still racing on the run is shown its race.
    /// </summary>
    public async Task<SlideScreen> SitAtSlide(int run)
    {
        var place = Here ?? throw new HubException("You aren't in a room.");
        var key = place.RoomKey ?? throw new HubException("You aren't in a room.");
        await EnsureCurrentTab();
        var roomId = await CurrentRoomIdAsync(key);
        if (roomId is null || rooms.OfWorld(place.WorldId).Find(roomId) is not { } room || !room.SlideRuns.Contains(run))
        {
            throw new HubException("The Alpine Slide starts at Scratching Peaks.");
        }

        var player = await players.FindAsync(PlayerId, Context.ConnectionAborted)
            ?? throw new HubException("Your cat wasn't found. Sign in again.");
        var grainKey = SlideRaceGrain.KeyOf(key, roomId, run);
        // Another run this tab sat at is left first.
        if (Context.Items.TryGetValue(SlideItem, out var value) && value is AtSlide before && before.GrainKey != grainKey)
        {
            await LeaveSlide();
        }

        var at = new AtSlide(grainKey, key, run);
        Context.Items[SlideItem] = at;
        return await AtSlideRun(at, g => g.Sit(PlayerId, player.DisplayName, Domain.Slide.SlideTrack.Seats[run - 1], Context.ConnectionId), changes: true);
    }

    /// <summary>The race this tab rides (or the sleds at its run's start), with the places that became final paid.</summary>
    public async Task<SlideScreen> LookAtSlide()
    {
        var at = TheSlide();
        // A tab another has replaced gets up from its sled rather than keep it.
        if (!await Session.IsCurrent(Context.ConnectionId))
        {
            await LeaveSlide();
            throw new HubException(ReplacedMessage);
        }

        return await AtSlideRun(at, g => g.Look(PlayerId), changes: false);
    }

    /// <summary>
    /// This player's cat holds <paramref name="steer"/> keys (−2 to 2, left negative) from tick <paramref name="tick"/> of its
    /// race on, as the browser counted (the server dates it no further back than a moment, and never ahead).
    /// </summary>
    public async Task<SlideScreen> SteerOnSlide(int steer, int tick)
    {
        await EnsureCurrentTab();
        return await AtSlideRun(TheSlide(), g => g.Steer(PlayerId, steer, tick), changes: false);
    }

    /// <summary>Gets up from the Alpine Slide, if this tab is on it: a sled at the start is free again; a cat leaving a race going is out of it.</summary>
    public async Task LeaveSlide()
    {
        if (Context.Items.Remove(SlideItem, out var value) && value is AtSlide at)
        {
            await AtSlideRun(at, g => g.Leave(PlayerId, Context.ConnectionId), changes: true);
        }
    }

    private AtSlide TheSlide() =>
        Context.Items.TryGetValue(SlideItem, out var value) && value is AtSlide at ? at : throw new HubException("You aren't on the Alpine Slide.");

    // Makes a change on a run of the Alpine Slide (whose grain pays the places that became final), says the player's coins
    // when it was paid, and tells the others in the room to look again when the sleds at the start changed.
    private async Task<SlideScreen> AtSlideRun(AtSlide at, Func<ISlideRaceGrain, Task<SlideAnswer>> act, bool changes)
    {
        SlideAnswer answer;
        try
        {
            answer = await act(grains.GetGrain<ISlideRaceGrain>(at.GrainKey));
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }

        var mine = answer.Paid.FirstOrDefault(paid => paid.PlayerId == PlayerId)?.TotalCoins;
        if (changes)
        {
            await Clients.OthersInGroup(at.RoomKey).SlideChanged(at.Run);
        }

        return new SlideScreen(answer.View, mine);
    }

    // The table of Summit Siege this tab sat at (or watches), remembered so a closed tab gets up from it.
    private const string SnowItem = "snow-table";

    private sealed record AtSnow(string GrainKey, string RoomKey, int Table);

    /// <summary>
    /// Opens table <paramref name="table"/> of the snow dojo's tables of Summit Siege (in the room's order): takes the role
    /// <paramref name="role"/> ("fire", "water" or "snow") while it is free, or with none only watches. Only ninjas play, as
    /// only ninjas get into the snow dojo.
    /// </summary>
    public async Task<SnowScreen> SitAtSnow(int table, string role)
    {
        var (grainKey, roomKey, tables) = await SnowTableHere(table);
        var player = await players.FindAsync(PlayerId, Context.ConnectionAborted)
            ?? throw new HubException("Your cat wasn't found. Sign in again.");
        if (!player.IsNinja)
        {
            throw new HubException(DoorGates.SealedMessage);
        }

        // Another table this tab sat at is left first.
        if (Context.Items.TryGetValue(SnowItem, out var value) && value is AtSnow before && before.GrainKey != grainKey)
        {
            await LeaveSnow();
        }

        // A cat plays at one table at a time: one still seated at another of the room's (from another tab) is refused here.
        if (role.Length > 0)
        {
            await RefuseSecondSnowSeat(roomKey, table, tables, "#snow");
        }

        var at = new AtSnow(grainKey, roomKey, table);
        Context.Items[SnowItem] = at;
        return await AtSnowTable(at, g => g.Sit(PlayerId, player.DisplayName, role), changes: true);
    }

    /// <summary>
    /// Opens table <paramref name="table"/> of the fight against Tusk in his cave (in the room's order), as
    /// <see cref="SitAtSnow"/> opens one of Summit Siege: the role <paramref name="role"/> while it is free, or with none only
    /// watches. Only cats holding the snow gem fight him, as only they get into his cave. The same calls look, plan and leave.
    /// </summary>
    public async Task<SnowScreen> SitAtTusk(int table, string role)
    {
        var (grainKey, roomKey, tables) = await TuskTableHere(table);
        var player = await players.FindAsync(PlayerId, Context.ConnectionAborted)
            ?? throw new HubException("Your cat wasn't found. Sign in again.");
        if (!player.HasSnowGem)
        {
            throw new HubException(DoorGates.SnowGemSealedMessage);
        }

        if (Context.Items.TryGetValue(SnowItem, out var value) && value is AtSnow before && before.GrainKey != grainKey)
        {
            await LeaveSnow();
        }

        if (role.Length > 0)
        {
            await RefuseSecondSnowSeat(roomKey, table, tables, "#tusk");
        }

        var at = new AtSnow(grainKey, roomKey, table);
        Context.Items[SnowItem] = at;
        return await AtSnowTable(at, g => g.Sit(PlayerId, player.DisplayName, role), changes: true);
    }

    /// <summary>Starts the fight against Tusk this tab sits at with the ninjas there, fewer than three.</summary>
    public async Task<SnowScreen> StartTusk()
    {
        await EnsureCurrentTab();
        return await AtSnowTable(TheSnow(), g => g.Begin(PlayerId), changes: true);
    }

    /// <summary>The table this tab sits at, playing the turn out once its time is up.</summary>
    public async Task<SnowScreen> LookAtSnow()
    {
        var at = TheSnow();
        // A tab another has replaced (one that ignored being told) gets up from its table rather than keep a seat there.
        if (!await Session.IsCurrent(Context.ConnectionId))
        {
            await LeaveSnow();
            throw new HubException(ReplacedMessage);
        }

        return await AtSnowTable(at, g => g.Look(PlayerId), changes: false);
    }

    // Refuses a seat while the player has one in a game waiting or going at another of the room's <tables> tables. Each is
    // looked at as any cat looks (a game it ended in is paid as ever).
    private async Task RefuseSecondSnowSeat(string roomKey, int table, int tables, string kind)
    {
        for (var other = 0; other < tables; other++)
        {
            if (other == table)
            {
                continue;
            }

            var view = (await ActAtSnow(new AtSnow($"{roomKey}{kind}{other}", roomKey, other), g => g.Look(PlayerId), changes: false)).View;
            var seated = view.State is "waiting" or "playing" && view.Ninjas.Any(n => n.PlayerId == PlayerId && !n.Left);
            if (seated)
            {
                throw new HubException(view.Boss ? "You're fighting Tusk at the other table. Leave it first." : "You're playing at the other table of Summit Siege. Leave it first.");
            }
        }
    }

    /// <summary>
    /// Plans this player's turn <paramref name="turn"/> (the turns played before it, as the view said): the tile its ninja moves
    /// to (its own to stay), its action ("none", "target", "card" or "revive") and the tile aimed at, and whether the plan is ready.
    /// </summary>
    public async Task<SnowScreen> PlanOnSnow(int x, int y, string action, int targetX, int targetY, bool ready, int turn)
    {
        await EnsureCurrentTab();
        return await AtSnowTable(TheSnow(), g => g.Plan(PlayerId, x, y, action, targetX, targetY, ready, turn), changes: true);
    }

    /// <summary>Gets up from the table of Summit Siege this tab sits at, if any: a ninja leaving a game going leaves the mountain.</summary>
    public async Task LeaveSnow()
    {
        if (Context.Items.Remove(SnowItem, out var value) && value is AtSnow at)
        {
            await AtSnowTable(at, g => g.Leave(PlayerId), changes: true);
        }
    }

    private AtSnow TheSnow() =>
        Context.Items.TryGetValue(SnowItem, out var value) && value is AtSnow at ? at : throw new HubException("You aren't at a table of Summit Siege.");

    private async Task<(string GrainKey, string RoomKey, int Tables)> SnowTableHere(int table)
    {
        var place = Here ?? throw new HubException("You aren't in a room.");
        var key = place.RoomKey ?? throw new HubException("You aren't in a room.");
        await EnsureCurrentTab();
        var roomId = await CurrentRoomIdAsync(key);
        if (roomId is null || rooms.OfWorld(place.WorldId).Find(roomId) is not { } room || table < 0 || table >= room.SnowTables)
        {
            throw new HubException("The tables of Summit Siege are in the snow dojo.");
        }

        return ($"{key}#snow{table}", key, room.SnowTables);
    }

    private async Task<(string GrainKey, string RoomKey, int Tables)> TuskTableHere(int table)
    {
        var place = Here ?? throw new HubException("You aren't in a room.");
        var key = place.RoomKey ?? throw new HubException("You aren't in a room.");
        await EnsureCurrentTab();
        var roomId = await CurrentRoomIdAsync(key);
        if (roomId is null || rooms.OfWorld(place.WorldId).Find(roomId) is not { } room || table < 0 || table >= room.TuskTables)
        {
            throw new HubException("Tusk is fought in his ice cave.");
        }

        return ($"{key}#tusk{table}", key, room.TuskTables);
    }

    // Makes a change at a table of Summit Siege, pays each cat a game it ended in pays (the snow track's experience and coins
    // for the rounds its team cleared, and a win if it won), sets the snow gem of a player past its level, and tells the others
    // in the room to look again.
    private async Task<SnowScreen> AtSnowTable(AtSnow at, Func<ISnowTableCalls, Task<SnowAnswer>> act, bool changes)
    {
        var answer = await ActAtSnow(at, act, changes);
        var (record, notice) = await TryEarnSnowGem(await players.SnowRecordAsync(PlayerId, CancellationToken.None));
        return new SnowScreen(answer.View, record.Wins, record.IsNinja, SnowTrackView.Of(record.Xp), record.HasSnowGem, notice, record.Coins);
    }

    // The change at the table, its pay handed out to the cats it is owed to, and the room told.
    private async Task<SnowAnswer> ActAtSnow(AtSnow at, Func<ISnowTableCalls, Task<SnowAnswer>> act, bool changes)
    {
        SnowAnswer answer;
        try
        {
            answer = await act(SnowTableCalls.Of(grains, at.GrainKey));
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }

        // A pod from before the track hands out only its wins: each a game with every round cleared.
        var paid = answer.Paid ?? answer.WonBy;
        var rounds = answer.Paid is null ? Domain.Dojo.SummitSiege.Rounds : answer.Rounds;
        foreach (var cat in paid)
        {
            if (answer.Boss)
            {
                await PayTusk(cat, answer.Experience, answer.Coins, answer.WonBy.Contains(cat));
            }
            else
            {
                await PaySnow(cat, rounds, answer.WonBy.Contains(cat));
            }
        }

        // A turn a look played out too: a tab out of sight only looks when it is told.
        if (changes || answer.Changed || answer.WonBy.Count > 0 || paid.Count > 0)
        {
            await Clients.OthersInGroup(at.RoomKey).SnowTableChanged(at.Table);
        }

        return answer;
    }

    // Pays a cat for a game of Summit Siege its team cleared <rounds> rounds of: the track's experience (and the win), then the
    // coins. Either that can't be saved is logged, never lost to the others nor to the other.
    private async Task PaySnow(Guid cat, int rounds, bool won)
    {
        try
        {
            await players.PlaySnowAsync(cat, rounds, won, CancellationToken.None);
        }
        catch (Exception e)
        {
            LogSnowWinNotCounted(logger, e, cat);
        }

        var coins = Domain.Dojo.SnowSuit.CoinsFor(rounds);
        if (coins <= 0)
        {
            return;
        }

        try
        {
            await players.EarnCoinsAsync(cat, coins, CancellationToken.None);
        }
        catch (Exception e)
        {
            LogRideNotPaid(logger, e, cat, coins);
        }
    }

    // Pays a cat for a fight against Tusk: the snow track's experience (and the win), the coins, and for a win his cloak. Each
    // that can't be saved is logged, never lost to the others.
    private async Task PayTusk(Guid cat, int experience, int coins, bool won)
    {
        try
        {
            await players.PlayTuskAsync(cat, experience, won, CancellationToken.None);
        }
        catch (Exception e)
        {
            LogSnowWinNotCounted(logger, e, cat);
        }

        if (coins > 0)
        {
            try
            {
                await players.EarnCoinsAsync(cat, coins, CancellationToken.None);
            }
            catch (Exception e)
            {
                LogRideNotPaid(logger, e, cat, coins);
            }
        }

        if (!won)
        {
            return;
        }

        try
        {
            await shop.EarnTuskCloakAsync(cat, CancellationToken.None);
        }
        catch (Exception e)
        {
            LogTuskCloakNotGiven(logger, e, cat);
        }
    }

    // On every look at a table, a player whose level has reached the snow gem's and has no gem yet gets it, set in the amulet
    // and shown in the room the cat is in (so a gem that couldn't be saved is saved on the next look); the record as it is then.
    // One that can't be saved is said beside the table, not thrown.
    private async Task<(SnowRecord Record, string? Notice)> TryEarnSnowGem(SnowRecord record)
    {
        if (!record.GemDue)
        {
            return (record, null);
        }

        try
        {
            await Dress(async () => (await shop.EarnSnowGemAsync(PlayerId, CancellationToken.None)).Wardrobe);
        }
        catch (Exception e)
        {
            LogSnowGemNotSaved(logger, e, PlayerId);
            return (record, "You reached the snow gem's level, but the gem couldn't be saved just now. Look again in a moment.");
        }

        return (await players.SnowRecordAsync(PlayerId, CancellationToken.None), null);
    }

    // The table this tab sat at, remembered so a closed tab gets up from it.
    private const string TableItem = "paw-four-table";

    private sealed record TableSat(string GrainKey, string RoomKey);

    /// <summary>
    /// Opens table <paramref name="table"/> of the game tables in this tab's room: sits if a seat is free (or asks again,
    /// or claims an idle game), else watches.
    /// </summary>
    public async Task<PawFourView> SitAtPawFour(int table)
    {
        var (grainKey, roomKey) = await TableHere(table);
        var player = await players.FindAsync(PlayerId, Context.ConnectionAborted)
            ?? throw new HubException("Your cat wasn't found. Sign in again.");
        Context.Items[TableItem] = new TableSat(grainKey, roomKey);
        return await AtTable(roomKey, () => grains.GetGrain<IPawFourGrain>(grainKey).Sit(PlayerId, player.DisplayName));
    }

    /// <summary>Drops a piece into a column of table <paramref name="table"/>, on this player's turn.</summary>
    public async Task<PawFourView> DropPawFour(int table, int column)
    {
        var (grainKey, roomKey) = await TableHere(table);
        return await AtTable(roomKey, () => grains.GetGrain<IPawFourGrain>(grainKey).Drop(PlayerId, column));
    }

    /// <summary>Asks the table's own cat to play at table <paramref name="table"/>, where this player sits alone.</summary>
    public async Task<PawFourView> InvitePawFourTableCat(int table)
    {
        var (grainKey, roomKey) = await TableHere(table);
        return await AtTable(roomKey, () => grains.GetGrain<IPawFourGrain>(grainKey).Invite(PlayerId));
    }

    /// <summary>Gets up from the table this tab sat at, if any.</summary>
    public Task LeavePawFour() => GetUp();

    private async Task GetUp()
    {
        if (!Context.Items.Remove(TableItem, out var value) || value is not TableSat sat)
        {
            return;
        }

        await AtTable(sat.RoomKey, () => grains.GetGrain<IPawFourGrain>(sat.GrainKey).Stand(PlayerId));
    }

    // A closed tab gets up; a table that can't be told frees itself once abandoned.
    private async Task GetUpQuietly()
    {
        try
        {
            await GetUp();
            await LeaveDuel();
            await LeaveFire();
            await LeaveWater();
            await LeaveSnow();
            await LeaveSlide();
        }
        catch (Exception e)
        {
            LogTableNotLeft(logger, e, PlayerId);
        }
    }

    private async Task<(string GrainKey, string RoomKey)> TableHere(int table)
    {
        var place = Here ?? throw new HubException("You aren't in a room.");
        var key = place.RoomKey ?? throw new HubException("You aren't in a room.");
        await EnsureCurrentTab();
        var roomId = await CurrentRoomIdAsync(key);
        if (roomId is null || rooms.OfWorld(place.WorldId).Find(roomId) is not { } room || table < 0 || table >= room.GameTables)
        {
            throw new HubException("There's no such game table here.");
        }

        return ($"{key}#{table}", key);
    }

    // Makes a change at a table, pays what it ended, and shows the room the table.
    private async Task<PawFourView> AtTable(string roomKey, Func<Task<PawFourMove>> change)
    {
        PawFourMove move;
        try
        {
            move = await change();
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }

        foreach (var pay in move.Pays)
        {
            try
            {
                await players.EarnCoinsAsync(pay.PlayerId, pay.Coins, CancellationToken.None);
            }
            catch (Exception e)
            {
                LogRideNotPaid(logger, e, pay.PlayerId, pay.Coins);
            }
        }

        await Clients.Group(roomKey).PawFourChanged(move.View);
        return move.View;
    }

    // The room this tab's cat is in must be one <has> accepts: a game starts from its thing in its room.
    private async Task EnsureInRoomWith(Func<Domain.Rooms.RoomDefinition, bool> has, string otherwise)
    {
        var place = Here ?? throw new HubException("You aren't in a room.");
        var key = place.RoomKey ?? throw new HubException("You aren't in a room.");
        await EnsureCurrentTab();
        var roomId = await CurrentRoomIdAsync(key);
        if (roomId is null || rooms.OfWorld(place.WorldId).Find(roomId) is not { } room || !has(room))
        {
            throw new HubException(otherwise);
        }
    }

    // What a game came to (-1: none was started), paid by its grain (SoloGameGrain); with the player's coins now.
    private async Task<CartRunPaidView> Ended(Task<int> finish, string notStarted)
    {
        int coins;
        try
        {
            coins = await finish;
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }

        return coins < 0 ? throw new HubException(notStarted) : new CartRunPaidView(coins, await CoinsAsync());
    }

    private async Task<int> CoinsAsync() =>
        (await players.FindAsync(PlayerId, Context.ConnectionAborted) ?? throw new HubException("Your cat wasn't found. Sign in again.")).Coins;

    /// <summary>Another cat's player card: who they are, and where this player stands with them.</summary>
    public async Task<PlayerCardView> GetPlayerCard(Guid playerId)
    {
        var relation = await friends.GetAsync(PlayerId, playerId, Context.ConnectionAborted)
            ?? throw new HubException("That cat doesn't exist.");
        return await CardOfAsync(relation);
    }

    /// <summary>Asks the cat to be friends (accepting, if they have asked this player); the card as it is now.</summary>
    public Task<PlayerCardView> AddFriend(Guid playerId) =>
        ChangeFriendship(playerId, friends.RequestAsync);

    public Task<PlayerCardView> AcceptFriend(Guid playerId) =>
        ChangeFriendship(playerId, friends.AcceptAsync);

    public Task<PlayerCardView> DeclineFriend(Guid playerId) =>
        ChangeFriendship(playerId, friends.DeclineAsync);

    /// <summary>Takes back this player's request to the cat.</summary>
    public Task<PlayerCardView> CancelFriendRequest(Guid playerId) =>
        ChangeFriendship(playerId, friends.CancelAsync);

    public Task<PlayerCardView> RemoveFriend(Guid playerId) =>
        ChangeFriendship(playerId, friends.UnfriendAsync, ending: true);

    /// <summary>
    /// An admin acts on another cat, from its card: <paramref name="action"/> "warn", "mute" (<paramref name="length"/>
    /// "1h", "24h" or "7d"), "ban" ("24h", "7d" or "permanent") or "lift", always saying why (<paramref name="reason"/>,
    /// which the player is shown; a warning's words). Only admins (the Domain's rule). The player is told at once
    /// (<see cref="IModerationEffects"/>); the card as it is after.
    /// </summary>
    public async Task<PlayerCardView> Moderate(Guid playerId, string action, string? reason, string? length)
    {
        var request = await PlayersRule(() => Task.FromResult(ModerationRequest.Parse(action, reason, length)));
        // Not the connection's token: a change saved must be told, even if the admin's tab closes meanwhile.
        var standing = await PlayersRule(() => moderation.ModerateAsync(PlayerId, playerId, request, CancellationToken.None));
        await moderationEffects.AppliedAsync(playerId, request.Action, standing);
        var card = await GetPlayerCard(playerId);
        if (request.Action == ModerationAction.Rename)
        {
            await NotifyRenamedAsync(playerId, card.DisplayName);
        }

        return card;
    }

    /// <summary>
    /// An admin bans networks the cat, banned now, played from lately (<paramref name="networkKeys"/>: their keys on its
    /// card), for <paramref name="length"/> ("24h" or "7d"), with the cat's ban's reason (the rules:
    /// <see cref="Domain.Moderation.AddressBan"/>). Every tab on them but an admin's is told at once, and new guests and
    /// sign-ins from them are refused; the card as it is after.
    /// </summary>
    public async Task<PlayerCardView> BanNetworks(Guid playerId, string[] networkKeys, string length)
    {
        EnsureNetworkBans();
        var span = await PlayersRule(() => Task.FromResult(ModerationRequest.NetworkLength(length)));
        // Not the connection's token: a change saved must be told, even if the admin's tab closes meanwhile.
        var banned = await PlayersRule(
            () => networks.BanAsync(PlayerId, playerId, networkKeys ?? [], span, CancellationToken.None));
        await moderationEffects.NetworksBannedAsync(banned);
        return await GetPlayerCard(playerId);
    }

    /// <summary>An admin lifts the bans in force on the networks banned with the cat (none: nothing changes); the card after.</summary>
    public async Task<PlayerCardView> LiftNetworkBans(Guid playerId)
    {
        EnsureNetworkBans();
        var lifted = await PlayersRule(() => networks.LiftOfPlayerAsync(PlayerId, playerId, CancellationToken.None));
        moderationEffects.NetworksLifted(lifted);
        return await GetPlayerCard(playerId);
    }

    /// <summary>The warnings admins left this player that they haven't seen yet, oldest first.</summary>
    public async Task<IReadOnlyList<WarningView>> GetWarnings() =>
        [.. (await moderation.WarningsAsync(PlayerId, Context.ConnectionAborted)).Select(w => new WarningView(w.Id, w.Text))];

    /// <summary>The player closed the warning <paramref name="warningId"/>: it isn't shown again (nor those before it).</summary>
    public Task SawWarning(Guid warningId) => PlayersRule(async () =>
    {
        await moderation.SawWarningAsync(PlayerId, warningId, CancellationToken.None);
        return true;
    });
    /// <summary>The players this one has muted, by name: the browser hides their chat. Asked for on every connect.</summary>
    public async Task<IReadOnlyList<MutedView>> GetMutes() =>
        Views(await mutes.ListAsync(PlayerId, Context.ConnectionAborted));

    /// <summary>Mutes the cat: this player's tabs stop showing its chat. Every tab of the player is told.</summary>
    public Task<IReadOnlyList<MutedView>> Mute(Guid playerId) =>
        ChangeMutes(() => mutes.MuteAsync(PlayerId, playerId, Context.ConnectionAborted));

    /// <summary>Unmutes the cat. Every tab of the player is told.</summary>
    public Task<IReadOnlyList<MutedView>> Unmute(Guid playerId) =>
        ChangeMutes(() => mutes.UnmuteAsync(PlayerId, playerId, Context.ConnectionAborted));

    /// <summary>
    /// Reports the cat, for review, with a reason (a <see cref="ReportReason"/>'s name) and an optional note; and, with
    /// <paramref name="alsoMute"/>, mutes it too. The report keeps the last lines said in the room this tab's cat is in,
    /// read from the room itself: nothing the browser says was said.
    /// </summary>
    public async Task<ReportReceipt> Report(Guid playerId, string reason, string? note, bool alsoMute)
    {
        // By name only: Enum.TryParse would also take numbers and lists of names.
        if (!Enum.GetNames<ReportReason>().Contains(reason, StringComparer.Ordinal))
        {
            throw new HubException("Pick a reason.");
        }

        if (Here is not { RoomKey: { } key } place)
        {
            throw new HubException("You can only report a cat from a room.");
        }

        // What was said in the room, and whether the reported cat is in it (if not, the lines are kept only if some are its).
        // Each read on its own: one that fails doesn't lose the other.
        var room = grains.GetGrain<IRoomGrain>(key);
        IReadOnlyList<ChatView> chat;
        try
        {
            // Out in the open world there's no one chat: what this player's cat heard is what the report keeps.
            chat = RoomKey.IsOverworld(key) ? await room.RecentChatHeardBy(PlayerId) : await room.RecentChat();
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // Filed without them rather than not at all: the reason and the note still say what happened.
            LogReportChatNotRead(logger, e, key);
            chat = [];
        }

        bool otherIsHere;
        try
        {
            otherIsHere = (await room.CatsHere()).Contains(playerId);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // Taken as not here: the lines are still kept if some are the reported cat's.
            LogReportCatsNotRead(logger, e, key);
            otherIsHere = false;
        }

        var why = Enum.Parse<ReportReason>(reason);
        var outcome = await PlayersRule(() => reports.FileAsync(
            PlayerId, playerId, why, note, place.WorldId, key, [.. chat.Select(l => new ChatLine(l.PlayerId, l.Text, l.At))],
            otherIsHere, alsoMute, Context.ConnectionAborted));
        var receipt = new ReportReceipt(outcome.Muted, Views(outcome.Mutes));
        // Only a change: the player's tabs know the list already otherwise.
        if (outcome.MuteAdded)
        {
            await TellMutes(receipt.Mutes);
        }

        return receipt;
    }

    // A change to the player's mutes; every tab of the player (this one too) is told, and hides that chat.
    private async Task<IReadOnlyList<MutedView>> ChangeMutes(Func<Task<IReadOnlyList<MutedPlayer>>> change)
    {
        var after = Views(await PlayersRule(change));
        await TellMutes(after);
        return after;
    }

    // Saved by then: a tab that isn't told gets the list on its next connect.
    private async Task TellMutes(IReadOnlyList<MutedView> after)
    {
        try
        {
            await Clients.User(PlayerUserIdProvider.For(PlayerId)).MutesChanged(after);
        }
        catch (Exception e)
        {
            LogMutesChangedNotSent(logger, e, PlayerId);
        }
    }

    private static IReadOnlyList<MutedView> Views(IReadOnlyList<MutedPlayer> muted) => [.. muted.Select(MutedView.From)];

    /// <summary>The shop: everything in it, and the player's coins, things and what their cat wears.</summary>
    public async Task<ShopView> GetShop() =>
        await ShopHereAsync(await PlayersRule(() => shop.GetAsync(PlayerId, Context.ConnectionAborted)));

    /// <summary>
    /// Buys something with the player's coins (it isn't put on), from the catalogue of the room this tab's cat is in:
    /// the shop's, or the purchase is refused (a rule of the Domain); the shop as it is after.
    /// </summary>
    public async Task<ShopView> Buy(string itemId)
    {
        // Only the tab that plays the cat: a replaced one may still think it is in the shop. (In no room, it buys nothing
        // anyway.)
        if (Here?.RoomKey is not null)
        {
            await EnsureCurrentTab();
        }

        // Read after the wait.
        var roomId = await RoomIdHereAsync();
        var wardrobe = await PlayersRule(() => shop.BuyAsync(PlayerId, roomId, itemId, Context.ConnectionAborted));
        return ShopView.From(wardrobe, shop.SoldIn(roomId));
    }

    // The room this tab's cat is in, if any. A home's room is its owner's ID, which is no room of the catalogue: it
    // sells nothing.
    private async Task<string?> RoomIdHereAsync() => Here?.RoomKey is { } key ? await CurrentRoomIdAsync(key) : null;

    // The shop as the player sees it from where their cat is.
    private async Task<ShopView> ShopHereAsync(Wardrobe wardrobe) => ShopView.From(wardrobe, shop.SoldIn(await RoomIdHereAsync()));

    /// <summary>Puts on a hat, collar, fur or what goes on the feet, body or face, that the player has: the room the cat is in sees it at once.</summary>
    public Task<ShopView> Wear(string itemId) => Dress(() => shop.WearAsync(PlayerId, itemId, Context.ConnectionAborted));

    /// <summary>Takes off the hat, collar or what is on the feet, body or face of the cat: the room the cat is in sees it at once.</summary>
    public Task<ShopView> TakeOff(string itemId) =>
        Dress(() => shop.TakeOffAsync(PlayerId, itemId, Context.ConnectionAborted));

    /// <summary>
    /// Renames this player's own cat, from their own card: the rules (length, the chat filter's lists, no staff
    /// impersonation, at most once a day unless the player is an admin) are <see cref="Domain.Players.Player.Rename"/>'s.
    /// Shown at once: the cat's label wherever its room is, this player's other tabs, their friends' lists, and their
    /// home's name. Returns the new name, as the server has it.
    /// </summary>
    public async Task<string> Rename(string displayName)
    {
        // Not the connection's token: a change saved must be shown, even if this tab's connection closes meanwhile.
        var profile = await PlayersRule(() => players.RenameAsync(PlayerId, displayName, CancellationToken.None));
        await NotifyRenamedAsync(PlayerId, profile.DisplayName);
        return profile.DisplayName;
    }

    /// <summary>
    /// The player's friends and requests, each friend with where they are now: their session says which room, and that
    /// room confirms the cat is there. A friend between rooms or offline has no place.
    /// </summary>
    public async Task<IReadOnlyList<FriendView>> GetFriends()
    {
        var list = await friends.ListAsync(PlayerId, Context.ConnectionAborted);
        var places = await Task.WhenAll(list.Select(friend => friend.State == FriendState.Friends
            ? LocateAsync(friend.PlayerId)
            : Task.FromResult<PlayerPlace?>(null)));
        var open = await homes.OpenToAsync(
            PlayerId, [.. list.Where(friend => friend.State == FriendState.Friends).Select(friend => friend.PlayerId)],
            Context.ConnectionAborted);
        var names = list.ToDictionary<PlayerRelation, Guid, string?>(friend => friend.PlayerId, friend => friend.DisplayName);
        var views = new List<FriendView>(list.Count);
        for (var i = 0; i < list.Count; i++)
        {
            var friend = list[i];
            views.Add(new FriendView(
                friend.PlayerId, friend.DisplayName, friend.FurColor.ToString(), friend.State.ToString(),
                await PlaceViewAsync(places[i], names), open.Contains(friend.PlayerId)));
        }

        return views;
    }

    /// <summary>
    /// Goes to the friend's room, in whichever world they are, within the world's and the room's caps. Into another world,
    /// the player takes a place there first, so a full world leaves them where they were.
    /// </summary>
    public async Task<RoomSnapshot> GoToFriend(Guid friendId)
    {
        if (Here is null)
        {
            throw new HubException("Pick a world first.");
        }

        await EnsureCurrentTab();
        var relation = await PlayersRule(() => friends.VisitAsync(PlayerId, friendId, Context.ConnectionAborted));

        var target = await LocateAsync(friendId)
            ?? throw new HubException($"{relation.DisplayName} isn't in a room right now.");
        // Read after the waits: the heartbeat may have moved it meanwhile (a lost room or world).
        var place = Here ?? throw new HubException("Pick a world first.");
        if (place.RoomKey == GrainKeyOf(target))
        {
            // In the open world a friend may be across it: the cat goes to them, unless it is by them already.
            if (RoomKey.IsOverworld(place.RoomKey) && await GoToCatInWorld(place.RoomKey, friendId) is { } beside)
            {
                return beside;
            }

            throw new HubException($"You're already with {relation.DisplayName}.");
        }

        // A friend in a home: that home, if its owner lets this player in (the friend's, or another's).
        if (RoomKey.HomeOwner(target.WorldId, target.RoomId) is { } owner)
        {
            return await VisitHome(owner);
        }

        if (target.WorldId == place.WorldId)
        {
            return await GoToRoom(target.RoomId);
        }

        var world = PlayableWorld(target.WorldId);
        var worldGrain = grains.GetGrain<IWorldGrain>(world.Id);
        if (!await worldGrain.TryEnter(PlayerId, Context.ConnectionId))
        {
            throw new HubException($"{world.Name} is full. Try again later.");
        }

        RoomSnapshot snapshot;
        try
        {
            snapshot = await JoinRoom(world.Id, RoomKey.For(world.Id, target.RoomId), throughDoor: null);
        }
        catch
        {
            await worldGrain.Leave(PlayerId, Context.ConnectionId);
            throw;
        }

        metrics.EnteredWorld(world.Id);
        // Out of the room and world it was in, now that it's in the new ones. A leave that fails falls back to the leases
        // running out: nothing renews them any more.
        try
        {
            await Leave(place);
        }
        catch (Exception e)
        {
            LogLeaveFailed(logger, e, PlayerId, place.WorldId);
        }

        return snapshot;
    }

    // Who the player is, as a room needs to know them: their name and what their cat wears.
    private static PlayerCard CardOf(PlayerProfile profile) => new(
        profile.Id, profile.DisplayName, profile.FurColor.ToString(), profile.Hat, profile.Collar, profile.OutfitVersion,
        profile.Feet, profile.Body, profile.Face, profile.Gems, profile.Hand, PetView.From(profile.Pet));

    // The cat goes beside the cat of friendId in the open world it is in; null when it is beside it already.
    private async Task<RoomSnapshot?> GoToCatInWorld(string key, Guid friendId)
    {
        var profile = await players.FindAsync(PlayerId, Context.ConnectionAborted)
            ?? throw new HubException("Your cat wasn't found. Sign in again.");
        var card = CardOf(profile);
        try
        {
            return await grains.GetGrain<IRoomGrain>(key).GoToCat(card, Context.ConnectionId, friendId);
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        // Forgotten first, whatever happens next: a leave that fails falls back to the leases running out.
        var place = heartbeat.Close(Context.ConnectionId);
        try
        {
            await GetUpQuietly();
            await Leave(place);
            await PetsOfflineAsync(place);
        }
        finally
        {
            await Session.Release(Context.ConnectionId);
        }

        await base.OnDisconnectedAsync(exception);
    }

    private Guid PlayerId => Context.User?.GetPlayerId() ?? throw new HubException("Sign in first.");

    private IPlayerSessionGrain Session => grains.GetGrain<IPlayerSessionGrain>(PlayerId);

    private ConnectionPlace? Here => heartbeat.PlaceOf(Context.ConnectionId);

    // The one way the connection's place changes, so what the hub reads and what the heartbeat renews can't differ.
    // False once the connection has closed: the caller undoes what it did.
    private bool MoveTo(ConnectionPlace? place) => heartbeat.Track(Context.ConnectionId, place);

    private async Task EnsureCurrentTab()
    {
        if (!await Session.IsCurrent(Context.ConnectionId))
        {
            throw new HubException(ReplacedMessage);
        }
    }

    // Into the room <key> (a room of <worldId>, or a home, which the cat visits from that world); <at>: where the cat stood
    // there before, for a tab coming back (the room decides whether it may).
    private async Task<RoomSnapshot> JoinRoom(string worldId, string key, string? throughDoor, Position? at = null)
    {
        if (heartbeat.IsClosed(Context.ConnectionId))
        {
            throw new HubException(ClosedMessage);
        }

        // A room on the world map is part of the open world: its cats are in the world's one grain, told where to put this one.
        var roomId = RoomKey.Parse(key).RoomId;
        if (RoomKey.HomeOwner(key) is null && rooms.OfWorld(worldId).Find(roomId)?.Place is not null)
        {
            throughDoor = RoomKey.Arrival(roomId, throughDoor);
            key = RoomKey.ForOverworld(worldId);
        }

        var profile = await players.FindAsync(PlayerId, Context.ConnectionAborted)
            ?? throw new HubException("Your cat wasn't found. Sign in again.");
        // The room behind a sealed door asks the same of a cat coming in by any way: the door, the map, a friend, a way out.
        var asks = DoorGates.ToEnter(rooms.OfWorld(worldId).All, roomId);
        if (!DoorGates.MayPass(asks, profile.IsNinja, profile.HasSnowGem))
        {
            throw new HubException(DoorGates.SealedMessageFor(asks));
        }

        var room = grains.GetGrain<IRoomGrain>(key);

        // In the group before joining, so nothing said in between is missed; the browser treats repeats as updates.
        await Groups.AddToGroupAsync(Context.ConnectionId, key);
        RoomSnapshot snapshot;
        try
        {
            var card = CardOf(profile);
            snapshot = at is { } stood
                ? await room.JoinAt(card, Context.ConnectionId, throughDoor, stood.X, stood.Z)
                : await room.Join(card, Context.ConnectionId, throughDoor);
        }
        catch (GameRuleException e)
        {
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, key);
            throw new HubException(e.Message);
        }
        catch
        {
            // Couldn't answer: out of its group too, or the tab would hear that room wherever the cat goes next.
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, key);
            throw;
        }

        if (!MoveTo(new ConnectionPlace(PlayerId, worldId, key)))
        {
            await room.Leave(PlayerId, Context.ConnectionId);
            throw new HubException(ClosedMessage);
        }

        // Where friends find the cat. Only a pointer, which the room confirms: a failure here only hides the cat from them.
        try
        {
            await Session.Arrived(Context.ConnectionId, key);
        }
        catch (Exception e)
        {
            LogArrivalNotRecorded(logger, e, PlayerId, key);
        }

        await PetsArrivedAsync(key);

        // The world's weather comes with the room, wherever it is (a home is in the world the cat came from).
        var weather = await WeatherOfAsync(worldId);
        // And the houses on the lane with the open world.
        var lane = await LaneOfAsync(worldId, key);

        // A home is in no world of its own: the cat is still in the one it came from.
        return snapshot.Home is not null
            ? snapshot with { WorldId = worldId, Weather = weather, Tab = Context.ConnectionId }
            : snapshot with { Weather = weather, Tab = Context.ConnectionId, Lane = lane };
    }

    // The weather over <worldId> for a cat coming in: none (drawn clear) when its grain doesn't answer within a moment,
    // which the next change of weather mends. Never holds up the way in.
    private async Task<WeatherView?> WeatherOfAsync(string worldId)
    {
        if (WeatherView.For(WorldCatalog.ClimateOf(worldId)) is { } lasting)
        {
            return lasting;
        }

        try
        {
            return await grains.GetGrain<IWeatherGrain>(worldId).Current().WaitAsync(WeatherWait, time);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogWeatherNotRead(logger, e, worldId);
            return null;
        }
    }

    // A change to the friendship with another cat, as this player; the other player's tabs are told.
    private async Task<PlayerCardView> ChangeFriendship(
        Guid otherId, Func<Guid, Guid, CancellationToken, Task<PlayerRelation>> change, bool ending = false)
    {
        var relation = await PlayersRule(() => change(PlayerId, otherId, Context.ConnectionAborted));
        if (ending)
        {
            // Friends no more: a friends-only home no longer lets either stay. (Answering a request changes no home.)
            await SendOutOfEachOthersHomes(relation);
        }

        // Saved by now: a tab that isn't told sees it the next time it opens the list or the card.
        try
        {
            await Clients.User(PlayerUserIdProvider.For(otherId)).FriendsChanged(PlayerId);
        }
        catch (Exception e)
        {
            LogFriendsChangedNotSent(logger, e, otherId);
        }

        return await CardOfAsync(relation);
    }

    // The card of another cat, with whether its home would let this player in now; for an admin, with its standing too.
    private async Task<PlayerCardView> CardOfAsync(PlayerRelation relation)
    {
        var open = await homes.OpenToAsync(PlayerId, [relation.PlayerId], Context.ConnectionAborted);
        CardModerationView? standing = null;
        if (moderation.IsAdmin(PlayerId))
        {
            var now = await moderation.StandingAsync(relation.PlayerId, Context.ConnectionAborted);
            // The networks it played from lately, with how many players each: not for another admin (not moderated).
            var seenOn = addresses.Enabled && !moderation.IsAdmin(relation.PlayerId)
                ? CardModerationView.NetworksOf(
                    await networks.RecentOfAsync(PlayerId, relation.PlayerId, Context.ConnectionAborted))
                : null;
            standing = new CardModerationView(
                moderation.IsAdmin(relation.PlayerId), SanctionView.From(now.Ban), SanctionView.From(now.Mute), seenOn);
        }

        // The names of what it wears on its feet, body, face and front paws, in that order: none sent when it wears none.
        List<string> clothes = [.. new[] { relation.Feet, relation.Body, relation.Face, relation.Hand }
            .Select(id => ShopCatalog.Find(id)?.Name).OfType<string>()];
        return new(relation.PlayerId, relation.DisplayName, relation.FurColor.ToString(), relation.State.ToString(),
            ShopCatalog.Find(relation.Hat)?.Name, ShopCatalog.Find(relation.Collar)?.Name, open.Contains(relation.PlayerId),
            relation.Hat, relation.Collar, standing, relation.Feet, relation.Body, relation.Face, clothes.Count > 0 ? clothes : null,
            relation.Gems, relation.Hand);
    }

    // Network bans are off without the server's key: nothing to ban networks with.
    private void EnsureNetworkBans()
    {
        if (!addresses.Enabled)
        {
            throw new HubException("Network bans are off on this server.");
        }
    }

    // A use case's call: a rule it breaks (a DomainException) is the player's message.
    private static async Task<T> PlayersRule<T>(Func<Task<T>> call)
    {
        try
        {
            return await call();
        }
        catch (DomainException e)
        {
            throw new HubException(e.Message);
        }
    }

    // Saves a change to what the cat wears, then shows it in the room the cat is in: where the player's current tab has
    // it (any tab can dress the cat), or failing that this tab's room. Saved by then: a room that isn't told shows it to
    // whoever arrives next.
    private async Task<ShopView> Dress(Func<Task<Wardrobe>> change)
    {
        var wardrobe = await PlayersRule(change);
        await ShowOutfitAsync(wardrobe);
        return await ShopHereAsync(wardrobe);
    }

    // Shows what the cat wears (and the pet out with it) in the room the cat is in, as Dress does.
    private async Task ShowOutfitAsync(Wardrobe wardrobe)
    {
        var key = await LocateAsync(PlayerId) is { } place ? GrainKeyOf(place) : Here?.RoomKey;

        if (key is not null)
        {
            try
            {
                await grains.GetGrain<IRoomGrain>(key).Dress(OutfitView.From(wardrobe));
            }
            catch (Exception e)
            {
                LogDressNotShown(logger, e, PlayerId, key);
            }
        }
    }

    // The room this tab's cat is in: out in the open world, the one whose floor it stands on. Null when that can't be told.
    private async Task<string?> CurrentRoomIdAsync(string key)
    {
        if (!RoomKey.IsOverworld(key))
        {
            return RoomKey.Parse(key).RoomId;
        }

        try
        {
            return await grains.GetGrain<IRoomGrain>(key).WhereIs(PlayerId, Context.ConnectionId);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogLocateFailed(logger, e, PlayerId);
            return null;
        }
    }

    private async Task<Whereabouts?> WhereaboutsAsync(string key) =>
        RoomKey.IsOverworld(key)
            ? await CurrentRoomIdAsync(key) is { } roomId ? Whereabouts.Room(roomId) : null
            : RoomKey.WhereaboutsOf(key);

    // The grain that holds a cat at <place>: a room on the world map is part of the open world's one grain.
    private string GrainKeyOf(PlayerPlace place) =>
        RoomKey.Grain(place.WorldId, place.RoomId, rooms.OfWorld(place.WorldId).Find(place.RoomId)?.Place is not null);

    // The grain that holds the cats of the room or home <key>, seen from <worldId>.
    private string GrainKeyOf(string worldId, string key) =>
        RoomKey.HomeOwner(key) is null ? GrainKeyOf(new PlayerPlace(worldId, RoomKey.Parse(key).RoomId)) : key;

    // Where the player's cat is, or null when it can't be told (a grain call that failed counts as offline).
    private async Task<PlayerPlace?> LocateAsync(Guid playerId)
    {
        try
        {
            return await grains.GetGrain<IPlayerSessionGrain>(playerId).Locate();
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogLocateFailed(logger, e, playerId);
            return null;
        }
    }

    // Shows a rename everywhere at once: the cat's label in whatever room it's in now (and its home's name, told
    // separately even when the player isn't in it: a friend visiting sees it too), this player's other tabs, and their
    // friends' lists (the existing FriendsChanged path). Already saved by now: each notification here is best-effort,
    // and a tab that misses one shows the new name anyway at its next read (a room joined, a card opened, a list opened).
    private async Task NotifyRenamedAsync(Guid playerId, string displayName)
    {
        // Renaming yourself: as Dress does, fall back to this tab's own tracked place when the session's pointer to it
        // hasn't caught up yet. An admin renaming another cat has no "this tab" of theirs to fall back to.
        var current = await LocateAsync(playerId);
        var currentKey = current is { } place
            ? GrainKeyOf(place)
            : playerId == PlayerId ? Here?.RoomKey : null;
        var keys = new HashSet<string>(StringComparer.Ordinal) { RoomKey.ForHome(playerId) };
        if (currentKey is not null)
        {
            keys.Add(currentKey);
        }

        foreach (var key in keys)
        {
            try
            {
                await grains.GetGrain<IRoomGrain>(key).Rename(playerId, displayName);
            }
            catch (Exception e)
            {
                LogRenameNotShown(logger, e, playerId, key);
            }
        }

        // The name on their mailbox.
        await TellLaneAsync(lane => lane.Changed(playerId));

        try
        {
            await Clients.User(PlayerUserIdProvider.For(playerId)).Renamed(displayName);
        }
        catch (Exception e)
        {
            LogRenamedNotSent(logger, e, playerId);
        }

        try
        {
            var list = await friends.ListAsync(playerId, CancellationToken.None);
            foreach (var friend in list.Where(f => f.State == FriendState.Friends))
            {
                try
                {
                    await Clients.User(PlayerUserIdProvider.For(friend.PlayerId)).FriendsChanged(playerId);
                }
                catch (Exception e)
                {
                    LogFriendsChangedNotSent(logger, e, friend.PlayerId);
                }
            }
        }
        catch (Exception e)
        {
            LogFriendsListNotRead(logger, e, playerId);
        }
    }

    // Where a friend is, with the names to show: a home by its owner's name (from <names>, the friends list and the names
    // read so far). One at a time: a name not in it is read from the database, and kept in it.
    private async Task<FriendPlaceView?> PlaceViewAsync(PlayerPlace? place, Dictionary<Guid, string?> names)
    {
        if (place is not null && RoomKey.HomeOwner(place.WorldId, place.RoomId) is { } owner)
        {
            if (owner == PlayerId)
            {
                return new FriendPlaceView("", "", Home.Layout.Id, "Your home", owner);
            }

            // Read once per list: several friends can be in the same home.
            if (!names.TryGetValue(owner, out var name))
            {
                name = names[owner] = (await players.FindAsync(owner, Context.ConnectionAborted))?.DisplayName;
            }

            return name is null ? null : new FriendPlaceView("", "", Home.Layout.Id, Home.NameOf(name), owner);
        }

        return WorldPlaceView(place);
    }

    private FriendPlaceView? WorldPlaceView(PlayerPlace? place) =>
        place is not null && WorldCatalog.Find(place.WorldId) is { } world && (!world.AdminOnly || moderation.IsAdmin(PlayerId)) && rooms.OfWorld(world.Id).Find(place.RoomId) is { } room
            ? new FriendPlaceView(world.Id, world.Name, room.Id, room.Name)
            : null;

    private async Task LeaveRoom(string key)
    {
        try
        {
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, key);
            await grains.GetGrain<IRoomGrain>(key).Leave(PlayerId, Context.ConnectionId);
        }
        finally
        {
            await StopMixingIn(key);
        }
    }

    // A cat out of a room with the DJ booth (by any way: a door, the map, a closed tab) stops the song it may be recording
    // there: nothing it says it plays counts from here. Rooms without the booth leave the mixer's grain asleep.
    private async Task StopMixingIn(string key)
    {
        if (RoomKey.HomeOwner(key) is not null)
        {
            return;
        }

        var (worldId, roomId) = RoomKey.Parse(key);
        if (rooms.OfWorld(worldId).Find(roomId) is not { HasDjBooth: true })
        {
            return;
        }

        try
        {
            await grains.GetGrain<IDjMixGrain>(PlayerId).Play(0);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogMixNotStopped(logger, e, PlayerId);
        }
    }

    // Leaves the room and the world the connection was in. The world is left even when leaving the room fails.
    private async Task Leave(ConnectionPlace? place)
    {
        if (place is null)
        {
            return;
        }

        try
        {
            if (place.RoomKey is { } key)
            {
                await LeaveRoom(key);
            }
        }
        finally
        {
            metrics.LeftWorld(place.WorldId);
            await grains.GetGrain<IWorldGrain>(place.WorldId).Leave(PlayerId, Context.ConnectionId);
        }
    }

    private async Task<ConnectionPlace> InRoom(Func<IRoomGrain, Task> action)
    {
        var (place, _, _) = await InRoom<bool>(async room =>
        {
            await action(room);
            return true;
        });
        return place;
    }

    // Calls the room the connection is in, as the player's current tab; a rule the call breaks is the player's message.
    private async Task<(ConnectionPlace Place, string RoomKey, T Result)> InRoom<T>(Func<IRoomGrain, Task<T>> action)
    {
        var place = Here ?? throw new HubException("You aren't in a room.");
        var key = place.RoomKey ?? throw new HubException("You aren't in a room.");
        await EnsureCurrentTab();
        try
        {
            return (place, key, await action(grains.GetGrain<IRoomGrain>(key)));
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId}'s pick of mushrooms couldn't be saved")]
    private static partial void LogPickNotPaid(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId}'s song at the DJ booth couldn't be stopped as the cat left; it is refused away from the booth")]
    private static partial void LogMixNotStopped(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId} couldn't be paid {Coins} coins for a game")]
    private static partial void LogRideNotPaid(ILogger logger, Exception exception, Guid playerId, int coins);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId} couldn't get up from a game table; it frees itself later")]
    private static partial void LogTableNotLeft(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId}'s place at Fire Stones couldn't be counted")]
    private static partial void LogFireWinNotCounted(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId}'s fire gem couldn't be saved")]
    private static partial void LogFireGemNotSaved(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId}'s water gem couldn't be saved")]
    private static partial void LogWaterGemNotSaved(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId}'s place at Cascade Run couldn't be counted")]
    private static partial void LogWaterPlaceNotCounted(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId}'s game of Summit Siege couldn't be counted")]
    private static partial void LogSnowWinNotCounted(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId}'s snow gem couldn't be saved")]
    private static partial void LogSnowGemNotSaved(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId}'s cloak from Tusk couldn't be given")]
    private static partial void LogTuskCloakNotGiven(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId} couldn't leave {RoomKey} on the way to another room; the lease there runs out instead")]
    private static partial void LogLeaveRoomFailed(ILogger logger, Exception exception, Guid playerId, string roomKey);

    [LoggerMessage(Level = LogLevel.Warning, Message = "World {WorldId} didn't say how many are in it, and is left out of the list")]
    private static partial void LogWorldNotListed(ILogger logger, Exception exception, string worldId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't read the weather of world {WorldId} for a cat coming in; it is drawn clear until the weather changes")]
    private static partial void LogWeatherNotRead(ILogger logger, Exception exception, string worldId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't record that player {PlayerId} is in {RoomKey}; friends won't find them there")]
    private static partial void LogArrivalNotRecorded(ILogger logger, Exception exception, Guid playerId, string roomKey);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't show the room {RoomKey} what player {PlayerId} put on; it shows on their next arrival")]
    private static partial void LogDressNotShown(ILogger logger, Exception exception, Guid playerId, string roomKey);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId} couldn't go into {RoomKey} on their way out")]
    private static partial void LogNotLandedIn(ILogger logger, Exception exception, Guid playerId, string roomKey);

    [LoggerMessage(Level = LogLevel.Debug, Message = "Player {PlayerId} was refused {RoomKey} on their way out")]
    private static partial void LogRoomRefused(ILogger logger, Exception exception, Guid playerId, string roomKey);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Nothing answered for player {PlayerId} within the way-out time limit, trying {RoomKey}")]
    private static partial void LogWayOutTimedOut(ILogger logger, Guid playerId, string roomKey);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't leave {RoomKey} for player {PlayerId} after its join failed; a ghost may stay until its lease runs out")]
    private static partial void LogLeaveAfterFailedJoinFailed(ILogger logger, Exception exception, Guid playerId, string roomKey);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't send an ex-friend out of the home of player {PlayerId}; they stay until they leave")]
    private static partial void LogSendOutFailed(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't show the home {RoomKey} its owner's change; it shows on the next arrival")]
    private static partial void LogFurnishNotShown(ILogger logger, Exception exception, string roomKey);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't tell player {PlayerId} their friendships changed")]
    private static partial void LogFriendsChangedNotSent(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't show the room {RoomKey} that player {PlayerId} was renamed; it shows on the next arrival")]
    private static partial void LogRenameNotShown(ILogger logger, Exception exception, Guid playerId, string roomKey);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't tell player {PlayerId}'s other tabs they were renamed")]
    private static partial void LogRenamedNotSent(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't read player {PlayerId}'s friends to tell them of a rename")]
    private static partial void LogFriendsListNotRead(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't tell player {PlayerId}'s tabs their mutes changed")]
    private static partial void LogMutesChangedNotSent(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't read the chat of {RoomKey} for a report; filed without it")]
    private static partial void LogReportChatNotRead(ILogger logger, Exception exception, string roomKey);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't read who is in {RoomKey} for a report; the reported cat is taken as not there")]
    private static partial void LogReportCatsNotRead(ILogger logger, Exception exception, string roomKey);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't find where player {PlayerId} is; shown offline")]
    private static partial void LogLocateFailed(ILogger logger, Exception exception, Guid playerId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId} went to a friend but couldn't leave {WorldId}; its leases will run out")]
    private static partial void LogLeaveFailed(ILogger logger, Exception exception, Guid playerId, string worldId);

    [LoggerMessage(Level = LogLevel.Error, Message = "Couldn't pay player {PlayerId} for a {FishId}; the catch wasn't shown")]
    private static partial void LogCatchNotPaid(ILogger logger, Exception exception, Guid playerId, string fishId);
}
