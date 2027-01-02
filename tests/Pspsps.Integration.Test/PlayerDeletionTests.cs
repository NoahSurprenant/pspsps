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
using Orleans;
using Pspsps.Domain;
using Pspsps.Domain.Foraging;
using Pspsps.Domain.Friends;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Runs;
using Pspsps.Infrastructure.Persistence;
using Pspsps.Server.Game;
using Pspsps.Server.Moderation;

namespace Pspsps.Integration.Test;

/// <summary>
/// Deleting players from the admin page, through the hosted server: the preview and the delete cover the same rows, nothing
/// of a deleted cat stays, bystanders are untouched, and whoever mustn't go doesn't. Made-up players.
/// </summary>
public sealed class PlayerDeletionTests
{
    private static GameFactory Game => PostgresFixture.Game;

    // Where a deleted cat's ID may stay: a report it filed about someone who stays, and what it said in one.
    private static readonly string[] Kept = ["reports.reporter_id", "report_lines.player_id"];

    [Test]
    public async Task OnlyAnAdmin_FromTheAdminPage_Deletes()
    {
        var (tom, tomCookie) = await Game.SignInGuestAsync();
        var (felix, _) = await Game.SignInGuestAsync();
        using var asTom = ClientFor(tomCookie);
        using var asNobody = ClientFor(null);
        var (_, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var body = new DeletionView([felix.Id]);

        foreach (var url in new[] { Preview, Delete })
        {
            foreach (var client in new[] { asTom, asNobody })
            {
                using var refused = await PostAsync(client, url, body);
                Assert.That(refused.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
            }

            using var fromAnotherSite = await PostAsync(admin, url, body, site: "cross-site");
            Assert.That(fromAnotherSite.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
        }

        var deletion = Game.Get<IPlayerDeletion>();
        var selection = new DeletionSelection([felix.Id], new PlayerSearch());
        await Assert.ThrowsAsync<DomainException>(() => deletion.PlanAsync(tom.Id, selection, CancellationToken.None));
        await Assert.ThrowsAsync<DomainException>(() => deletion.DeleteAsync(tom.Id, selection, "", 0, CancellationToken.None));
        Assert.That(await ExistsAsync(felix.Id), Is.True);
    }

    [Test]
    public async Task EveryTraceGoes_ThePreviewCountsWhatWent_AndABystanderIsUntouched()
    {
        var (_, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var (doomed, _) = await Game.SignInGuestAsync(from: "192.0.2.210");
        var (bystander, _) = await Game.SignInGuestAsync(from: "192.0.2.210");
        var (other, _) = await Game.SignInGuestAsync(from: "192.0.2.211");
        await FurnishAsync(doomed.Id, bystander.Id);
        await FurnishAsync(other.Id, bystander.Id);
        var before = await RowsAsync();
        var bystanderBefore = await TracesAsync(bystander.Id);

        var plan = await PreviewAsync(admin, new DeletionView([doomed.Id]));
        Assert.That(await RowsAsync(), Is.EqualTo(before), "a preview changes nothing");
        var shown = plan.Players.Single();
        Assert.Multiple(() =>
        {
            Assert.That((shown.PlayerId, shown.Coins, plan.Careful), Is.EqualTo((doomed.Id, 9, 1)));
            Assert.That(shown.Friends.Select(f => (f.PlayerId, f.Pending, f.Going)), Is.EqualTo(new[] { (bystander.Id, false, false) }));
            Assert.That(shown.Care, Does.Contain("has coins").And.Contain("has friends or requests"));
        });

        using var deleted = await PostAsync(admin, Delete, new DeletionView([doomed.Id], Token: plan.Token, Careful: 1));
        Assert.That(deleted.StatusCode, Is.EqualTo(HttpStatusCode.OK));

        var after = await RowsAsync();
        int Gone(string table) => before[table] - after[table];
        var counts = plan.Counts;
        Assert.Multiple(() =>
        {
            Assert.That(
                (Gone("players"), Gone("player_logins"), Gone("player_items"), Gone("pets"), Gone("pet_supplies")),
                Is.EqualTo((counts.Players, counts.Logins, counts.Items, counts.Pets, counts.PetSupplies)));
            Assert.That(
                (Gone("homes"), Gone("home_furniture"), Gone("lane_plots"), Gone("friendships"), Gone("mutes")),
                Is.EqualTo((counts.Homes, counts.Furniture, counts.LanePlots, counts.Friendships, counts.Mutes)));
            Assert.That(
                (Gone("player_addresses"), Gone("player_moderation"), Gone("moderation_entries"), Gone("mushroom_picks"), Gone("kept_games")),
                Is.EqualTo((counts.Addresses, counts.Moderation, counts.ModerationLines, counts.MushroomPicks, counts.KeptGames)));
            Assert.That((Gone("reports"), Gone("report_lines"), Gone("club_music")), Is.EqualTo((counts.Reports, counts.ReportLines, 0)));
            Assert.That(
                (counts.Players, counts.Friendships, counts.Mutes, counts.MushroomPicks, counts.KeptGames, counts.Reports, counts.ClubMusic, counts.ReportsByKept),
                Is.EqualTo((1, 1, 2, 1, 1, 1, 1, 1)), "and there was something of each to go");
        });
        Assert.That((await TracesAsync(doomed.Id)).Keys, Is.SubsetOf(Kept), "no other column anywhere names them");
        var bystanderAfter = await TracesAsync(bystander.Id);
        Assert.Multiple(() =>
        {
            Assert.That(bystanderAfter["players.id"], Is.EqualTo(1));
            // One friendship, two mutes and one report were with the deleted cat; the ones with the other cat stay.
            Assert.That(bystanderAfter.Values.Sum(), Is.LessThan(bystanderBefore.Values.Sum()));
            Assert.That(bystanderAfter.GetValueOrDefault("player_addresses.player_id"), Is.EqualTo(1));
            Assert.That(bystanderAfter.GetValueOrDefault("club_music.beat_by"), Is.EqualTo(bystanderBefore.GetValueOrDefault("club_music.beat_by")));
        });
        var others = await TracesAsync(other.Id);
        Assert.That(
            others.GetValueOrDefault("friendships.first_player_id") + others.GetValueOrDefault("friendships.second_player_id"),
            Is.EqualTo(1));
    }

    [Test]
    public async Task NothingGoes_WhenThePlanNoLongerHolds_OrTheExtraStepIsMissed()
    {
        var (_, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var family = "Dl" + Guid.NewGuid().ToString("N")[..8];
        var first = await SeedAsync($"{family} one");
        var search = new DeletionView(Text: family);
        var plan = await PreviewAsync(admin, search);
        var second = await SeedAsync($"{family} two");

        using var grown = await PostAsync(admin, Delete, search with { Token = plan.Token });
        Assert.That(grown.StatusCode, Is.EqualTo(HttpStatusCode.Conflict), "the search finds more now");
        var refused = (await grown.Content.ReadFromJsonAsync<Refusal>(JsonOptions.Web))!;
        Assert.That(refused.Plan.Players.Select(p => p.PlayerId), Is.EquivalentTo(new[] { first, second }));

        await Game.Get<IPlayerService>().EarnCoinsAsync(second, 3, CancellationToken.None);
        using var richer = await PostAsync(admin, Delete, search with { Token = refused.Plan.Token });
        Assert.That(richer.StatusCode, Is.EqualTo(HttpStatusCode.Conflict), "one earned coins since");
        var now = await PreviewAsync(admin, search);
        Assert.That(now.Careful, Is.EqualTo(1));
        using var unsure = await PostAsync(admin, Delete, search with { Token = now.Token });
        Assert.That(unsure.StatusCode, Is.EqualTo(HttpStatusCode.Conflict), "the extra step");
        Assert.That((await ExistsAsync(first), await ExistsAsync(second)), Is.EqualTo((true, true)));

        using var done = await PostAsync(admin, Delete, search with { Token = now.Token, Careful = 1 });
        Assert.That(done.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        Assert.That((await ExistsAsync(first), await ExistsAsync(second)), Is.EqualTo((false, false)));
    }

    [Test]
    public async Task Yourself_Admins_ThePlaying_AndTheSanctioned_Stay()
    {
        var (me, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var (otherAdmin, _) = await Game.SignInGuestAsync();
        Game.Admins.Add(otherAdmin.Id);
        var (playing, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        await hub.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");
        var (muted, _) = await Game.SignInGuestAsync();
        using (var mute = await PostAsync(admin, $"/api/admin/players/{muted.Id}/moderate", new ModerateRequestView("mute", "Rude", "1h")))
        {
            mute.EnsureSuccessStatusCode();
        }

        var body = new DeletionView([me, otherAdmin.Id, playing.Id, muted.Id]);
        var plan = await PreviewAsync(admin, body);

        Assert.That(plan.Players, Is.Empty);
        Assert.That(plan.Spared.Select(s => s.PlayerId), Is.EquivalentTo(new[] { me, otherAdmin.Id, playing.Id, muted.Id }));
        using var done = await PostAsync(admin, Delete, body with { Token = plan.Token });
        Assert.That(done.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        foreach (var id in body.Ids!)
        {
            Assert.That(await ExistsAsync(id), Is.True);
        }
    }

    [Test]
    public async Task ADeletedCatsBrowser_GetsNoConnection_IsSignedOut_AndStartsAfresh()
    {
        var (_, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var (gone, cookie) = await Game.SignInGuestAsync();
        var plan = await PreviewAsync(admin, new DeletionView([gone.Id]));
        using var done = await PostAsync(admin, Delete, new DeletionView([gone.Id], Token: plan.Token));

        done.EnsureSuccessStatusCode();

        await Assert.ThatAsync(() => Game.ConnectAsync(cookie), Throws.InstanceOf<HttpRequestException>());
        using var browser = ClientFor(cookie);
        using var me = await browser.GetAsync("/api/me");
        Assert.That(me.StatusCode, Is.EqualTo(HttpStatusCode.NoContent));
        Assert.That(me.Headers.TryGetValues("Set-Cookie", out var set) && set.Any(c => c.StartsWith("pspsps=;", StringComparison.Ordinal)), Is.True);
        using var again = await browser.PostFromPageAsync("/auth/guest");
        var fresh = (await again.Content.ReadFromJsonAsync<PlayerProfile>(JsonOptions.Web))!;
        Assert.That(fresh.Id, Is.Not.EqualTo(gone.Id));
    }

    [Test]
    public async Task TheList_IsSortedEveryWay_AndTellsThrowaways()
    {
        var (_, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var family = "So" + Guid.NewGuid().ToString("N")[..8];
        var at = new DateTimeOffset(2026, 11, 1, 12, 0, 0, TimeSpan.Zero);
        var db = Game.Get<PspspsDbContext>();
        var b = Player.CreateGuest($"{family} b", FurColor.Grey, at);
        var a = Player.CreateGuest($"{family} a", FurColor.Black, at.AddDays(1));
        var c = Player.CreateGuest($"{family} c", FurColor.White, at.AddDays(2));
        db.Players.AddRange(b, a, c);
        await db.SaveChangesAsync();
        await db.Players.Where(p => p.Id == b.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.LastSeen, at.AddDays(9)));
        await db.Players.Where(p => p.Id == c.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.Coins, 5));

        async Task<IEnumerable<Guid>> List(PlayerSort sort, bool ascending, PlayerFilter filter = PlayerFilter.Everyone)
        {
            using var response = await PostAsync(
                admin, "/api/admin/players/search", new PlayerSearchView(family, filter, 0, sort, ascending));
            return (await response.Content.ReadFromJsonAsync<PlayerPageView>(JsonOptions.Web))!.Players.Select(p => p.PlayerId).ToList();
        }

        async Task Sorted(PlayerSort sort, params Guid[] ascending)
        {
            Assert.That(await List(sort, true), Is.EqualTo(ascending), $"{sort}");
            Assert.That(await List(sort, false), Is.EqualTo(ascending.Reverse()), $"{sort}, the other way");
        }

        await Sorted(PlayerSort.Made, b.Id, a.Id, c.Id);
        await Sorted(PlayerSort.Name, a.Id, b.Id, c.Id);
        await Sorted(PlayerSort.LastSeen, a.Id, c.Id, b.Id);
        // Equal coins go by ID, which is by when made.
        await Sorted(PlayerSort.Coins, b.Id, a.Id, c.Id);
        Assert.That(await List(PlayerSort.Made, true, PlayerFilter.NothingYet), Is.EqualTo(new[] { b.Id, a.Id }));
        Assert.That(await List(PlayerSort.Made, true, PlayerFilter.Throwaways), Is.EqualTo(new[] { a.Id }));
        var plan = await PreviewAsync(admin, new DeletionView(Text: family, Filter: PlayerFilter.NothingYet));
        Assert.That((plan.Players.Select(p => p.PlayerId).ToList(), plan.Careful), Is.EqualTo((new List<Guid> { b.Id, a.Id }, 0)),
            "what has nothing needs no care");
    }

    [Test]
    public async Task FriendsAreNamed_CountedAndSortedBy_AndNeedTheExtraStep()
    {
        var (_, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var family = "Fr" + Guid.NewGuid().ToString("N")[..8];
        var alone = await SeedAsync($"{family} alone");
        var felix = await SeedAsync($"{family} felix");
        var tom = await SeedAsync($"{family} tom");
        var ann = await SeedAsync($"{family} ann");
        await BefriendAsync(felix, tom, "Accepted");
        await BefriendAsync(felix, ann, "Pending");

        using var response = await PostAsync(
            admin, "/api/admin/players/search", new PlayerSearchView(family, PlayerFilter.WithFriends, 0, PlayerSort.Friends));
        var listed = (await response.Content.ReadFromJsonAsync<PlayerPageView>(JsonOptions.Web))!.Players;
        Assert.That(listed.Select(p => p.PlayerId), Is.EquivalentTo(new[] { felix, tom, ann }));
        Assert.That(listed[^1].PlayerId, Is.EqualTo(ann), "a request is no friend, so last by friends");
        Assert.That(listed.Single(p => p.PlayerId == felix) is { Friends: 1, Requests: 1 }, Is.True);

        var record = (await admin.GetFromJsonAsync<PlayerRecordView>($"/api/admin/players/{felix}", JsonOptions.Web))!;
        Assert.That(record.Friends.Select(f => (f.PlayerId, f.State)), Is.EqualTo(new[] { (tom, "Friends"), (ann, "RequestSent") }));

        var plan = await PreviewAsync(admin, new DeletionView([felix, tom, alone]));
        Assert.That(plan.Careful, Is.EqualTo(2), "the two with friends");
        var doomed = plan.Players.Single(p => p.PlayerId == felix);
        Assert.Multiple(() =>
        {
            Assert.That(doomed.Care, Does.Contain("has friends or requests"));
            Assert.That(
                doomed.Friends.Select(f => (f.PlayerId, f.DisplayName, f.Pending, f.Going)),
                Is.EqualTo(new[] { (tom, $"{family} tom", false, true), (ann, $"{family} ann", true, false) }));
        });
        using var unsure = await PostAsync(admin, Delete, new DeletionView([felix, tom, alone], Token: plan.Token));
        Assert.That(unsure.StatusCode, Is.EqualTo(HttpStatusCode.Conflict));
        Assert.That(await ExistsAsync(felix), Is.True);
    }

    [TestCase(false, TestName = "AFirstBanGivenAsTheyAreDeleted_Holds")]
    [TestCase(true, TestName = "ABanOnACatWarnedBefore_GivenAsTheyAreDeleted_Holds")]
    public async Task ABanGivenAsTheyAreDeleted_Holds(bool warned)
    {
        var (me, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var id = await SeedAsync("Made Up");
        if (warned)
        {
            using var warning = await PostAsync(admin, $"/api/admin/players/{id}/moderate", new ModerateRequestView("warn", "Be nice", null));
            warning.EnsureSuccessStatusCode();
        }

        var plan = await PreviewAsync(admin, new DeletionView([id]));
        await using var connection = new NpgsqlConnection(PostgresFixture.ConnectionString);
        await connection.OpenAsync();
        await using var banning = await connection.BeginTransactionAsync();
        var sql = warned
            ? "UPDATE player_moderation SET ban_reason = 'Spam', banned_at = now(), banned_by = @by WHERE player_id = @id"
            : "INSERT INTO player_moderation (player_id, ban_reason, banned_at, banned_by, version) VALUES (@id, 'Spam', now(), @by, 1)";
#pragma warning disable CA2100 // the test's own words
        await using (var ban = new NpgsqlCommand(sql, connection, banning))
#pragma warning restore CA2100
        {
            ban.Parameters.AddWithValue("id", id);
            ban.Parameters.AddWithValue("by", me);
            await ban.ExecuteNonQueryAsync();
        }

        var deleting = PostAsync(admin, Delete, new DeletionView([id], Token: plan.Token, Careful: plan.Careful));
        await WaitingOnALockAsync(deleting);
        await banning.CommitAsync();
        using var response = await deleting;

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Conflict));
        Assert.That(await ExistsAsync(id), Is.True);
    }

    // Until a statement waits for the ban's rows, or <request> is over without waiting.
    private static async Task WaitingOnALockAsync(Task request)
    {
        await using var connection = new NpgsqlConnection(PostgresFixture.ConnectionString);
        await connection.OpenAsync();
        for (var tries = 0; tries < 200 && !request.IsCompleted; tries++)
        {
            if (await CountAsync(connection, "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock'") > 0)
            {
                return;
            }

            await Task.Delay(50);
        }

        Assert.Fail("the delete didn't wait for the ban");
    }

    [Test]
    public async Task ADeleteSavedBeforeTheConnectionDropped_IsStillToldAsDeleted()
    {
        var (me, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var id = await SeedAsync("Made Up");
        var selection = new DeletionSelection([id], new PlayerSearch());
        var dropped = new DropsAfterCommit();
        await using var db = new PspspsDbContext(new DbContextOptionsBuilder<PspspsDbContext>()
            .UseNpgsql(PostgresFixture.ConnectionString, npgsql => npgsql.EnableRetryOnFailure())
            .UseSnakeCaseNamingConvention().AddInterceptors(dropped).Options);
        var deletion = new PlayerDeletion(db, Game.Get<IAdmins>(), TimeProvider.System, Game.Get<IOpenTabs>());
        var plan = await deletion.PlanAsync(me, selection, CancellationToken.None);

        var result = await deletion.DeleteAsync(me, selection, plan.Token, plan.Careful, CancellationToken.None);

        Assert.That((dropped.Dropped, result.Outcome), Is.EqualTo((true, DeletionOutcome.Deleted)));
        Assert.That(result.Plan.Players.Select(p => p.PlayerId), Is.EqualTo(new[] { id }), "so that the game is told");
        Assert.That(await ExistsAsync(id), Is.False);
    }

    // The connection drops once, after the database has kept the transaction and before the server hears of it.
    private sealed class DropsAfterCommit : DbTransactionInterceptor
    {
        public bool Dropped { get; private set; }

        public override Task TransactionCommittedAsync(
            DbTransaction transaction, TransactionEndEventData eventData, CancellationToken cancellationToken = default)
        {
            if (Dropped)
            {
                return Task.CompletedTask;
            }

            Dropped = true;
            throw new NpgsqlException("The connection dropped.", new IOException());
        }
    }

    [Test]
    public async Task OnlyTheOldestFiveHundredGoAtOnce_AndMoreTickedIsSaidSo()
    {
        var (_, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var family = "Mx" + Guid.NewGuid().ToString("N")[..8];
        var at = new DateTimeOffset(2026, 10, 1, 0, 0, 0, TimeSpan.Zero);
        var players = Enumerable.Range(0, DeletionSelection.MostAtOnce + 2)
            .Select(i => Player.CreateGuest($"{family} {i}", FurColor.Grey, at.AddMinutes(i)))
            .ToList();
        var db = Game.Get<PspspsDbContext>();
        db.Players.AddRange(players);
        await db.SaveChangesAsync();

        var plan = await PreviewAsync(admin, new DeletionView(Text: family));
        using var tooMany = await PostAsync(admin, Preview, new DeletionView([.. players.Select(p => p.Id)]));

        Assert.That(plan.Matched, Is.EqualTo(players.Count));
        Assert.That(plan.Players.Select(p => p.PlayerId), Is.EqualTo(players.Take(DeletionSelection.MostAtOnce).Select(p => p.Id)));
        Assert.That(tooMany.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
        Assert.That(await tooMany.Content.ReadAsStringAsync(), Does.Contain("At most 500 go at once"));

        using var done = await PostAsync(admin, Delete, new DeletionView(Text: family, Token: plan.Token));
        Assert.That(done.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        var ids = players.Select(p => p.Id).ToList();
        Assert.That(
            await Game.Get<PspspsDbContext>().Players.Where(p => ids.Contains(p.Id)).Select(p => p.Id).ToListAsync(),
            Is.EquivalentTo(ids.Skip(DeletionSelection.MostAtOnce)));
    }

    [Test]
    public async Task ACatWithTheGameOpen_Stays_EvenOutsideAnyWorld_AndSoDoesABannedOne()
    {
        var (_, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var (open, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        // Answered only once the connection is in.
        await hub.InvokeAsync<object>("GetMutes");
        var banned = await SeedAsync("Made Up");
        using (var ban = await PostAsync(admin, $"/api/admin/players/{banned}/moderate", new ModerateRequestView("ban", "Spam", "24h")))
        {
            ban.EnsureSuccessStatusCode();
        }

        var plan = await PreviewAsync(admin, new DeletionView([open.Id, banned]));

        Assert.That(plan.Players, Is.Empty);
        Assert.That(plan.Spared.Select(s => s.PlayerId), Is.EquivalentTo(new[] { open.Id, banned }));
        Assert.That(plan.Spared.Single(s => s.PlayerId == open.Id).Why, Is.EqualTo("Has the game open."));
    }

    [Test]
    public async Task ATabIsCounted_UntilItCloses_OrNothingRenewsIt()
    {
        var tabs = Game.Get<IGrainFactory>().GetGrain<IPlayerTabsGrain>(Guid.NewGuid());
        await tabs.Open("one");
        await tabs.Open("two");
        await tabs.Close("one");
        Assert.That(await tabs.AnyOpen(), Is.True);

        Game.GrainClock.Advance(SessionLease.RenewEvery);
        await tabs.Open("two");
        Game.GrainClock.Advance(SessionLease.Duration);
        Assert.That(await tabs.AnyOpen(), Is.True, "renewed");
        Game.GrainClock.Advance(TimeSpan.FromSeconds(1));
        Assert.That(await tabs.AnyOpen(), Is.False, "its pod is gone");
    }

    [Test]
    public async Task DeletedCatsTabsAreClosed_AndFriendsWhoStayAreTold()
    {
        var (_, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var (friend, friendHub) = await Game.ConnectGuestAsync();
        await using var staying = friendHub;
        var told = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        friendHub.On<Guid>("FriendsChanged", _ => told.TrySetResult());
        await friendHub.InvokeAsync<object>("GetMutes");
        var gone = await SeedAsync("Made Up");
        await BefriendAsync(gone, friend.Id, "Accepted");
        var plan = await PreviewAsync(admin, new DeletionView([gone]));

        using var done = await PostAsync(admin, Delete, new DeletionView([gone], Token: plan.Token, Careful: 1));
        done.EnsureSuccessStatusCode();
        await told.Task.WaitAsync(TimeSpan.FromSeconds(10));

        // A tab that got in as its cat was deleted is closed too.
        var (late, lateHub) = await Game.ConnectGuestAsync();
        await using var closing = lateHub;
        var closed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        lateHub.Closed += _ =>
        {
            closed.TrySetResult();
            return Task.CompletedTask;
        };
        await lateHub.InvokeAsync<object>("GetMutes");
        await Game.Get<IModerationEffects>().DeletedAsync([late.Id], [], []);
        await closed.Task.WaitAsync(TimeSpan.FromSeconds(15));
    }

    [Test]
    public async Task TheOnlineFilter_DeletesNobody()
    {
        var (_, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var (playing, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        await hub.InvokeAsync<RoomSnapshot>("EnterWorld", "tabby");

        var plan = await PreviewAsync(admin, new DeletionView(Filter: PlayerFilter.Online));

        Assert.That(plan.Players, Is.Empty);
        Assert.That(plan.Spared.Select(s => s.PlayerId), Does.Contain(playing.Id));
    }

    [Test]
    public async Task AGuestMadeToday_IsNoThrowaway()
    {
        var (_, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var family = "Td" + Guid.NewGuid().ToString("N")[..8];
        // Made now by the clock the list reads, which other tests move on.
        var db = Game.Get<PspspsDbContext>();
        db.Players.Add(Player.CreateGuest($"{family} new", FurColor.Grey, Game.ModerationTime.GetUtcNow()));
        await db.SaveChangesAsync();

        var nothing = await PreviewAsync(admin, new DeletionView(Text: family, Filter: PlayerFilter.NothingYet));
        var thrown = await PreviewAsync(admin, new DeletionView(Text: family, Filter: PlayerFilter.Throwaways));
        using var response = await PostAsync(admin, "/api/admin/players/search", new PlayerSearchView(family));
        var listed = (await response.Content.ReadFromJsonAsync<PlayerPageView>(JsonOptions.Web))!.Players.Single();

        Assert.That((nothing.Matched, thrown.Matched, listed.OneVisit), Is.EqualTo((1, 0, false)));
    }

    [TestCase("saved game", "has a saved game")]
    [TestCase("mushroom", "has picked mushrooms")]
    [TestCase("mutes", "muted someone")]
    [TestCase("muted", "was muted by someone")]
    [TestCase("report", "filed reports")]
    public async Task ThisIsSomething_ShownOnTheCat(string thing, string why)
    {
        var (me, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var family = "Sm" + Guid.NewGuid().ToString("N")[..8];
        var id = await SeedAsync(family);
        var db = Game.Get<PspspsDbContext>();
        var now = DateTimeOffset.UtcNow;
        await (thing switch
        {
            "saved game" => db.Database.ExecuteSqlAsync(
                $"INSERT INTO kept_games (player_id, kind, started_at, scored) VALUES ({id}, 'cart#1', {now}, 0)"),
            "mushroom" => db.Database.ExecuteSqlAsync(
                $"INSERT INTO mushroom_picks (player_id, room_id, spot_x, spot_z, grows_back_at) VALUES ({id}, 'town-square', 1, 1, {now})"),
            "mutes" => db.Database.ExecuteSqlAsync($"INSERT INTO mutes (muter_id, muted_id, muted_at) VALUES ({id}, {me}, {now})"),
            "muted" => db.Database.ExecuteSqlAsync($"INSERT INTO mutes (muter_id, muted_id, muted_at) VALUES ({me}, {id}, {now})"),
            _ => db.Database.ExecuteSqlAsync(
                $@"INSERT INTO reports (id, reporter_id, reported_id, reported_name, reason, world_id, room, filed_at, status)
                   VALUES ({Guid.NewGuid()}, {id}, {me}, 'Made Up', 'MeanChat', 'tabby', 'town-square', {now}, 'Open')"),
        });

        var plan = await PreviewAsync(admin, new DeletionView(Text: family));
        var nothing = await PreviewAsync(admin, new DeletionView(Text: family, Filter: PlayerFilter.NothingYet));

        Assert.That(plan.Players.Single().Care, Is.EqualTo(new[] { why }));
        Assert.That(nothing.Matched, Is.Zero);
    }

    // What the game gives by itself: a home row, the coat and bed a cat is born with, a house on the lane, and here a look
    // saved just as the house looked anyway.
    [Test]
    public async Task AGuestWithOnlyWhatCameByItself_IsAThrowaway_AndNeedsNoExtraStep()
    {
        var (_, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var (cat, _) = await Game.SignInGuestAsync();
        await MadeLongAgoAsync(cat.Id);
        await GivePlotAsync(cat.Id);
        await ChangeHomeAsync(cat.Id, home => home.Dress(HouseLook.DefaultFor(cat.Id), _ => true));

        var thrown = await PreviewAsync(admin, new DeletionView(Text: cat.Id.ToString(), Filter: PlayerFilter.Throwaways));

        var shown = thrown.Players.Single();
        Assert.That((shown.HouseOnTheLane, thrown.Counts.LanePlots, thrown.Careful), Is.EqualTo((true, 1, 0)));
        Assert.That(shown.Care, Is.Empty);
        using var done = await PostAsync(admin, Delete, new DeletionView(Text: cat.Id.ToString(), Filter: PlayerFilter.Throwaways, Token: thrown.Token));
        Assert.That(done.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        Assert.That(await ExistsAsync(cat.Id), Is.False);
    }

    [TestCase("look")]
    [TestCase("lights")]
    [TestCase("visitors")]
    public async Task AHomeTheCatChanged_IsSomething(string change)
    {
        var (_, asAdmin) = await AdminAsync();
        using var admin = asAdmin;
        var (cat, _) = await Game.SignInGuestAsync();
        await ChangeHomeAsync(cat.Id, home =>
        {
            switch (change)
            {
                case "look":
                    home.Dress(HouseLook.DefaultFor(cat.Id) with { Yard = [null, null, null, null, null] }, _ => true);
                    break;
                case "lights":
                    home.KeepLightsOff(true);
                    break;
                default:
                    home.LetIn(HomeVisitors.Nobody);
                    break;
            }
        });

        var plan = await PreviewAsync(admin, new DeletionView([cat.Id]));
        var nothing = await PreviewAsync(admin, new DeletionView(Text: cat.Id.ToString(), Filter: PlayerFilter.NothingYet));

        Assert.That(plan.Players.Single().Care, Is.EqualTo(new[] { "made a home" }));
        Assert.That(nothing.Matched, Is.Zero);
    }

    private static async Task ChangeHomeAsync(Guid owner, Action<Home> change)
    {
        var db = Game.Get<PspspsDbContext>();
        change(await db.Homes.SingleAsync(h => h.OwnerId == owner));
        await db.SaveChangesAsync();
    }

    private static Task<int> MadeLongAgoAsync(Guid id)
    {
        var then = Game.ModerationTime.GetUtcNow().AddDays(-3);
        return Game.Get<PspspsDbContext>().Players.Where(p => p.Id == id)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, then).SetProperty(p => p.LastSeen, then));
    }

    private static Task<int> GivePlotAsync(Guid id)
    {
        var now = DateTimeOffset.UtcNow;
        var plot = id.ToString("N")[^8..];
        return Game.Get<PspspsDbContext>().Database.ExecuteSqlAsync(
            $"INSERT INTO lane_plots (plot_id, owner_id, given_at, last_seen) VALUES ({plot}, {id}, {now}, {now})");
    }

    private static Task<int> BefriendAsync(Guid asking, Guid asked, string status)
    {
        var now = DateTimeOffset.UtcNow;
        return Game.Get<PspspsDbContext>().Database.ExecuteSqlAsync(
            $@"INSERT INTO friendships (first_player_id, second_player_id, requester_id, status, requested_at)
               VALUES (LEAST({asking}, {asked}), GREATEST({asking}, {asked}), {asking}, {status}, {now})");
    }

    // Something in every table that is keyed by a player, for <id>, some of it with <friend>.
    private static async Task FurnishAsync(Guid id, Guid friend)
    {
        var db = Game.Get<PspspsDbContext>();
        var now = DateTimeOffset.UtcNow;
        await db.Players.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.Coins, 9));
        await Game.Get<IPlayerService>().LinkLoginAsync(id, LoginProvider.Discord, PlayerServiceTests.NewKey(), CancellationToken.None);
        db.MushroomPicks.Add(MushroomPick.Of(id, new Forage(new MushroomPatch("town-square", new Position(1, 1)), 1, TimeSpan.FromHours(1)), now));
        db.KeptGames.Add(KeptGame.Of(id, "cart", 1, now, 0, null));
        db.ClubMusic.Add(new ClubMusic("test/" + id, "track", "beat", null, null).PutOnBy(id, friend, null, null));
        await db.SaveChangesAsync();
        var about = Guid.NewGuid();
        var plot = id.ToString("N")[^8..];
        await db.Database.ExecuteSqlAsync(
            $@"INSERT INTO friendships (first_player_id, second_player_id, requester_id, status, requested_at)
               VALUES (LEAST({id}, {friend}), GREATEST({id}, {friend}), {id}, 'Accepted', {now});
               INSERT INTO mutes (muter_id, muted_id, muted_at) VALUES ({id}, {friend}, {now}), ({friend}, {id}, {now});
               INSERT INTO reports (id, reporter_id, reported_id, reported_name, reason, world_id, room, filed_at, status)
               VALUES ({about}, {friend}, {id}, 'Made Up', 'MeanChat', 'tabby', 'town-square', {now}, 'Open'),
                      ({Guid.NewGuid()}, {id}, {friend}, 'Made Up', 'MeanChat', 'tabby', 'town-square', {now}, 'Open');
               INSERT INTO report_lines (report_id, position, at, display_name, player_id, text)
               VALUES ({about}, 0, {now}, 'Made Up', {id}, 'hello');
               INSERT INTO home_furniture (id, home_owner_id, item_id, quarter_turns, x, z)
               VALUES ({Guid.NewGuid()}, {id}, 'furniture.bed', 0, 0, 0);
               INSERT INTO lane_plots (plot_id, owner_id, given_at, last_seen) VALUES ({plot}, {id}, {now}, {now});
               INSERT INTO pets (id, player_id, name, colour, adopted_at, food, play, rest, clean, version, in_backyard)
               VALUES ({Guid.NewGuid()}, {id}, 'Pip', 'Green', {now}, 50, 50, 50, 50, 0, false);
               INSERT INTO pet_supplies (player_id, item_id, count) VALUES ({id}, 'food.apple', 2)");
        using var admin = (await AdminAsync()).Client;
        using var warned = await PostAsync(admin, $"/api/admin/players/{id}/moderate", new ModerateRequestView("warn", "Be nice", null));
        warned.EnsureSuccessStatusCode();
    }

    private static async Task<Guid> SeedAsync(string name)
    {
        var db = Game.Get<PspspsDbContext>();
        var player = Player.CreateGuest(name, FurColor.Grey, DateTimeOffset.UtcNow);
        db.Players.Add(player);
        await db.SaveChangesAsync();
        return player.Id;
    }

    private static Task<bool> ExistsAsync(Guid id) => Game.Get<PspspsDbContext>().Players.AnyAsync(p => p.Id == id);

    private static async Task<List<(string Table, string Column)>> ColumnsAsync(NpgsqlConnection connection, string where)
    {
        await using var command = new NpgsqlCommand(
#pragma warning disable CA2100 // the test's own words
            $"SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND {where}", connection);
#pragma warning restore CA2100
        await using var reader = await command.ExecuteReaderAsync();
        var columns = new List<(string, string)>();
        while (await reader.ReadAsync())
        {
            columns.Add((reader.GetString(0), reader.GetString(1)));
        }

        return columns;
    }

    private static async Task<int> CountAsync(NpgsqlConnection connection, string sql, Guid? id = null)
    {
#pragma warning disable CA2100 // names from the database's own catalogue
        await using var command = new NpgsqlCommand(sql, connection);
#pragma warning restore CA2100
        if (id is { } value)
        {
            command.Parameters.AddWithValue("id", value);
        }

        return Convert.ToInt32(await command.ExecuteScalarAsync(), System.Globalization.CultureInfo.InvariantCulture);
    }

    // Every uuid column of every table that names the player, with how often: a table added later is looked in too.
    private static async Task<Dictionary<string, int>> TracesAsync(Guid id)
    {
        await using var connection = new NpgsqlConnection(PostgresFixture.ConnectionString);
        await connection.OpenAsync();
        var traces = new Dictionary<string, int>();
        foreach (var (table, column) in await ColumnsAsync(connection, "data_type = 'uuid'"))
        {
            var many = await CountAsync(connection, $"SELECT count(*) FROM \"{table}\" WHERE \"{column}\" = @id", id);
            if (many > 0)
            {
                traces[$"{table}.{column}"] = many;
            }
        }

        return traces;
    }

    // How many rows each table has. Nothing else in the run writes at the same time: the tests go one after another.
    private static async Task<Dictionary<string, int>> RowsAsync()
    {
        await using var connection = new NpgsqlConnection(PostgresFixture.ConnectionString);
        await connection.OpenAsync();
        var rows = new Dictionary<string, int>();
        foreach (var table in (await ColumnsAsync(connection, "ordinal_position = 1")).Select(c => c.Table))
        {
            rows[table] = await CountAsync(connection, $"SELECT count(*) FROM \"{table}\"");
        }

        return rows;
    }

    private const string Preview = "/api/admin/players/deletion/preview";
    private const string Delete = "/api/admin/players/deletion";

    private static async Task<(Guid Id, HttpClient Client)> AdminAsync()
    {
        var (admin, cookie) = await Game.SignInGuestAsync();
        Game.Admins.Add(admin.Id);
        return (admin.Id, ClientFor(cookie));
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

    private static async Task<HttpResponseMessage> PostAsync<T>(HttpClient client, string url, T body, string site = "same-origin")
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(body, options: JsonOptions.Web) };
        request.Headers.Add("Sec-Fetch-Site", site);
        return await client.SendAsync(request);
    }

    private static async Task<DeletionPlan> PreviewAsync(HttpClient admin, DeletionView body)
    {
        using var response = await PostAsync(admin, Preview, body);
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        return (await response.Content.ReadFromJsonAsync<DeletionPlan>(JsonOptions.Web))!;
    }

    private sealed record Refusal(string Message, DeletionPlan Plan);
}
