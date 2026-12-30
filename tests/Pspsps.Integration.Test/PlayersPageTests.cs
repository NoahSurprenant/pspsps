using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Npgsql;
using Pspsps.Application.Moderation;
using Pspsps.Application.Players;
using Pspsps.Domain;
using Pspsps.Domain.Moderation;
using Pspsps.Domain.Players;
using Pspsps.Domain.Worlds;
using Pspsps.Infrastructure.Persistence;
using Pspsps.Server.Game;
using Pspsps.Server.Moderation;

namespace Pspsps.Integration.Test;

/// <summary>
/// The players on the admin page, through the hosted server: the list, searched, filtered and paged, and one player's page;
/// for admins alone. Made-up players, on documentation addresses.
/// </summary>
public sealed class PlayersPageTests
{
    private static GameFactory Game => PostgresFixture.Game;

    [Test]
    public async Task OnlyAnAdmin_FromTheAdminPage_SeesThePlayers()
    {
        var (tom, tomCookie) = await Game.SignInGuestAsync(from: "192.0.2.150");
        using var asTom = ClientFor(tomCookie);
        using var asNobody = ClientFor(null);
        using var asAdmin = await AdminAsync();

        foreach (var client in new[] { asTom, asNobody })
        {
            using var list = await PostSearchAsync(client, new PlayerSearchView());
            using var one = await client.GetAsync(PageOf(tom.Id));
            Assert.That(list.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
            Assert.That(one.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
            Assert.That(await list.Content.ReadAsStringAsync() + await one.Content.ReadAsStringAsync(), Is.Empty);
        }

        using var fromAnotherSite = await PostSearchAsync(asAdmin, new PlayerSearchView(), site: "cross-site");
        Assert.That(fromAnotherSite.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
        using var shown = await asAdmin.GetAsync(PageOf(tom.Id));
        Assert.That(shown.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        Assert.That(shown.Headers.CacheControl?.NoStore, Is.True, "kept in no cache");
        using var gone = await asAdmin.GetAsync(PageOf(Guid.NewGuid()));
        Assert.That(gone.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));

        // The use case refuses anyone but an admin too, whoever calls it.
        var directory = Game.Get<IPlayerDirectory>();
        await Assert.ThrowsAsync<DomainException>(() => directory.ListAsync(tom.Id, new PlayerSearch(), CancellationToken.None));
        await Assert.ThrowsAsync<DomainException>(() => directory.FindAsync(tom.Id, tom.Id, CancellationToken.None));
    }

    [Test]
    public async Task TheList_IsPaged_TheNewestSeenFirst_AndAnOldCatCountsFromWhenItWasMade()
    {
        using var asAdmin = await AdminAsync();
        var family = "Pg" + Guid.NewGuid().ToString("N")[..8];
        var at = new DateTimeOffset(2026, 11, 20, 12, 0, 0, TimeSpan.Zero);
        var db = Game.Get<PspspsDbContext>();
        var players = Enumerable.Range(0, PlayerSearch.PageSize + 3)
            .Select(i => Player.CreateGuest($"{family} {i}", FurColor.Grey, at.AddDays(i)))
            .ToList();
        db.Players.AddRange(players);
        await db.SaveChangesAsync();
        // One from before last seen was kept, made first of all; and the last made, seen last long ago.
        var (oldest, newest) = (players[0].Id, players[^1].Id);
        await db.Players.Where(p => p.Id == oldest).ExecuteUpdateAsync(s => s.SetProperty(p => p.LastSeen, (DateTimeOffset?)null));
        await db.Players.Where(p => p.Id == newest).ExecuteUpdateAsync(s => s.SetProperty(p => p.LastSeen, at.AddDays(-9)));

        var first = await SearchAsync(asAdmin, new PlayerSearchView(family.ToUpperInvariant()));
        var second = await SearchAsync(asAdmin, new PlayerSearchView(family, Page: 1));
        var past = await SearchAsync(asAdmin, new PlayerSearchView(family, Page: 99));

        Assert.Multiple(() =>
        {
            Assert.That((first.Total, first.Page, first.PageSize), Is.EqualTo((players.Count, 0, PlayerSearch.PageSize)));
            Assert.That(first.Players.Select(p => p.PlayerId),
                Is.EqualTo(players[1..^1].Select(p => p.Id).Reverse().Take(PlayerSearch.PageSize)));
            Assert.That(second.Players.Select(p => p.PlayerId), Is.EqualTo(new[] { players[1].Id, oldest, newest }));
            Assert.That(second.Players[1].LastSeen, Is.Null, "not known, rather than made up");
            Assert.That((past.Page, past.Players.Count), Is.EqualTo((1, 3)), "past the end: the last page");
        });
    }

    [Test]
    public async Task ThePagesQuery_ReadsInOrderFromTheIndex()
    {
        var (admin, _) = await Game.SignInGuestAsync();
        Game.Admins.Add(admin.Id);
        var page = new PageQuery();
        await using var db = new PspspsDbContext(new DbContextOptionsBuilder<PspspsDbContext>()
            .UseNpgsql(PostgresFixture.ConnectionString).UseSnakeCaseNamingConvention().AddInterceptors(page).Options);
        await new PlayerDirectory(db, Game.Get<IAdmins>(), TimeProvider.System).ListAsync(admin.Id, new PlayerSearch(), CancellationToken.None);

        // The page's own query, explained. A test's few players are read faster whole and sorted, which thousands aren't: with
        // those ways off, the index is used only if it can give this order.
        await using var connection = new NpgsqlConnection(PostgresFixture.ConnectionString);
        await connection.OpenAsync();
        await using (var ways = new NpgsqlCommand("SET enable_seqscan = off; SET enable_sort = off", connection))
        {
            await ways.ExecuteNonQueryAsync();
        }

#pragma warning disable CA2100 // the query EF Core made, with its parameters
        await using var explain = new NpgsqlCommand("EXPLAIN " + page.Text, connection);
#pragma warning restore CA2100
        explain.Parameters.AddRange(page.Parameters.ToArray());
        var plan = new List<string>();
        await using var reader = await explain.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            plan.Add(reader.GetString(0));
        }

        Assert.That(plan, Has.Some.Contains("ix_players_last_known_id"), string.Join('\n', plan));
        Assert.That(plan, Has.None.Contains("Sort"), string.Join('\n', plan));
    }

    [Test]
    public async Task AnIPv6Prefix_FindsEveryoneUnderIt_AndNoTextBreaksTheSearch()
    {
        using var asAdmin = await AdminAsync();
        var (felix, _) = await Game.SignInGuestAsync(from: "2001:db8:91:1::5");
        var (tom, _) = await Game.SignInGuestAsync(from: "2001:db8:91:2::5");
        var (garfield, _) = await Game.SignInGuestAsync(from: "2001:db8:92:1::5");

        foreach (var prefix in new[] { "2001:db8:91::", "2001:db8:91:", "2001:DB8:91:" })
        {
            Assert.That((await SearchAsync(asAdmin, new PlayerSearchView(prefix))).Players.Select(p => p.PlayerId),
                Is.EquivalentTo(new[] { felix.Id, tom.Id }), prefix);
        }

        Assert.That((await SearchAsync(asAdmin, new PlayerSearchView("2001:db8:92:1::"))).Players.Select(p => p.PlayerId),
            Is.EqualTo(new[] { garfield.Id }));
        // A NUL, which the database can't be asked for; and a character cut in half where the text is.
        Assert.That((await SearchAsync(asAdmin, new PlayerSearchView(felix.Id + "\0"))).Players.Single().PlayerId, Is.EqualTo(felix.Id));
        Assert.That((await SearchAsync(asAdmin, new PlayerSearchView(new string('a', PlayerSearch.MaxTextLength - 1) + "\U0001F431"))).Players, Is.Empty);
    }

    [Test]
    public async Task ASignInKept_WhileTheCatIsPaid_KeepsBoth()
    {
        var key = PlayerServiceTests.NewKey();
        var players = Game.Get<IPlayerService>();
        var tom = await players.SignInWithLoginAsync(LoginProvider.Discord, key, "Tom", CancellationToken.None);
        // Coins are a concurrency token: the save finds them changed, and is done again.
        Game.BeforeSaving.Once(tom.Id, () => Game.Get<IPlayerService>().EarnCoinsAsync(tom.Id, 7, CancellationToken.None));

        await Game.Get<IPlayerService>().SignedInAsync(tom.Id, LoginProvider.Discord, "tom.example", null, CancellationToken.None);

        var saved = await Game.Get<PspspsDbContext>().Players.AsNoTracking().SingleAsync(p => p.Id == tom.Id);
        Assert.That((saved.Coins, saved.Logins.Single().Name), Is.EqualTo((7, (string?)"tom.example")));
    }

    [Test]
    public async Task ARowFromBeforeAddressesWereKept_GetsItsAddressAtTheNextVisit()
    {
        const string Home = "192.0.2.195";
        var (tom, _) = await Game.SignInGuestAsync(from: Home);
        var db = Game.Get<PspspsDbContext>();
        await db.PlayerAddresses.Where(a => a.PlayerId == tom.Id).ExecuteUpdateAsync(s => s
            .SetProperty(a => a.Address, (string?)null).SetProperty(a => a.FirstSeen, (DateTimeOffset?)null));
        using var asAdmin = await AdminAsync();
        Assert.That((await FindAsync(asAdmin, tom.Id)).Addresses.Single().Address, Is.Null, "not known yet");

        var hash = ClientAddresses.WithKey(GameFactory.AddressKey).HashOf(IPAddress.Parse(Home));
        await Game.Get<IAddressBanService>().SeenAsync(tom.Id, new AddressSighting(hash, Home), CancellationToken.None);

        var address = (await FindAsync(asAdmin, tom.Id)).Addresses.Single();
        Assert.That((address.Address, address.FirstSeen), Is.EqualTo((Home, (DateTimeOffset?)null)), "even within the hour");
    }

    [Test]
    public async Task APlayer_IsFoundByNameEarlierNameLoginIdAndAddress()
    {
        using var asAdmin = await AdminAsync();
        var unique = Guid.NewGuid().ToString("N")[..10];
        var key = PlayerServiceTests.NewKey();
        using var browser = Game.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        browser.DefaultRequestHeaders.Add(TestPeer.Header, "192.0.2.161");
        using (var back = await browser.GetAsync(FakeExternalSignIn.Url("Google", key, email: $"cat_{unique}@example.com")))
        {
            using var callback = await browser.GetAsync(back.Headers.Location);
        }

        var id = (await Game.Get<IPlayerService>().FindByLoginAsync(LoginProvider.Google, key, CancellationToken.None))!.Value;
        var name = (await SearchAsync(asAdmin, new PlayerSearchView(id.ToString()))).Players.Single().DisplayName;
        var renamed = "Mog" + unique[..6];
        await ModerateAsync(asAdmin, id, new ModerateRequestView("rename", renamed, null));

        foreach (var text in new[]
        {
            id.ToString(), renamed.ToLowerInvariant(), $"cat_{unique}", $"CAT_{unique}@example.com", "192.0.2.161", " 192.0.2.161 ", "192.0.2.",
        })
        {
            Assert.That((await SearchAsync(asAdmin, new PlayerSearchView(text))).Players.Select(p => p.PlayerId), Does.Contain(id), text);
        }

        foreach (var text in new[] { $"catx{unique}", "192.0.2.162", "2001:db8:ffff::1", Guid.NewGuid().ToString(), "%%%" + unique })
        {
            Assert.That((await SearchAsync(asAdmin, new PlayerSearchView(text))).Players, Is.Empty, text);
        }

        var record = await FindAsync(asAdmin, id);
        var login = record.Player.Logins.Single();
        Assert.Multiple(() =>
        {
            Assert.That((login.Provider, login.Name, login.Email, login.Account), Is.EqualTo(("Google", "Linked Cat", $"cat_{unique}@example.com", key)));
            Assert.That(login.LastUsed, Is.Not.Null);
            Assert.That(record.EarlierNames, Is.EqualTo(new[] { name }), "as the admin's rename kept it");
            Assert.That(record.History.Single().Kind, Is.EqualTo("Renamed"));
        });
    }

    [Test]
    public async Task TheFilters_ShowWhoIsPlayingGuestsLoginsAndTheBanned()
    {
        using var asAdmin = await AdminAsync();
        var (felix, felixHub) = await Game.ConnectGuestAsync(from: "192.0.2.170");
        await using var _ = felixHub;
        var (tom, _) = await Game.SignInGuestAsync(from: "192.0.2.171");
        var garfield = await Game.Get<IPlayerService>().SignInWithLoginAsync(
            LoginProvider.Discord, PlayerServiceTests.NewKey(), "Garfield", CancellationToken.None);
        await felixHub.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        await ModerateAsync(asAdmin, tom.Id, new ModerateRequestView("mute", "Rude", "1h"));
        await ModerateAsync(asAdmin, tom.Id, new ModerateRequestView("warn", "Be nice", null));

        async Task<PlayerLineView?> Shown(Guid id, PlayerFilter filter) =>
            (await SearchAsync(asAdmin, new PlayerSearchView(id.ToString(), filter))).Players.SingleOrDefault();

        var playing = await Shown(felix.Id, PlayerFilter.Online);
        Assert.That((playing?.Online, playing?.Place), Is.EqualTo(((bool?)true, "Town Square, Tabby")));
        Assert.That(await Shown(tom.Id, PlayerFilter.Online), Is.Null);
        Assert.That((await SearchAsync(asAdmin, new PlayerSearchView())).OnlineNow, Is.GreaterThanOrEqualTo(1));
        Assert.That(await Shown(felix.Id, PlayerFilter.Guests), Is.Not.Null);
        Assert.That(await Shown(garfield.Id, PlayerFilter.Guests), Is.Null);
        Assert.That(await Shown(garfield.Id, PlayerFilter.SignedIn), Is.Not.Null);
        Assert.That(await Shown(felix.Id, PlayerFilter.SignedIn), Is.Null);
        var muted = await Shown(tom.Id, PlayerFilter.Sanctioned);
        Assert.That((muted?.Muted, muted?.Banned, muted?.Warnings), Is.EqualTo(((bool?)true, (bool?)false, (int?)1)));
        Assert.That(await Shown(felix.Id, PlayerFilter.Sanctioned), Is.Null);
    }

    [Test]
    public async Task APlayerInAnyWorld_IsOnline_WithTheWorldsName()
    {
        using var asAdmin = await AdminAsync();
        foreach (var world in WorldCatalog.All)
        {
            var (felix, hub) = await Game.ConnectGuestAsync();
            await using var _ = hub;
            await hub.InvokeAsync<RoomSnapshot>("EnterWorld", world.Id);

            var shown = (await SearchAsync(asAdmin, new PlayerSearchView(felix.Id.ToString(), PlayerFilter.Online))).Players.SingleOrDefault();

            Assert.That((shown?.Online, shown?.Place), Is.EqualTo(((bool?)true, $"Town Square, {world.Name}")));
        }
    }

    [Test]
    public async Task APlayersPage_ShowsWhereTheyCameFrom_WhoElseDid_AndTheReports()
    {
        const string Home = "2001:db8:90:1::5";
        using var asAdmin = await AdminAsync();
        var (felix, felixHub) = await Game.ConnectGuestAsync(from: Home);
        var (tom, tomHub) = await Game.ConnectGuestAsync(from: "2001:db8:90:1::6");
        await using var _ = felixHub;
        await using var __ = tomHub;
        await felixHub.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        await tomHub.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        await tomHub.InvokeAsync<ReportReceipt>("Report", felix.Id, "Spam", "over and over", false);
        await ModerateAsync(asAdmin, felix.Id, new ModerateRequestView("ban", "Spam", "24h"));

        var record = await FindAsync(asAdmin, felix.Id);
        var toms = await FindAsync(asAdmin, tom.Id);

        var address = record.Addresses.Single();
        var now = Game.ModerationTime.GetUtcNow();
        Assert.Multiple(() =>
        {
            Assert.That(record.AddressesKept, Is.True);
            Assert.That((address.Address, address.IsLocal, address.OtherPlayers), Is.EqualTo((Home, false, 1)));
            Assert.That((address.FirstSeen, address.LastSeen), Is.EqualTo(((DateTimeOffset?)now, now)));
            Assert.That(address.Others, Is.EqualTo(new[] { new PlayerName(tom.Id, tom.DisplayName) }), "the same household");
            Assert.That(record.Player.Address, Is.EqualTo(Home));
            Assert.That(record.Player.LastSeen, Is.Not.Null);
            Assert.That((record.Standing.Ban?.Reason, record.Player.Banned), Is.EqualTo(("Spam", true)));
            Assert.That(record.History.Single().Kind, Is.EqualTo("Banned"));
            Assert.That((record.ReportsAboutCount, record.ReportsByCount), Is.EqualTo((1, 0)));
            var report = record.ReportsAbout.Single();
            Assert.That((report.Other.PlayerId, report.Reason, report.Note, report.Place, report.Decision),
                Is.EqualTo((tom.Id, "Spam", "over and over", "Town Square, Tabby", (string?)null)));
            Assert.That((toms.ReportsAboutCount, toms.ReportsByCount), Is.EqualTo((0, 1)));
            Assert.That(toms.ReportsBy.Single().Other, Is.EqualTo(new PlayerName(felix.Id, felix.DisplayName)));
            Assert.That(record.Has.Owns, Is.Not.Empty, "born with a coat and a bed");
            Assert.That((record.Has.Coins, record.Has.Friends, record.Has.Belt), Is.EqualTo((0, 0, (string?)null)));
        });
    }

    [Test]
    public async Task AnAddressNotOnTheInternet_IsShown_ButNotOfferedToBan()
    {
        const string Home = "192.168.77.2";
        using var asAdmin = await AdminAsync();
        var (felix, felixHub) = await Game.ConnectGuestAsync(from: Home);
        await using var _ = felixHub;

        var address = (await FindAsync(asAdmin, felix.Id)).Addresses.Single();

        Assert.That((address.Address, address.IsLocal), Is.EqualTo((Home, true)));
        var (admin, _) = await Game.SignInGuestAsync();
        Game.Admins.Add(admin.Id);
        Assert.That(await Game.Get<IAddressBanService>().RecentOfAsync(admin.Id, felix.Id, CancellationToken.None), Is.Empty);
    }

    [Test]
    public async Task LastSeen_IsSavedAtMostOnceAMinute()
    {
        var (tom, _) = await Game.SignInGuestAsync();
        var players = Game.Get<IPlayerService>();
        var db = Game.Get<PspspsDbContext>();
        Task<DateTimeOffset?> LastSeen() => db.Players.Where(p => p.Id == tom.Id).Select(p => p.LastSeen).SingleAsync();
        var made = await LastSeen();
        Assert.That(made, Is.Not.Null);

        await players.SeenAsync([tom.Id], CancellationToken.None);
        Assert.That(await LastSeen(), Is.EqualTo(made), "just seen: nothing to save");

        var old = made!.Value.AddMinutes(-2);
        await db.Players.Where(p => p.Id == tom.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.LastSeen, old));
        await players.SeenAsync([tom.Id], CancellationToken.None);
        Assert.That(await LastSeen(), Is.GreaterThanOrEqualTo(made));

        await db.Players.Where(p => p.Id == tom.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.LastSeen, (DateTimeOffset?)null));
        await players.SeenAsync([tom.Id], CancellationToken.None);
        Assert.That(await LastSeen(), Is.Not.Null, "a cat not seen since this was kept");
    }

    private static Uri PageOf(Guid playerId) => new($"/api/admin/players/{playerId}", UriKind.Relative);

    private static async Task<PlayerRecordView> FindAsync(HttpClient client, Guid playerId) =>
        (await client.GetFromJsonAsync<PlayerRecordView>(PageOf(playerId), JsonOptions.Web))!;

    private static async Task<PlayerPageView> SearchAsync(HttpClient client, PlayerSearchView search)
    {
        using var response = await PostSearchAsync(client, search);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<PlayerPageView>(JsonOptions.Web))!;
    }

    private static Task<HttpResponseMessage> PostSearchAsync(HttpClient client, PlayerSearchView search, string site = "same-origin") =>
        PostAsync(client, "/api/admin/players/search", JsonContent.Create(search, options: JsonOptions.Web), site);

    private static async Task ModerateAsync(HttpClient client, Guid playerId, ModerateRequestView action)
    {
        using var response = await PostAsync(
            client, $"/api/admin/players/{playerId}/moderate", JsonContent.Create(action, options: JsonOptions.Web), "same-origin");
        response.EnsureSuccessStatusCode();
    }

    private static async Task<HttpResponseMessage> PostAsync(HttpClient client, string path, HttpContent body, string site)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(path, UriKind.Relative)) { Content = body };
        request.Headers.Add("Sec-Fetch-Site", site);
        return await client.SendAsync(request);
    }

    private static async Task<HttpClient> AdminAsync()
    {
        var (player, cookie) = await Game.SignInGuestAsync();
        Game.Admins.Add(player.Id);
        return ClientFor(cookie);
    }

    private static HttpClient ClientFor(string? cookie)
    {
        var client = Game.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });
        if (cookie is not null)
        {
            client.DefaultRequestHeaders.Add("Cookie", cookie);
        }

        return client;
    }

    /// <summary>Keeps the query that reads a page of players in the list's order, as it is sent.</summary>
    private sealed class PageQuery : DbCommandInterceptor
    {
        public string Text { get; private set; } = "";

        public IReadOnlyList<NpgsqlParameter> Parameters { get; private set; } = [];

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result,
            CancellationToken cancellationToken = default)
        {
            if (command.CommandText.Contains("ORDER BY p.last_known DESC", StringComparison.Ordinal))
            {
                Text = command.CommandText;
                Parameters = [.. command.Parameters.Cast<NpgsqlParameter>().Select(p => p.Clone())];
            }

            return ValueTask.FromResult(result);
        }
    }
}
