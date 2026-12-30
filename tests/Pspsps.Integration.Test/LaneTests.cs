using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Orleans.Core.Internal;
using Pspsps.Application.Abstractions;
using Pspsps.Application.Friends;
using Pspsps.Application.Homes;
using Pspsps.Application.Moderation;
using Pspsps.Application.Players;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Moderation;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;
using Pspsps.Domain.Worlds;
using Pspsps.Server.Game;
using Pspsps.Server.Hubs;
using Pspsps.Server.Moderation;
using LaneRoomRule = Pspsps.Domain.Homes.LaneRoom;
using static Pspsps.Integration.Test.PlayerServiceTests;

namespace Pspsps.Integration.Test;

/// <summary>Cat Homes Lane against PostgreSQL and the real hub: a small lane of three plots, published for these tests alone.</summary>
public sealed class LaneTests
{
    private const string LaneRoom = "test-lane";
    private static readonly string[] Plots = ["test-1", "test-2", "test-3"];

    private static GameFactory Game => PostgresFixture.Game;

    private static ILaneService Lane => Game.Get<ILaneService>();

    private static Position[] House(double x) => [new(x - 2, 2), new(x + 2, 2), new(x + 2, 6), new(x - 2, 6)];

    private static readonly RoomLayout Layout = new("Test Lane", 24, 20, new Position(0, -8), 60)
    {
        Place = new WorldPlace(0, 0),
        Plots = [.. Plots.Select((id, i) => new HomePlot(id, new Position((i - 1) * 7, 4)))],
        Blocked = [House(-7), House(0), House(7)],
    };

    [SetUp]
    public async Task PublishTheLane()
    {
        await TakeAwayAsync();
        var db = Game.Get<IApplicationDbContext>();
        // The plots are these tests' cats': another test's may be in a world still.
        await db.Homes.ExecuteUpdateAsync(home => home.SetProperty(h => h.Visitors, HomeVisitors.Nobody));
        db.RoomVersions.Add(RoomVersion.Published(LaneRoom, Layout, DateTimeOffset.UtcNow));
        // Beside Town Square, for these tests out in the open: every room needs a way on foot from there.
        await PutTheSquareAsync(new WorldPlace(0, 10));
        await db.SaveChangesAsync();
        await RefreshAsync();
    }

    [TearDown]
    public async Task RetireTheLane()
    {
        await TakeAwayAsync();
        await PutTheSquareAsync(null);
        await RefreshAsync();
    }

    private static async Task TakeAwayAsync()
    {
        var db = Game.Get<IApplicationDbContext>();
        await db.LanePlots.ExecuteDeleteAsync();
        await db.RoomVersions.Where(version => version.RoomId == LaneRoom).ExecuteDeleteAsync();
    }

    private static Task<int> PutTheSquareAsync(WorldPlace? place)
    {
        var square = RoomLayout.Of(RoomCatalog.Default) with { Place = place };
        return Game.Get<IApplicationDbContext>().RoomVersions
            .Where(version => version.RoomId == RoomCatalog.Default.Id && version.State == RoomVersionState.Published)
            .ExecuteUpdateAsync(version => version.SetProperty(v => v.Layout, square));
    }

    // The lane's grain outlives a test: it looks again, and finds what the database has.
    private static async Task RefreshAsync()
    {
        await Game.Services.GetRequiredService<IRoomLibrary>().RefreshAsync(CancellationToken.None);
        await Grain.Free(Guid.NewGuid());
    }

    private static ILaneGrain Grain => Game.Services.GetRequiredService<IGrainFactory>().GetGrain<ILaneGrain>(ILaneGrain.Key);

    // The house the lane gives <owner>, by itself, within a few looks of theirs coming into a world.
    private static async Task<PlotView> HouseOfAsync(Guid owner)
    {
        for (var i = 0; ; i++)
        {
            if ((await Grain.Current()).FirstOrDefault(plot => plot.OwnerId == owner) is { } house)
            {
                return house;
            }

            Assert.That(i, Is.LessThan(20), "the lane gives them a plot");
            Game.GrainClock.Advance(LaneGrain.Together);
            await Task.Delay(100);
        }
    }

    // A few of the lane's looks, one after another.
    private static async Task LookAsync(TimeSpan apart, int times = 1)
    {
        for (var i = 0; i < times; i++)
        {
            Game.GrainClock.Advance(apart);
            await Task.Delay(250);
        }
    }

    private static async Task<IEnumerable<Guid?>> OwnersAsync() =>
        (await Grain.Current()).Where(plot => plot.OwnerId is not null).Select(plot => plot.OwnerId);

    private static async Task<RoomSnapshot> OutOfTheirHomeAsync(HubConnection hub, Guid owner)
    {
        await hub.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        await HouseOfAsync(owner);
        return await ThroughTheirDoorAsync(hub);
    }

    private static async Task<RoomSnapshot> ThroughTheirDoorAsync(HubConnection hub)
    {
        await hub.InvokeAsync<RoomSnapshot>("GoHome");
        var door = Home.Layout.GetDoor(Home.DoorOut).Spot;
        await hub.InvokeAsync("Move", door.X, door.Z);
        return await hub.InvokeAsync<RoomSnapshot>("GoThroughDoor", Home.DoorOut);
    }

    /// <summary>Wherever in a world the cat is: it did nothing for it.</summary>
    [Test]
    public async Task ANewCat_HasAHouseOnTheLane_AsSoonAsItIsInAWorld()
    {
        var (tom, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;

        await hub.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        var house = await HouseOfAsync(tom.Id);

        Assert.That((house.Plot, house.OwnerName, house.Lit), Is.EqualTo(("test-1", tom.DisplayName, true)));
        Assert.That((await Lane.ListAsync(CancellationToken.None)).Single().OwnerId, Is.EqualTo(tom.Id));
    }

    [TestCase("Friends")]
    [TestCase("Nobody")]
    public async Task AHomeNotOpenToAnyone_HasNoHouse_FromTheMomentItIsClosed_AndGetsItBackAsItWas(string visitors)
    {
        var (tom, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        await OutOfTheirHomeAsync(hub, tom.Id);
        var look = HouseLookView.From(HouseLook.DefaultFor(tom.Id) with { Walls = "kraft" });
        await hub.InvokeAsync<HouseLookView>("DressMyHouse", look);

        await hub.InvokeAsync<HomeView>("LetIntoHome", visitors);
        var closed = (await OwnersAsync()).ToList();
        var outside = await ThroughTheirDoorAsync(hub);
        await LookAsync(LaneGrain.Together, 3);
        var kept = await Lane.ListAsync(CancellationToken.None);
        await hub.InvokeAsync<HomeView>("LetIntoHome", "Anyone");
        var back = await HouseOfAsync(tom.Id);

        Assert.Multiple(() =>
        {
            Assert.That(closed, Is.Empty);
            Assert.That((outside.RoomId, outside.Notice), Is.EqualTo((LaneRoom, (string?)null)), "the lane's start");
            Assert.That(kept, Is.Empty, "the plot is free");
            Assert.That(back.Look!.SameAs(look), Is.True);
        });
    }

    /// <summary>Those given a plot before only homes open to anyone had one, once the game is updated.</summary>
    [Test]
    public async Task HousesOfHomesNotOpenToAnyone_LeaveTheLaneByItself_AndTheOtherStaysWhereItIs()
    {
        var (friends, never, open) = (await NewPlayerAsync(), await NewPlayerAsync(), await NewPlayerAsync());
        foreach (var owner in new[] { friends, never, open })
        {
            await GiveAsync(owner);
        }

        await Game.Get<IHomeService>().LetInAsync(friends, HomeVisitors.Friends, CancellationToken.None);
        await Game.Get<IApplicationDbContext>().Homes.Where(home => home.OwnerId == never).ExecuteDeleteAsync();
        await RefreshAsync();
        var shown = (await Grain.Current()).Select(plot => plot.OwnerId).ToList();
        await LookAsync(LaneGrain.Together, 3);

        Assert.That(shown, Is.EqualTo(new Guid?[] { null, null, open }));
        Assert.That((await Lane.ListAsync(CancellationToken.None)).Select(house => (house.PlotId, house.OwnerId)), Is.EqualTo(new[] { ("test-3", open) }));
    }

    [Test]
    public async Task ACrowdComingAtOnce_IsToldInOneMessage()
    {
        var (_, watcher) = await Game.ConnectGuestAsync();
        await using var w = watcher;
        var told = new List<List<PlotView>>();
        await watcher.InvokeAsync<HomeView>("LetIntoHome", "Nobody");
        await watcher.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        await LookAsync(LaneGrain.Together, 3);
        var (one, first) = await Game.ConnectGuestAsync();
        var (two, second) = await Game.ConnectGuestAsync();
        var (three, third) = await Game.ConnectGuestAsync();
        await using var a = first;
        await using var b = second;
        await using var c = third;
        watcher.On<List<PlotView>>("LaneChanged", told.Add);

        await Task.WhenAll(new[] { first, second, third }.Select(hub => hub.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby")));
        await LookAsync(LaneGrain.Together, 3);
        for (var i = 0; i < 100 && told.Count == 0; i++)
        {
            await Task.Delay(50);
        }

        Assert.That(told, Has.Count.EqualTo(1));
        Assert.That(told[0].Select(plot => plot.OwnerId), Is.EquivalentTo(new Guid?[] { one.Id, two.Id, three.Id }));
    }

    // As the database has it, with nobody told.
    private static async Task BanAsync(Guid player)
    {
        var admin = Guid.NewGuid();
        var standing = PlayerModeration.For(player);
        standing.BanFor(Moderator.Of(admin, new HashSet<Guid> { admin }), "Spam", null, DateTimeOffset.UtcNow);
        var db = Game.Get<IApplicationDbContext>();
        db.Moderation.Add(standing);
        await db.SaveChangesAsync();
    }

    [Test]
    public async Task ABannedCatsHouse_GoesAtTheNextLook_ThoughNobodyToldTheLane()
    {
        var (banned, fine) = (await NewPlayerAsync(), await NewPlayerAsync());
        await GiveAsync(banned);
        await GiveAsync(fine);
        await BanAsync(banned);

        await RefreshAsync();
        await LookAsync(LaneGrain.Together, 3);

        Assert.That(await OwnersAsync(), Is.EqualTo(new Guid?[] { fine }));
        Assert.That((await Lane.ListAsync(CancellationToken.None)).Select(house => house.OwnerId), Is.EqualTo(new[] { fine }));
    }

    /// <summary>Its house coming up tells nothing of when its owner came, nor whether they are there still.</summary>
    [Test]
    public async Task ACatWhoKeepsTheLightsOff_GetsItsHouseLater_AtATimeOfItsOwn_ThereStillOrNot()
    {
        var (tom, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        await hub.InvokeAsync<HomeView>("KeepLightsOff", true);

        await hub.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        await LookAsync(LaneGrain.Together, 3);
        await LookAsync(TimeSpan.FromSeconds(30), 8);
        var soon = (await OwnersAsync()).ToList();
        for (var i = 0; i < 15 && !(await OwnersAsync()).Contains(tom.Id); i++)
        {
            await LookAsync(TimeSpan.FromMinutes(5));
        }

        Assert.That(soon, Is.Empty);
        Assert.That((await Grain.Current()).Single(plot => plot.OwnerId == tom.Id).Lit, Is.False);
    }

    [Test]
    public async Task ABannedCat_AndOneInThePreviewWorld_GetNoPlot()
    {
        var (banned, fine) = (await NewPlayerAsync(), await NewPlayerAsync());
        await BanAsync(banned);
        var (boss, cookie) = await Game.SignInGuestAsync();
        Game.Admins.Add(boss.Id);
        await using var hub = await Game.ConnectAsync(cookie);

        await hub.InvokeAsync<RoomSnapshot>("EnterWorld", WorldCatalog.PreviewId);
        await LookAsync(LaneGrain.Together, 3);

        Assert.That(await Lane.OpenAsync([banned, fine], CancellationToken.None), Is.EquivalentTo(new Dictionary<Guid, bool> { [fine] = false }));
        Assert.That(await Lane.ListAsync(CancellationToken.None), Is.Empty);
    }

    [Test]
    public async Task OutOfYourHome_YouStandInYourOwnFrontYard_ByYourLitHouse()
    {
        var (tom, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;

        var outside = await OutOfTheirHomeAsync(hub, tom.Id);
        var cat = outside.Cats.Single(c => c.PlayerId == tom.Id);
        var house = outside.Lane!.Single(plot => plot.OwnerId == tom.Id);
        var spot = Layout.Plots.Single(plot => plot.Id == house.Plot).Spot;

        Assert.Multiple(() =>
        {
            Assert.That(outside.RoomId, Is.EqualTo(LaneRoom));
            Assert.That(outside.Notice, Is.Null);
            Assert.That(outside.Lane!.Select(plot => plot.Plot), Is.EqualTo(Plots), "the empty ones too");
            Assert.That((house.OwnerName, house.Lit), Is.EqualTo((tom.DisplayName, true)));
            Assert.That(house.Look!.SameAs(HouseLookView.From(HouseLook.DefaultFor(tom.Id))), Is.True);
            // The room's middle is at (12, 10) of the world.
            Assert.That(Math.Abs(cat.X - 12 - spot.X), Is.LessThan(1), "before the house's own door");
            Assert.That(cat.Z - 10, Is.LessThan(spot.Z - HomePlot.HouseFront));
            Assert.That(outside.Chunks!.Single(chunk => chunk.RoomId == LaneRoom).Plots!.Select(plot => plot.Id), Is.EqualTo(Plots));
        });
    }

    [Test]
    public async Task TheHouseStandsOnTheSamePlot_InEveryWorld()
    {
        var (tom, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;

        var tabby = await OutOfTheirHomeAsync(hub, tom.Id);
        await hub.InvokeAsync<RoomSnapshot>("EnterWorld", "rainy");
        await LookAsync(LaneGrain.Together, 2);
        var rainy = await hub.InvokeAsync<RoomSnapshot>("GoToMyYard");

        Assert.Multiple(() =>
        {
            Assert.That(rainy.WorldId, Is.EqualTo("rainy"));
            Assert.That(rainy.RoomId, Is.EqualTo(LaneRoom));
            Assert.That(PlotOf(rainy, tom.Id), Is.EqualTo(PlotOf(tabby, tom.Id)));
        });

        static string PlotOf(RoomSnapshot room, Guid owner) => room.Lane!.Single(plot => plot.OwnerId == owner).Plot;
    }

    [Test]
    public async Task AVisitorComesOut_InTheYardOfTheHomeTheyVisited()
    {
        var (tom, his) = await Game.ConnectGuestAsync();
        var (her, hers) = await Game.ConnectGuestAsync();
        await using var one = his;
        await using var two = hers;
        await OutOfTheirHomeAsync(his, tom.Id);
        await hers.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        await HouseOfAsync(her.Id);

        var inside = await hers.InvokeAsync<RoomSnapshot>("VisitHome", tom.Id);
        var door = Home.Layout.GetDoor(Home.DoorOut).Spot;
        await hers.InvokeAsync("Move", door.X, door.Z);
        var outside = await hers.InvokeAsync<RoomSnapshot>("GoThroughDoor", Home.DoorOut);

        Assert.Multiple(() =>
        {
            Assert.That(inside.Doors.Single().ToRoomName, Is.EqualTo("Test Lane"));
            Assert.That(outside.RoomId, Is.EqualTo(LaneRoom));
            Assert.That(Math.Abs(outside.Cats.Single(cat => cat.PlayerId == her.Id).X - 12 - Layout.Plots[0].Spot.X), Is.LessThan(1), "his, not hers");
        });
    }

    [Test]
    public async Task WithMoreCatsThanPlots_TheyWaitTheirTurn_AndAreToldNothing_AndAPlotThatComesFree_GoesToTheFirstOfThem()
    {
        var hubs = new List<HubConnection>();
        try
        {
            foreach (var _ in Plots)
            {
                var (cat, neighbour) = await Game.ConnectGuestAsync();
                hubs.Add(neighbour);
                await neighbour.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
                await HouseOfAsync(cat.Id);
            }

            var (first, one) = await Game.ConnectGuestAsync();
            var (second, other) = await Game.ConnectGuestAsync();
            hubs.AddRange([one, other]);
            await one.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
            await LookAsync(LaneGrain.Together, 2);
            await other.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
            // Long enough for the lane to know for sure who is about (LaneGrain.StayLit): all of them are.
            await LookAsync(TimeSpan.FromSeconds(16), 4);
            var waiting = (await OwnersAsync()).ToList();
            var outside = await ThroughTheirDoorAsync(one);
            await hubs[1].InvokeAsync<HomeView>("LetIntoHome", "Friends");
            var given = await HouseOfAsync(first.Id);

            Assert.Multiple(() =>
            {
                Assert.That(waiting, Has.Count.EqualTo(3).And.No.Member(first.Id).And.No.Member(second.Id));
                Assert.That((outside.RoomId, outside.Notice), Is.EqualTo((LaneRoom, (string?)null)));
                Assert.That(given.Plot, Is.EqualTo("test-2"));
            });
            Assert.That(await OwnersAsync(), Has.No.Member(second.Id));
        }
        finally
        {
            foreach (var hub in hubs)
            {
                await hub.DisposeAsync();
            }
        }
    }

    [Test]
    public async Task AnOwnerWhoLeaves_KeepsTheirHouse_ForAMomentAtLeast_ThenOneWhoWaitsGetsThePlot()
    {
        var (tom, his) = await Game.ConnectGuestAsync();
        await OutOfTheirHomeAsync(his, tom.Id);
        foreach (var _ in new[] { 2, 3 })
        {
            var saved = await NewPlayerAsync();
            await GiveAsync(saved);
            await Game.Get<IApplicationDbContext>().Players.Where(p => p.Id == saved).ExecuteUpdateAsync(p => p.SetProperty(x => x.IsGuest, false));
            await LastSeenAsync(saved, TimeSpan.FromSeconds(30));
        }

        var (felix, hers) = await Game.ConnectGuestAsync();
        await using var two = hers;
        await hers.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        await his.DisposeAsync();
        await Task.Delay(500);
        await LookAsync(TimeSpan.FromSeconds(16), 5);
        var kept = (await OwnersAsync()).ToList();
        await LastSeenAsync(tom.Id, LaneRoomRule.AwayAtLeast + TimeSpan.FromSeconds(1));
        await Grain.Came(felix.Id);
        var given = await HouseOfAsync(felix.Id);

        Assert.That(kept, Has.Member(tom.Id).And.No.Member(felix.Id));
        Assert.That(given.Plot, Is.EqualTo("test-1"));
        Assert.That((await Lane.ListAsync(CancellationToken.None)).Any(house => house.OwnerId == tom.Id), Is.False);
    }

    [Test]
    public async Task TheGuestAwayLongest_MakesRoom_AndFindsTheirHouseAsItWas_WhenTheyComeBack()
    {
        var (savedCat, away, longAway, newcomer) = (await NewPlayerAsync(), await NewPlayerAsync(), await NewPlayerAsync(), await NewPlayerAsync());
        var look = HouseLook.DefaultFor(longAway) with { Walls = "kraft", Yard = [null, null, "yard-yarn-ball", null, null] };
        await Game.Get<IHomeService>().DressAsync(longAway, look, CancellationToken.None);
        foreach (var owner in new[] { savedCat, away, longAway })
        {
            await GiveAsync(owner);
        }

        await LastSeenAsync(savedCat, TimeSpan.FromDays(300));
        await LastSeenAsync(away, TimeSpan.FromHours(1));
        await LastSeenAsync(longAway, TimeSpan.FromDays(2));
        var db = Game.Get<IApplicationDbContext>();
        await db.Players.Where(p => p.Id == savedCat).ExecuteUpdateAsync(p => p.SetProperty(x => x.IsGuest, false));

        var given = await GiveAsync(newcomer);
        var after = await Lane.ListAsync(CancellationToken.None);
        await LastSeenAsync(newcomer, TimeSpan.FromHours(5));
        await GiveAsync(longAway);
        var back = (await Lane.ListAsync(CancellationToken.None)).Single(house => house.OwnerId == longAway);

        Assert.Multiple(() =>
        {
            Assert.That(given, Is.EqualTo("test-3"));
            Assert.That(after.Select(house => house.OwnerId), Is.EqualTo(new[] { savedCat, away, newcomer }));
            Assert.That(back.Look.Walls, Is.EqualTo("kraft"));
            Assert.That(back.Look.Yard, Is.EqualTo(look.Yard));
        });
    }

    [Test]
    public async Task AskedTwice_ThePlotIsTheSame_AndAPlotTheLaneNoLongerHas_IsAnotherOne()
    {
        var tom = await NewPlayerAsync();

        var first = await GiveAsync(tom);
        var again = await GiveAsync(tom);
        await Lane.GiveAsync([tom], ["other-1"], null, CancellationToken.None);
        var redrawn = (await Lane.ListAsync(CancellationToken.None)).Single().PlotId;

        Assert.That((first, again, redrawn), Is.EqualTo(("test-1", "test-1", "other-1")));
    }

    /// <summary>While the lane isn't sure who is online, nobody makes room; a plot that is free is given all the same.</summary>
    [Test]
    public async Task SeveralAtOnce_GetPlotsInTheirOrder_ByTheirFriends_AndNobodyMakesRoom_WhileItIsNotKnownWhoIsOnline()
    {
        var (away, one, two, three) = (await NewPlayerAsync(), await NewPlayerAsync(), await NewPlayerAsync(), await NewPlayerAsync());
        await GiveAsync(away);
        await LastSeenAsync(away, TimeSpan.FromDays(9));
        await BefriendAsync(one, two);

        var given = await Lane.GiveAsync([one, two, three], Plots, null, CancellationToken.None);
        var houses = (await Lane.ListAsync(CancellationToken.None)).Select(house => house.OwnerId).ToList();
        var later = await Lane.GiveAsync([three], Plots, new HashSet<Guid> { one, two }, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That((given, later), Is.EqualTo((true, true)));
            Assert.That(houses, Is.EqualTo(new[] { away, one, two }));
        });
        Assert.That((await Lane.ListAsync(CancellationToken.None))[0].OwnerId, Is.EqualTo(three));
    }

    [Test]
    public async Task APlayerTakenOutOfTheGame_LeavesTheirPlotEmpty()
    {
        var tom = await NewPlayerAsync();
        await GiveAsync(tom);

        await DeleteAsync(tom);

        Assert.That(await Lane.ListAsync(CancellationToken.None), Is.Empty);
    }

    [Test]
    public async Task AHouseDressedAnew_IsShownToEveryone_AndWhatIsNotTheirs_IsRefused()
    {
        var (tom, his) = await Game.ConnectGuestAsync();
        var (_, hers) = await Game.ConnectGuestAsync();
        await using var one = his;
        await using var two = hers;
        var seen = new Recorder(hers);
        await OutOfTheirHomeAsync(his, tom.Id);
        await hers.InvokeAsync<RoomSnapshot>("EnterWorld", "calico");
        await GiveCoinsAsync(tom.Id, 550);

        var before = await his.InvokeAsync<OutsideView>("MyHouse");
        var wanted = before.Look with { Style = "house-town", Roof = "moss" };
        var refused = await Assert.ThrowsAsync<HubException>(() => his.InvokeAsync<HouseLookView>("DressMyHouse", wanted));
        var bought = await his.InvokeAsync<OutsideView>("BuyForMyHouse", "house-town");
        await Task.Delay(TimeSpan.FromSeconds(1.1));
        await his.InvokeAsync<HouseLookView>("DressMyHouse", wanted);
        var shown = await seen.Next<List<PlotView>>("LaneChanged", plots => plots.Exists(plot => plot.OwnerId == tom.Id && plot.Look!.Roof == "moss"));

        Assert.Multiple(() =>
        {
            Assert.That(refused!.Message, Does.Contain("Buy the Town house first."));
            Assert.That(before.Items.Single(item => item.Id == "house-town").Owned, Is.False);
            Assert.That(bought.Items.Single(item => item.Id == "house-town").Owned, Is.True);
            Assert.That(bought.Coins, Is.EqualTo(50));
            Assert.That(bought.Items.Single(item => item.Id == "yard-lantern").Spots, Is.EqualTo(new[] { 0, 1, 2, 3, 4 }));
            Assert.That(shown.Single(plot => plot.OwnerId == tom.Id).Look!.SameAs(wanted), Is.True);
        });
    }

    [Test]
    public async Task ThingsForTheHouse_AreBoughtOnTheLane_Only()
    {
        var (tom, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        await GiveCoinsAsync(tom.Id, 500);
        await hub.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.InvokeAsync<OutsideView>("BuyForMyHouse", "house-town"));

        Assert.That(refused!.Message, Does.Contain("front yard"));
    }

    [Test]
    public async Task ALightKeptOff_IsOffForEveryone_ThoughItsOwnerIsAbout()
    {
        var (tom, his) = await Game.ConnectGuestAsync();
        await using var _ = his;
        var seen = new Recorder(his);
        await OutOfTheirHomeAsync(his, tom.Id);

        var home = await his.InvokeAsync<HomeView>("KeepLightsOff", true);
        await seen.Next<List<PlotView>>("LaneChanged", plots => plots.Exists(plot => plot.OwnerId == tom.Id && !plot.Lit));
        await Task.Delay(GameHub.BetweenLooks + TimeSpan.FromMilliseconds(100));
        await his.InvokeAsync<HomeView>("KeepLightsOff", false);
        await seen.Next<List<PlotView>>("LaneChanged", plots => plots.Exists(plot => plot.OwnerId == tom.Id && plot.Lit));

        Assert.That(home.LightsOff, Is.True);
    }

    /// <summary>A visitor would know from it that a dark house has somebody home.</summary>
    [Test]
    public async Task LightsKeptOff_AreNoVisitorsBusiness_NeitherComingInNorAsTheyAreSwitched()
    {
        var (tom, his) = await Game.ConnectGuestAsync();
        var (_, hers) = await Game.ConnectGuestAsync();
        await using var one = his;
        await using var two = hers;
        var told = new List<HomeView>();
        hers.On<HomeView>("HomeChanged", told.Add);
        await his.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        await his.InvokeAsync<RoomSnapshot>("GoHome");
        await his.InvokeAsync<HomeView>("LetIntoHome", "Anyone");
        await hers.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        await hers.InvokeAsync<RoomSnapshot>("VisitHome", tom.Id);

        var switched = await his.InvokeAsync<HomeView>("KeepLightsOff", true);
        await hers.InvokeAsync<RoomSnapshot>("GoToRoom", "town-square");
        var visited = await hers.InvokeAsync<RoomSnapshot>("VisitHome", tom.Id);
        await his.InvokeAsync<HomeView>("PlaceFurniture", ShopCatalog.StarterFurniture, 2.0, -1.0, 0);
        for (var i = 0; i < 100 && told.Count == 0; i++)
        {
            await Task.Delay(50);
        }

        var own = await his.InvokeAsync<RoomSnapshot>("GoHome");
        Assert.Multiple(() =>
        {
            Assert.That(switched.LightsOff, Is.True);
            Assert.That(own.Home!.LightsOff, Is.True, "the owner");
            Assert.That(visited.Home!.LightsOff, Is.Null);
            Assert.That(told.Select(home => (home.Furniture.Count, home.LightsOff)), Is.EqualTo(new[] { (1, (bool?)null) }), "the furniture, and nothing before it");
        });
    }

    [Test]
    public async Task TwoNewcomers_RacingForTheLastPlot_GetItOnce()
    {
        await GiveAsync(await NewPlayerAsync());
        await GiveAsync(await NewPlayerAsync());
        var (one, other) = (await NewPlayerAsync(), await NewPlayerAsync());

        // Each through a service of its own, as two pods' lanes would for a moment in an update.
        var given = await Task.WhenAll(Task.Run(() => GiveAsync(one)), Task.Run(() => GiveAsync(other)));
        var houses = await Lane.ListAsync(CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(given, Is.EquivalentTo(new[] { "test-3", null }));
            Assert.That(houses.Select(house => house.PlotId), Is.EqualTo(Plots));
            Assert.That(houses.Select(house => house.OwnerId), Is.Unique);
            Assert.That(houses[2].OwnerId, Is.EqualTo(given[0] is null ? other : one));
        });
    }

    [Test]
    public async Task ABannedPlayer_LeavesTheirPlotEmpty_AndTheirLookStays()
    {
        var (tom, his) = await Game.ConnectGuestAsync();
        await using var _ = his;
        await OutOfTheirHomeAsync(his, tom.Id);
        var look = HouseLook.DefaultFor(tom.Id) with { Walls = "kraft" };
        await his.InvokeAsync<HouseLookView>("DressMyHouse", HouseLookView.From(look));
        var ban = new Sanction("Spam", DateTimeOffset.UtcNow, null, Guid.NewGuid());

        await Game.Get<IModerationEffects>().AppliedAsync(tom.Id, ModerationAction.Ban, new Standing(ban, null));

        Assert.That((await Grain.Current()).Any(plot => plot.OwnerId == tom.Id), Is.False);
        Assert.That(await Lane.ListAsync(CancellationToken.None), Is.Empty);
        Assert.That((await Game.Get<IHomeService>().LookAsync(tom.Id, CancellationToken.None)).Walls, Is.EqualTo("kraft"));
    }

    /// <summary>It answers with every house at once, before it has asked who is online, and then tells every tab all of it.</summary>
    [Test]
    public async Task ALaneThatComesUpAnew_HasItsHouses_AndTellsEveryTabAllOfThem()
    {
        var (tom, his) = await Game.ConnectGuestAsync();
        await using var _ = his;
        await OutOfTheirHomeAsync(his, tom.Id);
        var away = await NewPlayerAsync();
        await GiveAsync(away);
        var seen = new Recorder(his);

        await Grain.Cast<IGrainManagementExtension>().DeactivateOnIdle();
        var plots = await Grain.Current();
        var told = await seen.Next<List<PlotView>>("LaneChanged", all => all.Count == Plots.Length);

        Assert.Multiple(() =>
        {
            Assert.That(plots.Select(plot => plot.OwnerId), Is.EquivalentTo(new Guid?[] { tom.Id, away, null }));
            Assert.That(told.Single(plot => plot.OwnerId == tom.Id).Lit, Is.True, "found out right after");
            Assert.That(told.Single(plot => plot.OwnerId == away).Lit, Is.False, "whom no change tells of");
        });
    }

    /// <summary>A plot is safe for a while from when its owner went, however long ago the lane last noted them.</summary>
    [Test]
    public async Task AnOwnerWhoGoes_WasSeenUntilThen()
    {
        var (tom, his) = await Game.ConnectGuestAsync();
        await OutOfTheirHomeAsync(his, tom.Id);
        Game.GrainClock.Advance(LaneGrain.LookEvery);
        await Task.Delay(500);
        await LastSeenAsync(tom.Id, TimeSpan.FromDays(1));
        await his.DisposeAsync();

        // Well before another note of those online is due (LaneGrain.NoteEvery).
        for (var i = 0; i < 20 && (await Grain.Current()).Any(plot => plot.OwnerId == tom.Id && plot.Lit); i++)
        {
            Game.GrainClock.Advance(TimeSpan.FromSeconds(10));
            await Task.Delay(250);
        }

        var house = (await Lane.ListAsync(CancellationToken.None)).Single(each => each.OwnerId == tom.Id);
        Assert.That(DateTimeOffset.UtcNow - house.LastSeen, Is.LessThan(LaneRoomRule.AwayAtLeast));
    }

    [Test]
    public async Task TheLightsGoOff_AWhileAfterTheOwnerLeft_AndTheHouseStays()
    {
        var (tom, his) = await Game.ConnectGuestAsync();
        var (_, hers) = await Game.ConnectGuestAsync();
        await using var two = hers;
        var seen = new Recorder(hers);
        await hers.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        await OutOfTheirHomeAsync(his, tom.Id);
        await his.DisposeAsync();

        var dark = seen.Saw<List<PlotView>>(
            "LaneChanged", plots => plots.Exists(plot => plot.OwnerId == tom.Id && !plot.Lit), TimeSpan.FromSeconds(20));
        for (var i = 0; i < 40 && !dark.IsCompleted; i++)
        {
            Game.GrainClock.Advance(TimeSpan.FromSeconds(10));
            await Task.Delay(250);
        }

        Assert.That(await dark, Is.True);
        Assert.That((await Grain.Current()).Any(plot => plot.OwnerId == tom.Id), Is.True);
    }

    [Test]
    public async Task ARenamedCat_HasItsNewName_OnItsMailbox()
    {
        var (tom, his) = await Game.ConnectGuestAsync();
        await using var _ = his;
        await OutOfTheirHomeAsync(his, tom.Id);
        var name = $"Mochi{Random.Shared.Next(1000, 9999)}";

        await his.InvokeAsync("Rename", name);

        Assert.That((await Grain.Current()).Single(plot => plot.OwnerId == tom.Id).OwnerName, Is.EqualTo(name));
    }

    private static async Task<Guid> NewPlayerAsync() =>
        (await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None)).Id;

    // The plot they have after it, if any.
    private static async Task<string?> GiveAsync(Guid owner)
    {
        await Lane.GiveAsync([owner], Plots, new HashSet<Guid>(), CancellationToken.None);
        return (await Lane.ListAsync(CancellationToken.None)).SingleOrDefault(house => house.OwnerId == owner)?.PlotId;
    }

    private static async Task BefriendAsync(Guid one, Guid other)
    {
        var friends = Game.Get<IFriendService>();
        await friends.RequestAsync(one, other, CancellationToken.None);
        await friends.AcceptAsync(other, one, CancellationToken.None);
    }

    private static Task<int> LastSeenAsync(Guid owner, TimeSpan ago)
    {
        var then = DateTimeOffset.UtcNow - ago;
        return Game.Get<IApplicationDbContext>().LanePlots.Where(plot => plot.OwnerId == owner)
            .ExecuteUpdateAsync(plot => plot.SetProperty(p => p.LastSeen, then));
    }
}
