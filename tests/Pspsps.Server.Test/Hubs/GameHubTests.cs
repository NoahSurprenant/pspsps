using System.Diagnostics.Metrics;
using Microsoft.AspNetCore.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using NSubstitute;
using NSubstitute.ExceptionExtensions;
using Pspsps.Application.Foraging;
using Pspsps.Application.Friends;
using Pspsps.Application.Homes;
using Pspsps.Application.Moderation;
using Pspsps.Application.Pets;
using Pspsps.Application.Rooms;
using Pspsps.Application.Players;
using Pspsps.Application.Safety;
using Pspsps.Application.Shop;
using Pspsps.Domain;
using Pspsps.Domain.Foraging;
using Pspsps.Domain.Friends;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Moderation;
using Pspsps.Domain.Pets;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Safety;
using Pspsps.Domain.Shop;
using Pspsps.Domain.Worlds;
using Pspsps.Server.Auth;
using Pspsps.Server.Game;
using Pspsps.Server.Hubs;
using Pspsps.Server.Moderation;
using Pspsps.Server.Telemetry;

namespace Pspsps.Server.Test.Hubs;

/// <summary>The hub's bookkeeping of where a connection is, against substitute grains.</summary>
public sealed class GameHubTests
{
    private const string Connection = "tom-tab";
    private static readonly PlayerProfile Tom = new(Guid.NewGuid(), "Tom", FurColor.Grey, 0, IsGuest: true);
    private static readonly Guid Felix = Guid.NewGuid();

    private ServiceProvider _services = null!;
    private IGrainFactory _grains = null!;
    private IWorldGrain _world = null!;
    private IRoomGrain _room = null!;
    private IPlayerService _players = null!;
    private IFriendService _friends = null!;
    private IShopService _shop = null!;
    private IHomeService _homes = null!;
    private IMuteService _mutes = null!;
    private IReportService _reports = null!;
    private IForagingService _foraging = null!;
    private IPetService _pets = null!;
    private IModerationService _moderation = null!;
    private IAddressBanService _networks = null!;
    private ClientAddresses _addresses = null!;
    private IModerationEffects _effects = null!;
    private IPlayerSessionGrain _session = null!;
    private IRoomGrain _cafe = null!;
    private IRoomGrain _shopRoom = null!;
    private IHubCallerClients<IGameClient> _clients = null!;
    private SessionHeartbeat _heartbeat = null!;

    [SetUp]
    public void Substitutes()
    {
        _services = new ServiceCollection().AddMetrics().AddScoped(_ => _moderation).BuildServiceProvider();
        _grains = Substitute.For<IGrainFactory>();
        _world = Substitute.For<IWorldGrain>();
        _room = Substitute.For<IRoomGrain>();
        var session = _session = Substitute.For<IPlayerSessionGrain>();
        _cafe = Substitute.For<IRoomGrain>();
        _grains.GetGrain<IRoomGrain>("tabby/cafe", null).Returns(_cafe);
        _shopRoom = Substitute.For<IRoomGrain>();
        _grains.GetGrain<IRoomGrain>("tabby/shop", null).Returns(_shopRoom);
        // Each room answers a join with itself: where a cat lands is read from the snapshot.
        _room.Join(default!, default!, default).ReturnsForAnyArgs(SnapshotOf("town-square", "Town Square"));
        _cafe.Join(default!, default!, default).ReturnsForAnyArgs(SnapshotOf("cafe", "Cat Café"));
        _shopRoom.Join(default!, default!, default).ReturnsForAnyArgs(SnapshotOf("shop", "Cat Shop"));
        _grains.GetGrain<IWorldGrain>("tabby", null).Returns(_world);
        _grains.GetGrain<IRoomGrain>("tabby/town-square", null).Returns(_room);
        _grains.GetGrain<IPlayerSessionGrain>(Tom.Id, null).Returns(session);
        session.Claim(Connection).Returns((string?)null);
        session.IsCurrent(Connection).Returns(true);
        _world.TryEnter(Tom.Id, Connection).Returns(true);
        _players = Substitute.For<IPlayerService>();
        _friends = Substitute.For<IFriendService>();
        _shop = Substitute.For<IShopService>();
        _shop.SoldIn(Arg.Any<string?>()).Returns((Func<Pspsps.Domain.Shop.ShopItem, bool>)(_ => false));
        _homes = Substitute.For<IHomeService>();
        _mutes = Substitute.For<IMuteService>();
        _reports = Substitute.For<IReportService>();
        _foraging = Substitute.For<IForagingService>();
        _pets = Substitute.For<IPetService>();
        _moderation = Substitute.For<IModerationService>();
        _moderation.StandingAsync(default, default).ReturnsForAnyArgs(Standing.None);
        _effects = Substitute.For<IModerationEffects>();
        _networks = Substitute.For<IAddressBanService>();
        _networks.RecentOfAsync(default, default, default)
            .ReturnsForAnyArgs(Task.FromResult<IReadOnlyList<RecentAddress>>([]));
        _addresses = ClientAddresses.Off;
        _players.FindAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(Tom);
        _heartbeat = new SessionHeartbeat(
            _grains,
            Substitute.For<IHubContext<GameHub, IGameClient>>(),
            new GameMetrics(_services.GetRequiredService<IMeterFactory>()),
            TimeProvider.System,
            NullLogger<SessionHeartbeat>.Instance);
    }

    [TearDown]
    public void Dispose()
    {
        _heartbeat.Dispose();
        _services.Dispose();
    }

    [Test]
    public async Task TheWorldList_SaysTheClimateOfTheWorldsThatHaveTheirOwn()
    {
        var hub = Hub();
        _grains.GetGrain<IWorldGrain>(Arg.Any<string>(), null).Returns(_world);

        var climates = (await hub.GetWorlds()).Select(world => (world.Id, world.Climate));

        Assert.That(climates, Is.EqualTo(new (string, string?)[] { ("tabby", null), ("calico", null), ("siamese", null), ("sunny", "sunny"), ("rainy", "rainy") }));
    }

    [Test]
    public async Task AWorldThatDoesNotAnswer_IsLeftOutOfTheList_AndNoAnswerAtAllIsAnError()
    {
        var hub = Hub();
        var unknown = Substitute.For<IWorldGrain>();
        unknown.GetPopulation().Returns(Task.FromException<int>(new InvalidOperationException("No world 'sunny'.")));
        _grains.GetGrain<IWorldGrain>(Arg.Any<string>(), null).Returns(_world);
        _grains.GetGrain<IWorldGrain>("sunny", null).Returns(unknown);

        var answering = (await hub.GetWorlds()).Select(world => world.Id).ToList();
        _grains.GetGrain<IWorldGrain>(Arg.Any<string>(), null).Returns(unknown);

        Assert.That(answering, Is.EqualTo(new[] { "tabby", "calico", "siamese", "rainy" }));
        await Assert.ThatAsync(() => hub.GetWorlds(), Throws.InvalidOperationException);
    }

    [Test]
    public async Task TheWorldList_AsksEveryWorldAtOnce_AndWaitsOnlyAMomentForThemAll()
    {
        var clock = new FakeTimeProvider();
        var hub = Hub(clock);
        var hanging = Substitute.For<IWorldGrain>();
        hanging.GetPopulation().Returns(new TaskCompletionSource<int>().Task);
        _grains.GetGrain<IWorldGrain>(Arg.Any<string>(), null).Returns(hanging);

        var outage = hub.GetWorlds();
        await hanging.Received(WorldCatalog.All.Count).GetPopulation();
        clock.Advance(GameHub.WorldWait);
        await Assert.ThatAsync(() => outage.WaitAsync(TimeSpan.FromSeconds(10)), Throws.TypeOf<TimeoutException>());

        _grains.GetGrain<IWorldGrain>(Arg.Any<string>(), null).Returns(_world);
        _grains.GetGrain<IWorldGrain>("calico", null).Returns(hanging);
        var partial = hub.GetWorlds();
        clock.Advance(GameHub.WorldWait);

        Assert.That((await partial.WaitAsync(TimeSpan.FromSeconds(10))).Select(world => world.Id), Is.EqualTo(new[] { "tabby", "siamese", "sunny", "rainy" }));
    }

    [Test]
    public async Task ThePreviewWorld_IsListedAndEnteredByAdminsOnly()
    {
        var hub = Hub();
        _grains.GetGrain<IWorldGrain>(Arg.Any<string>(), null).Returns(_world);

        var others = (await hub.GetWorlds()).Select(world => world.Id).ToList();
        var refused = await Assert.ThrowsAsync<HubException>(async () => await hub.EnterWorld("preview"));
        _moderation.IsAdmin(Tom.Id).Returns(true);
        var admins = (await hub.GetWorlds()).Select(world => world.Id).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(others, Does.Not.Contain("preview"));
            Assert.That(refused!.Message, Is.EqualTo("That world doesn't exist."));
            Assert.That(admins, Does.Contain("preview"));
        });
        await _world.DidNotReceive().TryEnter(Tom.Id, Connection);
    }

    [Test]
    public async Task OnDisconnected_WhenLeavingTheRoomFails_StillLeavesTheWorld_AndStopsRenewing()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _room.Leave(Tom.Id, Connection).ThrowsAsync(new TimeoutException());

        try
        {
            await hub.OnDisconnectedAsync(null);
        }
        catch (TimeoutException)
        {
            // Whether the failure surfaces doesn't matter; what the hub does despite it does.
        }

        await _world.Received(1).Leave(Tom.Id, Connection);
        await _heartbeat.RenewAsync();
        await _world.DidNotReceiveWithAnyArgs().Renew(default!);
        await _room.DidNotReceiveWithAnyArgs().Renew(default!);
    }

    [Test]
    public async Task EnterWorld_FinishingAfterTheConnectionClosed_IsNotRenewed()
    {
        var admitted = new TaskCompletionSource<bool>();
        _world.TryEnter(Tom.Id, Connection).Returns(admitted.Task);
        var hub = Hub();

        // The tab closes while the world is still answering; the disconnect runs first, then entering finishes.
        var entering = hub.EnterWorld("tabby");
        await hub.OnDisconnectedAsync(null);
        admitted.SetResult(true);
        try
        {
            await entering;
        }
        catch (HubException)
        {
            // Refusing to finish is fine too.
        }

        await _world.Received(1).Leave(Tom.Id, Connection);
        await _heartbeat.RenewAsync();
        await _world.DidNotReceiveWithAnyArgs().Renew(default!);
        await _room.DidNotReceiveWithAnyArgs().Renew(default!);
    }

    [Test]
    public async Task EnterWorld_WhenTheTabClosedBeforeItsClaimLanded_DoesNotReplaceTheLiveTab()
    {
        // A refresh: the old page's connection closes while it is still entering; the new page is the live tab.
        var claimed = new TaskCompletionSource<string?>();
        _session.Claim(Connection).Returns(claimed.Task);
        var hub = Hub();

        var entering = hub.EnterWorld("tabby");
        await hub.OnDisconnectedAsync(null);
        claimed.SetResult("live-tab");
        try
        {
            await entering;
        }
        catch (HubException)
        {
            // Refusing to finish is the point.
        }

        await _clients.Client("live-tab").DidNotReceive().SessionReplaced();
        // Released by the disconnect, and again after the late claim: the dead connection isn't the current tab.
        await _session.Received(2).Release(Connection);
        await _world.DidNotReceiveWithAnyArgs().TryEnter(default, default!);
    }

    [Test]
    public async Task GoToRoom_WhenTheTabClosedMeanwhile_DoesNotJoinTheNextRoom()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        var current = new TaskCompletionSource<bool>();
        _session.IsCurrent(Connection).Returns(current.Task);

        var going = hub.GoToRoom("cafe");
        await hub.OnDisconnectedAsync(null);
        current.SetResult(true);
        try
        {
            await going;
        }
        catch (HubException)
        {
            // Refusing to finish is the point.
        }

        await _cafe.DidNotReceiveWithAnyArgs().Join(default!, default!, default);
    }

    [Test]
    public async Task GoThroughDoor_JoinsTheRoomItLeadsTo_ByTheMatchingDoor_AndRenewsThere()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _room.LeaveThrough(Tom.Id, Connection, "cafe").Returns(new DoorTarget("cafe", "town-square"));
        RenewalsFindEveryCat();

        await hub.GoThroughDoor("cafe");

        await _cafe.Received(1).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, "town-square");
        await hub.Groups.Received(1).RemoveFromGroupAsync(Connection, "tabby/town-square");
        await hub.Groups.Received(1).AddToGroupAsync(Connection, "tabby/cafe");
        await _heartbeat.RenewAsync();
        await _cafe.ReceivedWithAnyArgs(1).Renew(default!);
        await _room.DidNotReceiveWithAnyArgs().Renew(default!);
    }

    [Test]
    public async Task GoThroughDoor_WhenTheCatIsNotOnTheDoor_IsRefused_AndStaysInItsRoom()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _room.LeaveThrough(Tom.Id, Connection, "cafe")
            .ThrowsAsync(new GameRuleException("Walk up to the door to go through it."));
        RenewalsFindEveryCat();

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.GoThroughDoor("cafe"));

        Assert.That(refused!.Message, Is.EqualTo("Walk up to the door to go through it."));
        await _cafe.DidNotReceiveWithAnyArgs().Join(default!, default!, default);
        await _room.DidNotReceiveWithAnyArgs().Leave(default, default!);
        // Back in the room's group (it left it before asking, and joined it first on entering), so it hears the room again.
        await hub.Groups.Received(1).RemoveFromGroupAsync(Connection, "tabby/town-square");
        await hub.Groups.Received(2).AddToGroupAsync(Connection, "tabby/town-square");
        // Still in the square: its lease is renewed, and the cat can walk there.
        await _heartbeat.RenewAsync();
        await _room.ReceivedWithAnyArgs(1).Renew(default!);
        await hub.Move(1, 1);
        await _room.Received(1).Move(Tom.Id, 1, 1);
    }

    [Test]
    public async Task GoThroughDoor_LeavesTheRoomsGroupBeforeTheRoomLetsTheCatOut()
    {
        // The room tells its group the cat left: this tab, loading the next room, mustn't get that, nor anything else the
        // old room says after.
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _room.LeaveThrough(Tom.Id, Connection, "cafe").Returns(new DoorTarget("cafe", "town-square"));

        await hub.GoThroughDoor("cafe");

        Received.InOrder(() =>
        {
            _ = hub.Groups.RemoveFromGroupAsync(Connection, "tabby/town-square");
            _ = _room.LeaveThrough(Tom.Id, Connection, "cafe");
        });
    }

    [Test]
    public async Task GoThroughDoor_WhenTheRoomCannotAnswer_StaysInItsRoom_SoALostCatIsNoticed()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _room.LeaveThrough(Tom.Id, Connection, "cafe").ThrowsAsync(new TimeoutException());
        RenewalsFindEveryCat();

        await Assert.ThrowsAsync<TimeoutException>(() => hub.GoThroughDoor("cafe"));

        // Renewed there: had the cat gone after all, the room says so and the tab walks back in.
        await _heartbeat.RenewAsync();
        await _room.ReceivedWithAnyArgs(1).Renew(default!);
        await hub.Groups.Received(2).AddToGroupAsync(Connection, "tabby/town-square");
    }

    [Test]
    public async Task GoThroughDoor_IntoAFullRoom_ComesBackInByTheSameDoor_AndSaysWhy()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _room.LeaveThrough(Tom.Id, Connection, "cafe").Returns(new DoorTarget("cafe", "town-square"));
        _cafe.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Cat Café is full."));
        RenewalsFindEveryCat();

        var full = await Assert.ThrowsAsync<HubException>(() => hub.GoThroughDoor("cafe"));

        Assert.That(full!.Message, Is.EqualTo("Cat Café is full."));
        await _room.Received(1).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, "cafe");
        await _heartbeat.RenewAsync();
        await _room.ReceivedWithAnyArgs(1).Renew(default!);
        await _cafe.DidNotReceiveWithAnyArgs().Renew(default!);
    }

    [Test]
    public async Task GoThroughDoor_RefusedAfterTheTabClosed_StillTakesTheCatOut()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        var answer = new TaskCompletionSource<DoorTarget>();
        _room.LeaveThrough(Tom.Id, Connection, "cafe").Returns(answer.Task);

        // The tab closes while the room is still answering; the disconnect finds the connection between rooms.
        var going = hub.GoThroughDoor("cafe");
        await hub.OnDisconnectedAsync(null);
        answer.SetException(new GameRuleException("Walk up to the door to go through it."));
        try
        {
            await going;
        }
        catch (HubException)
        {
            // Refusing is the point; which message doesn't matter, nobody reads it.
        }

        await _room.Received(1).Leave(Tom.Id, Connection);
        await _world.Received(1).Leave(Tom.Id, Connection);
    }

    [Test]
    public async Task Reel_PaysACatchFirst_WithATokenTheTabClosingCannotCancel_ThenShowsItToTheRoom()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        // The tab is closing as it reels (a refresh).
        hub.Context.ConnectionAborted.Returns(new CancellationToken(canceled: true));
        _room.Reel(Tom.Id).Returns(new ReelView("caught", "koi", "Golden koi", 100, TotalCoins: null));
        _players.EarnCoinsAsync(Tom.Id, 100, Arg.Any<CancellationToken>()).Returns(Tom with { Coins = 140 });
        var room = Substitute.For<IGameClient>();
        _clients.Group("tabby/town-square").Returns(room);

        var reel = await hub.Reel();

        Assert.That(reel, Is.EqualTo(new ReelView("caught", "koi", "Golden koi", 100, TotalCoins: 140)));
        Received.InOrder(() =>
        {
            _ = _players.EarnCoinsAsync(Tom.Id, 100, CancellationToken.None);
            _ = room.CatFished(new CatchView(Tom.Id, "koi", "Golden koi", 100));
        });
    }

    [Test]
    public async Task Reel_WhenTheCatchCannotBePaid_ShowsItToNobody_AndTellsThePlayer()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _room.Reel(Tom.Id).Returns(new ReelView("caught", "koi", "Golden koi", 100, TotalCoins: null));
        _players.EarnCoinsAsync(Tom.Id, 100, Arg.Any<CancellationToken>()).ThrowsAsync(new TimeoutException());
        var room = Substitute.For<IGameClient>();
        _clients.Group("tabby/town-square").Returns(room);

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.Reel());

        Assert.That(refused!.Message, Is.EqualTo(GameHub.CatchNotPaidMessage));
        await room.DidNotReceiveWithAnyArgs().CatFished(default!);
    }

    [Test]
    public async Task Reel_NothingCaught_PaysAndShowsNothing()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        var missed = new ReelView("too-late", null, null, 0, TotalCoins: null);
        _room.Reel(Tom.Id).Returns(missed);
        var room = Substitute.For<IGameClient>();
        _clients.Group("tabby/town-square").Returns(room);

        Assert.That(await hub.Reel(), Is.EqualTo(missed));
        await _players.DidNotReceiveWithAnyArgs().EarnCoinsAsync(default, default, default);
        await room.DidNotReceiveWithAnyArgs().CatFished(default!);
    }

    private static readonly MushroomPatch Patch = new("forest", new Position(5.2, -1.1));

    [Test]
    public async Task PickMushrooms_PicksAPatchTheRoomSaysIsInReach_AndPaysItForThePlayer_WithATokenTheTabClosingCannotCancel()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        hub.Context.ConnectionAborted.Returns(new CancellationToken(canceled: true));
        _room.MushroomsInReach(Tom.Id).Returns([new PatchView("forest", 5.2, -1.1)]);
        _foraging.PickAsync(Tom.Id, Arg.Is<IReadOnlyList<MushroomPatch>>(p => p.SequenceEqual(new[] { Patch })), Arg.Any<CancellationToken>())
            .Returns(new ForageOutcome(new Forage(Patch, 4, TimeSpan.FromMinutes(2)), 44));

        var pick = await hub.PickMushrooms();

        Assert.That(pick, Is.EqualTo(new ForageView(4, 44, 120, 120, "forest", 5.2, -1.1)));
        await _foraging.Received(1).PickAsync(Tom.Id, Arg.Any<IReadOnlyList<MushroomPatch>>(), CancellationToken.None);
    }

    [Test]
    public async Task PickMushrooms_OfAPatchStillGrowingBack_PaysNothing_AndSaysWhenItIsBack()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _room.MushroomsInReach(Tom.Id).Returns([new PatchView("forest", 5.2, -1.1)]);
        _foraging.PickAsync(Tom.Id, Arg.Any<IReadOnlyList<MushroomPatch>>(), Arg.Any<CancellationToken>())
            .Returns(new ForageOutcome(new Forage(Patch, 0, TimeSpan.FromSeconds(30)), null));

        var pick = await hub.PickMushrooms();

        Assert.That(pick, Is.EqualTo(new ForageView(0, null, 30, 120, "forest", 5.2, -1.1)));
    }

    [Test]
    public async Task PickMushrooms_ThatCannotBeSaved_TellsThePlayer()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _room.MushroomsInReach(Tom.Id).Returns([new PatchView("forest", 5.2, -1.1)]);
        _foraging.PickAsync(Tom.Id, Arg.Any<IReadOnlyList<MushroomPatch>>(), Arg.Any<CancellationToken>()).ThrowsAsync(new TimeoutException());

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.PickMushrooms());

        Assert.That(refused!.Message, Is.EqualTo(GameHub.PickNotPaidMessage));
    }

    [Test]
    public async Task PickMushrooms_RefusedByTheRoom_SaysWhy_AndPicksNothing()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _room.MushroomsInReach(Tom.Id).ThrowsAsync(new GameRuleException("Walk up to the mushrooms to pick them."));

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.PickMushrooms());

        Assert.That(refused!.Message, Is.EqualTo("Walk up to the mushrooms to pick them."));
        await _foraging.DidNotReceiveWithAnyArgs().PickAsync(default, default!, default);
    }

    [Test]
    public async Task MushroomPicks_AreThePatchesThePlayerPicked_WhereverPicked_WithHowLongEachHasLeft()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _foraging.GrowingAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns([new Forage(Patch, 0, TimeSpan.FromSeconds(30))]);

        var picks = await hub.MushroomPicks();

        Assert.That(picks, Is.EqualTo(new[] { new ForageView(0, null, 30, 120, "forest", 5.2, -1.1) }));
    }

    [Test]
    public async Task Throw_AsksTheRoomTheCatIsIn()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");

        await hub.Throw(2.5, -1);

        await _room.Received(1).ThrowAt(Tom.Id, 2.5, -1);
    }

    [Test]
    public async Task PlayTrack_AsksTheRoomTheCatIsIn()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");

        await hub.PlayTrack("techno");

        await _room.Received(1).PlayTrack(Tom.Id, "techno");
    }

    [Test]
    public async Task EnterWorld_RecordsWhereTheCatIs_ForFriendsToFind()
    {
        var hub = Hub();

        await hub.EnterWorld("tabby");

        await _session.Received(1).Arrived(Connection, "tabby/town-square");
    }

    [Test]
    public async Task EnterWorld_WhenRecordingWhereTheCatIsFails_StillEntersTheRoom()
    {
        _session.Arrived(Connection, Arg.Any<string>()).ThrowsAsync(new TimeoutException());
        var hub = Hub();

        await hub.EnterWorld("tabby");

        Assert.That(_heartbeat.PlaceOf(Connection), Is.EqualTo(new ConnectionPlace(Tom.Id, "tabby", "tabby/town-square")));
    }

    [Test]
    public async Task AddFriend_TellsTheOtherPlayersTabs_AndReturnsTheCard()
    {
        _friends.RequestAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.RequestSent));
        var hub = Hub();
        var felixTabs = Substitute.For<IGameClient>();
        _clients.User(Felix.ToString()).Returns(felixTabs);

        var card = await hub.AddFriend(Felix);

        Assert.That(card, Is.EqualTo(new PlayerCardView(Felix, "Felix", "Black", "RequestSent")));
        await felixTabs.Received(1).FriendsChanged(Tom.Id);
    }

    [Test]
    public async Task AddFriend_WhenTellingTheOtherPlayerFails_StillSucceeds()
    {
        // The request is saved by then: an unreachable backplane mustn't make it look refused (a retry would be "already asked").
        _friends.RequestAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.RequestSent));
        var hub = Hub();
        var felixTabs = Substitute.For<IGameClient>();
        felixTabs.FriendsChanged(Tom.Id).ThrowsAsync(new TimeoutException());
        _clients.User(Felix.ToString()).Returns(felixTabs);

        var card = await hub.AddFriend(Felix);

        Assert.That(card.FriendState, Is.EqualTo("RequestSent"));
    }

    [Test]
    public async Task AcceptFriend_ARuleBroken_IsThePlayersMessage_AndNobodyIsTold()
    {
        _friends.AcceptAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .ThrowsAsync(new DomainException("There's no request to you to answer."));
        var hub = Hub();
        var felixTabs = Substitute.For<IGameClient>();
        _clients.User(Felix.ToString()).Returns(felixTabs);

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.AcceptFriend(Felix));

        Assert.That(refused!.Message, Is.EqualTo("There's no request to you to answer."));
        await felixTabs.DidNotReceiveWithAnyArgs().FriendsChanged(default);
    }

    [Test]
    public async Task GetFriends_ShowsWhereEachFriendIs_AsTheirSessionFindsThem()
    {
        var garfield = Guid.NewGuid();
        var oddie = Guid.NewGuid();
        var nermal = Guid.NewGuid();
        _friends.ListAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(
        [
            new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.Friends),
            new PlayerRelation(garfield, "Garfield", FurColor.Orange, FriendState.Friends),
            new PlayerRelation(nermal, "Nermal", FurColor.Grey, FriendState.Friends),
            new PlayerRelation(oddie, "Oddie", FurColor.Cream, FriendState.RequestReceived),
        ]);
        Session(Felix).Locate().Returns(new PlayerPlace("calico", "cafe"));
        Session(garfield).Locate().Returns((PlayerPlace?)null);
        Session(nermal).Locate().ThrowsAsync(new TimeoutException());
        var oddieSession = Session(oddie);
        var hub = Hub();

        var list = await hub.GetFriends();

        Assert.That(list, Is.EqualTo(new[]
        {
            new FriendView(Felix, "Felix", "Black", "Friends", new FriendPlaceView("calico", "Calico", "cafe", "Cat Café")),
            new FriendView(garfield, "Garfield", "Orange", "Friends", null),
            new FriendView(nermal, "Nermal", "Grey", "Friends", null),
            new FriendView(oddie, "Oddie", "Cream", "RequestReceived", null),
        }));
        await oddieSession.DidNotReceive().Locate();
    }

    [Test]
    public async Task GetFriends_AFriendInThePreviewWorld_IsNowhereToAnyoneButAdmins()
    {
        _friends.ListAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(
            [new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.Friends)]);
        Session(Felix).Locate().Returns(new PlayerPlace("preview", "cafe"));
        var hub = Hub();

        var player = (await hub.GetFriends()).Single().Place;
        _moderation.IsAdmin(Tom.Id).Returns(true);
        var admin = (await hub.GetFriends()).Single().Place;

        Assert.Multiple(() =>
        {
            Assert.That(player, Is.Null);
            Assert.That(admin?.WorldId, Is.EqualTo("preview"));
        });
    }

    [Test]
    public async Task GoToFriend_InAnotherWorld_TakesAPlaceThereBeforeLeavingThisOne()
    {
        var (calico, calicoCafe) = FriendInCalicoCafe();
        var hub = Hub();
        await hub.EnterWorld("tabby");

        await hub.GoToFriend(Felix);

        Received.InOrder(() =>
        {
            _ = calico.TryEnter(Tom.Id, Connection);
            _ = calicoCafe.Join(Arg.Any<PlayerCard>(), Connection, null);
            _ = _room.Leave(Tom.Id, Connection);
            _ = _world.Leave(Tom.Id, Connection);
        });
        Assert.That(_heartbeat.PlaceOf(Connection), Is.EqualTo(new ConnectionPlace(Tom.Id, "calico", "calico/cafe")));
        await _session.Received(1).Arrived(Connection, "calico/cafe");
    }

    [Test]
    public async Task GoToFriend_WhenTheirWorldIsFull_StaysWhereItIs()
    {
        var (calico, calicoCafe) = FriendInCalicoCafe();
        calico.TryEnter(Tom.Id, Connection).Returns(false);
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.GoToFriend(Felix));

        Assert.That(refused!.Message, Does.Contain("Calico is full"));
        await calicoCafe.DidNotReceiveWithAnyArgs().Join(default!, default!, default);
        await _room.DidNotReceiveWithAnyArgs().Leave(default, default!);
        await _world.DidNotReceiveWithAnyArgs().Leave(default, default!);
        Assert.That(_heartbeat.PlaceOf(Connection), Is.EqualTo(new ConnectionPlace(Tom.Id, "tabby", "tabby/town-square")));
    }

    [Test]
    public async Task GoToFriend_WhenTheirRoomIsFull_GivesBackThePlaceInTheirWorld_AndStays()
    {
        var (calico, calicoCafe) = FriendInCalicoCafe();
        calicoCafe.Join(Arg.Any<PlayerCard>(), Connection, null).ThrowsAsync(new GameRuleException("Cat Café is full."));
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.GoToFriend(Felix));

        Assert.That(refused!.Message, Is.EqualTo("Cat Café is full."));
        await calico.Received(1).Leave(Tom.Id, Connection);
        await _room.DidNotReceiveWithAnyArgs().Leave(default, default!);
        await _world.DidNotReceiveWithAnyArgs().Leave(default, default!);
        Assert.That(_heartbeat.PlaceOf(Connection), Is.EqualTo(new ConnectionPlace(Tom.Id, "tabby", "tabby/town-square")));
    }

    [Test]
    public async Task GoToFriend_InThisWorld_GoesToTheirRoom()
    {
        _friends.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.Friends));
        Session(Felix).Locate().Returns(new PlayerPlace("tabby", "cafe"));
        var hub = Hub();
        await hub.EnterWorld("tabby");

        await hub.GoToFriend(Felix);

        await _cafe.Received(1).Join(Arg.Any<PlayerCard>(), Connection, null);
        await _world.DidNotReceiveWithAnyArgs().Leave(default, default!);
        Assert.That(_heartbeat.PlaceOf(Connection), Is.EqualTo(new ConnectionPlace(Tom.Id, "tabby", "tabby/cafe")));
    }

    [Test]
    public async Task GoToFriend_WhoIsNotAFriend_IsRefused()
    {
        _friends.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .ThrowsAsync(new DomainException("You can only go to your friends."));
        var felixSession = Session(Felix);
        felixSession.Locate().Returns(new PlayerPlace("tabby", "cafe"));
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.GoToFriend(Felix));

        Assert.That(refused!.Message, Is.EqualTo("You can only go to your friends."));
        await felixSession.DidNotReceive().Locate();
        await _cafe.DidNotReceiveWithAnyArgs().Join(default!, default!, default);
    }

    [Test]
    public async Task GoToFriend_WhoIsOffline_SaysSo()
    {
        _friends.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.Friends));
        Session(Felix).Locate().Returns((PlayerPlace?)null);
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.GoToFriend(Felix));

        Assert.That(refused!.Message, Is.EqualTo("Felix isn't in a room right now."));
    }

    /// <summary>The starting rooms with the door from Town Square into the café sealed: only ninjas pass.</summary>
    private static FixedRoomLibrary SealedCafe()
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        var square = layouts["town-square"];
        layouts["town-square"] = square with
        {
            Doors = [.. square.Doors.Select(door => door.Id == "cafe" ? door with { Requires = DoorRequirement.Ninja } : door)],
        };
        return new FixedRoomLibrary(RoomBook.Create(layouts, []));
    }

    private void TomIsANinja() => _players.FindAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(Tom with { IsNinja = true });

    /// <summary>The starting rooms with a table of Fire Stones for three standing in Town Square, in place of its last prop.</summary>
    private static FixedRoomLibrary FireInTheSquare()
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        var square = layouts["town-square"];
        layouts["town-square"] = square with { Props = [.. square.Props.SkipLast(1), square.Props[^1] with { Kind = PropKinds.FireStonesTable3 }] };
        return new FixedRoomLibrary(RoomBook.Create(layouts, []));
    }

    private const string FireTable = "tabby/town-square#fire0";

    private static FireAnswer Fire(Guid? wonBy = null, params Guid[] seconds) =>
        new(new FireView(0, 3, "waiting", "", [], -1, 0, [], 0, 0, [], "", "", null, null, 0, 1, FireView.Ring, null, []), wonBy, seconds);

    private IFireStonesGrain FireGrain()
    {
        var table = Substitute.For<IFireStonesGrain>();
        _grains.GetGrain<IFireStonesGrain>(FireTable, null).Returns(table);
        _players.FireRecordAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(new FireRecord(4, IsNinja: true, SuitPoints: 50));
        return table;
    }

    [Test]
    public async Task SitAtFire_AsACatThatIsNoNinja_IsRefused_AndSitsNowhere()
    {
        var table = FireGrain();
        var hub = Hub(FireInTheSquare());
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.SitAtFire(0));

        Assert.That(refused!.Message, Is.EqualTo(DoorGates.SealedMessage));
        await table.DidNotReceiveWithAnyArgs().Sit(default, default!, default);
    }

    /// <summary>Paw Four's tables stand in several rooms now (the Book Room, the Peakside Lodge, the Lodge Loft): the refusal names none of them.</summary>
    [Test]
    public async Task SitAtPawFour_WhereThereIsNoSuchTable_IsRefused_WithoutSendingTheCatToTheBookRoom()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.SitAtPawFour(0));

        Assert.Multiple(() =>
        {
            Assert.That(refused!.Message, Is.EqualTo("There's no such game table here."));
            Assert.That(refused.Message, Does.Not.Contain("Book Room"));
        });
    }

    /// <summary>The starting rooms with a table of <paramref name="kind"/> standing in Town Square, in place of its last prop.</summary>
    private static FixedRoomLibrary TableInTheSquare(string kind)
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        var square = layouts["town-square"];
        layouts["town-square"] = square with { Props = [.. square.Props.SkipLast(1), square.Props[^1] with { Kind = kind }] };
        return new FixedRoomLibrary(RoomBook.Create(layouts, []));
    }

    /// <summary>The Command Room's briefing table is a table of Paw Four: a cat sits at it as at any game table (here the seat is taken).</summary>
    [TestCase(PropKinds.AgentsBriefingTable)]
    [TestCase(PropKinds.AgentsGridTable)]
    public async Task SitAtPawFour_AtTheBriefingTable_SitsAtItsTable(string kind)
    {
        var table = Substitute.For<IPawFourGrain>();
        _grains.GetGrain<IPawFourGrain>("tabby/town-square#0", null).Returns(table);
        table.Sit(Tom.Id, Arg.Any<string>()).ThrowsAsync(new GameRuleException("Both seats are taken."));
        var hub = Hub(TableInTheSquare(kind));
        await hub.EnterWorld("tabby");

        var answer = await Assert.ThrowsAsync<HubException>(() => hub.SitAtPawFour(0));

        Assert.That(answer!.Message, Is.EqualTo("Both seats are taken."), "the table answers, not the room's refusal");
        await table.Received(1).Sit(Tom.Id, Arg.Any<string>());
    }

    /// <summary>The Wildpaw Glade's feast table is a table of Paw Four: a cat sits at it as at any game table (here the seat is taken).</summary>
    [Test]
    public async Task SitAtPawFour_AtTheFeastTable_SitsAtItsTable()
    {
        var table = Substitute.For<IPawFourGrain>();
        _grains.GetGrain<IPawFourGrain>("tabby/town-square#0", null).Returns(table);
        table.Sit(Tom.Id, Arg.Any<string>()).ThrowsAsync(new GameRuleException("Both seats are taken."));
        var hub = Hub(TableInTheSquare(PropKinds.GladeFeastTable));
        await hub.EnterWorld("tabby");

        var answer = await Assert.ThrowsAsync<HubException>(() => hub.SitAtPawFour(0));

        Assert.That(answer!.Message, Is.EqualTo("Both seats are taken."), "the table answers, not the room's refusal");
        await table.Received(1).Sit(Tom.Id, Arg.Any<string>());
    }

    [Test]
    public async Task SitAtFire_AwayFromItsTables_OrAtATableThatIsNotThere_IsRefused()
    {
        TomIsANinja();
        var table = FireGrain();
        var away = Hub();
        await away.EnterWorld("tabby");
        var there = Hub(FireInTheSquare());
        await there.EnterWorld("tabby");

        var notHere = await Assert.ThrowsAsync<HubException>(() => away.SitAtFire(0));
        var noSuchTable = await Assert.ThrowsAsync<HubException>(() => there.SitAtFire(1));

        Assert.Multiple(() =>
        {
            Assert.That(notHere!.Message, Does.Contain("fire dojo"));
            Assert.That(noSuchTable!.Message, Does.Contain("fire dojo"));
        });
        await table.DidNotReceiveWithAnyArgs().Sit(default, default!, default);
    }

    [Test]
    public async Task SitAtFire_AsANinja_TakesASeatAtATableForAsManyAsItsKindSeats_AndTellsTheRoom()
    {
        TomIsANinja();
        var table = FireGrain();
        table.Sit(Tom.Id, "Tom", 3).Returns(Fire());
        var hub = Hub(FireInTheSquare());
        await hub.EnterWorld("tabby");

        var screen = await hub.SitAtFire(0);

        Assert.Multiple(() =>
        {
            Assert.That(screen.Wins, Is.EqualTo(4));
            Assert.That(screen.View.Seats, Is.EqualTo(3));
            Assert.That(screen.Suit!.Earned, Is.EqualTo(new[] { "fire-sandals" }), "50 experience: the sandals (25), and half the robe (25 of its 50)");
            Assert.That((screen.Suit.Working, screen.Suit.Percent, screen.Suit.Complete), Is.EqualTo(("fire-robe", 50, false)));
            Assert.That(screen.Suit.Pieces, Is.EqualTo(new[] { "fire-sandals", "fire-robe", "fire-mask", "fire-helmet" }));
            Assert.That(screen.Suit.Names, Is.EqualTo(new[] { "Fire sandals", "Fire robe", "Fire mask", "Fire helmet" }));
        });
        await table.Received(1).Sit(Tom.Id, "Tom", 3);
        await _clients.OthersInGroup("tabby/town-square").Received(1).FireTableChanged(0);
    }

    [Test]
    public async Task AGameOfFireStonesThatEnds_CountsItsWinnersWin_AndOnlyLookingTellsNobody()
    {
        TomIsANinja();
        var table = FireGrain();
        table.Sit(Tom.Id, "Tom", 3).Returns(Fire());
        table.Look(Tom.Id).Returns(Fire(), Fire(Felix));
        var hub = Hub(FireInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtFire(0);

        await hub.LookAtFire();
        await _players.DidNotReceiveWithAnyArgs().WinFireAsync(default, default, default);
        await hub.LookAtFire();

        await _players.Received(1).WinFireAsync(Felix, 2, CancellationToken.None);
        await _clients.OthersInGroup("tabby/town-square").Received(2).FireTableChanged(0);
    }

    [Test]
    public async Task AGameOfFireStonesThatEnds_CountsItsSecondsPlaces_AsWellAsTheWin_ByHowManyCatsItStartedWith()
    {
        TomIsANinja();
        var table = FireGrain();
        table.Sit(Tom.Id, "Tom", 3).Returns(Fire());
        table.Look(Tom.Id).Returns(Fire(Felix, Tom.Id) with { Cats = 3 });
        var hub = Hub(FireInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtFire(0);

        await hub.LookAtFire();

        await _players.Received(1).WinFireAsync(Felix, 3, CancellationToken.None);
        await _players.Received(1).PlaceInFireAsync(Tom.Id, 2, 3, CancellationToken.None);
    }

    [Test]
    public async Task AGameOfFireStonesThatEnds_CountsEveryPlace_ThirdAndFourthToo()
    {
        TomIsANinja();
        var (third, fourth) = (Guid.NewGuid(), Guid.NewGuid());
        var table = FireGrain();
        table.Sit(Tom.Id, "Tom", 3).Returns(Fire());
        table.Look(Tom.Id).Returns(Fire(Felix, Tom.Id) with { Cats = 4, Places = [new(Felix, 1), new(Tom.Id, 2), new(third, 3), new(fourth, 4)] });
        var hub = Hub(FireInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtFire(0);

        await hub.LookAtFire();

        await _players.Received(1).WinFireAsync(Felix, 4, CancellationToken.None);
        await _players.Received(1).PlaceInFireAsync(Tom.Id, 2, 4, CancellationToken.None);
        await _players.Received(1).PlaceInFireAsync(third, 3, 4, CancellationToken.None);
        await _players.Received(1).PlaceInFireAsync(fourth, 4, 4, CancellationToken.None);
        await _players.DidNotReceive().PlaceInFireAsync(Felix, Arg.Any<int>(), Arg.Any<int>(), Arg.Any<CancellationToken>());
    }

    [Test]
    public async Task ASecondPlaceThatCantBeCounted_StillLetsTheGameAnswer()
    {
        TomIsANinja();
        var table = FireGrain();
        table.Sit(Tom.Id, "Tom", 3).Returns(Fire());
        table.Look(Tom.Id).Returns(Fire(Felix, Tom.Id));
        _players.PlaceInFireAsync(Tom.Id, Arg.Any<int>(), Arg.Any<int>(), Arg.Any<CancellationToken>()).Returns<FireRecord>(_ => throw new InvalidOperationException("down"));
        var hub = Hub(FireInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtFire(0);

        var screen = await hub.LookAtFire();

        Assert.That(screen.Wins, Is.EqualTo(4));
    }

    /// <summary>The starting rooms with an element dojo's Sensei (by default the fire dojo's) on his dais in Town Square, in place of its last prop.</summary>
    private static FixedRoomLibrary SenseiInTheSquare(string dais = PropKinds.FireSenseiDais)
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        var square = layouts["town-square"];
        layouts["town-square"] = square with { Props = [.. square.Props.SkipLast(1), square.Props[^1] with { Kind = dais }] };
        return new FixedRoomLibrary(RoomBook.Create(layouts, []));
    }

    private static FixedRoomLibrary WaterSenseiInTheSquare() => SenseiInTheSquare(PropKinds.WaterCaveDais);

    private ICascadeRunGrain WaterSenseiGrain(int suitPoints, bool gem = false, string tab = Connection)
    {
        var race = Substitute.For<ICascadeRunGrain>();
        _grains.GetGrain<ICascadeRunGrain>($"water-sensei:{Tom.Id}/{tab}", null).Returns(race);
        race.Look(Tom.Id).Returns(Water());
        _players.WaterRecordAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(new WaterRecord(4, IsNinja: true, SuitPoints: suitPoints, HasWaterGem: gem));
        return race;
    }

    /// <summary>A race the Sensei lost to <paramref name="cat"/>, as the player's race against him shows it.</summary>
    private static WaterAnswer OutracedBy(Guid cat) => Water() with { View = Water().View with { State = "over", WinnerId = cat } };

    [Test]
    public async Task OpenWaterSensei_GivesTheAmulet_AndSaysWhetherTheCatCanBeatHim()
    {
        TomIsANinja();
        WaterSenseiGrain(suitPoints: Pspsps.Domain.Dojo.WaterSuit.Full).Look(Tom.Id).Returns(Water());
        _shop.ReceiveAmuletAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns((Dressed(null, null), true));
        var hub = Hub(WaterSenseiInTheSquare());
        await hub.EnterWorld("tabby");

        var screen = await hub.OpenWaterSensei();

        Assert.Multiple(() =>
        {
            Assert.That((screen.AmuletGiven, screen.SuitComplete, screen.HasWaterGem), Is.EqualTo((true, true, false)));
            Assert.That(screen.Suit.Complete, Is.True);
            Assert.That(screen.Suit.Pieces, Is.EqualTo(Pspsps.Domain.Dojo.WaterSuit.Pieces));
        });
        await _shop.Received(1).ReceiveAmuletAsync(Tom.Id, CancellationToken.None);
        await _shop.DidNotReceiveWithAnyArgs().EarnWaterGemAsync(default, default);
    }

    [Test]
    public async Task OpenWaterSensei_AwayFromHim_InTheFireDojo_OrAsNoNinja_IsRefused_AndGivesNothing()
    {
        var away = Hub(SenseiInTheSquare());
        await away.EnterWorld("tabby");
        var there = Hub(WaterSenseiInTheSquare());
        await there.EnterWorld("tabby");

        var notHere = await Assert.ThrowsAsync<HubException>(() => away.OpenWaterSensei());
        var noNinja = await Assert.ThrowsAsync<HubException>(() => there.OpenWaterSensei());

        Assert.Multiple(() =>
        {
            Assert.That(notHere!.Message, Does.Contain("water dojo"));
            Assert.That(noNinja!.Message, Is.EqualTo(DoorGates.SealedMessage));
        });
        await _shop.DidNotReceiveWithAnyArgs().ReceiveAmuletAsync(default, default);
    }

    [TestCase(3583, false)]
    [TestCase(3584, true)]
    public async Task ChallengeWaterSensei_IsRiggedUnlessTheCatOwnsTheWholeSuit_AndTellsNobody(int suitPoints, bool fair)
    {
        TomIsANinja();
        var race = WaterSenseiGrain(suitPoints);
        race.SitWithSensei(Tom.Id, "Tom", fair).Returns(Water());
        var hub = Hub(WaterSenseiInTheSquare());
        await hub.EnterWorld("tabby");

        var screen = await hub.ChallengeWaterSensei();

        Assert.That(screen.Sensei, Is.True);
        await race.Received(1).SitWithSensei(Tom.Id, "Tom", fair);
        await _clients.OthersInGroup("tabby/town-square").DidNotReceiveWithAnyArgs().WaterTableChanged(default);
    }

    [Test]
    public async Task ChallengeWaterSensei_FromATabThatIsNoLongerTheCurrentOne_IsRefused()
    {
        TomIsANinja();
        var race = WaterSenseiGrain(suitPoints: Pspsps.Domain.Dojo.WaterSuit.Full);
        var hub = Hub(WaterSenseiInTheSquare());
        await hub.EnterWorld("tabby");
        _session.IsCurrent(Connection).Returns(false);

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.ChallengeWaterSensei());

        Assert.That(refused!.Message, Is.EqualTo(GameHub.ReplacedMessage));
        await race.DidNotReceiveWithAnyArgs().SitWithSensei(default, default!, default);
    }

    [Test]
    public async Task ASecondTab_LeavingSittingAgainOrClosing_NeverEndsTheFirstTabsRaceAgainstTheSensei()
    {
        TomIsANinja();
        var first = WaterSenseiGrain(suitPoints: Pspsps.Domain.Dojo.WaterSuit.Full);
        var second = WaterSenseiGrain(suitPoints: Pspsps.Domain.Dojo.WaterSuit.Full, tab: "tom-tab-2");
        first.SitWithSensei(Tom.Id, "Tom", true).Returns(Water());
        second.SitWithSensei(Tom.Id, "Tom", true).Returns(Water());
        second.Leave(Tom.Id).Returns(Water());
        _session.IsCurrent("tom-tab-2").Returns(true);
        _session.Claim("tom-tab-2").Returns((string?)null);
        _world.TryEnter(Tom.Id, "tom-tab-2").Returns(true);
        var tabA = Hub(WaterSenseiInTheSquare());
        await tabA.EnterWorld("tabby");
        await tabA.ChallengeWaterSensei();
        var tabB = Hub(WaterSenseiInTheSquare(), connection: "tom-tab-2");
        await tabB.EnterWorld("tabby");

        await tabB.ChallengeWaterSensei();
        await tabB.LeaveWater();
        await tabB.ChallengeWaterSensei();
        await tabB.OnDisconnectedAsync(null);

        await first.DidNotReceiveWithAnyArgs().Leave(default);
        await second.Received(2).Leave(Tom.Id);
    }

    [Test]
    public async Task BeatingTheSensei_EarnsTheWaterGem_ShownInTheRoom_AndNoPlaceNorSuitAtCascadeRun()
    {
        TomIsANinja();
        var race = WaterSenseiGrain(suitPoints: Pspsps.Domain.Dojo.WaterSuit.Full);
        race.SitWithSensei(Tom.Id, "Tom", true).Returns(Water());
        // Even an answer handing out places (an older pod's) counts none for a race against him.
        race.Look(Tom.Id).Returns(Water(), OutracedBy(Tom.Id) with { WonBy = Tom.Id, Places = [Tom.Id] });
        _shop.EarnWaterGemAsync(Tom.Id, Arg.Any<CancellationToken>())
            .Returns((Dressed(null, ShopCatalog.AmuletId) with { Gems = "fire,water", OutfitVersion = 3 }, true));
        var hub = Hub(WaterSenseiInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.ChallengeWaterSensei();

        await hub.LookAtWater();

        await _shop.Received(1).EarnWaterGemAsync(Tom.Id, CancellationToken.None);
        await _room.Received(1).Dress(new OutfitView(Tom.Id, "Grey", null, ShopCatalog.AmuletId, 3, Gems: "fire,water"));
        await _players.DidNotReceiveWithAnyArgs().PlaceInWaterAsync(default, default, default, default, default);
    }

    [Test]
    public async Task AWinOverTheWaterSensei_WhoseGemCouldntBeSaved_ShowsTheRaceAsItEnded_SaysSoBeside_AndOpeningHisMenuSavesIt()
    {
        TomIsANinja();
        var race = WaterSenseiGrain(suitPoints: Pspsps.Domain.Dojo.WaterSuit.Full);
        race.SitWithSensei(Tom.Id, "Tom", true).Returns(Water());
        race.Look(Tom.Id).Returns(Water(), OutracedBy(Tom.Id));
        _shop.ReceiveAmuletAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns((Dressed(null, null), false));
        _shop.EarnWaterGemAsync(Tom.Id, Arg.Any<CancellationToken>())
            .Returns<(Wardrobe, bool)>(_ => throw new InvalidOperationException("down"), _ => (Dressed(null, ShopCatalog.AmuletId) with { Gems = "water" }, true));
        var hub = Hub(WaterSenseiInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.ChallengeWaterSensei();

        var ended = await hub.LookAtWater();
        await hub.OpenWaterSensei();

        Assert.Multiple(() =>
        {
            Assert.That((ended.View.State, ended.View.WinnerId), Is.EqualTo(("over", (Guid?)Tom.Id)), "the final river");
            Assert.That(ended.Notice, Does.Contain("water gem"));
            Assert.That(ended.HasWaterGem, Is.False);
        });
        await _shop.Received(2).EarnWaterGemAsync(Tom.Id, CancellationToken.None);
        await _room.Received(1).Dress(new OutfitView(Tom.Id, "Grey", null, ShopCatalog.AmuletId, Gems: "water"));
    }

    [Test]
    public async Task RacingTheWaterSensei_AgainAfterAWinWhoseGemWasntSaved_SavesItFirst_OrKeepsTheWonRace()
    {
        TomIsANinja();
        var race = WaterSenseiGrain(suitPoints: Pspsps.Domain.Dojo.WaterSuit.Full);
        race.Look(Tom.Id).Returns(OutracedBy(Tom.Id));
        race.SitWithSensei(Tom.Id, "Tom", true).Returns(Water());
        _shop.EarnWaterGemAsync(Tom.Id, Arg.Any<CancellationToken>())
            .Returns<(Wardrobe, bool)>(_ => throw new InvalidOperationException("down"), _ => (Dressed(null, ShopCatalog.AmuletId) with { Gems = "water" }, true));
        var hub = Hub(WaterSenseiInTheSquare());
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.ChallengeWaterSensei());
        await race.DidNotReceiveWithAnyArgs().SitWithSensei(default, default!, default);
        await hub.ChallengeWaterSensei();

        Assert.That(refused!.Message, Does.Contain("water gem"), "the won race stays, its gem to be saved");
        await _shop.Received(2).EarnWaterGemAsync(Tom.Id, CancellationToken.None);
        await race.Received(1).SitWithSensei(Tom.Id, "Tom", true);
    }

    [Test]
    public async Task PlayingTheFireSensei_AgainAfterAWinWhoseGemWasntSaved_SavesItFirst_OrKeepsTheWonGame()
    {
        TomIsANinja();
        var game = SenseiGrain(suitPoints: Pspsps.Domain.Dojo.FireSuit.Full);
        game.Look(Tom.Id).Returns(BeatenBy(Tom.Id));
        game.SitWithSensei(Tom.Id, "Tom", true).Returns(Fire());
        _shop.EarnFireGemAsync(Tom.Id, Arg.Any<CancellationToken>())
            .Returns<(Wardrobe, bool)>(_ => throw new InvalidOperationException("down"), _ => (Dressed(null, ShopCatalog.AmuletId) with { Gems = "fire" }, true));
        var hub = Hub(SenseiInTheSquare());
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.ChallengeFireSensei());
        await game.DidNotReceiveWithAnyArgs().SitWithSensei(default, default!, default);
        await hub.ChallengeFireSensei();

        Assert.That(refused!.Message, Does.Contain("fire gem"), "the won game stays, its gem to be saved");
        await _shop.Received(2).EarnFireGemAsync(Tom.Id, CancellationToken.None);
        await game.Received(1).SitWithSensei(Tom.Id, "Tom", true);
    }

    [Test]
    public async Task LosingToTheWaterSensei_OrBeatingHimWithoutTheWholeSuit_EarnsNothing()
    {
        TomIsANinja();
        var race = WaterSenseiGrain(suitPoints: Pspsps.Domain.Dojo.WaterSuit.Full - 1);
        race.SitWithSensei(Tom.Id, "Tom", false).Returns(Water());
        race.Look(Tom.Id).Returns(OutracedBy(Tom.Id), OutracedBy(CascadeTable.Sensei));
        var hub = Hub(WaterSenseiInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.ChallengeWaterSensei();

        var won = await hub.LookAtWater();
        var lost = await hub.LookAtWater();

        Assert.Multiple(() =>
        {
            Assert.That((won.Notice, lost.Notice), Is.EqualTo(((string?)null, (string?)null)));
            Assert.That(lost.HasWaterGem, Is.False);
        });
        await _shop.DidNotReceiveWithAnyArgs().EarnWaterGemAsync(default, default);
        await _players.DidNotReceiveWithAnyArgs().PlaceInWaterAsync(default, default, default, default, default);
    }

    private IFireStonesGrain SenseiGrain(int suitPoints, bool gem = false, string tab = Connection)
    {
        var game = Substitute.For<IFireStonesGrain>();
        _grains.GetGrain<IFireStonesGrain>($"fire-sensei:{Tom.Id}/{tab}", null).Returns(game);
        game.Look(Tom.Id).Returns(Fire());
        _players.FireRecordAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(new FireRecord(4, IsNinja: true, SuitPoints: suitPoints, HasFireGem: gem));
        return game;
    }

    [Test]
    public async Task OpenFireSensei_GivesTheAmulet_AndSaysWhetherTheCatCanBeatHim()
    {
        TomIsANinja();
        SenseiGrain(suitPoints: Pspsps.Domain.Dojo.FireSuit.Full).Look(Tom.Id).Returns(Fire());
        _shop.ReceiveAmuletAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns((Dressed(null, null), true));
        var hub = Hub(SenseiInTheSquare());
        await hub.EnterWorld("tabby");

        var screen = await hub.OpenFireSensei();

        Assert.Multiple(() =>
        {
            Assert.That((screen.AmuletGiven, screen.SuitComplete, screen.HasFireGem), Is.EqualTo((true, true, false)));
            Assert.That(screen.Suit.Complete, Is.True);
        });
        await _shop.Received(1).ReceiveAmuletAsync(Tom.Id, CancellationToken.None);
        await _shop.DidNotReceiveWithAnyArgs().EarnFireGemAsync(default, default);
    }

    /// <summary>A game over the Sensei won, as the player's game against him shows it.</summary>
    private static FireAnswer BeatenBy(Guid cat) => Fire(cat) with { View = Fire().View with { State = "over", WinnerId = cat } };

    [Test]
    public async Task AWinOverTheSensei_WhoseGemCouldntBeSaved_ShowsTheGameAsItEnded_SaysSoBeside_AndOpeningHisMenuSavesIt()
    {
        TomIsANinja();
        var game = SenseiGrain(suitPoints: Pspsps.Domain.Dojo.FireSuit.Full);
        game.SitWithSensei(Tom.Id, "Tom", true).Returns(Fire());
        game.Look(Tom.Id).Returns(Fire(), BeatenBy(Tom.Id));
        _shop.ReceiveAmuletAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns((Dressed(null, null), false));
        _shop.EarnFireGemAsync(Tom.Id, Arg.Any<CancellationToken>())
            .Returns<(Wardrobe, bool)>(_ => throw new InvalidOperationException("down"), _ => (Dressed(null, ShopCatalog.AmuletId) with { Gems = "fire" }, true));
        var hub = Hub(SenseiInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.ChallengeFireSensei();

        var ended = await hub.LookAtFire();
        await hub.OpenFireSensei();

        Assert.Multiple(() =>
        {
            Assert.That((ended.View.State, ended.View.WinnerId), Is.EqualTo(("over", (Guid?)Tom.Id)), "the final board");
            Assert.That(ended.Notice, Does.Contain("fire gem"));
            Assert.That(ended.HasFireGem, Is.False);
        });
        await _shop.Received(2).EarnFireGemAsync(Tom.Id, CancellationToken.None);
        await _room.Received(1).Dress(new OutfitView(Tom.Id, "Grey", null, ShopCatalog.AmuletId, Gems: "fire"));
    }

    [Test]
    public async Task OpenFireSensei_AwayFromHim_OrAsNoNinja_IsRefused_AndGivesNothing()
    {
        var away = Hub();
        await away.EnterWorld("tabby");
        var there = Hub(SenseiInTheSquare());
        await there.EnterWorld("tabby");

        var notHere = await Assert.ThrowsAsync<HubException>(() => away.OpenFireSensei());
        var noNinja = await Assert.ThrowsAsync<HubException>(() => there.OpenFireSensei());

        Assert.Multiple(() =>
        {
            Assert.That(notHere!.Message, Does.Contain("fire dojo"));
            Assert.That(noNinja!.Message, Is.EqualTo(DoorGates.SealedMessage));
        });
        await _shop.DidNotReceiveWithAnyArgs().ReceiveAmuletAsync(default, default);
    }

    [TestCase(324, false)]
    [TestCase(325, true)]
    public async Task ChallengeFireSensei_IsRiggedUnlessTheCatOwnsTheWholeSuit_AndTellsNobody(int suitPoints, bool fair)
    {
        TomIsANinja();
        var game = SenseiGrain(suitPoints);
        game.SitWithSensei(Tom.Id, "Tom", fair).Returns(Fire());
        var hub = Hub(SenseiInTheSquare());
        await hub.EnterWorld("tabby");

        var screen = await hub.ChallengeFireSensei();

        Assert.That(screen.Sensei, Is.True);
        await game.Received(1).SitWithSensei(Tom.Id, "Tom", fair);
        await _clients.OthersInGroup("tabby/town-square").DidNotReceiveWithAnyArgs().FireTableChanged(default);
    }

    [Test]
    public async Task ChallengeFireSensei_FromATabThatIsNoLongerTheCurrentOne_IsRefused()
    {
        TomIsANinja();
        var game = SenseiGrain(suitPoints: Pspsps.Domain.Dojo.FireSuit.Full);
        var hub = Hub(SenseiInTheSquare());
        await hub.EnterWorld("tabby");
        _session.IsCurrent(Connection).Returns(false);

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.ChallengeFireSensei());

        Assert.That(refused!.Message, Is.EqualTo(GameHub.ReplacedMessage));
        await game.DidNotReceiveWithAnyArgs().SitWithSensei(default, default!, default);
    }

    [Test]
    public async Task ASecondTab_LeavingSittingAgainOrClosing_NeverEndsTheFirstTabsGameAgainstTheSensei()
    {
        TomIsANinja();
        var first = SenseiGrain(suitPoints: Pspsps.Domain.Dojo.FireSuit.Full);
        var second = SenseiGrain(suitPoints: Pspsps.Domain.Dojo.FireSuit.Full, tab: "tom-tab-2");
        first.SitWithSensei(Tom.Id, "Tom", true).Returns(Fire());
        second.SitWithSensei(Tom.Id, "Tom", true).Returns(Fire());
        second.Leave(Tom.Id).Returns(Fire());
        _session.IsCurrent("tom-tab-2").Returns(true);
        _session.Claim("tom-tab-2").Returns((string?)null);
        _world.TryEnter(Tom.Id, "tom-tab-2").Returns(true);
        var tabA = Hub(SenseiInTheSquare());
        await tabA.EnterWorld("tabby");
        await tabA.ChallengeFireSensei();
        var tabB = Hub(SenseiInTheSquare(), connection: "tom-tab-2");
        await tabB.EnterWorld("tabby");

        await tabB.ChallengeFireSensei();
        await tabB.LeaveFire();
        await tabB.ChallengeFireSensei();
        await tabB.OnDisconnectedAsync(null);

        await first.DidNotReceiveWithAnyArgs().Leave(default);
        await second.Received(2).Leave(Tom.Id);
    }

    [Test]
    public async Task BeatingTheSensei_EarnsTheFireGem_ShownInTheRoom_AndNoWinNorSuitAtFireStones()
    {
        TomIsANinja();
        var game = SenseiGrain(suitPoints: Pspsps.Domain.Dojo.FireSuit.Full);
        game.SitWithSensei(Tom.Id, "Tom", true).Returns(Fire());
        game.Look(Tom.Id).Returns(Fire(), BeatenBy(Tom.Id));
        _shop.EarnFireGemAsync(Tom.Id, Arg.Any<CancellationToken>())
            .Returns((Dressed(null, ShopCatalog.AmuletId) with { Gems = "fire", OutfitVersion = 2 }, true));
        var hub = Hub(SenseiInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.ChallengeFireSensei();

        await hub.LookAtFire();

        await _shop.Received(1).EarnFireGemAsync(Tom.Id, CancellationToken.None);
        await _room.Received(1).Dress(new OutfitView(Tom.Id, "Grey", null, ShopCatalog.AmuletId, 2, Gems: "fire"));
        await _players.DidNotReceiveWithAnyArgs().WinFireAsync(default, default, default);
        await _players.DidNotReceiveWithAnyArgs().PlaceInFireAsync(default, default, default, default);
    }

    [Test]
    public async Task LookingAtFireStones_WithoutSittingAtATable_IsRefused()
    {
        var hub = Hub(FireInTheSquare());
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.LookAtFire());

        Assert.That(refused!.Message, Does.Contain("Fire Stones"));
    }

    [Test]
    public async Task PickingAStone_ChoosingAnElement_OrACatToDuel_GoesToTheTable_AndTellsTheRoom()
    {
        TomIsANinja();
        var table = FireGrain();
        table.Sit(Tom.Id, "Tom", 3).Returns(Fire());
        table.PickStone(Tom.Id, 4).Returns(Fire());
        table.ChooseElement(Tom.Id, "snow").Returns(Fire());
        table.ChooseOpponent(Tom.Id, 2).Returns(Fire());
        var hub = Hub(FireInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtFire(0);

        await hub.PickFireStone(4);
        await hub.ChooseFireElement("snow");
        await hub.ChooseFireOpponent(2);

        await table.Received(1).PickStone(Tom.Id, 4);
        await table.Received(1).ChooseElement(Tom.Id, "snow");
        await table.Received(1).ChooseOpponent(Tom.Id, 2);
        await _clients.OthersInGroup("tabby/town-square").Received(4).FireTableChanged(0);
    }

    [Test]
    public async Task APickTheTableRefuses_IsSaidAsTheTableSaidIt()
    {
        TomIsANinja();
        var table = FireGrain();
        table.Sit(Tom.Id, "Tom", 3).Returns(Fire());
        table.PickStone(Tom.Id, 6).ThrowsAsync(new GameRuleException("Pick one of the six stones."));
        var hub = Hub(FireInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtFire(0);

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.PickFireStone(6));

        Assert.That(refused!.Message, Is.EqualTo("Pick one of the six stones."));
    }

    [Test]
    public async Task PickingAStone_WithoutSittingAtATable_IsRefused()
    {
        var hub = Hub(FireInTheSquare());
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.PickFireStone(0));

        Assert.That(refused!.Message, Does.Contain("Fire Stones"));
    }

    [Test]
    public async Task ATabThatCloses_GetsUpFromItsTableOfFireStones()
    {
        TomIsANinja();
        var table = FireGrain();
        table.Sit(Tom.Id, "Tom", 3).Returns(Fire());
        table.Leave(Tom.Id).Returns(Fire());
        var hub = Hub(FireInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtFire(0);

        await hub.OnDisconnectedAsync(null);

        await table.Received(1).Leave(Tom.Id);
    }

    /// <summary>The starting rooms with a table of Cascade Run for four standing in Town Square, in place of its last prop.</summary>
    private static FixedRoomLibrary WaterInTheSquare()
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        var square = layouts["town-square"];
        layouts["town-square"] = square with { Props = [.. square.Props.SkipLast(1), square.Props[^1] with { Kind = PropKinds.CascadeTable4 }] };
        return new FixedRoomLibrary(RoomBook.Create(layouts, []));
    }

    private const string WaterTable = "tabby/town-square#water0";

    private static WaterAnswer Water(Guid? wonBy = null, IReadOnlyList<Guid>? places = null) =>
        new(new WaterView(0, 4, "waiting", [], 0, 0, [], 0, 0, [], null, null, 1), wonBy, places);

    private ICascadeRunGrain WaterGrain()
    {
        var table = Substitute.For<ICascadeRunGrain>();
        _grains.GetGrain<ICascadeRunGrain>(WaterTable, null).Returns(table);
        _players.WaterRecordAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(new WaterRecord(3, IsNinja: true));
        return table;
    }

    [Test]
    public async Task SitAtWater_AsACatThatIsNoNinja_IsRefused_AndSitsNowhere()
    {
        var table = WaterGrain();
        var hub = Hub(WaterInTheSquare());
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.SitAtWater(0));

        Assert.That(refused!.Message, Is.EqualTo(DoorGates.SealedMessage));
        await table.DidNotReceiveWithAnyArgs().Sit(default, default!, default);
    }

    [Test]
    public async Task SitAtWater_AwayFromItsTables_OrAtATableThatIsNotThere_IsRefused()
    {
        TomIsANinja();
        var table = WaterGrain();
        var away = Hub(FireInTheSquare());
        await away.EnterWorld("tabby");
        var there = Hub(WaterInTheSquare());
        await there.EnterWorld("tabby");

        var notHere = await Assert.ThrowsAsync<HubException>(() => away.SitAtWater(0));
        var noSuchTable = await Assert.ThrowsAsync<HubException>(() => there.SitAtWater(1));

        Assert.Multiple(() =>
        {
            Assert.That(notHere!.Message, Does.Contain("water dojo"), "a table of Fire Stones is no table of Cascade Run");
            Assert.That(noSuchTable!.Message, Does.Contain("water dojo"));
        });
        await table.DidNotReceiveWithAnyArgs().Sit(default, default!, default);
    }

    [Test]
    public async Task SitAtWater_AsANinja_TakesASeatAtATableForAsManyAsItsKindSeats_AndTellsTheRoom()
    {
        TomIsANinja();
        var table = WaterGrain();
        table.Sit(Tom.Id, "Tom", 4).Returns(Water());
        var hub = Hub(WaterInTheSquare());
        await hub.EnterWorld("tabby");

        var screen = await hub.SitAtWater(0);

        Assert.Multiple(() =>
        {
            Assert.That(screen.Wins, Is.EqualTo(3));
            Assert.That(screen.View.Seats, Is.EqualTo(4));
        });
        await table.Received(1).Sit(Tom.Id, "Tom", 4);
        await _clients.OthersInGroup("tabby/town-square").Received(1).WaterTableChanged(0);
    }

    [Test]
    public async Task MovingAndThrowing_GoToTheTable_AndTellTheRoom()
    {
        TomIsANinja();
        var table = WaterGrain();
        table.Sit(Tom.Id, "Tom", 4).Returns(Water());
        table.Move(Tom.Id, 1, 2).Returns(Water());
        table.Play(Tom.Id, 9, 2, 3).Returns(Water());
        var hub = Hub(WaterInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtWater(0);

        await hub.ThrowWaterCard(9, 2, 3);
        await hub.MoveOnWater(1, 2);

        await table.Received(1).Play(Tom.Id, 9, 2, 3);
        await table.Received(1).Move(Tom.Id, 1, 2);
        await _clients.OthersInGroup("tabby/town-square").Received(3).WaterTableChanged(0);
    }

    [Test]
    public async Task ARaceOfCascadeRunThatEnds_FromAnOlderPod_CountsItsWinnersWin_AndOnlyLookingTellsNobody()
    {
        TomIsANinja();
        var table = WaterGrain();
        table.Sit(Tom.Id, "Tom", 4).Returns(Water());
        table.Look(Tom.Id).Returns(Water(), Water(Felix));
        var hub = Hub(WaterInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtWater(0);

        await hub.LookAtWater();
        await _players.DidNotReceiveWithAnyArgs().PlaceInWaterAsync(default, default, default, default, default);
        await hub.LookAtWater();

        await _players.Received(1).PlaceInWaterAsync(Felix, 1, 2, false, CancellationToken.None);
        await _players.ReceivedWithAnyArgs(1).PlaceInWaterAsync(default, default, default, default, default);
        await _players.DidNotReceiveWithAnyArgs().WinFireAsync(default, default, default);
        await _clients.OthersInGroup("tabby/town-square").Received(2).WaterTableChanged(0);
    }

    [Test]
    public async Task ARaceOfCascadeRunThatEnds_CountsEachPlace_FirstSecondAndThird_ByTheRacesSize_AndSweptOff_ButNoCallForFourth()
    {
        TomIsANinja();
        var (third, fourth) = (Guid.NewGuid(), Guid.NewGuid());
        var table = WaterGrain();
        table.Sit(Tom.Id, "Tom", 4).Returns(Water());
        table.Look(Tom.Id).Returns(Water(Felix, [Felix, Tom.Id, third, fourth]) with { Cats = 4, Swept = [third, fourth] });
        var hub = Hub(WaterInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtWater(0);

        await hub.LookAtWater();

        await _players.Received(1).PlaceInWaterAsync(Felix, 1, 4, false, CancellationToken.None);
        await _players.Received(1).PlaceInWaterAsync(Tom.Id, 2, 4, false, CancellationToken.None);
        await _players.Received(1).PlaceInWaterAsync(third, 3, 4, true, CancellationToken.None);
        await _players.DidNotReceive().PlaceInWaterAsync(fourth, Arg.Any<int>(), Arg.Any<int>(), Arg.Any<bool>(), Arg.Any<CancellationToken>());
    }

    [Test]
    public async Task APlaceThatCantBeCounted_IsLogged_AndTheOthersStillCount()
    {
        TomIsANinja();
        var table = WaterGrain();
        table.Sit(Tom.Id, "Tom", 4).Returns(Water());
        table.Look(Tom.Id).Returns(Water(Felix, [Felix, Tom.Id]));
        _players.PlaceInWaterAsync(Felix, 1, Arg.Any<int>(), Arg.Any<bool>(), Arg.Any<CancellationToken>()).Returns<WaterRecord>(_ => throw new InvalidOperationException("down"));
        var hub = Hub(WaterInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtWater(0);

        var screen = await hub.LookAtWater();

        await _players.Received(1).PlaceInWaterAsync(Tom.Id, 2, 2, false, CancellationToken.None);
        Assert.That(screen.Wins, Is.EqualTo(3));
    }

    [Test]
    public async Task TheWaterTable_ShowsThePlayersProgressTowardTheWaterSuit()
    {
        TomIsANinja();
        var table = WaterGrain();
        _players.WaterRecordAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(new WaterRecord(21, IsNinja: true, SuitPoints: 148));
        table.Sit(Tom.Id, "Tom", 4).Returns(Water());
        var hub = Hub(WaterInTheSquare());
        await hub.EnterWorld("tabby");

        var screen = await hub.SitAtWater(0);

        Assert.Multiple(() =>
        {
            Assert.That(screen.Suit!.Earned, Is.EqualTo(new[] { "water-sandals" }));
            Assert.That((screen.Suit.Working, screen.Suit.Percent, screen.Suit.Complete), Is.EqualTo(("water-coat", 5, false)));
            Assert.That(screen.Suit.Names, Is.EqualTo(new[] { "Water sandals", "Water coat", "Water mask", "Water helmet" }));
        });
    }

    [Test]
    public async Task AMoveTheRaceRefuses_IsTheCatsMessage()
    {
        TomIsANinja();
        var table = WaterGrain();
        table.Sit(Tom.Id, "Tom", 4).Returns(Water());
        table.Move(Tom.Id, 5, 5).ThrowsAsync(new GameRuleException("Move to a stone next to you."));
        var hub = Hub(WaterInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtWater(0);

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.MoveOnWater(5, 5));

        Assert.That(refused!.Message, Is.EqualTo("Move to a stone next to you."));
    }

    [Test]
    public async Task LookingAtCascadeRun_WithoutSittingAtATable_IsRefused()
    {
        var hub = Hub(WaterInTheSquare());
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.LookAtWater());

        Assert.That(refused!.Message, Does.Contain("Cascade Run"));
    }

    [Test]
    public async Task ATabThatCloses_GetsUpFromItsTableOfCascadeRun()
    {
        TomIsANinja();
        var table = WaterGrain();
        table.Sit(Tom.Id, "Tom", 4).Returns(Water());
        table.Leave(Tom.Id).Returns(Water());
        var hub = Hub(WaterInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtWater(0);

        await hub.OnDisconnectedAsync(null);

        await table.Received(1).Leave(Tom.Id);
    }

    /// <summary>The starting rooms with a table of Summit Siege standing in Town Square, in place of its last prop.</summary>
    private static FixedRoomLibrary SnowInTheSquare()
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        var square = layouts["town-square"];
        layouts["town-square"] = square with { Props = [.. square.Props.SkipLast(1), square.Props[^1] with { Kind = PropKinds.SummitTable }] };
        return new FixedRoomLibrary(RoomBook.Create(layouts, []));
    }

    private const string SnowTable = "tabby/town-square#snow0";

    private static SnowAnswer Snow(params Guid[] wonBy) =>
        new(new SnowView(0, "waiting", 0, 0, [], ["fire", "water", "snow"], [], 0, "", null, [], false, 1), wonBy);

    private ISummitSiegeGrain SnowGrain()
    {
        var table = Substitute.For<ISummitSiegeGrain>();
        _grains.GetGrain<ISummitSiegeGrain>(SnowTable, null).Returns(table);
        _players.SnowRecordAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(new SnowRecord(2, IsNinja: true));
        return table;
    }

    [Test]
    public async Task SitAtSnow_AsACatThatIsNoNinja_IsRefused_AndSitsNowhere()
    {
        var table = SnowGrain();
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.SitAtSnow(0, "fire"));

        Assert.That(refused!.Message, Is.EqualTo(DoorGates.SealedMessage));
        await table.DidNotReceiveWithAnyArgs().Sit(default, default!, default!);
    }

    [Test]
    public async Task SitAtSnow_AwayFromItsTables_OrAtATableThatIsNotThere_IsRefused()
    {
        TomIsANinja();
        var table = SnowGrain();
        var away = Hub(WaterInTheSquare());
        await away.EnterWorld("tabby");
        var there = Hub(SnowInTheSquare());
        await there.EnterWorld("tabby");

        var notHere = await Assert.ThrowsAsync<HubException>(() => away.SitAtSnow(0, "fire"));
        var noSuchTable = await Assert.ThrowsAsync<HubException>(() => there.SitAtSnow(1, "fire"));

        Assert.Multiple(() =>
        {
            Assert.That(notHere!.Message, Does.Contain("snow dojo"), "a table of Cascade Run is no table of Summit Siege");
            Assert.That(noSuchTable!.Message, Does.Contain("snow dojo"));
        });
        await table.DidNotReceiveWithAnyArgs().Sit(default, default!, default!);
    }

    [Test]
    public async Task SitAtSnow_AsANinja_TakesTheRoleAsked_AndTellsTheRoom()
    {
        TomIsANinja();
        var table = SnowGrain();
        table.Sit(Tom.Id, "Tom", "snow").Returns(Snow());
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");

        var screen = await hub.SitAtSnow(0, "snow");

        Assert.That(screen.Wins, Is.EqualTo(2));
        await table.Received(1).Sit(Tom.Id, "Tom", "snow");
        await _clients.OthersInGroup("tabby/town-square").Received(1).SnowTableChanged(0);
    }

    [Test]
    public async Task APlan_GoesToTheTable_AndTellsTheRoom_AndARefusalIsTheCatsMessage()
    {
        TomIsANinja();
        var table = SnowGrain();
        table.Sit(Tom.Id, "Tom", "").Returns(Snow());
        table.Plan(Tom.Id, 1, 2, "target", 2, 2, true, 3).Returns(Snow());
        table.Plan(Tom.Id, 8, 8, "none", 0, 0, false, 3).ThrowsAsync(new GameRuleException("Move to a lit tile."));
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtSnow(0, "");

        await hub.PlanOnSnow(1, 2, "target", 2, 2, true, 3);
        var refused = await Assert.ThrowsAsync<HubException>(() => hub.PlanOnSnow(8, 8, "none", 0, 0, false, 3));

        Assert.That(refused!.Message, Is.EqualTo("Move to a lit tile."));
        await table.Received(1).Plan(Tom.Id, 1, 2, "target", 2, 2, true, 3);
        await _clients.OthersInGroup("tabby/town-square").Received(2).SnowTableChanged(0);
    }

    /// <summary>A look that plays a turn out has the others look too: a tab out of sight doesn't ask by itself. One that changes nothing tells nobody.</summary>
    [Test]
    public async Task ALook_TellsTheRoom_OnlyWhenItChangedTheTable()
    {
        TomIsANinja();
        var table = SnowGrain();
        table.Sit(Tom.Id, "Tom", "").Returns(Snow());
        table.Look(Tom.Id).Returns(Snow(), Snow() with { Changed = true });
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtSnow(0, "");

        await hub.LookAtSnow();
        await _clients.OthersInGroup("tabby/town-square").Received(1).SnowTableChanged(0);
        await hub.LookAtSnow();
        await _clients.OthersInGroup("tabby/town-square").Received(2).SnowTableChanged(0);
    }

    private static SnowAnswer SnowPaid(int rounds, Guid[] wonBy, params Guid[] paid) => Snow(wonBy) with { Paid = paid, Rounds = rounds };

    /// <summary>The starting rooms with Tusk's ice dais standing in Town Square, in place of its last prop.</summary>
    private static FixedRoomLibrary TuskInTheSquare()
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        var square = layouts["town-square"];
        layouts["town-square"] = square with { Props = [.. square.Props.SkipLast(1), square.Props[^1] with { Kind = PropKinds.TuskTable }] };
        return new FixedRoomLibrary(RoomBook.Create(layouts, []));
    }

    private ITuskGrain TuskGrain()
    {
        var table = Substitute.For<ITuskGrain>();
        _grains.GetGrain<ITuskGrain>("tabby/town-square#tusk0", null).Returns(table);
        _players.SnowRecordAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(new SnowRecord(2, IsNinja: true, HasSnowGem: true));
        return table;
    }

    private void TomHoldsTheSnowGem() =>
        _players.FindAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(Tom with { IsNinja = true, Gems = "fire,snow" });

    private static SnowAnswer TuskPaid(int experience, int coins, Guid[] wonBy, params Guid[] paid) =>
        Snow(wonBy) with { Paid = paid, Experience = experience, Coins = coins, Boss = true };

    [Test]
    public async Task SitAtTusk_AsANinjaWithoutTheSnowGem_IsRefused_AndSitsNowhere()
    {
        TomIsANinja();
        var table = TuskGrain();
        var hub = Hub(TuskInTheSquare());
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.SitAtTusk(0, "fire"));

        Assert.That(refused!.Message, Is.EqualTo(DoorGates.SnowGemSealedMessage));
        await table.DidNotReceiveWithAnyArgs().Sit(default, default!, default!);
    }

    [Test]
    public async Task SitAtTusk_AwayFromHisDais_IsRefused()
    {
        TomHoldsTheSnowGem();
        var table = TuskGrain();
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.SitAtTusk(0, "fire"));

        Assert.That(refused!.Message, Does.Contain("ice cave"));
        await table.DidNotReceiveWithAnyArgs().Sit(default, default!, default!);
    }

    [Test]
    public async Task SitAtTusk_HoldingTheSnowGem_TakesTheRole_AndACatSeatedStartsTheFightShort()
    {
        TomHoldsTheSnowGem();
        var table = TuskGrain();
        table.Sit(Tom.Id, "Tom", "water").Returns(Snow());
        table.Begin(Tom.Id).Returns(Snow());
        var hub = Hub(TuskInTheSquare());
        await hub.EnterWorld("tabby");

        await hub.SitAtTusk(0, "water");
        await hub.StartTusk();

        await table.Received(1).Sit(Tom.Id, "Tom", "water");
        await table.Received(1).Begin(Tom.Id);
        await _clients.OthersInGroup("tabby/town-square").Received(2).SnowTableChanged(0);
    }

    [Test]
    public async Task AFightAgainstTuskThatIsWon_PaysEachCatItsExperienceAndCoins_AndTusksCloak()
    {
        TomHoldsTheSnowGem();
        var table = TuskGrain();
        table.Sit(Tom.Id, "Tom", "fire").Returns(TuskPaid(2100, 660, [Tom.Id, Felix], Tom.Id, Felix));
        var hub = Hub(TuskInTheSquare());
        await hub.EnterWorld("tabby");

        await hub.SitAtTusk(0, "fire");

        await _players.Received(1).PlayTuskAsync(Tom.Id, 2100, true, CancellationToken.None);
        await _players.Received(1).PlayTuskAsync(Felix, 2100, true, CancellationToken.None);
        await _players.Received(1).EarnCoinsAsync(Tom.Id, 660, CancellationToken.None);
        await _players.Received(1).EarnCoinsAsync(Felix, 660, CancellationToken.None);
        await _shop.Received(1).EarnTuskCloakAsync(Tom.Id, CancellationToken.None);
        await _shop.Received(1).EarnTuskCloakAsync(Felix, CancellationToken.None);
        await _players.DidNotReceiveWithAnyArgs().PlaySnowAsync(default, default, default, default);
    }

    [Test]
    public async Task AFightAgainstTuskThatIsLost_PaysForTheHealthTaken_WithoutTheCloak()
    {
        TomHoldsTheSnowGem();
        var table = TuskGrain();
        table.Sit(Tom.Id, "Tom", "fire").Returns(TuskPaid(340, 180, [], Tom.Id));
        var hub = Hub(TuskInTheSquare());
        await hub.EnterWorld("tabby");

        await hub.SitAtTusk(0, "fire");

        await _players.Received(1).PlayTuskAsync(Tom.Id, 340, false, CancellationToken.None);
        await _players.Received(1).EarnCoinsAsync(Tom.Id, 180, CancellationToken.None);
        await _shop.DidNotReceiveWithAnyArgs().EarnTuskCloakAsync(default, default);
    }

    [Test]
    public async Task AGameOfSummitSiegeThatIsWon_PaysEveryCatOfTheTeam_ItsRoundsAndCoins_AndOnlyLookingTellsNobody()
    {
        TomIsANinja();
        var table = SnowGrain();
        table.Sit(Tom.Id, "Tom", "fire").Returns(Snow());
        table.Look(Tom.Id).Returns(Snow(), SnowPaid(3, [Tom.Id, Felix], Tom.Id, Felix));
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtSnow(0, "fire");

        await hub.LookAtSnow();
        await _players.DidNotReceiveWithAnyArgs().PlaySnowAsync(default, default, default, default);
        await hub.LookAtSnow();

        await _players.Received(1).PlaySnowAsync(Tom.Id, 3, true, CancellationToken.None);
        await _players.Received(1).PlaySnowAsync(Felix, 3, true, CancellationToken.None);
        await _players.Received(1).EarnCoinsAsync(Tom.Id, 300, CancellationToken.None);
        await _players.Received(1).EarnCoinsAsync(Felix, 300, CancellationToken.None);
        await _players.DidNotReceiveWithAnyArgs().PlaceInWaterAsync(default, default, default, default, default);
        await _clients.OthersInGroup("tabby/town-square").Received(2).SnowTableChanged(0);
    }

    [Test]
    public async Task AGameOfSummitSiegeThatIsLost_PaysTheCatsStillAtTheTable_TheRoundsTheyCleared_WithoutAWin()
    {
        TomIsANinja();
        var table = SnowGrain();
        table.Sit(Tom.Id, "Tom", "fire").Returns(SnowPaid(2, [], Tom.Id));
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");

        await hub.SitAtSnow(0, "fire");

        await _players.Received(1).PlaySnowAsync(Tom.Id, 2, false, CancellationToken.None);
        await _players.Received(1).EarnCoinsAsync(Tom.Id, 180, CancellationToken.None);
    }

    [Test]
    public async Task AWinHandedOutByAPodFromBeforeTheTrack_CountsAsAGameWithEveryRoundCleared()
    {
        TomIsANinja();
        var table = SnowGrain();
        table.Sit(Tom.Id, "Tom", "fire").Returns(Snow(Tom.Id));
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");

        await hub.SitAtSnow(0, "fire");

        await _players.Received(1).PlaySnowAsync(Tom.Id, 3, true, CancellationToken.None);
        await _players.Received(1).EarnCoinsAsync(Tom.Id, 300, CancellationToken.None);
    }

    [Test]
    public async Task APaymentThatCantBeSaved_IsLogged_AndTheOtherCatsAreStillPaid()
    {
        TomIsANinja();
        var table = SnowGrain();
        table.Sit(Tom.Id, "Tom", "fire").Returns(SnowPaid(1, [], Felix, Tom.Id));
        _players.PlaySnowAsync(Felix, 1, false, Arg.Any<CancellationToken>()).ThrowsAsync(new TimeoutException());
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");

        await hub.SitAtSnow(0, "fire");

        await _players.Received(1).EarnCoinsAsync(Felix, 60, CancellationToken.None);
        await _players.Received(1).PlaySnowAsync(Tom.Id, 1, false, CancellationToken.None);
        await _players.Received(1).EarnCoinsAsync(Tom.Id, 60, CancellationToken.None);
    }

    [Test]
    public async Task TheScreen_ShowsTheTrack_AndAPlayerPastTheGemsLevel_GetsTheSnowGem_ShownInTheRoom()
    {
        TomIsANinja();
        var table = SnowGrain();
        table.Sit(Tom.Id, "Tom", "fire").Returns(Snow());
        var gemLevel = Pspsps.Domain.Dojo.SnowSuit.ExperienceAt(13);
        _players.SnowRecordAsync(Tom.Id, Arg.Any<CancellationToken>())
            .Returns(new SnowRecord(40, IsNinja: true, gemLevel, 13), new SnowRecord(40, IsNinja: true, gemLevel, 13, HasSnowGem: true));
        _shop.EarnSnowGemAsync(Tom.Id, Arg.Any<CancellationToken>())
            .Returns((Dressed(null, ShopCatalog.AmuletId) with { Gems = "snow", OutfitVersion = 3 }, true));
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");

        var screen = await hub.SitAtSnow(0, "fire");

        Assert.Multiple(() =>
        {
            Assert.That(screen.HasSnowGem, Is.True);
            Assert.That(screen.Notice, Is.Null);
            Assert.That((screen.Track?.Level, screen.Track?.TopLevel, screen.Track?.Earned.Count), Is.EqualTo((13, 24, 4)));
            Assert.That((screen.Track?.NextReward, screen.Track?.NextRewardLevel), Is.EqualTo(("snowflake-headband", 14)), "the next thing to wear");
        });
        await _shop.Received(1).EarnSnowGemAsync(Tom.Id, CancellationToken.None);
        await _room.Received(1).Dress(new OutfitView(Tom.Id, "Grey", null, ShopCatalog.AmuletId, 3, Gems: "snow"));
    }

    [Test]
    public async Task ASnowGemThatCantBeSaved_IsSaidBesideTheTable_AndTriedAgainOnTheNextLook()
    {
        TomIsANinja();
        var table = SnowGrain();
        table.Sit(Tom.Id, "Tom", "fire").Returns(Snow());
        table.Look(Tom.Id).Returns(Snow());
        var gemLevel = Pspsps.Domain.Dojo.SnowSuit.ExperienceAt(13);
        _players.SnowRecordAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(new SnowRecord(40, IsNinja: true, gemLevel, 13));
        _shop.EarnSnowGemAsync(Tom.Id, Arg.Any<CancellationToken>()).ThrowsAsync(new TimeoutException());
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");

        var screen = await hub.SitAtSnow(0, "fire");
        await hub.LookAtSnow();

        Assert.Multiple(() =>
        {
            Assert.That(screen.HasSnowGem, Is.False);
            Assert.That(screen.Notice, Does.Contain("snow gem"));
        });
        await _shop.Received(2).EarnSnowGemAsync(Tom.Id, CancellationToken.None);
    }

    [Test]
    public async Task ASnowScreen_BelowTheGemsLevel_SetsNoGem_AndNamesTheNextReward()
    {
        TomIsANinja();
        var table = SnowGrain();
        table.Sit(Tom.Id, "Tom", "fire").Returns(Snow());
        _players.SnowRecordAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(new SnowRecord(1, IsNinja: true, 700, 1));
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");

        var screen = await hub.SitAtSnow(0, "fire");

        Assert.Multiple(() =>
        {
            Assert.That((screen.Track?.Level, screen.Track?.Percent, screen.Track?.NextRewardName, screen.Track?.NextRewardLevel), Is.EqualTo((1, 16, "Snow sandals", 2)));
            Assert.That(screen.HasSnowGem, Is.False);
        });
        await _shop.DidNotReceiveWithAnyArgs().EarnSnowGemAsync(default, default);
    }

    [Test]
    public async Task AGameThatPaysNothing_UnderAMinute_PaysNobody()
    {
        TomIsANinja();
        var table = SnowGrain();
        table.Sit(Tom.Id, "Tom", "fire").Returns(SnowPaid(0, [], []));
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");

        await hub.SitAtSnow(0, "fire");

        await _players.DidNotReceiveWithAnyArgs().PlaySnowAsync(default, default, default, default);
        await _players.DidNotReceiveWithAnyArgs().EarnCoinsAsync(default, default, default);
    }

    [Test]
    public async Task TheSnowScreen_CarriesThePlayersCoins_SoTheCounterCatchesUpWithAPayout()
    {
        TomIsANinja();
        var table = SnowGrain();
        table.Sit(Tom.Id, "Tom", "fire").Returns(SnowPaid(3, [Tom.Id], Tom.Id));
        _players.SnowRecordAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(new SnowRecord(3, IsNinja: true, 1800, 2, Coins: 345));
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");

        var screen = await hub.SitAtSnow(0, "fire");

        Assert.That(screen.Coins, Is.EqualTo(345));
    }

    private static FixedRoomLibrary TwoSnowTablesInTheSquare()
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        var square = layouts["town-square"];
        layouts["town-square"] = square with
        {
            Props = [.. square.Props.SkipLast(2), square.Props[^2] with { Kind = PropKinds.SummitTable }, square.Props[^1] with { Kind = PropKinds.SummitTable }],
        };
        return new FixedRoomLibrary(RoomBook.Create(layouts, []));
    }

    [Test]
    public async Task ACatSeatedAtOneTableOfSummitSiege_IsRefusedASeatAtTheOther_ButMayWatchIt()
    {
        TomIsANinja();
        var first = SnowGrain();
        var second = Substitute.For<ISummitSiegeGrain>();
        _grains.GetGrain<ISummitSiegeGrain>("tabby/town-square#snow1", null).Returns(second);
        var seated = Snow() with
        {
            View = Snow().View with
            {
                State = "playing", YourRole = "fire",
                Ninjas = [new SnowNinjaView(Tom.Id, "Tom", "fire", 0, 0, 30, 30, 0, 0, true, false, false, false, false, false)],
            },
        };
        first.Look(Tom.Id).Returns(seated);
        second.Sit(Tom.Id, "Tom", "").Returns(Snow());
        var hub = Hub(TwoSnowTablesInTheSquare());
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.SitAtSnow(1, "water"));
        var watching = await hub.SitAtSnow(1, "");

        Assert.Multiple(() =>
        {
            Assert.That(refused!.Message, Does.Contain("other table"));
            Assert.That(watching.View.YourRole, Is.Empty);
        });
        await second.DidNotReceive().Sit(Tom.Id, "Tom", "water");
    }

    [Test]
    public async Task ATabReplacedByAnother_GetsUpFromItsTableOfSummitSiege_WhenItLooksAgain()
    {
        TomIsANinja();
        var table = SnowGrain();
        table.Sit(Tom.Id, "Tom", "fire").Returns(Snow());
        table.Leave(Tom.Id).Returns(Snow());
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtSnow(0, "fire");
        _session.IsCurrent(Connection).Returns(false);

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.LookAtSnow());

        Assert.That(refused!.Message, Is.EqualTo(GameHub.ReplacedMessage));
        await table.Received(1).Leave(Tom.Id);
        await table.DidNotReceive().Look(Tom.Id);
    }

    [Test]
    public async Task LookingAtSummitSiege_WithoutSittingAtATable_IsRefused()
    {
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.LookAtSnow());

        Assert.That(refused!.Message, Does.Contain("Summit Siege"));
    }

    [Test]
    public async Task ATabThatCloses_GetsUpFromItsTableOfSummitSiege()
    {
        TomIsANinja();
        var table = SnowGrain();
        table.Sit(Tom.Id, "Tom", "water").Returns(Snow());
        table.Leave(Tom.Id).Returns(Snow());
        var hub = Hub(SnowInTheSquare());
        await hub.EnterWorld("tabby");
        await hub.SitAtSnow(0, "water");

        await hub.OnDisconnectedAsync(null);

        await table.Received(1).Leave(Tom.Id);
    }

    [Test]
    public async Task GoThroughASealedDoor_AsACatThatIsNoNinja_IsRefusedWhereItStands()
    {
        var hub = Hub(SealedCafe());
        await hub.EnterWorld("tabby");
        _room.LeaveThrough(Tom.Id, Connection, "cafe").Returns(new DoorTarget("cafe", "town-square"));
        RenewalsFindEveryCat();

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.GoThroughDoor("cafe"));

        Assert.That(refused!.Message, Is.EqualTo(DoorGates.SealedMessage));
        // Never let out: the cat stays on the door, in the square and its group.
        await _room.DidNotReceiveWithAnyArgs().LeaveThrough(default, default!, default!);
        await _cafe.DidNotReceiveWithAnyArgs().Join(default!, default!, default);
        await hub.Groups.DidNotReceive().RemoveFromGroupAsync(Connection, "tabby/town-square");
        await _heartbeat.RenewAsync();
        await _room.ReceivedWithAnyArgs(1).Renew(default!);
    }

    [Test]
    public async Task GoThroughASealedDoor_AsANinja_GoesIn()
    {
        TomIsANinja();
        var hub = Hub(SealedCafe());
        await hub.EnterWorld("tabby");
        _room.LeaveThrough(Tom.Id, Connection, "cafe").Returns(new DoorTarget("cafe", "town-square"));

        var snapshot = await hub.GoThroughDoor("cafe");

        Assert.That(snapshot.RoomId, Is.EqualTo("cafe"));
        await _cafe.Received(1).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, "town-square");
    }

    [Test]
    public async Task AnOpenDoor_AsksNothing_OfACatThatIsNoNinja()
    {
        var hub = Hub(SealedCafe());
        await hub.EnterWorld("tabby");
        _room.LeaveThrough(Tom.Id, Connection, "shop").Returns(new DoorTarget("shop", "town-square"));

        var snapshot = await hub.GoThroughDoor("shop");

        Assert.That(snapshot.RoomId, Is.EqualTo("shop"));
    }

    /// <summary>The map's places, a stale page and a reconnect all go by GoToRoom: the room behind a sealed door asks the same there.</summary>
    [Test]
    public async Task GoToTheRoomBehindASealedDoor_AsACatThatIsNoNinja_IsRefused_AndItStaysWhereItWas()
    {
        var hub = Hub(SealedCafe());
        await hub.EnterWorld("tabby");
        RenewalsFindEveryCat();

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.GoToRoom("cafe"));

        Assert.That(refused!.Message, Is.EqualTo(DoorGates.SealedMessage));
        await _cafe.DidNotReceiveWithAnyArgs().Join(default!, default!, default);
        Assert.That(_heartbeat.PlaceOf(Connection), Is.EqualTo(new ConnectionPlace(Tom.Id, "tabby", "tabby/town-square")));
        // Never taken out of the square and put back at its spawn: the room saw no leaving and no second arrival.
        await _room.DidNotReceiveWithAnyArgs().Leave(default, default!);
        await _room.ReceivedWithAnyArgs(1).Join(default!, default!, default);
        await hub.Groups.DidNotReceive().RemoveFromGroupAsync(Connection, "tabby/town-square");
    }

    /// <summary>The starting rooms with Town Square in the open world (on the world map) and its door into the café sealed: an open-world door only ninjas pass, as the Dojo Courtyard's footbridge.</summary>
    private FixedRoomLibrary SealedCafeOffTheOpenWorld()
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        var square = layouts["town-square"];
        layouts["town-square"] = square with
        {
            Place = new WorldPlace(0, 0),
            Doors = [.. square.Doors.Select(door => door.Id == "cafe" ? door with { Requires = DoorRequirement.Ninja } : door)],
        };
        _grains.GetGrain<IRoomGrain>(RoomKey.ForOverworld("tabby"), null).Returns(_room);
        return new FixedRoomLibrary(RoomBook.Create(layouts, []));
    }

    [Test]
    public async Task GoThroughASealedDoorOfTheOpenWorld_AsACatThatIsNoNinja_IsRefusedWhereItStands()
    {
        var hub = Hub(SealedCafeOffTheOpenWorld());
        await hub.EnterWorld("tabby");
        RenewalsFindEveryCat();

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.GoThroughDoor("cafe"));

        Assert.That(refused!.Message, Is.EqualTo(DoorGates.SealedMessage));
        await _room.DidNotReceiveWithAnyArgs().LeaveThrough(default, default!, default!);
        await _room.DidNotReceiveWithAnyArgs().Leave(default, default!);
        await _cafe.DidNotReceiveWithAnyArgs().Join(default!, default!, default);
        Assert.That(_heartbeat.PlaceOf(Connection), Is.EqualTo(new ConnectionPlace(Tom.Id, "tabby", RoomKey.ForOverworld("tabby"))));
    }

    [Test]
    public async Task GoThroughASealedDoorOfTheOpenWorld_AsANinja_GoesIn()
    {
        TomIsANinja();
        var hub = Hub(SealedCafeOffTheOpenWorld());
        await hub.EnterWorld("tabby");
        _room.LeaveThrough(Tom.Id, Connection, "cafe").Returns(new DoorTarget("cafe", "town-square"));

        var snapshot = await hub.GoThroughDoor("cafe");

        Assert.That(snapshot.RoomId, Is.EqualTo("cafe"));
        await _cafe.Received(1).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, "town-square");
    }

    [Test]
    public async Task GoToTheRoomBehindASealedDoor_AsANinja_GoesIn()
    {
        TomIsANinja();
        var hub = Hub(SealedCafe());
        await hub.EnterWorld("tabby");

        var snapshot = await hub.GoToRoom("cafe");

        Assert.That(snapshot.RoomId, Is.EqualTo("cafe"));
    }

    [Test]
    public async Task GoToAFriendBehindASealedDoor_AsACatThatIsNoNinja_IsRefused()
    {
        _friends.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.Friends));
        Session(Felix).Locate().Returns(new PlayerPlace("tabby", "cafe"));
        var hub = Hub(SealedCafe());
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.GoToFriend(Felix));

        Assert.That(refused!.Message, Is.EqualTo(DoorGates.SealedMessage));
        await _cafe.DidNotReceiveWithAnyArgs().Join(default!, default!, default);
        await _room.DidNotReceiveWithAnyArgs().Leave(default, default!);
        Assert.That(_heartbeat.PlaceOf(Connection), Is.EqualTo(new ConnectionPlace(Tom.Id, "tabby", "tabby/town-square")));
    }

    /// <summary>The starting rooms with the café standing in for Tusk's cave: its door asks for the snow gem.</summary>
    private static FixedRoomLibrary CafeAskingTheSnowGem()
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        var square = layouts["town-square"];
        layouts["town-square"] = square with
        {
            Doors = [.. square.Doors.Select(door => door.Id == "cafe" ? door with { Requires = DoorRequirement.SnowGem } : door)],
        };
        return new FixedRoomLibrary(RoomBook.Create(layouts, []));
    }

    private void FelixIsInTheCafe()
    {
        _friends.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.Friends));
        Session(Felix).Locate().Returns(new PlayerPlace("tabby", "cafe"));
    }

    [Test]
    public async Task TheWayIntoTusksCave_RefusesANinjaWithoutTheSnowGem_ByItsDoor_TheMap_OrAFriend()
    {
        TomIsANinja();
        FelixIsInTheCafe();
        var hub = Hub(CafeAskingTheSnowGem());
        await hub.EnterWorld("tabby");
        _room.LeaveThrough(Tom.Id, Connection, "cafe").Returns(new DoorTarget("cafe", "town-square"));
        RenewalsFindEveryCat();

        var door = await Assert.ThrowsAsync<HubException>(() => hub.GoThroughDoor("cafe"));
        var map = await Assert.ThrowsAsync<HubException>(() => hub.GoToRoom("cafe"));
        var friend = await Assert.ThrowsAsync<HubException>(() => hub.GoToFriend(Felix));

        Assert.That(new[] { door, map, friend }.Select(e => e!.Message), Has.All.EqualTo(DoorGates.SnowGemSealedMessage));
        await _cafe.DidNotReceiveWithAnyArgs().Join(default!, default!, default);
        Assert.That(_heartbeat.PlaceOf(Connection), Is.EqualTo(new ConnectionPlace(Tom.Id, "tabby", "tabby/town-square")));
    }

    [Test]
    public async Task TheWayIntoTusksCave_LetsACatHoldingTheSnowGemThrough_ItsDoor()
    {
        TomHoldsTheSnowGem();
        var hub = Hub(CafeAskingTheSnowGem());
        await hub.EnterWorld("tabby");
        _room.LeaveThrough(Tom.Id, Connection, "cafe").Returns(new DoorTarget("cafe", "town-square"));

        var snapshot = await hub.GoThroughDoor("cafe");

        Assert.That(snapshot.RoomId, Is.EqualTo("cafe"));
        await _cafe.Received(1).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, "town-square");
    }

    [Test]
    public async Task TheWayIntoTusksCave_LetsACatHoldingTheSnowGemIn_ByTheMap()
    {
        TomHoldsTheSnowGem();
        var hub = Hub(CafeAskingTheSnowGem());
        await hub.EnterWorld("tabby");

        var snapshot = await hub.GoToRoom("cafe");

        Assert.That(snapshot.RoomId, Is.EqualTo("cafe"));
    }

    [Test]
    public async Task TheWayIntoTusksCave_LetsACatHoldingTheSnowGemIn_ToAFriend()
    {
        TomHoldsTheSnowGem();
        FelixIsInTheCafe();
        var hub = Hub(CafeAskingTheSnowGem());
        await hub.EnterWorld("tabby");

        var snapshot = await hub.GoToFriend(Felix);

        Assert.That(snapshot.RoomId, Is.EqualTo("cafe"));
    }

    [Test]
    public async Task GoToAFriendBehindASealedDoorInAnotherWorld_AsACatThatIsNoNinja_IsRefused_AndGivesBackItsPlaceThere()
    {
        var (calico, calicoCafe) = FriendInCalicoCafe();
        var hub = Hub(SealedCafe());
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.GoToFriend(Felix));

        Assert.That(refused!.Message, Is.EqualTo(DoorGates.SealedMessage));
        await calicoCafe.DidNotReceiveWithAnyArgs().Join(default!, default!, default);
        await calico.Received(1).Leave(Tom.Id, Connection);
        Assert.That(_heartbeat.PlaceOf(Connection), Is.EqualTo(new ConnectionPlace(Tom.Id, "tabby", "tabby/town-square")));
    }

    // Felix is Tom's friend, in Calico's café; returns Calico's world and café grains.
    private (IWorldGrain World, IRoomGrain Cafe) FriendInCalicoCafe()
    {
        _friends.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.Friends));
        Session(Felix).Locate().Returns(new PlayerPlace("calico", "cafe"));
        var calico = Substitute.For<IWorldGrain>();
        var calicoCafe = Substitute.For<IRoomGrain>();
        _grains.GetGrain<IWorldGrain>("calico", null).Returns(calico);
        _grains.GetGrain<IRoomGrain>("calico/cafe", null).Returns(calicoCafe);
        calico.TryEnter(Tom.Id, Connection).Returns(true);
        calicoCafe.Join(Arg.Any<PlayerCard>(), Connection, Arg.Any<string?>()).Returns(SnapshotOf("cafe", "Cat Café"));
        return (calico, calicoCafe);
    }

    private IPlayerSessionGrain Session(Guid playerId)
    {
        var session = Substitute.For<IPlayerSessionGrain>();
        _grains.GetGrain<IPlayerSessionGrain>(playerId, null).Returns(session);
        return session;
    }

    // The world and rooms answer every renewal with nobody lost.
    private void RenewalsFindEveryCat()
    {
        _world.Renew(default!).ReturnsForAnyArgs(Task.FromResult<IReadOnlyList<string>>([]));
        _room.Renew(default!).ReturnsForAnyArgs(Task.FromResult<IReadOnlyList<string>>([]));
        _cafe.Renew(default!).ReturnsForAnyArgs(Task.FromResult<IReadOnlyList<string>>([]));
        _shopRoom.Renew(default!).ReturnsForAnyArgs(Task.FromResult<IReadOnlyList<string>>([]));
    }

    [Test]
    public async Task EnterWorld_TheRoomIsToldWhatTheCatWears()
    {
        _players.FindAsync(Tom.Id, Arg.Any<CancellationToken>())
            .Returns(Tom with { FurColor = FurColor.Tuxedo, Hat = "crown", Collar = "bell-collar" });
        var hub = Hub();

        await hub.EnterWorld("tabby");

        await _room.Received(1).Join(
            new PlayerCard(Tom.Id, "Tom", "Tuxedo", "crown", "bell-collar"), Connection, null);
    }

    [Test]
    public async Task EnterWorld_TheRoomIsToldWhatTheCatWearsOnItsFeetBodyAndFace()
    {
        _players.FindAsync(Tom.Id, Arg.Any<CancellationToken>())
            .Returns(Tom with { Hat = "fire-helmet", Feet = "fire-sandals", Body = "fire-robe", Face = "fire-mask" });
        var hub = Hub();

        await hub.EnterWorld("tabby");

        await _room.Received(1).Join(
            new PlayerCard(Tom.Id, "Tom", "Grey", "fire-helmet", null, 0, "fire-sandals", "fire-robe", "fire-mask"), Connection, null);
    }

    [Test]
    public async Task Wear_ARobe_ShowsTheRoomTheCatInIt()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _shop.WearAsync(Tom.Id, "fire-robe", Arg.Any<CancellationToken>())
            .Returns(Dressed(null, null) with { Body = "fire-robe", OutfitVersion = 3 });

        var shop = await hub.Wear("fire-robe");

        await _room.Received(1).Dress(new OutfitView(Tom.Id, "Grey", null, null, 3, Body: "fire-robe"));
        Assert.That((shop.Feet, shop.Body, shop.Face), Is.EqualTo(((string?)null, "fire-robe", (string?)null)));
    }

    [Test]
    public async Task Wear_SavesIt_ThenShowsTheRoomTheCatIsIn()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _shop.WearAsync(Tom.Id, "bow", Arg.Any<CancellationToken>()).Returns(Dressed("bow", null));

        var shop = await hub.Wear("bow");

        await _room.Received(1).Dress(new OutfitView(Tom.Id, "Grey", "bow", null));
        Assert.Multiple(() =>
        {
            Assert.That(shop.Hat, Is.EqualTo("bow"));
            Assert.That(shop.Coins, Is.EqualTo(15));
            Assert.That(shop.Owned, Is.EqualTo(new[] { "fur-grey", "bow" }));
            Assert.That(shop.MaxOfEachFurniture, Is.EqualTo(ShopCatalog.MaxOfEachFurniture), "the client keeps the server's limit");
            Assert.That(shop.Items.Select(i => i.Id), Is.EqualTo(ShopCatalog.Everything.Select(i => i.Id)), "the whole catalogue, in order, then what is earned");
            Assert.That(shop.Items.Where(i => i.Earned).Select(i => i.Id), Is.EqualTo(ShopCatalog.Earned.Select(i => i.Id)));
            Assert.That(shop.Items.Where(i => i.Earned), Has.None.Property(nameof(ShopItemView.SoldHere)).True, "never sold anywhere");
            Assert.That(shop.Items.Single(i => i.Id == "fur-calico"), Is.EqualTo(
                new ShopItemView("fur-calico", "Calico fur", "Fur", ShopCatalog.PatternedFurPrice, "Calico")));
        });
    }

    [Test]
    public async Task TakeOff_ShowsTheRoomWhereThePlayersCurrentTabHasTheCat()
    {
        // This tab is in no room (the world list, say); the player's cat is in the café, played from another tab.
        _session.Locate().Returns(new PlayerPlace("tabby", "cafe"));
        _shop.TakeOffAsync(Tom.Id, "bow", Arg.Any<CancellationToken>()).Returns(Dressed(null, "red-collar"));
        var hub = Hub();

        await hub.TakeOff("bow");

        await _cafe.Received(1).Dress(new OutfitView(Tom.Id, "Grey", null, "red-collar"));
        await _room.DidNotReceiveWithAnyArgs().Dress(default!);
    }

    [Test]
    public async Task Wear_ARuleBroken_IsThePlayersMessage_AndTheRoomIsntTold()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _shop.WearAsync(Tom.Id, "crown", Arg.Any<CancellationToken>())
            .ThrowsAsync(new DomainException("Buy the Crown first."));

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.Wear("crown"));

        Assert.That(refused!.Message, Is.EqualTo("Buy the Crown first."));
        await _room.DidNotReceiveWithAnyArgs().Dress(default!);
    }

    [Test]
    public async Task Wear_WhenTheRoomCantBeTold_StillSucceeds()
    {
        // Saved by then: the room shows it to whoever arrives next, and the player's next arrival.
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _shop.WearAsync(Tom.Id, "bow", Arg.Any<CancellationToken>()).Returns(Dressed("bow", null));
        _room.Dress(Arg.Any<OutfitView>()).ThrowsAsync(new TimeoutException());

        var shop = await hub.Wear("bow");

        Assert.That(shop.Hat, Is.EqualTo("bow"));
    }

    [Test]
    public async Task Rename_ShowsItAtOnce_TheRoomTheHomeAndTheOtherTabsAndFriends()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        var home = HomeOf(Tom.Id);
        _players.RenameAsync(Tom.Id, "  Sir   Fluff  ", Arg.Any<CancellationToken>()).Returns(Tom with { DisplayName = "Sir Fluff" });
        _friends.ListAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(
            [new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.Friends)]);
        var tomsTabs = Substitute.For<IGameClient>();
        _clients.User(Tom.Id.ToString()).Returns(tomsTabs);
        var felixTabs = Substitute.For<IGameClient>();
        _clients.User(Felix.ToString()).Returns(felixTabs);

        var name = await hub.Rename("  Sir   Fluff  ");

        Assert.That(name, Is.EqualTo("Sir Fluff"));
        // The current room (town-square: the cat's label) and the player's own home (a friend visiting it would see the
        // new name too), whether or not the cat is in either.
        await _room.Received(1).Rename(Tom.Id, "Sir Fluff");
        await home.Received(1).Rename(Tom.Id, "Sir Fluff");
        await tomsTabs.Received(1).Renamed("Sir Fluff");
        await felixTabs.Received(1).FriendsChanged(Tom.Id);
    }

    [Test]
    public async Task Rename_ARuleBroken_IsThePlayersMessage_AndNobodyIsTold()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _players.RenameAsync(Tom.Id, "Admin Tom", Arg.Any<CancellationToken>())
            .ThrowsAsync(new DomainException("Pick another name: that one sounds like an admin or moderator."));
        var tomsTabs = Substitute.For<IGameClient>();
        _clients.User(Tom.Id.ToString()).Returns(tomsTabs);

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.Rename("Admin Tom"));

        Assert.That(refused!.Message, Is.EqualTo("Pick another name: that one sounds like an admin or moderator."));
        await _room.DidNotReceiveWithAnyArgs().Rename(default, default!);
        await tomsTabs.DidNotReceiveWithAnyArgs().Renamed(default!);
    }

    [Test]
    public async Task Rename_WhenTellingTheRoomFails_StillSucceeds()
    {
        // Saved by then: the room shows it to whoever arrives next, and the player's next arrival.
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _players.RenameAsync(Tom.Id, "Sir Fluff", Arg.Any<CancellationToken>()).Returns(Tom with { DisplayName = "Sir Fluff" });
        _room.Rename(Arg.Any<Guid>(), Arg.Any<string>()).ThrowsAsync(new TimeoutException());

        var name = await hub.Rename("Sir Fluff");

        Assert.That(name, Is.EqualTo("Sir Fluff"));
    }

    [Test]
    public async Task Buy_PutsNothingOn_SoTheRoomIsntTold()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _shop.BuyAsync(Tom.Id, Arg.Any<string?>(), "bow", Arg.Any<CancellationToken>()).Returns(Dressed(null, null));

        var shop = await hub.Buy("bow");

        Assert.That(shop.Owned, Does.Contain("bow"));
        // From the catalogue of the room the tab's cat is in, which the shop's rule (the Domain's) decides on.
        await _shop.Received().BuyAsync(Tom.Id, "town-square", "bow", Arg.Any<CancellationToken>());
        await _room.DidNotReceiveWithAnyArgs().Dress(default!);
    }

    [Test]
    public async Task Buy_FromATabThatWasReplaced_IsRefused_AndNothingIsBought()
    {
        // This tab was in the shop; another tab took the cat over (and may have walked it anywhere): this one buys nothing.
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _session.IsCurrent(Connection).Returns(false);

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.Buy("bow"));

        Assert.That(refused!.Message, Is.EqualTo(GameHub.ReplacedMessage));
        await _shop.DidNotReceiveWithAnyArgs().BuyAsync(default, default, default!, default);
    }

    [Test]
    public async Task Buy_WithoutTheCoins_IsThePlayersMessage()
    {
        _shop.BuyAsync(Tom.Id, null, "crown", Arg.Any<CancellationToken>())
            .ThrowsAsync(new DomainException("The Crown costs 1000 coins. You have 15."));
        var hub = Hub();

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.Buy("crown"));

        Assert.That(refused!.Message, Is.EqualTo("The Crown costs 1000 coins. You have 15."));
    }

    [Test]
    public async Task GetPlayerCard_SaysWhatTheCatWears_ByName()
    {
        _friends.GetAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.None, "top-hat", "bell-collar"));
        var hub = Hub();

        var card = await hub.GetPlayerCard(Felix);

        Assert.That(card, Is.EqualTo(new PlayerCardView(Felix, "Felix", "Black", "None", "Top hat", "Bell collar", Hat: "top-hat", Collar: "bell-collar")));
    }

    [Test]
    public async Task GetPlayerCard_SaysWhatTheCatWearsOnItsFeetBodyAndFace_ByName()
    {
        _friends.GetAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.None, "fire-helmet", Feet: "fire-sandals", Face: "fire-mask"));
        var hub = Hub();

        var card = await hub.GetPlayerCard(Felix);

        Assert.Multiple(() =>
        {
            Assert.That((card.HatName, card.Feet, card.Body, card.Face), Is.EqualTo(("Fire helmet", "fire-sandals", (string?)null, "fire-mask")));
            Assert.That(card.ClothesNames, Is.EqualTo(new[] { "Fire sandals", "Fire mask" }));
        });
    }

    [Test]
    public async Task VisitHome_JoinsTheHome_StayingInItsWorld_AndRenewsBoth()
    {
        var felixHome = HomeOf(Felix);
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns("Felix");
        felixHome.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(Felix));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        RenewalsFindEveryCat();
        felixHome.Renew(default!).ReturnsForAnyArgs(Task.FromResult<IReadOnlyList<string>>([]));

        var there = await hub.VisitHome(Felix);

        Assert.That(there.WorldId, Is.EqualTo("tabby"), "a home is in no world: the cat is still in the one it came from");
        await _room.Received(1).Leave(Tom.Id, Connection);
        await felixHome.Received(1).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, null);
        await hub.Groups.Received(1).AddToGroupAsync(Connection, RoomKey.ForHome(Felix));
        await _session.Received(1).Arrived(Connection, RoomKey.ForHome(Felix));
        await _heartbeat.RenewAsync();
        await _world.ReceivedWithAnyArgs(1).Renew(default!);
        await felixHome.ReceivedWithAnyArgs(1).Renew(default!);
        await _room.DidNotReceiveWithAnyArgs().Renew(default!);
    }

    [Test]
    public async Task VisitHome_AfterTheHomeToldThisTabRoomLostItself_WalksBackIn_InsteadOfRefusingHomeAlready()
    {
        // The home's grain deactivating with cats still in it tells each tab RoomLost itself (RoomGrain.TellLost),
        // which doesn't go through SessionHeartbeat.LeaveLostRoom: the hub's place for this tab still names that same,
        // now-lost home. The client answers RoomLost by calling VisitHome again, which used to be refused as "You're
        // home already" since place.RoomKey already equalled the home's key.
        var felixHome = HomeOf(Felix);
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns("Felix");
        felixHome.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(Felix));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        await hub.VisitHome(Felix);

        var there = await hub.VisitHome(Felix);

        Assert.That(there.WorldId, Is.EqualTo("tabby"));
        await felixHome.DidNotReceive().Leave(Tom.Id, Connection);
        await felixHome.Received(2).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, null);
    }

    [Test]
    public async Task VisitHome_ThatTheHomeRefuses_LeavesTheCatWhereItIs()
    {
        var felixHome = HomeOf(Felix);
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .ThrowsAsync(new DomainException("Only friends can visit that home."));
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.VisitHome(Felix));

        Assert.That(refused!.Message, Is.EqualTo("Only friends can visit that home."));
        await _room.DidNotReceiveWithAnyArgs().Leave(default, default!);
        await felixHome.DidNotReceiveWithAnyArgs().Join(default!, default!, default);
    }

    [Test]
    public async Task VisitHome_BeforePickingAWorld_IsRefused()
    {
        var refused = await Assert.ThrowsAsync<HubException>(() => Hub().GoHome());

        Assert.That(refused!.Message, Is.EqualTo("Pick a world first."));
    }

    [Test]
    public async Task GoThroughDoor_OutOfAHome_GoesToTheTownSquareOfItsWorld_AtTheSpawnPoint()
    {
        var home = HomeOf(Tom.Id);
        _homes.VisitAsync(Tom.Id, Tom.Id, Arg.Any<CancellationToken>()).Returns("Tom");
        home.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(Tom.Id));
        home.LeaveThrough(Tom.Id, Connection, "out").Returns(new DoorTarget("town-square", null));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        await hub.GoHome();
        _room.ClearReceivedCalls();

        await hub.GoThroughDoor("out");

        await _room.Received(1).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, null);
        await hub.Groups.Received(1).RemoveFromGroupAsync(Connection, RoomKey.ForHome(Tom.Id));
    }

    [Test]
    public async Task LetIntoHome_SendsOutWhoTheHomeSaysMustGo_AndShowsTheChange()
    {
        var home = HomeOf(Tom.Id);
        _homes.LetInAsync(Tom.Id, HomeVisitors.Friends, Arg.Any<CancellationToken>()).Returns(Plan(Tom.Id, "Tom", HomeVisitors.Friends));
        home.CatsHere().Returns([Tom.Id, Felix]);
        _homes.MustLeaveAsync(Tom.Id, Arg.Is<IReadOnlyCollection<Guid>>(c => c.Count == 2), Arg.Any<CancellationToken>())
            .Returns([Felix]);
        var hub = Hub();

        var view = await hub.LetIntoHome("Friends");

        Assert.That(view.Visitors, Is.EqualTo("Friends"));
        await home.Received(1).Furnish(Arg.Is<HomeView>(h => h.OwnerId == Tom.Id && h.Visitors == "Friends"));
        await home.Received(1).SendOut(
            Arg.Is<IReadOnlyList<Guid>>(ids => ids.SequenceEqual(new[] { Felix })),
            "Tom changed who can visit their home, so you had to leave.");
    }

    [Test]
    public async Task LetIntoHome_WithNobodyToSendOut_SendsNoOneOut()
    {
        var home = HomeOf(Tom.Id);
        _homes.LetInAsync(Tom.Id, HomeVisitors.Anyone, Arg.Any<CancellationToken>()).Returns(Plan(Tom.Id, "Tom", HomeVisitors.Anyone));
        home.CatsHere().Returns([Felix]);
        _homes.MustLeaveAsync(Tom.Id, Arg.Any<IReadOnlyCollection<Guid>>(), Arg.Any<CancellationToken>()).Returns([]);

        await Hub().LetIntoHome("Anyone");

        await home.DidNotReceiveWithAnyArgs().SendOut(default!, default!);
    }

    [TestCase("Sometimes")]
    [TestCase("7")]
    [TestCase("")]
    public async Task LetIntoHome_SomethingThatIsntAChoice_IsRefused(string visitors)
    {
        var refused = await Assert.ThrowsAsync<HubException>(() => Hub().LetIntoHome(visitors));

        Assert.That(refused!.Message, Is.EqualTo("That isn't a choice."));
        await _homes.DidNotReceiveWithAnyArgs().LetInAsync(default, default, default);
    }

    [Test]
    public async Task PlaceFurniture_ThatCantBeShown_IsStillSaved()
    {
        var home = HomeOf(Tom.Id);
        _homes.PlaceAsync(Tom.Id, "sofa", 1, 2, 3, Arg.Any<CancellationToken>()).Returns(Plan(Tom.Id, "Tom"));
        home.Furnish(Arg.Any<HomeView>()).ThrowsAsync(new TimeoutException());

        var view = await Hub().PlaceFurniture("sofa", 1, 2, 3);

        Assert.That(view.OwnerId, Is.EqualTo(Tom.Id));
        await _homes.Received(1).PlaceAsync(Tom.Id, "sofa", 1, 2, 3, Arg.Any<CancellationToken>());
    }

    [Test]
    public async Task PlaceFurniture_ThatTheHomeRefuses_IsThePlayersMessage()
    {
        _homes.PlaceAsync(Tom.Id, "sofa", null, null, 0, Arg.Any<CancellationToken>())
            .ThrowsAsync(new DomainException("Buy the Sofa first."));

        var refused = await Assert.ThrowsAsync<HubException>(() => Hub().PlaceFurniture("sofa", null, null, 0));

        Assert.That(refused!.Message, Is.EqualTo("Buy the Sofa first."));
    }

    [Test]
    public async Task GetFriends_AFriendAtHome_IsInTheirHome_WhichIsInNoWorld()
    {
        _friends.ListAsync(Tom.Id, Arg.Any<CancellationToken>())
            .Returns([new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.Friends)]);
        _homes.OpenToAsync(Tom.Id, Arg.Any<IReadOnlyCollection<Guid>>(), Arg.Any<CancellationToken>())
            .Returns(new HashSet<Guid> { Felix });
        Session(Felix).Locate().Returns(new PlayerPlace(RoomKey.Homes, Felix.ToString()));

        var friend = (await Hub().GetFriends()).Single();

        Assert.That(friend.Place, Is.EqualTo(new FriendPlaceView("", "", "home", "Felix's home", Felix)));
        Assert.That(friend.CanVisitHome, Is.True);
    }

    [Test]
    public async Task RemoveFriend_SendsEachOutOfTheOthersHome_WhenItsHomeNoLongerLetsThemStay()
    {
        var tomsHome = HomeOf(Tom.Id);
        var felixsHome = HomeOf(Felix);
        _friends.UnfriendAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.None));
        tomsHome.CatsHere().Returns([Felix]);
        // Each, as far as their sessions say, in the other's home (the room has the last word).
        Session(Felix).Locate().Returns(new PlayerPlace(RoomKey.Homes, Tom.Id.ToString()));
        _session.Locate().Returns(new PlayerPlace(RoomKey.Homes, Felix.ToString()));
        felixsHome.CatsHere().Returns([Tom.Id, Felix]);
        _homes.MustLeaveAsync(Tom.Id, Arg.Any<IReadOnlyCollection<Guid>>(), Arg.Any<CancellationToken>()).Returns([Felix]);
        _homes.MustLeaveAsync(Felix, Arg.Any<IReadOnlyCollection<Guid>>(), Arg.Any<CancellationToken>()).Returns([Tom.Id]);
        _players.FindAsync(Felix, Arg.Any<CancellationToken>()).Returns(new PlayerProfile(Felix, "Felix", FurColor.Black, 0, IsGuest: true));

        await Hub().RemoveFriend(Felix);

        await tomsHome.Received(1).SendOut(Arg.Is<IReadOnlyList<Guid>>(ids => ids.SequenceEqual(new[] { Felix })), Arg.Any<string>());
        await felixsHome.Received(1).SendOut(Arg.Is<IReadOnlyList<Guid>>(ids => ids.SequenceEqual(new[] { Tom.Id })), Arg.Any<string>());
    }

    [Test]
    public async Task RemoveFriend_AsksTheHome_WhenTheSessionDoesntSayWhereTheCatIs()
    {
        // Felix's session doesn't know where he is (its Arrived failed, say), but Tom's home has his cat: the home is asked.
        var tomsHome = HomeOf(Tom.Id);
        HomeOf(Felix);
        _friends.UnfriendAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.None));
        Session(Felix).Locate().Returns((PlayerPlace?)null);
        tomsHome.CatsHere().Returns([Felix]);
        _homes.MustLeaveAsync(Tom.Id, Arg.Any<IReadOnlyCollection<Guid>>(), Arg.Any<CancellationToken>()).Returns([Felix]);

        await Hub().RemoveFriend(Felix);

        await tomsHome.Received(1).SendOut(Arg.Is<IReadOnlyList<Guid>>(ids => ids.SequenceEqual(new[] { Felix })), Arg.Any<string>());
    }

    [Test]
    public async Task RemoveFriend_WithTheOtherSomewhereElse_DoesntOpenTheirHome()
    {
        // Felix is in the café, as his session says: Tom's home isn't asked (nor opened, if nobody is in it).
        var tomsHome = HomeOf(Tom.Id);
        HomeOf(Felix);
        _friends.UnfriendAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.None));
        Session(Felix).Locate().Returns(new PlayerPlace("tabby", "cafe"));

        await Hub().RemoveFriend(Felix);

        await tomsHome.DidNotReceive().CatsHere();
    }

    [Test]
    public async Task DeclineOrCancel_ARequest_AsksNoHome()
    {
        // Only friends ending a friendship can lose a way in: answering a request changes no home.
        var tomsHome = HomeOf(Tom.Id);
        var felixsHome = HomeOf(Felix);
        var none = new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.None);
        _friends.DeclineAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns(none);
        _friends.CancelAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns(none);
        Session(Felix).Locate().Returns(new PlayerPlace(RoomKey.Homes, Tom.Id.ToString()));
        tomsHome.CatsHere().Returns([Felix]);
        felixsHome.CatsHere().Returns([Tom.Id]);

        var hub = Hub();
        await hub.DeclineFriend(Felix);
        await hub.CancelFriendRequest(Felix);

        await tomsHome.DidNotReceive().CatsHere();
        await felixsHome.DidNotReceive().CatsHere();
        await _homes.DidNotReceiveWithAnyArgs().MustLeaveAsync(default, default!, default);
    }

    [Test]
    public async Task LetIntoHome_WhenSendingOutFails_StillAnswersWithTheSavedSetting()
    {
        var home = HomeOf(Tom.Id);
        _homes.LetInAsync(Tom.Id, HomeVisitors.Nobody, Arg.Any<CancellationToken>()).Returns(Plan(Tom.Id, "Tom", HomeVisitors.Nobody));
        home.CatsHere().ThrowsAsync(new TimeoutException());

        var view = await Hub().LetIntoHome("Nobody");

        Assert.That(view.Visitors, Is.EqualTo("Nobody"));
    }

    [Test]
    public async Task VisitHome_ThatCantBeOpened_ComesBackIntoTheRoomItLeft()
    {
        // Not a rule broken: the home's grain couldn't read it (the database timed out).
        var felixHome = HomeOf(Felix);
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns("Felix");
        felixHome.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new TimeoutException());
        var hub = Hub();
        await hub.EnterWorld("tabby");
        RenewalsFindEveryCat();

        await Assert.ThrowsAsync<TimeoutException>(() => hub.VisitHome(Felix));

        await _room.Received(2).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, null);
        await _heartbeat.RenewAsync();
        await _room.ReceivedWithAnyArgs(1).Renew(default!);
    }

    [Test]
    public async Task GoThroughDoor_OutOfAnotherPlayersHome_IntoAFullTownSquare_LandsInTheNextRoomWithSpace()
    {
        // Not straight back into the home, which may no longer let the cat in: on along its way out, and told why.
        var felixHome = HomeOf(Felix);
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns("Felix");
        felixHome.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(Felix));
        felixHome.LeaveThrough(Tom.Id, Connection, "out").Returns(new DoorTarget("town-square", null));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        await hub.VisitHome(Felix);
        _room.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Town Square is full."));
        RenewalsFindEveryCat();

        var landed = await hub.GoThroughDoor("out");

        Assert.That(landed.RoomId, Is.EqualTo("cafe"));
        Assert.That(landed.Notice, Is.EqualTo("Town Square is full. You went to Cat Café instead."));
        await felixHome.Received(1).Join(Arg.Any<PlayerCard>(), Connection, Arg.Any<string?>());
        await _cafe.Received(1).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, null);
        await _heartbeat.RenewAsync();
        await _cafe.ReceivedWithAnyArgs(1).Renew(default!);
        await felixHome.DidNotReceiveWithAnyArgs().Renew(default!);
    }

    [Test]
    public async Task GoThroughDoor_WhenTheRoomPastItFails_ComesBackInByTheDoor()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _room.LeaveThrough(Tom.Id, Connection, "cafe").Returns(new DoorTarget("cafe", "town-square"));
        _cafe.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new TimeoutException());
        RenewalsFindEveryCat();

        await Assert.ThrowsAsync<TimeoutException>(() => hub.GoThroughDoor("cafe"));

        await _room.Received(1).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, "cafe");
        await _heartbeat.RenewAsync();
        await _room.ReceivedWithAnyArgs(1).Renew(default!);
    }

    [Test]
    public async Task GoToRoom_SentOutOfAHome_IntoAFullTownSquare_LandsInTheCafe_AndSaysWhy()
    {
        var felixHome = HomeOf(Felix);
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns("Felix");
        felixHome.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(Felix));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        await hub.VisitHome(Felix);
        // Felix closed his home and sent Tom out; Tom's tab goes to Town Square, which is full.
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .ThrowsAsync(new DomainException("That home isn't open to visitors right now."));
        _room.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Town Square is full."));
        RenewalsFindEveryCat();

        var landed = await hub.GoToRoom("town-square");

        Assert.That(landed.RoomId, Is.EqualTo("cafe"));
        Assert.That(landed.Notice, Is.EqualTo("Town Square is full. You went to Cat Café instead."));
        await felixHome.Received(1).Join(Arg.Any<PlayerCard>(), Connection, null);
        await _heartbeat.RenewAsync();
        await _cafe.ReceivedWithAnyArgs(1).Renew(default!);
    }

    [Test]
    public async Task GoToRoom_SentOutOfAHome_WithEveryRoomFull_GoesHome()
    {
        // Town Square full and the home that sent the cat out refusing it: never no room. Its own home always has room.
        var felixHome = HomeOf(Felix);
        var tomsHome = HomeOf(Tom.Id);
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns("Felix");
        felixHome.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(Felix));
        tomsHome.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(Tom.Id));
        tomsHome.Renew(default!).ReturnsForAnyArgs(Task.FromResult<IReadOnlyList<string>>([]));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        await hub.VisitHome(Felix);
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .ThrowsAsync(new DomainException("That home isn't open to visitors right now."));
        _room.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Town Square is full."));
        _cafe.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Cat Café is full."));
        _shopRoom.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Cat Shop is full."));
        RenewalsFindEveryCat();

        var landed = await hub.GoToRoom("town-square");

        Assert.That(landed.Home?.OwnerId, Is.EqualTo(Tom.Id));
        Assert.That(landed.WorldId, Is.EqualTo("tabby"), "a home is visited from the world the cat is in");
        Assert.That(landed.Notice, Is.EqualTo("Town Square is full. You went home instead."));
        await felixHome.Received(1).Join(Arg.Any<PlayerCard>(), Connection, null);
        await _heartbeat.RenewAsync();
        await tomsHome.ReceivedWithAnyArgs(1).Renew(default!);
        await felixHome.DidNotReceiveWithAnyArgs().Renew(default!);
    }

    [Test]
    public async Task GoToRoom_BackIntoTheSameRoomAfterItToldThisTabRoomLostItself_SkipsLeavingTheFreshActivation()
    {
        // The room's self-told RoomLost (RoomGrain.TellLost, on deactivation with cats still in it) doesn't go through
        // SessionHeartbeat.LeaveLostRoom, so the hub's place for this tab can still name that same, now-lost room. The
        // client answers by going back into it: Leave must not be called on the fresh, empty activation that woke to
        // answer it (its GoIfEmpty would deactivate it right back, only to be woken again by the Join that follows).
        var hub = Hub();
        await hub.EnterWorld("tabby");
        await hub.GoToRoom("cafe");

        await hub.GoToRoom("cafe");

        await _cafe.DidNotReceive().Leave(Tom.Id, Connection);
        await _cafe.ReceivedWithAnyArgs(2).Join(default!, default!, default);
        await hub.Say("back");
        await _cafe.Received(1).Say(Tom.Id, "back");
    }

    [Test]
    public async Task GoToRoom_WhenTheOldRoomCantAnswerLeaving_StillGoesIntoTheNewRoom()
    {
        // Leaving town-square for the café: town-square's pod is going (TimeoutException, or SiloUnavailableException
        // in the two-pod run). That must not stop the move into the café; the lease back at town-square runs out by
        // itself.
        _room.Leave(Tom.Id, Connection).ThrowsAsync(new TimeoutException("the room's pod is gone"));
        var hub = Hub();
        await hub.EnterWorld("tabby");

        await hub.GoToRoom("cafe");

        await _cafe.Received(1).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, null);
    }

    [Test]
    public async Task GoToRoom_WhenTheOldRoomFailsForSomeOtherReason_StopsTheMove()
    {
        // Not a room that can't answer: a real failure in a live room's Leave (a bug, say) must stop the move, not be
        // swallowed into a ghost cat left in a room nobody told it to leave.
        _room.Leave(Tom.Id, Connection).ThrowsAsync(new InvalidOperationException("broken"));
        var hub = Hub();
        await hub.EnterWorld("tabby");

        await Assert.ThrowsAsync<InvalidOperationException>(() => hub.GoToRoom("cafe"));

        await _cafe.DidNotReceiveWithAnyArgs().Join(default!, default!, default);
    }

    [Test]
    public async Task GoToRoom_FullWhenTheRoomLeftCantAnswerEither_GoesOnToTheNextRoom()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        await hub.GoToRoom("cafe");
        _room.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Town Square is full."));
        _cafe.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new TimeoutException());
        RenewalsFindEveryCat();

        var landed = await hub.GoToRoom("town-square");

        Assert.That(landed.RoomId, Is.EqualTo("shop"));
        Assert.That(landed.Notice, Is.EqualTo("Town Square is full. You went to Cat Shop instead."), "the reason, not the failure after it");
        await _heartbeat.RenewAsync();
        await _shopRoom.ReceivedWithAnyArgs(1).Renew(default!);
    }

    [Test]
    public async Task GoToRoom_WhenNowhereAnswers_LeavesTheRenewalToWalkTheTabBackIn()
    {
        // Not even the cat's own home (its grain couldn't read it): the connection keeps the room it left, whose renewal
        // finds the cat gone and sends RoomLost, and the browser asks again.
        var felixHome = HomeOf(Felix);
        var tomsHome = HomeOf(Tom.Id);
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns("Felix");
        felixHome.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(Felix));
        felixHome.Renew(default!).ReturnsForAnyArgs(Task.FromResult<IReadOnlyList<string>>([]));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        await hub.VisitHome(Felix);
        _room.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Town Square is full."));
        _cafe.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Cat Café is full."));
        _shopRoom.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Cat Shop is full."));
        tomsHome.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new TimeoutException());
        RenewalsFindEveryCat();

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.GoToRoom("town-square"));

        Assert.That(refused!.Message, Is.EqualTo("Town Square is full."));
        await felixHome.Received(1).Join(Arg.Any<PlayerCard>(), Connection, null);
        await tomsHome.ReceivedWithAnyArgs(1).Join(default!, default!, default);
        await _heartbeat.RenewAsync();
        await felixHome.ReceivedWithAnyArgs(1).Renew(default!);
    }

    [Test]
    public async Task EnterWorld_WhenARoomOnTheWayOutFailsForARealReason_LeavesItBestEffort_BeforeTryingTheNextPlace()
    {
        // A timeout doesn't say whether the grain's side of the join went through; best effort to take the cat back out
        // of the café before the shop takes it, or the café would keep a ghost of it until its lease runs out.
        _room.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Town Square is full."));
        _cafe.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new TimeoutException());
        RenewalsFindEveryCat();

        var landed = await Hub().EnterWorld("tabby");

        Assert.That(landed.RoomId, Is.EqualTo("shop"));
        await _cafe.Received(1).Leave(Tom.Id, Connection);
    }

    [Test]
    public async Task EnterWorld_WhenOrdinaryRefusalsOnTheWayOut_LogsThemQuietly_NotAsWarnings()
    {
        // Town Square and the café are both ordinarily full: expected, so neither is a Warning, which is for the real
        // failures (grain timeouts and the like) that this would otherwise drown out.
        var recorder = new RecordingLogger();
        _room.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Town Square is full."));
        _cafe.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Cat Café is full."));
        var garden = Substitute.For<IRoomGrain>();
        garden.Join(default!, default!, default).ReturnsForAnyArgs(SnapshotOf("garden", "Garden"));
        _grains.GetGrain<IRoomGrain>("tabby/garden", null).Returns(garden);
        RenewalsFindEveryCat();

        await Hub(logger: recorder).EnterWorld("tabby");

        Assert.That(recorder.Levels, Has.Some.EqualTo(LogLevel.Debug));
        Assert.That(recorder.Levels, Has.None.EqualTo(LogLevel.Warning));
    }

    [Test]
    public async Task EnterWorld_WhenNoPlaceAnswersWithinTheWayOutTimeLimit_FallsBackAsThoughEveryPlaceHadRefused()
    {
        // The grains are unreachable: without a limit on the whole loop, each of the café, the shop and home would wait
        // out its own ~30 s grain timeout in turn, keeping the tab on the loading screen for minutes.
        var time = new FakeTimeProvider();
        _room.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Town Square is full."));
        var neverAnswers = new TaskCompletionSource<RoomSnapshot>();
        _cafe.Join(default!, default!, default).ReturnsForAnyArgs(neverAnswers.Task);
        _shopRoom.Join(default!, default!, default).ReturnsForAnyArgs(neverAnswers.Task);
        var tomsHome = HomeOf(Tom.Id);
        tomsHome.Join(default!, default!, default).ReturnsForAnyArgs(neverAnswers.Task);
        var hub = Hub(time);

        var entering = hub.EnterWorld("tabby");
        time.Advance(TimeSpan.FromSeconds(10) + TimeSpan.FromMilliseconds(1));
        var refused = await Assert.ThrowsAsync<HubException>(async () => await entering);

        Assert.That(refused!.Message, Is.EqualTo("Town Square is full."));
    }

    [Test]
    public async Task EnterWorld_WhenTownSquareCannotAnswer_LandsInTheCafe_OutOfTownSquaresGroup()
    {
        // Its group joined before the join that failed: left again, or the tab would hear Town Square from the café.
        _room.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new TimeoutException());
        var hub = Hub();

        var landed = await hub.EnterWorld("tabby");

        Assert.That(landed.RoomId, Is.EqualTo("cafe"));
        Assert.That(landed.Notice, Is.EqualTo("That room couldn't be opened just now. You went to Cat Café instead."));
        await hub.Groups.Received(1).RemoveFromGroupAsync(Connection, "tabby/town-square");
        await hub.Groups.DidNotReceive().RemoveFromGroupAsync(Connection, "tabby/cafe");
    }

    [Test]
    public async Task EnterWorld_WhenTownSquareIsFull_LandsInTheCafe_AndSaysWhy()
    {
        _room.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Town Square is full."));
        RenewalsFindEveryCat();

        var landed = await Hub().EnterWorld("tabby");

        Assert.That(landed.RoomId, Is.EqualTo("cafe"));
        Assert.That(landed.Notice, Is.EqualTo("Town Square is full. You went to Cat Café instead."));
        await _heartbeat.RenewAsync();
        await _cafe.ReceivedWithAnyArgs(1).Renew(default!);
        await _world.ReceivedWithAnyArgs(1).Renew(default!);
    }

    [Test]
    public async Task ReturnToPlace_GoesStraightToTheRoom_WhereItsCatStood()
    {
        _session.ClaimInsteadOf(Connection, "before").Returns((string?)null);
        _cafe.JoinAt(default!, default!, default, default, default).ReturnsForAnyArgs(SnapshotOf("cafe", "Cat Café"));

        var back = await Hub().ReturnToPlace("tabby", "before", "cafe", null, 2, -1);

        Assert.That((back.RoomId, back.Tab), Is.EqualTo(("cafe", Connection)));
        await _cafe.Received(1).JoinAt(Arg.Is<PlayerCard>(card => card.PlayerId == Tom.Id), Connection, null, 2, -1);
        await _room.DidNotReceiveWithAnyArgs().Join(default!, default!, default);
    }

    [Test]
    public async Task ReturnToPlace_InTheOpenWorld_NeverMovesACatThatIsStillThere()
    {
        var hub = Hub(SealedCafeOffTheOpenWorld());
        _room.JoinAt(default!, default!, default, default, default).ReturnsForAnyArgs(SnapshotOf("town-square", "Town Square"));
        await hub.EnterWorld("tabby");
        _room.Has(Tom.Id, Connection).Returns(true);

        await hub.ReturnToPlace("tabby", Connection, "town-square", null, 3, 4);

        // Neither put at the spot, nor taken out and in again with its walk and its waits begun anew.
        await _room.DidNotReceiveWithAnyArgs().JoinAt(default!, default!, default, default, default);
        await _room.DidNotReceiveWithAnyArgs().Leave(default, default!);
    }

    [Test]
    public async Task ReturnToPlace_FromAnotherRoomWhereTheCatIs_GoesIn_WhereAnyCatDoes()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _room.Has(Tom.Id, Connection).Returns(true);

        await hub.ReturnToPlace("tabby", Connection, "cafe", null, 3, 4);

        await _cafe.DidNotReceiveWithAnyArgs().JoinAt(default!, default!, default, default, default);
        await _cafe.ReceivedWithAnyArgs(1).Join(default!, default!, default);
    }

    [Test]
    public async Task ReturnToPlace_InTheOpenWorld_PutsACatItLostWhereItStood()
    {
        var hub = Hub(SealedCafeOffTheOpenWorld());
        _room.JoinAt(default!, default!, default, default, default).ReturnsForAnyArgs(SnapshotOf("town-square", "Town Square"));
        await hub.EnterWorld("tabby");
        _room.Has(Tom.Id, Connection).Returns(false);

        await hub.ReturnToPlace("tabby", Connection, "town-square", null, 3, 4);

        await _room.Received(1).JoinAt(Arg.Any<PlayerCard>(), Connection, "town-square", 3, 4);
    }

    [Test]
    public async Task ReturnToPlace_AfterItsRoomWasLostWhileTheHomeWasAsked_DoesNotLeaveThatRoomAgain()
    {
        var home = HomeOf(Felix);
        home.JoinAt(default!, default!, default, default, default).ReturnsForAnyArgs(SnapshotOf("home", "Felix's home"));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns(_ =>
        {
            // A renewal found the room without the cat meanwhile.
            _heartbeat.Track(Connection, new ConnectionPlace(Tom.Id, "tabby", null));
            return "Felix";
        });

        await hub.ReturnToPlace("tabby", Connection, "home", Felix, 1, 1);

        await _room.DidNotReceiveWithAnyArgs().Leave(default, default!);
    }

    [Test]
    public async Task ReturnToPlace_AfterOnlyItsRoomWasLost_KeepsItsPlaceInTheWorld()
    {
        _cafe.JoinAt(default!, default!, default, default, default).ReturnsForAnyArgs(SnapshotOf("cafe", "Cat Café"));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        await hub.GoToRoom("cafe");

        await hub.ReturnToPlace("tabby", Connection, "cafe", null, 2, -1);

        await _world.ReceivedWithAnyArgs(1).TryEnter(default, default!);
        await _world.DidNotReceiveWithAnyArgs().Leave(default, default!);
        await _session.DidNotReceiveWithAnyArgs().ClaimInsteadOf(default!, default);
    }

    [Test]
    public async Task ReturnToPlace_BehindASealedDoor_LandsACatThatIsNoNinjaElsewhere_AndSaysWhy()
    {
        _session.ClaimInsteadOf(Connection, null).Returns((string?)null);

        var landed = await Hub(SealedCafe()).ReturnToPlace("tabby", null, "cafe", null, 2, -1);

        Assert.That((landed.RoomId, landed.Notice), Is.EqualTo(("town-square", $"{DoorGates.SealedMessage} You went to Town Square instead.")));
        await _cafe.DidNotReceiveWithAnyArgs().JoinAt(default!, default!, default, default, default);
    }

    [Test]
    public async Task ReturnToPlace_InAFullWorld_IsRefused()
    {
        _session.ClaimInsteadOf(Connection, null).Returns((string?)null);
        _world.TryEnter(Tom.Id, Connection).Returns(false);

        var refused = await Assert.ThrowsAsync<HubException>(() => Hub().ReturnToPlace("tabby", null, "cafe", null, 2, -1));

        Assert.That(refused!.Message, Is.EqualTo("Tabby is full. Try another world."));
    }

    [Test]
    public async Task VisitHome_FromAnotherHome_ClosedToThePlayerWhileTheyCameIn_LandsInTownSquare()
    {
        // Back out of Garfield's home, but not back into Felix's (which may not let the cat in either): Town Square.
        var garfield = Guid.NewGuid();
        var felixHome = HomeOf(Felix);
        var garfieldHome = HomeOf(garfield);
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns("Felix");
        _homes.VisitAsync(Tom.Id, garfield, Arg.Any<CancellationToken>()).Returns(
            Task.FromResult("Garfield"),
            Task.FromException<string>(new DomainException("That home isn't open to visitors right now.")));
        felixHome.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(Felix));
        garfieldHome.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(garfield));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        await hub.VisitHome(Felix);
        RenewalsFindEveryCat();

        var landed = await hub.VisitHome(garfield);

        Assert.That(landed.RoomId, Is.EqualTo("town-square"));
        Assert.That(landed.Notice, Is.EqualTo("That home isn't open to visitors right now. You went to Town Square instead."));
        await garfieldHome.Received(1).Leave(Tom.Id, Connection);
        await felixHome.Received(1).Join(Arg.Any<PlayerCard>(), Connection, null);
        await _heartbeat.RenewAsync();
        await _room.ReceivedWithAnyArgs(1).Renew(default!);
    }

    [Test]
    public async Task VisitHome_WhenTheSecondCheckFails_TakesTheCatBackOut()
    {
        var felixHome = HomeOf(Felix);
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns(
            Task.FromResult("Felix"), Task.FromException<string>(new TimeoutException()));
        felixHome.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(Felix));
        var hub = Hub();
        await hub.EnterWorld("tabby");

        await Assert.ThrowsAsync<TimeoutException>(() => hub.VisitHome(Felix));

        await felixHome.Received(1).Leave(Tom.Id, Connection);
        await _room.Received(2).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, null);
    }

    [Test]
    public async Task VisitHome_WhenTheSecondCheckFailsForANonRuleReason_AndLandsElsewhere_SaysTheCheckFailed()
    {
        // Town Square is also full, so BackOut can't go back where Tom came from and lands in the café instead: the
        // notice must say the check failed, not the generic "couldn't be opened", since the home did open.
        var felixHome = HomeOf(Felix);
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns(
            Task.FromResult("Felix"), Task.FromException<string>(new TimeoutException()));
        felixHome.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(Felix));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _room.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Town Square is full."));
        RenewalsFindEveryCat();

        var landed = await hub.VisitHome(Felix);

        Assert.That(landed.RoomId, Is.EqualTo("cafe"));
        Assert.That(landed.Notice, Is.EqualTo("Couldn't check that you may visit. You went to Cat Café instead."));
        await felixHome.Received(1).Leave(Tom.Id, Connection);
    }

    [Test]
    public async Task GetFriends_TwoFriendsInTheSameHome_ReadItsOwnerOnce()
    {
        var garfield = Guid.NewGuid();
        var stranger = Guid.NewGuid();
        _friends.ListAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(
        [
            new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.Friends),
            new PlayerRelation(garfield, "Garfield", FurColor.Orange, FriendState.Friends),
        ]);
        Session(Felix).Locate().Returns(new PlayerPlace(RoomKey.Homes, stranger.ToString()));
        Session(garfield).Locate().Returns(new PlayerPlace(RoomKey.Homes, stranger.ToString()));
        _players.FindAsync(stranger, Arg.Any<CancellationToken>()).Returns((PlayerProfile?)null);

        var friends = await Hub().GetFriends();

        Assert.That(friends.Select(f => f.Place), Is.All.Null, "a home whose owner is gone shows nowhere");
        await _players.Received(1).FindAsync(stranger, Arg.Any<CancellationToken>());
    }

    [Test]
    public async Task VisitHome_ThatIsFull_ComesBackIntoTheRoomItLeft_AndSaysWhy()
    {
        var felixHome = HomeOf(Felix);
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns("Felix");
        felixHome.Join(default!, default!, default).ThrowsAsyncForAnyArgs(new GameRuleException("Felix's home is full."));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        RenewalsFindEveryCat();

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.VisitHome(Felix));

        Assert.That(refused!.Message, Is.EqualTo("Felix's home is full."));
        await _room.Received(2).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, null);
        await _heartbeat.RenewAsync();
        await _room.ReceivedWithAnyArgs(1).Renew(default!);
    }

    [Test]
    public async Task VisitHome_ClosedToThePlayerWhileTheyCameIn_TakesThemBackOut()
    {
        // The owner made the home stricter between the check and the join: the owner's look at who is in it may have
        // missed this cat, so the cat checks again once in, and goes back out.
        var felixHome = HomeOf(Felix);
        _homes.VisitAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns(
            Task.FromResult("Felix"),
            Task.FromException<string>(new DomainException("That home isn't open to visitors right now.")));
        felixHome.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(Felix));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        RenewalsFindEveryCat();

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.VisitHome(Felix));

        Assert.That(refused!.Message, Is.EqualTo("That home isn't open to visitors right now."));
        await felixHome.Received(1).Leave(Tom.Id, Connection);
        await _room.Received(2).Join(Arg.Is<PlayerCard>(c => c.PlayerId == Tom.Id), Connection, null);
        await _heartbeat.RenewAsync();
        await felixHome.DidNotReceiveWithAnyArgs().Renew(default!);
    }

    // The grain of <owner>'s home.
    private IRoomGrain HomeOf(Guid owner)
    {
        var home = Substitute.For<IRoomGrain>();
        _grains.GetGrain<IRoomGrain>(RoomKey.ForHome(owner), null).Returns(home);
        return home;
    }

    private static HomePlan Plan(Guid owner, string name, HomeVisitors visitors = HomeVisitors.Friends) =>
        new(owner, name, visitors, []);

    private static RoomSnapshot SnapshotOf(string roomId, string name) =>
        new("tabby", roomId, name, 12, 9, [], [], [], null, [], []);

    private static RoomSnapshot HomeSnapshot(Guid owner) =>
        new(RoomKey.Homes, "home", "A home", 12, 9, [], [], [], null, [], [], new HomeView(owner, "Owner", "Friends", []));

    // The starting rooms with a lane beside Town Square, both out in the open world.
    private static FixedRoomLibrary WithALane()
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        layouts[RoomCatalog.Default.Id] = layouts[RoomCatalog.Default.Id] with { Place = new WorldPlace(0, 10) };
        layouts["lane"] = new RoomLayout("Lane", 24, 20, new Position(0, -8), 60)
        {
            Place = new WorldPlace(0, 0),
            Plots = [new HomePlot("lane-1", new Position(0, 4))],
            Blocked = [[new(-2, 2), new(2, 2), new(2, 6), new(-2, 6)]],
        };
        return new FixedRoomLibrary(RoomBook.Create(layouts, []));
    }

    private ILaneGrain LaneThat(Task<IReadOnlyList<PlotView>> answers)
    {
        var lane = Substitute.For<ILaneGrain>();
        lane.Current().Returns(answers);
        _grains.GetGrain<ILaneGrain>(ILaneGrain.Key, null).Returns(lane);
        _grains.GetGrain<IRoomGrain>(RoomKey.ForOverworld("tabby"), null).Returns(_room);
        return lane;
    }

    // What <call> comes to once whatever it waits for has had its time.
    private static async Task<T> PastItsWaits<T>(Task<T> call, FakeTimeProvider clock)
    {
        for (var i = 0; i < 100 && !call.IsCompleted; i++)
        {
            clock.Advance(GameHub.LaneWait);
            await Task.Delay(10);
        }

        return await call.WaitAsync(TimeSpan.FromSeconds(10));
    }

    [Test]
    public async Task ALaneThatDoesNotAnswer_HoldsNobodyUp_AndIsToldTheTabOnceItDoes()
    {
        var clock = new FakeTimeProvider();
        var answer = new TaskCompletionSource<IReadOnlyList<PlotView>>();
        LaneThat(answer.Task);
        var hub = Hub(WithALane(), clock);
        PlotView[] plots = [PlotView.Empty("lane-1", 1)];

        var arrived = await PastItsWaits(hub.EnterWorld("tabby"), clock);
        await _clients.Caller.DidNotReceive().LaneChanged(Arg.Any<IReadOnlyList<PlotView>>());
        answer.SetResult(plots);

        for (var i = 0; i < 100 && !_clients.Caller.ReceivedCalls().Any(); i++)
        {
            await Task.Delay(20);
        }

        Assert.That(arrived.Lane, Is.Null);
        await _clients.Caller.Received(1).LaneChanged(plots);
    }

    [Test]
    public async Task ALaneThatAnswers_ComesWithTheRoom()
    {
        PlotView[] plots = [PlotView.Empty("lane-1", 1)];
        LaneThat(Task.FromResult<IReadOnlyList<PlotView>>(plots));

        Assert.That((await Hub(WithALane()).EnterWorld("tabby")).Lane, Is.EqualTo(plots));
    }

    [Test]
    public async Task TheWayToTheYard_IsRefused_WhenTheLaneDoesNotAnswer_AndTheCatStaysWhereItIs()
    {
        var clock = new FakeTimeProvider();
        var lane = LaneThat(Task.FromResult<IReadOnlyList<PlotView>>([]));
        var hub = Hub(WithALane(), clock);
        await hub.EnterWorld("tabby");
        lane.Current().Returns(new TaskCompletionSource<IReadOnlyList<PlotView>>().Task);
        _room.ClearReceivedCalls();

        var refused = await Assert.ThrowsAsync<HubException>(() => PastItsWaits(hub.GoToMyYard(), clock));

        Assert.That(refused!.Message, Does.Contain("couldn't be reached"));
        await _room.DidNotReceiveWithAnyArgs().Leave(default, default!);
    }

    [Test]
    public async Task ACatMuted_IsSentOutOfThePlayersHome_AndToldNothingOfIt()
    {
        var home = HomeOf(Tom.Id);
        home.CatsHere().Returns([Tom.Id, Felix]);
        _mutes.MuteAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns([new MutedPlayer(Felix, "Felix", FurColor.Black)]);
        _homes.MustLeaveAsync(Tom.Id, Arg.Is<IReadOnlyCollection<Guid>>(c => c.SequenceEqual(new[] { Felix })), Arg.Any<CancellationToken>()).Returns([Felix]);

        await Hub().Mute(Felix);

        await home.Received(1).SendOut(Arg.Is<IReadOnlyList<Guid>>(ids => ids.SequenceEqual(new[] { Felix })), Arg.Is<string>(why => !why.Contains("mute")));
    }

    [Test]
    public async Task TheListOfHomes_IsRefused_WhenAskedForFasterThanAnyoneCan_AndAnswersAgainAMomentLater()
    {
        var clock = new FakeTimeProvider(DateTimeOffset.UnixEpoch.AddYears(57));
        _homes.FindToVisitAsync(Tom.Id, Arg.Any<string?>(), Arg.Any<IReadOnlyCollection<Guid>>(), Arg.Any<CancellationToken>()).Returns([]);
        _homes.ReadToVisitAsync(Arg.Any<IReadOnlyList<HomeFound>>(), Arg.Any<CancellationToken>()).Returns([]);
        var hub = Hub(clock);
        for (var i = 0; i < GameHub.HomesAsks; i++)
        {
            await hub.HomesToVisit("mo", 0);
        }

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.HomesToVisit("moc", 0));
        clock.Advance(GameHub.HomesAsksWithin);

        Assert.That(refused!.Message, Does.Contain("in a moment"));
        Assert.That((await hub.HomesToVisit("moc", 0)).Total, Is.Zero);
    }

    /// <summary>The lane gives plots by itself: neither the way to it nor an old page's tap on an empty one asks for any.</summary>
    [Test]
    public async Task ACatWithoutAHouseOnTheLane_ComesToItsStart_AndGetsNoPlotByIt()
    {
        var lane = LaneThat(Task.FromResult<IReadOnlyList<PlotView>>([PlotView.Empty("lane-1", 1)]));
        var hub = Hub(WithALane());
        await hub.EnterWorld("tabby");

        var there = await hub.GoToMyYard();
        var refused = await Assert.ThrowsAsync<HubException>(() => hub.TakePlot("lane-1"));

        Assert.That(there.Notice, Is.Null);
        Assert.That(refused!.Message, Does.Contain("by itself"));
        Assert.That(lane.ReceivedCalls().Select(call => call.GetMethodInfo().Name), Is.All.AnyOf(nameof(ILaneGrain.Current), nameof(ILaneGrain.Came)));
    }

    [TestCase("Anyone")]
    [TestCase("Friends")]
    [TestCase("Nobody")]
    public async Task WhoMayVisit_IsToldTheLane_BeforeAnyoneIsSentOut(string visitors)
    {
        var lane = LaneThat(Task.FromResult<IReadOnlyList<PlotView>>([]));
        _homes.LetInAsync(Tom.Id, Arg.Any<HomeVisitors>(), Arg.Any<CancellationToken>()).Returns(Plan(Tom.Id, "Tom", Enum.Parse<HomeVisitors>(visitors)));
        var home = HomeOf(Tom.Id);

        await Hub(WithALane()).LetIntoHome(visitors);

        Received.InOrder(() =>
        {
            _ = lane.VisitorsChanged(Tom.Id);
            _ = home.CatsHere();
        });
    }

    [Test]
    public async Task LightsKeptOff_AreToldTheOwnerOfTheHome_AndNoVisitor()
    {
        var own = HomeOf(Tom.Id);
        own.Join(default!, default!, default).ReturnsForAnyArgs(Dark(Tom.Id));
        var felix = HomeOf(Felix);
        felix.Join(default!, default!, default).ReturnsForAnyArgs(Dark(Felix));
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var visited = await hub.VisitHome(Felix);
        var home = await hub.GoHome();

        Assert.That((visited.Home!.LightsOff, home.Home!.LightsOff), Is.EqualTo(((bool?)null, (bool?)true)));

        static RoomSnapshot Dark(Guid owner)
        {
            var snapshot = HomeSnapshot(owner);
            return snapshot with { Home = snapshot.Home! with { LightsOff = true } };
        }
    }

    [Test]
    public async Task TheLightsSwitch_WaitsAMomentBetweenTwoPresses_AsThePaintDoes()
    {
        var clock = new FakeTimeProvider(DateTimeOffset.UnixEpoch.AddYears(57));
        _homes.KeepLightsOffAsync(Tom.Id, Arg.Any<bool>(), Arg.Any<CancellationToken>()).Returns(Plan(Tom.Id, "Tom"));
        var hub = Hub(clock);

        await hub.KeepLightsOff(true);
        await Assert.ThrowsAsync<HubException>(() => hub.KeepLightsOff(false));
        clock.Advance(GameHub.BetweenLooks);
        await hub.KeepLightsOff(false);

        await _homes.Received(1).KeepLightsOffAsync(Tom.Id, false, Arg.Any<CancellationToken>());
    }

    private static readonly PetTag Pip = new(Guid.NewGuid(), FrogColour.Green, "Pip");

    private static PetBook Pets(PetTag? walking = null) =>
        new(Dressed(null, null) with { OutfitVersion = 4, Pet = walking },
            [new PetState(Pip.Id, Pip.Colour, Pip.Name, new PetNeeds(90, 80, 70, 60), DateTimeOffset.UnixEpoch)],
            walking?.Id, new Dictionary<string, int> { ["apple"] = 1 });

    [Test]
    public async Task WalkPet_SavesIt_ThenShowsTheRoomTheFrogBesideTheCat()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _pets.WalkAsync(Tom.Id, Pip.Id, Arg.Any<CancellationToken>()).Returns(Pets(walking: Pip));

        var view = await hub.WalkPet(Pip.Id);

        await _room.Received(1).Dress(new OutfitView(Tom.Id, "Grey", null, null, 4, Pet: new PetView(Pip.Id, "Green", "Pip")));
        Assert.Multiple(() =>
        {
            Assert.That(view.Walking, Is.EqualTo(Pip.Id));
            Assert.That(view.Pets.Single(), Is.EqualTo(new PetStateView(Pip.Id, "Green", "Pip", 90, 80, 70, 60, "toy-unicycle", "Unicycle", "tacos", false, null)));
            Assert.That(view.Supplies, Is.EqualTo(new Dictionary<string, int> { ["apple"] = 1 }));
            Assert.That(view.Colours, Is.EqualTo(new[] { "Blue", "Pink", "Black", "Green", "Purple", "Red", "Yellow", "White", "Orange", "Brown" }));
            Assert.That(view.AdoptionPrice, Is.EqualTo(400));
        });
    }

    [Test]
    public async Task StopWalkingPet_ShowsTheRoomTheCatWithoutIt()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _pets.StopWalkingAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(Pets());

        var view = await hub.StopWalkingPet();

        await _room.Received(1).Dress(new OutfitView(Tom.Id, "Grey", null, null, 4));
        Assert.That(view.Walking, Is.Null);
    }

    [Test]
    public async Task WalkingAnotherCatsPet_IsThePlayersMessage_AndShowsNothing()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _pets.WalkAsync(Tom.Id, Pip.Id, Arg.Any<CancellationToken>()).ThrowsAsync(new DomainException("That isn't one of your pets."));

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.WalkPet(Pip.Id));

        Assert.That(refused!.Message, Is.EqualTo("That isn't one of your pets."));
        await _room.DidNotReceiveWithAnyArgs().Dress(default!);
    }

    [Test]
    public async Task AdoptPet_AsksFromTheRoomTheCatIsIn_AndRefusesAColourThatIsNoFrog()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        var key = Guid.NewGuid();
        _pets.AdoptAsync(Tom.Id, key, "town-square", FrogColour.Pink, "pip", Arg.Any<CancellationToken>()).Returns(Pets());

        await hub.AdoptPet("Pink", "pip", key);
        var noColour = await Assert.ThrowsAsync<HubException>(() => hub.AdoptPet("Tartan", "pip", key));
        var number = await Assert.ThrowsAsync<HubException>(() => hub.AdoptPet("42", "pip", key));

        await _pets.Received(1).AdoptAsync(Tom.Id, key, "town-square", FrogColour.Pink, "pip", Arg.Any<CancellationToken>());
        Assert.Multiple(() =>
        {
            Assert.That(noColour?.Message, Is.EqualTo("There is no frog of that colour."));
            Assert.That(number!.Message, Is.EqualTo("There is no frog of that colour."));
        });
    }

    [Test]
    public async Task AdoptPet_FromATabThatWasReplaced_IsRefused()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _session.IsCurrent(Connection).Returns(false);

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.AdoptPet("Pink", "pip", Guid.NewGuid()));

        Assert.That(refused!.Message, Is.EqualTo(GameHub.ReplacedMessage));
        await _pets.DidNotReceiveWithAnyArgs().AdoptAsync(default, default, default, default, default!, default);
    }

    [Test]
    public async Task UseCareStation_AsksFromTheRoomTheCatIsIn_AndRefusesAnythingElse()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _pets.UseStationAsync(Tom.Id, "town-square", Arg.Any<CareStation>(), Arg.Any<CancellationToken>()).Returns(Pets());

        foreach (var station in new[] { "Eat", "Play", "Rest", "Clean" })
        {
            await hub.UseCareStation(station);
        }

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.UseCareStation("Juggle"));
        var number = await Assert.ThrowsAsync<HubException>(() => hub.UseCareStation("42"));

        Assert.Multiple(() =>
        {
            Assert.That(refused?.Message, Is.EqualTo(Player.NoSuchStationHere));
            Assert.That(number?.Message, Is.EqualTo(Player.NoSuchStationHere));
        });
        foreach (var station in Enum.GetValues<CareStation>())
        {
            await _pets.Received(1).UseStationAsync(Tom.Id, "town-square", station, Arg.Any<CancellationToken>());
        }
    }

    [Test]
    public async Task DigWithPet_SaysWhatTheFrogFound_AndListsTheFoodsOnlyFound()
    {
        var hub = Hub();
        _pets.DigAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(Pets(walking: Pip) with { Dug = new PetDig(PetFind.Food, 0, "tacos") });

        var view = await hub.DigWithPet();

        Assert.Multiple(() =>
        {
            Assert.That(view.Dug, Is.EqualTo(new PetDigView("Food", 0, "tacos", "Tacos")));
            Assert.That(view.FoundFoods.Select(f => f.Id), Is.EqualTo(PetCare.FoundFoods.Select(f => f.Id)));
            Assert.That(view.FoundFoods.Select(f => f.Id), Does.Not.Contain("apple"));
        });
    }

    [Test]
    public async Task BuyPetHat_AsksFromTheRoomTheCatIsIn_AndListsTheHats()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _pets.BuyHatAsync(Tom.Id, "town-square", "frog-hat-crown", Arg.Any<CancellationToken>()).Returns(Pets());

        var view = await hub.BuyPetHat("frog-hat-crown");

        Assert.Multiple(() =>
        {
            Assert.That(view.HatPrice, Is.EqualTo(200));
            Assert.That(view.Hats, Has.Count.EqualTo(8));
            Assert.That(view.Hats[2], Is.EqualTo(new PetHatView("frog-hat-crown", "Crown")));
        });
    }

    [Test]
    public async Task PutHatOnPet_OnTheWalkedFrog_ShowsTheRoomTheCatWithItsFrogInTheHat()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        var hatted = Pip with { Hat = "frog-hat-crown" };
        _pets.PutHatOnAsync(Tom.Id, Pip.Id, "frog-hat-crown", Arg.Any<CancellationToken>()).Returns(Pets(walking: hatted));
        _pets.PutHatOnAsync(Tom.Id, Pip.Id, null, Arg.Any<CancellationToken>()).Returns(Pets());

        await hub.PutHatOnPet(Pip.Id, "frog-hat-crown");
        await hub.PutHatOnPet(Pip.Id, null);

        await _room.Received(1).Dress(Arg.Is<OutfitView>(o => o.Pet != null && o.Pet.Hat == "frog-hat-crown"));
        await _room.Received(1).Dress(Arg.Any<OutfitView>());
    }

    [Test]
    public async Task LetPetGo_TheWalkedFrog_ShowsTheRoomTheCatWithoutIt()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _pets.LetGoAsync(Tom.Id, Pip.Id, Arg.Any<CancellationToken>()).Returns(Pets() with { Pets = [], WalkEnded = true });

        var view = await hub.LetPetGo(Pip.Id);

        await _room.Received(1).Dress(new OutfitView(Tom.Id, "Grey", null, null, 4));
        Assert.That(view.Pets, Is.Empty);
    }

    [Test]
    public async Task LetPetGo_AFrogAtHome_ShowsTheRoomNothing()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _pets.LetGoAsync(Tom.Id, Pip.Id, Arg.Any<CancellationToken>()).Returns(Pets() with { Pets = [] });

        await hub.LetPetGo(Pip.Id);

        await _room.DidNotReceive().Dress(Arg.Any<OutfitView>());
    }

    [Test]
    public async Task BuyPetFurniture_AsksFromTheRoomTheCatIsIn_AndListsTheFurnitureAndWhatThePlayerHas()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _pets.BuyFurnitureAsync(Tom.Id, "town-square", PropKinds.FrogBed, Arg.Any<CancellationToken>())
            .Returns(Pets() with { Furniture = new Dictionary<string, int> { [PropKinds.FrogBed] = 1 } });

        var view = await hub.BuyPetFurniture(PropKinds.FrogBed);

        Assert.Multiple(() =>
        {
            Assert.That(view.FurnitureOwned, Is.EqualTo(new Dictionary<string, int> { [PropKinds.FrogBed] = 1 }));
            Assert.That(view.Furniture, Has.Count.EqualTo(16));
            Assert.That(view.Furniture?[0], Is.EqualTo(new PetFurnitureView(PropKinds.FrogBed, "Lily pad bed", 250)));
        });
    }

    [Test]
    public async Task MovePet_ToTheBackyardOrHome_AndSaysWhereEachFrogLives()
    {
        var hub = Hub();
        var book = Pets() with { Pets = [new PetState(Pip.Id, Pip.Colour, Pip.Name, new PetNeeds(90, 80, 70, 60), DateTimeOffset.UnixEpoch, InBackyard: true)] };
        _pets.MoveAsync(Tom.Id, Pip.Id, true, Arg.Any<CancellationToken>()).Returns(book);
        _pets.MoveAsync(Tom.Id, Pip.Id, false, Arg.Any<CancellationToken>()).Returns(Pets());

        var backyard = await hub.MovePet(Pip.Id, toBackyard: true);
        var home = await hub.MovePet(Pip.Id, toBackyard: false);

        Assert.Multiple(() =>
        {
            Assert.That(backyard.Pets.Single().InBackyard, Is.True);
            Assert.That(home.Pets.Single().InBackyard, Is.False);
        });
    }

    [Test]
    public async Task BuySuperToy_AsksFromTheRoomTheCatIsIn_AndListsTheSuperToys()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _pets.BuySuperToyAsync(Tom.Id, "town-square", FrogColour.Pink, Arg.Any<CancellationToken>()).Returns(Pets());

        var view = await hub.BuySuperToy("Pink");
        var noColour = await Assert.ThrowsAsync<HubException>(() => hub.BuySuperToy("Tartan"));

        Assert.Multiple(() =>
        {
            Assert.That(noColour?.Message, Is.EqualTo("There is no frog of that colour."));
            Assert.That(view.SuperToyPrice, Is.EqualTo(200));
            Assert.That(view.SuperToys, Has.Count.EqualTo(10));
            Assert.That(view.SuperToys[1], Is.EqualTo(new SuperToyView("Pink", "super-trampoline", "Trampoline")));
        });
    }

    [Test]
    public async Task CarePet_TakesTheFourActsOfCare_AndRefusesAnythingElse()
    {
        var hub = Hub();
        _pets.CareAsync(Tom.Id, Pip.Id, Arg.Any<CareAction>(), Arg.Any<CancellationToken>()).Returns(Pets());

        foreach (var action in new[] { "Brush", "Bath", "Sleep", "Play", "SuperPlay" })
        {
            await hub.CarePet(Pip.Id, action);
        }

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.CarePet(Pip.Id, "Tickle"));

        Assert.That(refused!.Message, Is.EqualTo("That isn't a way to look after a pet."));
        await _pets.Received(5).CareAsync(Tom.Id, Pip.Id, Arg.Any<CareAction>(), Arg.Any<CancellationToken>());
    }

    [Test]
    public async Task ArrivingSomewhere_CountsThePetsClock_AtHomeOrAway()
    {
        var home = HomeOf(Tom.Id);
        _homes.VisitAsync(Tom.Id, Tom.Id, Arg.Any<CancellationToken>()).Returns("Tom");
        home.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(Tom.Id));
        var hub = Hub();

        await hub.EnterWorld("tabby");
        await hub.GoHome();

        Received.InOrder(() =>
        {
            _ = _pets.OnlineAsync(Tom.Id, false, true, Arg.Any<CancellationToken>());
            _ = _pets.OnlineAsync(Tom.Id, true, false, Arg.Any<CancellationToken>());
        });
    }

    [Test]
    public async Task ATabClosing_StopsThePetsClock_AndATabThatNeverEnteredLeavesItAlone()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");

        await hub.OnDisconnectedAsync(null);
        await Hub(FixedRoomLibrary.Starting(), connection: "idle-tab").OnDisconnectedAsync(null);

        await _pets.Received(1).OfflineAsync(Tom.Id, Arg.Any<CancellationToken>());
    }

    [Test]
    public async Task AReconnect_KeepsThePetsClock_TheNewTabOnlineThenTheOldTabClosing()
    {
        // The phone's new connection takes the cat over first; the old one closes after.
        var old = Hub();
        await old.EnterWorld("tabby");
        // The old tab's cat is still in its room, as the room confirms.
        _session.Locate().Returns(new PlayerPlace("tabby", "town-square"));
        _session.Claim("new-tab").Returns(Connection);
        _session.IsCurrent("new-tab").Returns(true);
        _world.TryEnter(Tom.Id, "new-tab").Returns(true);
        var fresh = Hub(FixedRoomLibrary.Starting(), connection: "new-tab");
        await fresh.EnterWorld("tabby");
        _session.IsCurrent(Connection).Returns(false);

        await old.OnDisconnectedAsync(null);

        Received.InOrder(() =>
        {
            _ = _pets.OnlineAsync(Tom.Id, false, true, Arg.Any<CancellationToken>());
            _ = _pets.OnlineAsync(Tom.Id, false, false, Arg.Any<CancellationToken>());
        });
        await _pets.DidNotReceiveWithAnyArgs().OfflineAsync(default, default);
    }

    [Test]
    public async Task ATabWhosePodDied_IsNoLiveTab_SoTheNewOneCountsTheGapAsOffline()
    {
        // The session still names a tab of a pod that died, but no room has its cat any more (its lease ran out).
        _session.Claim(Connection).Returns("dead-tab");
        _session.Locate().Returns((PlayerPlace?)null);
        var hub = Hub();

        await hub.EnterWorld("tabby");

        await _pets.Received(1).OnlineAsync(Tom.Id, false, true, Arg.Any<CancellationToken>());
    }

    [Test]
    public async Task ATabClosing_LeavesItsRoomFirst_AndNeverWaitsLongOnTheSaveThatStopsTheClock()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _pets.OfflineAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(new TaskCompletionSource().Task);

        await hub.OnDisconnectedAsync(null).WaitAsync(TimeSpan.FromSeconds(15));

        Received.InOrder(() =>
        {
            _ = _room.Leave(Tom.Id, Connection);
            _ = _pets.OfflineAsync(Tom.Id, Arg.Any<CancellationToken>());
        });
    }

    [Test]
    public async Task ATabClosing_NeverWaitsLongOnTheSession_AndLeavesTheClockRunning()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        _session.IsCurrent(Connection).Returns(new TaskCompletionSource<bool>().Task);

        var closing = hub.OnDisconnectedAsync(null);

        // Done well inside the time a test may take: the two seconds the session is asked for, and no more.
        await closing.WaitAsync(TimeSpan.FromSeconds(10));
        await _pets.DidNotReceiveWithAnyArgs().OfflineAsync(default, default);
    }

    [Test]
    public async Task ThePetsClock_FailingNeverStopsACatArriving()
    {
        _pets.OnlineAsync(default, default, default, default).ReturnsForAnyArgs(Task.FromException(new TimeoutException()));
        var hub = Hub();

        var snapshot = await hub.EnterWorld("tabby");

        Assert.That(snapshot.RoomId, Is.EqualTo("town-square"));
    }

    [Test]
    public async Task HomePets_AreTheHomesFrogs_ForACatInThatHomeOnly()
    {
        var home = HomeOf(Tom.Id);
        _homes.VisitAsync(Tom.Id, Tom.Id, Arg.Any<CancellationToken>()).Returns("Tom");
        home.Join(default!, default!, default).ReturnsForAnyArgs(HomeSnapshot(Tom.Id));
        _pets.AtHomeAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns([Pip]);
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var fromTownSquare = await hub.HomePets(Tom.Id);
        await hub.GoHome();
        var atHome = await hub.HomePets(Tom.Id);

        Assert.Multiple(() =>
        {
            Assert.That(fromTownSquare, Is.Empty);
            Assert.That(atHome, Is.EqualTo(new[] { new PetView(Pip.Id, "Green", "Pip") }));
        });
    }

    private static Wardrobe Dressed(string? hat, string? collar) =>
        new(Tom.Id, 15, new Dictionary<string, int> { ["fur-grey"] = 1, ["bow"] = 1 }, FurColor.Grey, hat, collar);

    [Test]
    public void Ping_AnswersAtOnce_ForTheDebugOverlaysRoundTrip()
    {
        var hub = Hub();

        Assert.That(hub.Ping().IsCompletedSuccessfully, Is.True);
    }

    [Test]
    public async Task GetMutes_ListsWhomThePlayerMuted()
    {
        _mutes.ListAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns([new MutedPlayer(Felix, "Felix", FurColor.Black)]);
        var hub = Hub();

        var mutes = await hub.GetMutes();

        Assert.That(mutes, Is.EqualTo(new[] { new MutedView(Felix, "Felix", "Black") }));
    }

    [Test]
    public async Task Mute_TellsEveryTabOfThePlayer_AndReturnsTheList()
    {
        _mutes.MuteAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns([new MutedPlayer(Felix, "Felix", FurColor.Black)]);
        var hub = Hub();
        var tomsTabs = Substitute.For<IGameClient>();
        _clients.User(Tom.Id.ToString()).Returns(tomsTabs);

        var mutes = await hub.Mute(Felix);

        Assert.That(mutes, Is.EqualTo(new[] { new MutedView(Felix, "Felix", "Black") }));
        await tomsTabs.Received(1).MutesChanged(Arg.Is<IReadOnlyList<MutedView>>(list => list.SequenceEqual(mutes)));
    }

    [Test]
    public async Task Unmute_TellsEveryTabOfThePlayer()
    {
        _mutes.UnmuteAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns([]);
        var hub = Hub();
        var tomsTabs = Substitute.For<IGameClient>();
        _clients.User(Tom.Id.ToString()).Returns(tomsTabs);

        var mutes = await hub.Unmute(Felix);

        Assert.That(mutes, Is.Empty);
        await tomsTabs.Received(1).MutesChanged(Arg.Is<IReadOnlyList<MutedView>>(list => list.Count == 0));
    }

    [Test]
    public async Task Mute_ARuleBroken_IsThePlayersMessage_AndNoTabIsTold()
    {
        _mutes.MuteAsync(Tom.Id, Tom.Id, Arg.Any<CancellationToken>()).ThrowsAsync(new DomainException("You can't mute yourself."));
        var hub = Hub();
        var tomsTabs = Substitute.For<IGameClient>();
        _clients.User(Tom.Id.ToString()).Returns(tomsTabs);

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.Mute(Tom.Id));

        Assert.That(refused!.Message, Is.EqualTo("You can't mute yourself."));
        await tomsTabs.DidNotReceiveWithAnyArgs().MutesChanged(default!);
    }

    [Test]
    public async Task Mute_WhenTellingTheTabsFails_StillSucceeds()
    {
        _mutes.MuteAsync(Tom.Id, Felix, Arg.Any<CancellationToken>()).Returns([new MutedPlayer(Felix, "Felix", FurColor.Black)]);
        var hub = Hub();
        var tomsTabs = Substitute.For<IGameClient>();
        tomsTabs.MutesChanged(Arg.Any<IReadOnlyList<MutedView>>()).ThrowsAsync(new TimeoutException());
        _clients.User(Tom.Id.ToString()).Returns(tomsTabs);

        Assert.That(await hub.Mute(Felix), Has.Count.EqualTo(1));
    }

    [Test]
    public async Task Report_FilesTheRoomsOwnChat_FromWhereTheTabIs()
    {
        var said = new ChatView(Felix, "meanie", DateTimeOffset.UnixEpoch);
        _room.RecentChat().Returns([said]);
        _room.CatsHere().Returns([Tom.Id, Felix]);
        _reports.FileAsync(
                Tom.Id, Felix, ReportReason.MeanChat, "rude", "tabby", "tabby/town-square",
                Arg.Any<IReadOnlyList<ChatLine>>(), true, false, Arg.Any<CancellationToken>())
            .Returns(new ReportOutcome(false, false, []));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        var tomsTabs = Substitute.For<IGameClient>();
        _clients.User(Tom.Id.ToString()).Returns(tomsTabs);

        var receipt = await hub.Report(Felix, "MeanChat", "rude", alsoMute: false);

        Assert.That(receipt.Muted, Is.False);
        await _reports.Received(1).FileAsync(
            Tom.Id, Felix, ReportReason.MeanChat, "rude", "tabby", "tabby/town-square",
            Arg.Is<IReadOnlyList<ChatLine>>(chat => chat.SequenceEqual(new[] { new ChatLine(Felix, "meanie", DateTimeOffset.UnixEpoch) })),
            true, false, Arg.Any<CancellationToken>());
        await tomsTabs.DidNotReceiveWithAnyArgs().MutesChanged(default!);
    }

    [Test]
    public async Task Report_AlsoMuting_TellsEveryTabOfThePlayer()
    {
        _room.RecentChat().Returns([]);
        _room.CatsHere().Returns([Tom.Id]);
        MutedPlayer[] after = [new(Felix, "Felix", FurColor.Black)];
        _reports.FileAsync(
                Tom.Id, Felix, ReportReason.Spam, null, "tabby", "tabby/town-square",
                Arg.Any<IReadOnlyList<ChatLine>>(), false, true, Arg.Any<CancellationToken>())
            .Returns(new ReportOutcome(true, true, after));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        var tomsTabs = Substitute.For<IGameClient>();
        _clients.User(Tom.Id.ToString()).Returns(tomsTabs);

        var receipt = await hub.Report(Felix, "Spam", null, alsoMute: true);

        Assert.That(receipt.Muted, Is.True);
        Assert.That(receipt.Mutes, Is.EqualTo(new[] { new MutedView(Felix, "Felix", "Black") }));
        await tomsTabs.Received(1).MutesChanged(Arg.Is<IReadOnlyList<MutedView>>(list => list.Count == 1));
    }

    [Test]
    public async Task Report_WhenTheRoomsChatCantBeRead_IsFiledWithout()
    {
        _room.RecentChat().ThrowsAsync(new TimeoutException());
        _reports.FileAsync(default, default, default, default, default!, default!, default!, default, default, default)
            .ReturnsForAnyArgs(new ReportOutcome(false, false, []));
        var hub = Hub();
        await hub.EnterWorld("tabby");

        await hub.Report(Felix, "Spam", null, alsoMute: false);

        await _reports.Received(1).FileAsync(
            Tom.Id, Felix, ReportReason.Spam, null, "tabby", "tabby/town-square",
            Arg.Is<IReadOnlyList<ChatLine>>(chat => chat.Count == 0), false, false, Arg.Any<CancellationToken>());
    }

    [Test]
    public async Task Report_WhenWhoIsInTheRoomCantBeRead_StillFilesTheRoomsChat()
    {
        _room.RecentChat().Returns([new ChatView(Felix, "meanie", DateTimeOffset.UnixEpoch)]);
        _room.CatsHere().ThrowsAsync(new TimeoutException());
        _reports.FileAsync(default, default, default, default, default!, default!, default!, default, default, default)
            .ReturnsForAnyArgs(new ReportOutcome(false, false, []));
        var hub = Hub();
        await hub.EnterWorld("tabby");

        await hub.Report(Felix, "MeanChat", null, alsoMute: false);

        await _reports.Received(1).FileAsync(
            Tom.Id, Felix, ReportReason.MeanChat, null, "tabby", "tabby/town-square",
            Arg.Is<IReadOnlyList<ChatLine>>(chat => chat.Count == 1), false, false, Arg.Any<CancellationToken>());
    }

    [Test]
    public async Task Report_AlsoMutingACatMutedAlready_TellsNoTab()
    {
        _room.RecentChat().Returns([]);
        _room.CatsHere().Returns([]);
        _reports.FileAsync(default, default, default, default, default!, default!, default!, default, default, default)
            .ReturnsForAnyArgs(new ReportOutcome(true, false, [new MutedPlayer(Felix, "Felix", FurColor.Black)]));
        var hub = Hub();
        await hub.EnterWorld("tabby");
        var tomsTabs = Substitute.For<IGameClient>();
        _clients.User(Tom.Id.ToString()).Returns(tomsTabs);

        var receipt = await hub.Report(Felix, "Spam", null, alsoMute: true);

        Assert.That(receipt.Muted, Is.True);
        await tomsTabs.DidNotReceiveWithAnyArgs().MutesChanged(default!);
    }

    [TestCase("Rude")]
    [TestCase("1")]
    [TestCase("MeanChat, Spam")]
    [TestCase("meanchat")]
    public async Task Report_AReasonNotOnTheList_IsRefused(string reason)
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.Report(Felix, reason, null, alsoMute: false));

        Assert.That(refused!.Message, Is.EqualTo("Pick a reason."));
        await _reports.DidNotReceiveWithAnyArgs().FileAsync(default, default, default, default, default!, default!, default!, default, default, default);
    }

    [Test]
    public async Task Report_FromNoRoom_IsRefused()
    {
        var hub = Hub();

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.Report(Felix, "Spam", null, alsoMute: false));

        Assert.That(refused!.Message, Is.EqualTo("You can only report a cat from a room."));
        await _reports.DidNotReceiveWithAnyArgs().FileAsync(default, default, default, default, default!, default!, default!, default, default, default);
    }

    [Test]
    public async Task Report_ARuleBroken_IsThePlayersMessage()
    {
        _room.RecentChat().Returns([]);
        _room.CatsHere().Returns([]);
        _reports.FileAsync(default, default, default, default, default!, default!, default!, default, default, default)
            .ThrowsAsyncForAnyArgs(new DomainException("You can't report yourself."));
        var hub = Hub();

        var refused = await Assert.ThrowsAsync<HubException>(async () =>
        {
            await hub.EnterWorld("tabby");
            await hub.Report(Tom.Id, "Spam", null, alsoMute: false);
        });

        Assert.That(refused!.Message, Is.EqualTo("You can't report yourself."));
    }

    [Test]
    public async Task Say_WhileMuted_IsRefusedWithWhyAndUntilWhen_AndTheRoomHearsNothing()
    {
        var mute = new Sanction("Rude in chat", DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddHours(1), Felix);
        _moderation.StandingAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(new Standing(null, mute));
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.Say("hello"));

        Assert.That(refused!.Message, Is.EqualTo(mute.SaysMuted()));
        await _room.DidNotReceiveWithAnyArgs().Say(default, default!);
    }

    [Test]
    public async Task GiveTour_WhileMuted_IsRefusedAsChatIs_AndTheRoomHearsNothing()
    {
        var mute = new Sanction("Rude in chat", DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddHours(1), Felix);
        _moderation.StandingAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(new Standing(null, mute));
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.GiveTour());

        Assert.That(refused!.Message, Is.EqualTo(mute.SaysMuted()));
        await _room.DidNotReceiveWithAnyArgs().GiveTour(default);
    }

    [Test]
    public async Task GiveTour_GoesToTheRoom_WhoseRefusal_TooSoonOrNoTourHere_IsThePlayersMessage()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");
        await hub.GiveTour();
        _room.GiveTour(Tom.Id).ThrowsAsync(new GameRuleException("Not so fast: one tour every ten seconds."));

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.GiveTour());

        await _room.Received(2).GiveTour(Tom.Id);
        Assert.That(refused!.Message, Is.EqualTo("Not so fast: one tour every ten seconds."));
    }

    [Test]
    public async Task Say_WhenNotMuted_GoesToTheRoom()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");

        await hub.Say("hello");

        await _room.Received(1).Say(Tom.Id, "hello");
    }

    [Test]
    public async Task Moderate_ByANonAdmin_IsRefused_AndNobodyIsTold()
    {
        _moderation.ModerateAsync(Tom.Id, Felix, Arg.Any<ModerationRequest>(), Arg.Any<CancellationToken>())
            .ThrowsAsync(new DomainException(Moderator.OnlyAdmins));
        var hub = Hub();

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.Moderate(Felix, "ban", "Spam", "permanent"));

        Assert.That(refused!.Message, Is.EqualTo(Moderator.OnlyAdmins));
        _ = _effects.DidNotReceiveWithAnyArgs().AppliedAsync(default, default, default!);
    }

    [Test]
    public async Task Moderate_WithAnUnknownActionOrLength_IsRefused_BeforeAnythingIsSaved()
    {
        var hub = Hub();

        await Assert.ThrowsAsync<HubException>(() => hub.Moderate(Felix, "banish", "Spam", null));
        await Assert.ThrowsAsync<HubException>(() => hub.Moderate(Felix, "mute", "Spam", "permanent"));
        await Assert.ThrowsAsync<HubException>(() => hub.Moderate(Felix, "ban", "Spam", "1h"));

        _ = _moderation.DidNotReceiveWithAnyArgs().ModerateAsync(default, default, default!, default);
    }

    [Test]
    public async Task Moderate_ByAnAdmin_SavesTellsThePlayer_AndReturnsTheCardWithItsStanding()
    {
        var ban = new Sanction("Spam", DateTimeOffset.UtcNow, null, Tom.Id);
        var after = new Standing(ban, null);
        _moderation.IsAdmin(Tom.Id).Returns(true);
        _moderation.ModerateAsync(Tom.Id, Felix, Arg.Any<ModerationRequest>(), Arg.Any<CancellationToken>()).Returns(after);
        _moderation.StandingAsync(Felix, Arg.Any<CancellationToken>()).Returns(after);
        _friends.GetAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.None));
        var hub = Hub();

        var card = await hub.Moderate(Felix, "ban", "Spam", "permanent");

        await _moderation.Received(1).ModerateAsync(
            Tom.Id, Felix, new ModerationRequest(ModerationAction.Ban, "Spam", null), Arg.Any<CancellationToken>());
        await _effects.Received(1).AppliedAsync(Felix, ModerationAction.Ban, after);
        Assert.That(card.Moderation, Is.EqualTo(new CardModerationView(false, new SanctionView("Spam", null), null)));
    }

    [Test]
    public async Task Moderate_Rename_ShowsItAtOnceLikeThePlayersOwn()
    {
        _moderation.IsAdmin(Tom.Id).Returns(true);
        _moderation.ModerateAsync(Tom.Id, Felix, Arg.Any<ModerationRequest>(), Arg.Any<CancellationToken>())
            .Returns(Standing.None);
        var home = HomeOf(Felix);
        _friends.GetAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Nicer Name", FurColor.Black, FriendState.None));
        _friends.ListAsync(Felix, Arg.Any<CancellationToken>()).Returns([]);
        var hub = Hub();

        var card = await hub.Moderate(Felix, "rename", "Nicer Name", null);

        await _moderation.Received(1).ModerateAsync(
            Tom.Id, Felix, new ModerationRequest(ModerationAction.Rename, "Nicer Name", null), Arg.Any<CancellationToken>());
        Assert.That(card.DisplayName, Is.EqualTo("Nicer Name"));
        // Felix's own room (none here) and home are told, even though Felix, not Tom, was renamed.
        await home.Received(1).Rename(Felix, "Nicer Name");
    }

    [Test]
    public async Task BanNetworks_BansThem_TellsTheirTabs_AndTheCardShowsThem()
    {
        _addresses = ClientAddresses.WithKey(new string('k', ClientAddresses.MinKeyLength));
        var key = new string('a', 64);
        var ban = new Sanction("Spam", DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddHours(24), Tom.Id);
        _moderation.IsAdmin(Tom.Id).Returns(true);
        _networks.BanAsync(Tom.Id, Felix, Arg.Any<IReadOnlyCollection<string>>(), TimeSpan.FromHours(24), Arg.Any<CancellationToken>())
            .Returns(Task.FromResult<IReadOnlyList<BannedAddress>>([new BannedAddress(key, "aaaaaaaa", ban)]));
        _networks.RecentOfAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(Task.FromResult<IReadOnlyList<RecentAddress>>([new RecentAddress(key, "aaaaaaaa", 3, ban.Since, ban, BannedWithIt: true)]));
        _friends.GetAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.None));
        var hub = Hub();

        var card = await hub.BanNetworks(Felix, [key], "24h");

        await _networks.Received(1).BanAsync(
            Tom.Id, Felix, Arg.Is<IReadOnlyCollection<string>>(keys => keys.SequenceEqual(new[] { key })), TimeSpan.FromHours(24),
            Arg.Any<CancellationToken>());
        await _effects.Received(1).NetworksBannedAsync(Arg.Is<IReadOnlyList<BannedAddress>>(b => b.Single().AddressHash == key));
        Assert.That(card.Moderation?.Networks,
            Is.EqualTo(new[] { new NetworkView(key, "aaaaaaaa", 3, ban.Since, new SanctionView("Spam", ban.Until), BannedWithIt: true) }));
    }

    [Test]
    public async Task BanNetworks_ForGood_OrWithNetworkBansOff_IsRefused()
    {
        _moderation.IsAdmin(Tom.Id).Returns(true);
        var key = new string('a', 64);

        var off = await Assert.ThrowsAsync<HubException>(() => Hub().BanNetworks(Felix, [key], "24h"));
        Assert.That(off!.Message, Does.Contain("off"));

        _addresses = ClientAddresses.WithKey(new string('k', ClientAddresses.MinKeyLength));
        var forGood = await Assert.ThrowsAsync<HubException>(() => Hub().BanNetworks(Felix, [key], "permanent"));
        Assert.That(forGood!.Message, Does.Contain("a day or a week"));
        await _networks.DidNotReceiveWithAnyArgs().BanAsync(default, default, default!, default, default);
        await _effects.DidNotReceiveWithAnyArgs().NetworksBannedAsync(default!);
    }

    [Test]
    public async Task LiftNetworkBans_LiftsTheCatsNetworks_AndThisPodLetsThemIn()
    {
        _addresses = ClientAddresses.WithKey(new string('k', ClientAddresses.MinKeyLength));
        var key = new string('b', 64);
        _moderation.IsAdmin(Tom.Id).Returns(true);
        _networks.LiftOfPlayerAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(Task.FromResult<IReadOnlyList<string>>([key]));
        _friends.GetAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.None));

        await Hub().LiftNetworkBans(Felix);

        _effects.Received(1).NetworksLifted(Arg.Is<IReadOnlyList<string>>(lifted => lifted.Single() == key));
    }

    [Test]
    public async Task GetPlayerCard_ShowsTheCatsStanding_OnlyToAnAdmin()
    {
        _friends.GetAsync(Tom.Id, Felix, Arg.Any<CancellationToken>())
            .Returns(new PlayerRelation(Felix, "Felix", FurColor.Black, FriendState.None));
        var until = DateTimeOffset.UtcNow.AddHours(1);
        _moderation.StandingAsync(Felix, Arg.Any<CancellationToken>())
            .Returns(new Standing(null, new Sanction("Rude", DateTimeOffset.UtcNow, until, Guid.NewGuid())));
        var hub = Hub();

        Assert.That((await hub.GetPlayerCard(Felix)).Moderation, Is.Null, "not an admin");

        _moderation.IsAdmin(Tom.Id).Returns(true);
        Assert.That((await hub.GetPlayerCard(Felix)).Moderation,
            Is.EqualTo(new CardModerationView(false, null, new SanctionView("Rude", until))));

        _moderation.IsAdmin(Felix).Returns(true);
        Assert.That((await hub.GetPlayerCard(Felix)).Moderation?.IsAdmin, Is.True, "another admin: not to be moderated");
    }

    [Test]
    public async Task Say_ReadsTheMuteFromThePodsStanding_NotTheDatabaseEveryLine()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");

        await hub.Say("hello");
        await hub.Say("again");

        await _moderation.Received(1).StandingAsync(Tom.Id, Arg.Any<CancellationToken>());
    }

    [Test]
    public async Task SawWarning_ThatCantBeSaved_SaysWhy()
    {
        var id = Guid.NewGuid();
        _moderation.SawWarningAsync(Tom.Id, id, Arg.Any<CancellationToken>())
            .ThrowsAsync(new DomainException("That changed just now. Try again."));
        var hub = Hub();

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.SawWarning(id));

        Assert.That(refused!.Message, Is.EqualTo("That changed just now. Try again."));
    }

    [Test]
    public async Task GetWarnings_HandsOverTheWarningsNotSeenYet()
    {
        var id = Guid.NewGuid();
        _moderation.WarningsAsync(Tom.Id, Arg.Any<CancellationToken>())
            .Returns(new List<PendingWarning> { new(id, "Be nice.", DateTimeOffset.UtcNow) });
        var hub = Hub();

        Assert.That(await hub.GetWarnings(), Is.EqualTo(new[] { new WarningView(id, "Be nice.") }));
    }

    private ISurfRideGrain SurfGrain()
    {
        var surf = Substitute.For<ISurfRideGrain>();
        _grains.GetGrain<ISurfRideGrain>(Tom.Id, null).Returns(surf);
        return surf;
    }

    private IFlightGrain FlightGrain()
    {
        var flight = Substitute.For<IFlightGrain>();
        _grains.GetGrain<IFlightGrain>(Tom.Id, null).Returns(flight);
        return flight;
    }

    /// <summary>The jetpack is taken only where it stands; anywhere else no flight is touched.</summary>
    [Test]
    public async Task FlyingAwayFromTheJetpack_IsRefused()
    {
        var flight = FlightGrain();
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var start = await Assert.ThrowsAsync<HubException>(() => hub.StartFlight());

        Assert.That(start!.Message, Is.EqualTo("The jetpack is on top of the Lighthouse."));
        await flight.DidNotReceiveWithAnyArgs().Start();
    }

    /// <summary>By the jetpack a flight starts (its number back), its moves go to that flight, and its end says what the grain counted and paid.</summary>
    [Test]
    public async Task FlyingTheJetpack_GoesToThePlayersFlight_WhichPaysIt()
    {
        var flight = FlightGrain();
        flight.Start().Returns(77);
        flight.Move(77, Arg.Any<IReadOnlyList<int>>()).Returns(true);
        flight.Finish(77, 900).Returns(new FlightPaid(61, 20, 1, false));
        var hub = Hub(TableInTheSquare(PropKinds.BeaconJetpack));
        await hub.EnterWorld("tabby");

        var number = await hub.StartFlight();
        var going = await hub.FlightMoves(number, [0, 5, 30, 4]);
        var paid = await hub.FinishFlight(number, 900);

        await flight.Received(1).Move(77, Arg.Is<IReadOnlyList<int>>(m => m.SequenceEqual(new[] { 0, 5, 30, 4 })));
        Assert.Multiple(() =>
        {
            Assert.That(going, Is.True);
            Assert.That(paid, Is.EqualTo(new FlightPaidView(20, Tom.Coins, 61, 1, false, false)));
        });
        await _players.DidNotReceiveWithAnyArgs().EarnCoinsAsync(default, default, default);
    }

    /// <summary>A flight the grain ended while the tab was away was paid then: finishing it says so and pays nothing more.</summary>
    [Test]
    public async Task FinishingAFlightThatWasEndedWhileAway_SaysWhatItPaid_AndPaysNoMore()
    {
        var flight = FlightGrain();
        flight.Finish(5, Arg.Any<int>()).Returns(new FlightPaid(50, 25, 1, false, AlreadyPaid: true));
        var hub = Hub(TableInTheSquare(PropKinds.BeaconJetpack));
        await hub.EnterWorld("tabby");

        var paid = await hub.FinishFlight(5, 900);

        Assert.That(paid, Is.EqualTo(new FlightPaidView(25, Tom.Coins, 50, 1, false, true)));
        await _players.DidNotReceiveWithAnyArgs().EarnCoinsAsync(default, default, default);
    }

    /// <summary>A flight the grain doesn't know ended with the pod it was on (an update): the player is told so. Moves a flight refuses are refused in its words.</summary>
    [Test]
    public async Task AFlightThatEndedWithItsPod_IsSaidToHaveBeenUpdated_AndMovesItRefuses_AreRefused()
    {
        var flight = FlightGrain();
        flight.Finish(Arg.Any<int>(), Arg.Any<int>()).Returns((FlightPaid?)null);
        flight.Move(Arg.Any<int>(), Arg.Any<IReadOnlyList<int>>()).ThrowsAsync(new GameRuleException("Moves come in twos."));
        var hub = Hub(TableInTheSquare(PropKinds.BeaconJetpack));
        await hub.EnterWorld("tabby");

        var finish = await hub.FinishFlight(3, 100);
        var moves = await Assert.ThrowsAsync<HubException>(() => hub.FlightMoves(3, [1]));

        Assert.Multiple(() =>
        {
            Assert.That(finish, Is.EqualTo(new FlightPaidView(0, Tom.Coins, 0, 0, false, true, Updated: true)));
            Assert.That(moves!.Message, Is.EqualTo("Moves come in twos."));
        });
        await _players.DidNotReceiveWithAnyArgs().EarnCoinsAsync(default, default, default);
    }

    /// <summary>Surfing starts only from a room with the surf spot; anywhere else the run is not touched.</summary>
    [Test]
    public async Task SurfingAwayFromTheSurfSpot_IsRefused()
    {
        var surf = SurfGrain();
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var start = await Assert.ThrowsAsync<HubException>(() => hub.StartSurfing("freestyle"));

        Assert.That(start!.Message, Is.EqualTo("The surf spot is at Sunny Cove."));
        await surf.DidNotReceiveWithAnyArgs().Start(default);
    }

    [Test]
    public async Task AWayToSurfThatIsntOne_IsRefused()
    {
        var surf = SurfGrain();
        var hub = Hub(TableInTheSquare(PropKinds.CoveSurfSpot));
        await hub.EnterWorld("tabby");

        var start = await Assert.ThrowsAsync<HubException>(() => hub.StartSurfing("tubing"));

        Assert.That(start!.Message, Is.EqualTo("That isn't a way to surf."));
        await surf.DidNotReceiveWithAnyArgs().Start(default);
    }

    /// <summary>At the spot a run starts (its number back), its moves go to that run, and its end says what the grain counted and paid.</summary>
    [Test]
    public async Task SurfingAtTheSurfSpot_GoesToThePlayersRun_WhichPaysIt()
    {
        var surf = SurfGrain();
        surf.Start((int)Domain.Surf.SurfMode.Competition).Returns(77);
        surf.Move(77, Arg.Any<IReadOnlyList<int>>()).Returns(true);
        surf.FinishPaid(77, 500).Returns(new SurfPaid(1234, 40, 2, false, 0));
        var hub = Hub(TableInTheSquare(PropKinds.CoveSurfSpot));
        await hub.EnterWorld("tabby");

        var run = await hub.StartSurfing("competition");
        var going = await hub.SurfMoves(run, [0, 480, 240, 0, 10, 500, 260, 2]);
        var paid = await hub.FinishSurfing(run, 500);

        await surf.Received(1).Move(77, Arg.Is<IReadOnlyList<int>>(m => m.SequenceEqual(new[] { 0, 480, 240, 0, 10, 500, 260, 2 })));
        Assert.Multiple(() =>
        {
            Assert.That(run, Is.EqualTo(77));
            Assert.That(going, Is.True);
            Assert.That(paid, Is.EqualTo(new SurfPaidView(40, Tom.Coins, 1234, 2, false, false)));
        });
    }

    /// <summary>A run the grain ended while the tab was away (it went unheard) was paid then: finishing it says so and pays nothing more.</summary>
    [Test]
    public async Task FinishingARunThatWasEndedWhileAway_SaysWhatItPaid_AndPaysNoMore()
    {
        var surf = SurfGrain();
        surf.FinishPaid(5, Arg.Any<int>()).Returns(new SurfPaid(300, 30, 0, false, 0, AlreadyPaid: true));
        var hub = Hub(TableInTheSquare(PropKinds.CoveSurfSpot));
        await hub.EnterWorld("tabby");

        var paid = await hub.FinishSurfing(5, 900);

        Assert.That(paid, Is.EqualTo(new SurfPaidView(30, Tom.Coins, 300, 0, false, true)));
        await _players.DidNotReceiveWithAnyArgs().EarnCoinsAsync(default, default, default);
    }

    /// <summary>A run the grain doesn't know ended with the pod it was on (an update): the player is told so.</summary>
    [Test]
    public async Task FinishingARunThatEndedWithItsPod_SaysTheGameWasUpdated_AndPaysNothing()
    {
        var surf = SurfGrain();
        surf.FinishPaid(Arg.Any<int>(), Arg.Any<int>()).Returns((SurfPaid?)null);
        var hub = Hub(TableInTheSquare(PropKinds.CoveSurfSpot));
        await hub.EnterWorld("tabby");

        var finish = await hub.FinishSurfing(3, 100);

        Assert.That(finish, Is.EqualTo(new SurfPaidView(0, Tom.Coins, 0, 0, false, true, Updated: true)));
        await _players.DidNotReceiveWithAnyArgs().EarnCoinsAsync(default, default, default);
    }

    /// <summary>Moves the run refuses (too many) come back as the hub's message.</summary>
    [Test]
    public async Task MovesTheRunRefuses_AreSaidSo()
    {
        var surf = SurfGrain();
        surf.Move(Arg.Any<int>(), Arg.Any<IReadOnlyList<int>>()).ThrowsAsync(new GameRuleException("That's a lot of surfing. Ride it out."));
        var hub = Hub(TableInTheSquare(PropKinds.CoveSurfSpot));
        await hub.EnterWorld("tabby");

        var moves = await Assert.ThrowsAsync<HubException>(() => hub.SurfMoves(1, [0, 480, 240, 0]));

        Assert.That(moves!.Message, Is.EqualTo("That's a lot of surfing. Ride it out."));
    }

    /// <summary>A dropped connection leaves the run going (the tab may come back to it): closing does not end or pay it.</summary>
    [Test]
    public async Task ADroppedConnection_LeavesTheRunGoing()
    {
        var surf = SurfGrain();
        surf.Start(Arg.Any<int>()).Returns(5);
        var hub = Hub(TableInTheSquare(PropKinds.CoveSurfSpot));
        await hub.EnterWorld("tabby");
        await hub.StartSurfing("freestyle");

        await hub.OnDisconnectedAsync(null);

        await surf.DidNotReceiveWithAnyArgs().FinishPaid(default, default);
        await _players.DidNotReceiveWithAnyArgs().EarnCoinsAsync(default, default, default);
    }

    private IDjMixGrain MixGrain()
    {
        var mix = Substitute.For<IDjMixGrain>();
        _grains.GetGrain<IDjMixGrain>(Tom.Id, null).Returns(mix);
        return mix;
    }

    private IHerdingGrain HerdingGrain()
    {
        var herd = Substitute.For<IHerdingGrain>();
        _grains.GetGrain<IHerdingGrain>(Tom.Id, null).Returns(herd);
        return herd;
    }

    /// <summary>Frogs are herded only at the pen: a round started or finished anywhere else is refused, and not touched.</summary>
    [Test]
    public async Task HerdingAwayFromThePen_IsRefused_AndLeavesTheRoundAlone()
    {
        var herd = HerdingGrain();
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var start = await Assert.ThrowsAsync<HubException>(() => hub.StartHerding());
        var finish = await Assert.ThrowsAsync<HubException>(() => hub.FinishHerding(10, 80));

        Assert.Multiple(() =>
        {
            Assert.That(start!.Message, Is.EqualTo("Frogs are herded at the pen in the Pet Park."));
            Assert.That(finish!.Message, Is.EqualTo("Frogs are herded at the pen in the Pet Park."));
        });
        await herd.DidNotReceiveWithAnyArgs().StartRun(default);
        await herd.DidNotReceiveWithAnyArgs().FinishPaid(default, default, default);
    }

    [Test]
    public async Task HerdingAtThePen_GoesToThePlayersRound_AndSaysWhatItPaid_AndThePlayersCoinsNow()
    {
        var herd = HerdingGrain();
        herd.FinishPaid(0, 7, 55).Returns(38);
        _players.FindAsync(Tom.Id, Arg.Any<CancellationToken>()).Returns(Tom with { Coins = 78 });
        var hub = Hub(TableInTheSquare(PropKinds.PetParkHerdingPen));
        await hub.EnterWorld("tabby");

        await hub.StartHerding();
        var paid = await hub.FinishHerding(7, 55);

        await herd.Received(1).StartRun(0);
        await herd.Received(1).FinishPaid(0, 7, 55);
        // The grain paid already.
        await _players.DidNotReceiveWithAnyArgs().EarnCoinsAsync(default, default, default);
        Assert.That(paid, Is.EqualTo(new CartRunPaidView(38, 78)));
    }

    [Test]
    public async Task AGameWithAPagesNumber_IsStartedAndEndedByIt()
    {
        var herd = HerdingGrain();
        herd.FinishPaid(77, 7, 55).Returns(38);
        var hub = Hub(TableInTheSquare(PropKinds.PetParkHerdingPen));
        await hub.EnterWorld("tabby");

        await hub.StartGame("herding", 77);
        var paid = await hub.FinishGame("herding", 77, 7, 55);
        var unknown = await Assert.ThrowsAsync<HubException>(() => hub.StartGame("chess", 1));

        await herd.Received(1).StartRun(77);
        Assert.That(paid.Coins, Is.EqualTo(38));
        Assert.That(unknown!.Message, Is.EqualTo("That isn't a game."));
    }

    /// <summary>Only a cat in the DJ booth's room records: a song's loops and its end are refused anywhere else, and the song is not touched.</summary>
    [Test]
    public async Task MixingAwayFromTheDjBooth_IsRefused_AndLeavesTheSongAlone()
    {
        var mix = MixGrain();
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var start = await Assert.ThrowsAsync<HubException>(() => hub.StartMixing());
        var loops = await Assert.ThrowsAsync<HubException>(() => hub.MixLoops(3));
        var finish = await Assert.ThrowsAsync<HubException>(() => hub.FinishMixing());

        Assert.Multiple(() =>
        {
            Assert.That(start!.Message, Is.EqualTo("The DJ booth is in the Night Club."));
            Assert.That(loops!.Message, Is.EqualTo("The DJ booth is in the Night Club."));
            Assert.That(finish!.Message, Is.EqualTo("The DJ booth is in the Night Club."));
        });
        await mix.DidNotReceiveWithAnyArgs().StartRun(default);
        await mix.DidNotReceiveWithAnyArgs().Play(default);
        await mix.DidNotReceiveWithAnyArgs().FinishPaid(default);
    }

    [Test]
    public async Task MixingAtTheDjBooth_GoesToThePlayersSong_AndPaysWhatItEarned()
    {
        var mix = MixGrain();
        mix.FinishPaid(0).Returns(0);
        var hub = Hub(TableInTheSquare(PropKinds.ClubDjStage));
        await hub.EnterWorld("tabby");

        await hub.StartMixing();
        await hub.MixLoops(2);
        var paid = await hub.FinishMixing();

        await mix.Received(1).StartRun(0);
        await mix.Received(1).Play(2);
        Assert.That(paid.Coins, Is.Zero);
    }

    /// <summary>A cat that walks out of the booth's room stops its song there: nothing it claims to play counts after.</summary>
    [Test]
    public async Task GoingThroughADoor_OutOfTheDjBoothsRoom_StopsTheSong()
    {
        var mix = MixGrain();
        var hub = Hub(TableInTheSquare(PropKinds.ClubDjStage));
        await hub.EnterWorld("tabby");
        _room.LeaveThrough(Tom.Id, Connection, "cafe").Returns(new DoorTarget("cafe", "town-square"));

        await hub.GoThroughDoor("cafe");

        await mix.Received(1).Play(0);
    }

    [Test]
    public async Task GoingToAnotherRoom_OutOfTheDjBoothsRoom_StopsTheSong()
    {
        var mix = MixGrain();
        var hub = Hub(TableInTheSquare(PropKinds.ClubDjStage));
        await hub.EnterWorld("tabby");

        await hub.GoToRoom("cafe");

        await mix.Received(1).Play(0);
    }

    [Test]
    public async Task ATabClosing_InTheDjBoothsRoom_StopsTheSong_EvenWhenTheRoomCannotAnswer()
    {
        var mix = MixGrain();
        var hub = Hub(TableInTheSquare(PropKinds.ClubDjStage));
        await hub.EnterWorld("tabby");
        _room.Leave(Tom.Id, Connection).ThrowsAsync(new TimeoutException());

        try
        {
            await hub.OnDisconnectedAsync(null);
        }
        catch (TimeoutException)
        {
            // Whether the failure surfaces doesn't matter; that the song stops does.
        }

        await mix.Received(1).Play(0);
    }

    [Test]
    public async Task LeavingARoomWithoutTheBooth_LeavesTheMixerAsleep()
    {
        var mix = MixGrain();
        var hub = Hub();
        await hub.EnterWorld("tabby");

        await hub.GoToRoom("cafe");
        await hub.OnDisconnectedAsync(null);

        await mix.DidNotReceiveWithAnyArgs().Play(default);
    }

    private const string SlideRun3 = "tabby/town-square#slide:town-square:3";

    private static SlideAnswer Slide(params SlidePaid[] paid) => new(new SlideView(3, 3, "waiting", [], [], 0, 0, 0), paid);

    private ISlideRaceGrain SlideGrain()
    {
        var run = Substitute.For<ISlideRaceGrain>();
        _grains.GetGrain<ISlideRaceGrain>(SlideRun3, null).Returns(run);
        run.Sit(default, default!, default, default!).ReturnsForAnyArgs(Slide());
        run.Look(default).ReturnsForAnyArgs(Slide());
        run.Steer(default, default, default).ReturnsForAnyArgs(Slide());
        run.Leave(default, default!).ReturnsForAnyArgs(Slide());
        return run;
    }

    /// <summary>The start of run 3 of the Alpine Slide (three sleds) stands in Town Square: Tom sits on one, and the room is told.</summary>
    [Test]
    public async Task SitAtSlide_AtARunsStart_SitsOnItsSleds_AndTellsTheRoom()
    {
        var run = SlideGrain();
        var hub = Hub(TableInTheSquare(PropKinds.PeaksSlideStart3));
        await hub.EnterWorld("tabby");

        await hub.SitAtSlide(3);

        await run.Received(1).Sit(Tom.Id, "Tom", 3, Connection);
        await _clients.OthersInGroup("tabby/town-square").Received(1).SlideChanged(3);
    }

    [Test]
    public async Task SitAtSlide_AtARunThatDoesntStartHere_IsRefused_AndSitsNowhere()
    {
        var run = SlideGrain();
        var hub = Hub(TableInTheSquare(PropKinds.PeaksSlideStart3));
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.SitAtSlide(1));

        Assert.That(refused!.Message, Is.EqualTo("The Alpine Slide starts at Scratching Peaks."));
        await run.DidNotReceiveWithAnyArgs().Sit(default, default!, default, default!);
    }

    /// <summary>Only steering reaches the race: which keys, from which tick. Where the sled is, the server works out.</summary>
    [Test]
    public async Task SteerOnSlide_SendsTheKeysAndTheTick_ToTheRaceTomSitsIn()
    {
        var run = SlideGrain();
        var hub = Hub(TableInTheSquare(PropKinds.PeaksSlideStart3));
        await hub.EnterWorld("tabby");
        await hub.SitAtSlide(3);

        await hub.SteerOnSlide(-2, 140);

        await run.Received(1).Steer(Tom.Id, -2, 140);
    }

    /// <summary>The run's grain pays each final place once, itself; the hub only tells Tom his coins after, and pays nothing twice.</summary>
    [Test]
    public async Task LookAtSlide_TellsThePlayerItsCoins_WhenTheRunPaidIt_AndPaysNothingItself()
    {
        var run = SlideGrain();
        run.Look(Tom.Id).Returns(Slide(new SlidePaid(Felix, 1, 20, 220), new SlidePaid(Tom.Id, 2, 10, 110)));
        var hub = Hub(TableInTheSquare(PropKinds.PeaksSlideStart3));
        await hub.EnterWorld("tabby");
        await hub.SitAtSlide(3);

        var screen = await hub.LookAtSlide();

        Assert.That(screen.TotalCoins, Is.EqualTo(110));
        await _players.DidNotReceiveWithAnyArgs().EarnCoinsAsync(default, default, default);
    }

    [Test]
    public async Task SteerOnSlide_FromATabThatIsNoLongerTheCurrentOne_IsRefused()
    {
        var run = SlideGrain();
        var hub = Hub(TableInTheSquare(PropKinds.PeaksSlideStart3));
        await hub.EnterWorld("tabby");
        await hub.SitAtSlide(3);
        _session.IsCurrent(Connection).Returns(false);

        await Assert.ThrowsAsync<HubException>(() => hub.SteerOnSlide(1, 10));

        await run.DidNotReceiveWithAnyArgs().Steer(default, default, default);
    }

    [Test]
    public async Task AClosedTab_GetsUpFromTheSlide()
    {
        var run = SlideGrain();
        var hub = Hub(TableInTheSquare(PropKinds.PeaksSlideStart3));
        await hub.EnterWorld("tabby");
        await hub.SitAtSlide(3);

        await hub.OnDisconnectedAsync(null);

        await run.Received(1).Leave(Tom.Id, Connection);
    }

    [Test]
    public async Task LookAtSlide_OffTheSlide_IsRefused()
    {
        var hub = Hub();
        await hub.EnterWorld("tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.LookAtSlide());

        Assert.That(refused!.Message, Is.EqualTo("You aren't on the Alpine Slide."));
    }

    private GameHub Hub(TimeProvider? time = null, ILogger<GameHub>? logger = null) => Hub(FixedRoomLibrary.Starting(), time, logger);

    private GameHub Hub(IRoomLibrary rooms, TimeProvider? time = null, ILogger<GameHub>? logger = null, string connection = Connection)
    {
        var context = Substitute.For<HubCallerContext>();
        context.ConnectionId.Returns(connection);
        context.User.Returns(PlayerClaims.For(Tom));
        context.Items.Returns(new ConnectionItems());
        context.ConnectionAborted.Returns(CancellationToken.None);
        var metrics = new GameMetrics(_services.GetRequiredService<IMeterFactory>());
        return new GameHub(
            _grains, _players, _friends, _shop, rooms, _homes, _moderation, _effects,
            new StandingCache(_services.GetRequiredService<IServiceScopeFactory>(), TimeProvider.System), _networks, _addresses,
            _mutes, _reports, _foraging, _pets,
            _heartbeat, time ?? TimeProvider.System, metrics, logger ?? NullLogger<GameHub>.Instance)
        {
            Context = context,
            Groups = Substitute.For<IGroupManager>(),
            Clients = _clients = Substitute.For<IHubCallerClients<IGameClient>>(),
        };
    }

    // Records the level of everything logged, so a test can tell an ordinary refusal (Debug) from a real failure
    // (Warning) without a logging test package.
    private sealed class RecordingLogger : ILogger<GameHub>
    {
        public List<LogLevel> Levels { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Levels.Add(logLevel);
    }
}
