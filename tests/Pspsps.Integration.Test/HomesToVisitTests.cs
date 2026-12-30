using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Abstractions;
using Pspsps.Application.Friends;
using Pspsps.Application.Homes;
using Pspsps.Application.Players;
using Pspsps.Application.Safety;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Moderation;
using Pspsps.Domain.Players;
using Pspsps.Infrastructure.Persistence;
using Pspsps.Server.Game;
using Pspsps.Server.Hubs;

namespace Pspsps.Integration.Test;

/// <summary>
/// The list of homes to visit, against PostgreSQL and the real hub. Every test's cats have names of their own, by which it
/// looks for them: the other tests' cats have open homes too.
/// </summary>
public sealed class HomesToVisitTests
{
    private static GameFactory Game => PostgresFixture.Game;

    private static IHomeService Homes => Game.Get<IHomeService>();

    private static string NewName() => "Zz" + Guid.NewGuid().ToString("N")[..8];

    // A cat called <name>, last about <ago>.
    private static async Task<Guid> CatAsync(string name, TimeSpan ago)
    {
        var cat = (await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None)).Id;
        await CalledAsync(cat, name, ago);
        return cat;
    }

    private static Task<int> CalledAsync(Guid cat, string name, TimeSpan ago)
    {
        DateTimeOffset? seen = DateTimeOffset.UtcNow - ago;
        return Game.Get<IApplicationDbContext>().Players.Where(p => p.Id == cat)
            .ExecuteUpdateAsync(p => p.SetProperty(x => x.DisplayName, name).SetProperty(x => x.LastSeen, seen));
    }

    private static async Task BefriendAsync(Guid one, Guid other)
    {
        await Game.Get<IFriendService>().RequestAsync(one, other, CancellationToken.None);
        await Game.Get<IFriendService>().AcceptAsync(other, one, CancellationToken.None);
    }

    private static Task<HomePlan> LetInAsync(Guid owner, HomeVisitors visitors) => Homes.LetInAsync(owner, visitors, CancellationToken.None);

    [Test]
    public async Task FriendsComeFirst_ThenOwnersOnline_ThenByWhenTheyWereAbout_AndLightsKeptOffTellNothing()
    {
        var name = NewName();
        var me = await CatAsync(name, TimeSpan.Zero);
        var friendAway = await CatAsync(name + "fa", TimeSpan.FromDays(9));
        var friendsOnly = await CatAsync(name + "fo", TimeSpan.FromDays(3));
        var friendDark = await CatAsync(name + "fd", TimeSpan.Zero);
        var lately = await CatAsync(name + "la", TimeSpan.FromHours(1));
        var longAgo = await CatAsync(name + "lo", TimeSpan.FromDays(40));
        var here = await CatAsync(name + "he", TimeSpan.FromDays(50));
        var darkHere = await CatAsync(name + "dh", TimeSpan.Zero);
        foreach (var friend in new[] { friendAway, friendsOnly, friendDark })
        {
            await BefriendAsync(me, friend);
        }

        await LetInAsync(friendsOnly, HomeVisitors.Friends);
        await Homes.KeepLightsOffAsync(friendDark, true, CancellationToken.None);
        await Homes.KeepLightsOffAsync(darkHere, true, CancellationToken.None);

        var found = await Homes.FindToVisitAsync(me, name, [here, darkHere, friendDark, friendsOnly], CancellationToken.None);

        Assert.That(found, Is.EqualTo(new[]
        {
            new HomeFound(friendsOnly, IsFriend: true, IsOnline: false),
            new HomeFound(friendAway, IsFriend: true, IsOnline: false),
            new HomeFound(friendDark, IsFriend: true, IsOnline: false),
            new HomeFound(here, IsFriend: false, IsOnline: true),
            new HomeFound(lately, IsFriend: false, IsOnline: false),
            new HomeFound(longAgo, IsFriend: false, IsOnline: false),
            new HomeFound(darkHere, IsFriend: false, IsOnline: false),
        }));
    }

    [Test]
    public async Task HomesThatDoNotLetThePlayerIn_AndThoseOfBannedAndMutedCats_AreNotThere()
    {
        var name = NewName();
        var me = await CatAsync(name, TimeSpan.Zero);
        var open = await CatAsync(name.ToUpperInvariant() + "o", TimeSpan.Zero);
        var (closed, friendsOnly, closedFriend, banned, muted) = (
            await CatAsync(name + "c", TimeSpan.Zero), await CatAsync(name + "f", TimeSpan.Zero), await CatAsync(name + "g", TimeSpan.Zero),
            await CatAsync(name + "b", TimeSpan.Zero), await CatAsync(name + "m", TimeSpan.Zero));
        var never = await CatAsync(name + "n", TimeSpan.Zero);
        await BefriendAsync(me, closedFriend);
        await LetInAsync(closed, HomeVisitors.Nobody);
        await LetInAsync(closedFriend, HomeVisitors.Nobody);
        await LetInAsync(friendsOnly, HomeVisitors.Friends);
        await Game.Get<IMuteService>().MuteAsync(me, muted, CancellationToken.None);
        await Game.Get<IMuteService>().MuteAsync(await CatAsync(name + "r", TimeSpan.Zero), me, CancellationToken.None);
        var admin = Guid.NewGuid();
        var standing = PlayerModeration.For(banned);
        standing.BanFor(Moderator.Of(admin, new HashSet<Guid> { admin }), "Spam", null, DateTimeOffset.UtcNow);
        var db = Game.Get<IApplicationDbContext>();
        db.Moderation.Add(standing);
        await db.SaveChangesAsync();
        await db.Homes.Where(home => home.OwnerId == never).ExecuteDeleteAsync();

        var found = await Homes.FindToVisitAsync(me, name, [], CancellationToken.None);
        var odd = await Homes.FindToVisitAsync(me, "100%_\\\0", [], CancellationToken.None);

        Assert.That(found.Select(home => home.OwnerId), Is.EqualTo(new[] { open }));
        Assert.That(odd, Is.Empty, "no pattern, and no error");
    }

    [Test]
    public async Task ManyHomes_ComeAPageAtATime_EachOnce_AndWithoutAQueryForEach()
    {
        const int many = 60;
        var name = NewName();
        var (_, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        var db = Game.Get<IApplicationDbContext>();
        for (var i = 0; i < many; i++)
        {
            var player = Player.CreateGuest(name + i, FurColor.Grey, DateTimeOffset.UtcNow.AddMinutes(-i));
            db.Players.Add(player);
            db.Homes.Add(Home.OfNewCat(player.Id));
        }

        await db.SaveChangesAsync();
        var first = await hub.InvokeAsync<HomesToVisitView>("HomesToVisit", name, 0);
        // One who comes about meanwhile would be first of all now: the list goes on as it was.
        await db.Players.Where(p => p.DisplayName == name + "59").ExecuteUpdateAsync(p => p.SetProperty(x => x.LastSeen, (DateTimeOffset?)DateTimeOffset.UtcNow.AddDays(1)));
        var second = await hub.InvokeAsync<HomesToVisitView>("HomesToVisit", name, first.Next);
        var third = await hub.InvokeAsync<HomesToVisitView>("HomesToVisit", name, second.Next);
        var all = first.Homes.Concat(second.Homes).Concat(third.Homes).ToList();

        var statements = new ConcurrentQueue<string>();
        await using var counted = new PspspsDbContext(new DbContextOptionsBuilder<PspspsDbContext>()
            .UseNpgsql(PostgresFixture.ConnectionString)
            .UseSnakeCaseNamingConvention()
            .AddInterceptors(new ShopTests.Statements(statements))
            .Options);
        var homes = new HomeService(counted, TimeProvider.System);
        await homes.ReadToVisitAsync(
            [.. (await homes.FindToVisitAsync(Guid.NewGuid(), name, [], CancellationToken.None)).Take(GameHub.HomesPerPage)], CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That((first.Homes.Count, first.Total, first.Next), Is.EqualTo((GameHub.HomesPerPage, many, (int?)GameHub.HomesPerPage)));
            Assert.That(third.Next, Is.Null);
            Assert.That(all.Select(home => home.DisplayName), Is.EqualTo(Enumerable.Range(0, many).Select(i => name + i)));
            Assert.That(statements, Has.Count.LessThanOrEqualTo(6));
        });
    }

    [Test]
    public async Task ACatTheOwnerMutes_IsSentOutOfTheirHome_AndCannotComeBack_UntilItIsUnmuted()
    {
        var (tom, his) = await Game.ConnectGuestAsync();
        var (felix, hers) = await Game.ConnectGuestAsync();
        await using var one = his;
        await using var two = hers;
        await BefriendAsync(tom.Id, felix.Id);
        await his.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        await his.InvokeAsync<RoomSnapshot>("GoHome");
        await hers.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        await hers.InvokeAsync<RoomSnapshot>("VisitHome", tom.Id);
        var sees = new Recorder(his);

        await his.InvokeAsync<List<MutedView>>("Mute", felix.Id);
        await sees.Next<Guid>("CatLeft", id => id == felix.Id);
        await hers.InvokeAsync<RoomSnapshot>("GoToRoom", "town-square");
        var refused = await Assert.ThrowsAsync<HubException>(() => hers.InvokeAsync<RoomSnapshot>("VisitHome", tom.Id));
        var open = await Homes.OpenToAsync(felix.Id, [tom.Id], CancellationToken.None);
        await his.InvokeAsync<List<MutedView>>("Unmute", felix.Id);
        var back = await hers.InvokeAsync<RoomSnapshot>("VisitHome", tom.Id);

        Assert.That(refused!.Message, Does.Contain("isn't open to visitors right now"));
        Assert.That(open, Is.Empty);
        Assert.That(back.Home!.OwnerId, Is.EqualTo(tom.Id));
    }

    /// <summary>Without a plot (there is no lane here), and closed between the list and the press.</summary>
    [Test]
    public async Task AHomeInTheList_IsWalkedInto_AndOneClosedMeanwhile_SaysSo()
    {
        var name = NewName();
        var (tom, his) = await Game.ConnectGuestAsync();
        var (_, hers) = await Game.ConnectGuestAsync();
        await using var one = his;
        await using var two = hers;
        await CalledAsync(tom.Id, name, TimeSpan.Zero);
        await his.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        await hers.InvokeAsync<RoomSnapshot>("EnterWorld", "calico");

        var listed = await hers.InvokeAsync<HomesToVisitView>("HomesToVisit", name, 0);
        await his.InvokeAsync<HomeView>("LetIntoHome", "Nobody");
        var closed = await Assert.ThrowsAsync<HubException>(() => hers.InvokeAsync<RoomSnapshot>("VisitHome", tom.Id));
        var again = await hers.InvokeAsync<HomesToVisitView>("HomesToVisit", name, 0);
        await his.InvokeAsync<HomeView>("LetIntoHome", "Anyone");
        var inside = await hers.InvokeAsync<RoomSnapshot>("VisitHome", listed.Homes.Single().PlayerId);

        Assert.Multiple(() =>
        {
            Assert.That(listed.Homes, Is.EqualTo(new[] { new HomeToVisitView(tom.Id, name, tom.FurColor.ToString(), IsFriend: false, IsOnline: true) }));
            Assert.That(closed!.Message, Does.Contain("That home isn't open to visitors right now."));
            Assert.That(again.Homes, Is.Empty);
            Assert.That(inside.Home!.OwnerId, Is.EqualTo(tom.Id));
        });
    }
}
