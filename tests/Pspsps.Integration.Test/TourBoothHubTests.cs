using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;
using Pspsps.Domain.Tours;
using Pspsps.Domain.Worlds;
using Pspsps.Infrastructure.Persistence;
using Pspsps.Server.Game;

namespace Pspsps.Integration.Test;

/// <summary>
/// The tour booth through the hub, against the database. A new database has no Peakside Village, so the booth is put in a
/// draft of the Café, which the admins' preview world plays: a cat too young is told how long to wait; once 45 days old it
/// fails, takes the quiz again at once and passes, and the hat it gets is saved once; in the hat it gives a tour of the
/// Café, which a cat there hears as a chat line.
/// </summary>
public sealed class TourBoothHubTests
{
    private static GameFactory Game => PostgresFixture.Game;

    private static PspspsDbContext Db() => new(new DbContextOptionsBuilder<PspspsDbContext>()
        .UseNpgsql(PostgresFixture.ConnectionString)
        .UseSnakeCaseNamingConvention()
        .Options);

    // The quiz answered: every question right but the first <wrong>.
    private static TourAnswerView[] Answers(TourBoothView booth, int wrong) =>
        Answers(booth.Questions.Select(view => TourQuiz.Questions.Single(q => q.Id == view.Id)), wrong);

    // <questions> answered: each right but the first <wrong>.
    private static TourAnswerView[] Answers(IEnumerable<TourQuestion> questions, int wrong) =>
        [.. questions.Select((q, i) => new TourAnswerView(q.Id, i < wrong ? (q.Answer + 1) % q.Choices.Count : q.Answer))];

    [Test]
    public async Task TheQuiz_WaitsFor45Days_CanBeRetaken_AndPassingGivesTheHatOnce_WhichGivesTours()
    {
        var ct = CancellationToken.None;
        var (tom, tomCookie) = await Game.SignInGuestAsync();
        var (felix, felixCookie) = await Game.SignInGuestAsync();
        Game.Admins.Add(tom.Id);
        Game.Admins.Add(felix.Id);
        await using var db = Db();
        var editor = new RoomEditor(db, Game.Services.GetRequiredService<IRoomLibrary>(), TimeProvider.System);
        var cafe = (await editor.GetAsync("cafe", ct))!.Published!;
        var booth = new Prop(PropKinds.Village2TourBooth, new Position(-1.5, 0), 1.0);

        // The preview plays drafts only while they all fit together: a draft another test left behind must not stand in the way.
        foreach (var left in await db.RoomVersions.Where(v => v.State == RoomVersionState.Draft).Select(v => v.RoomId).Distinct().ToListAsync(ct))
        {
            await editor.DiscardDraftAsync(left, tom.Id, ct);
        }

        try
        {
            Assert.That(await editor.SaveDraftAsync("cafe", cafe with { Props = [.. cafe.Props, booth] }, tom.Id, null, ct), Is.Empty);
            Assert.That(Game.Services.GetRequiredService<IRoomLibrary>().OfWorld(WorldCatalog.PreviewId).Find("cafe")?.HasTourBooth, Is.True, "the preview plays the draft");
            var tomHub = await Game.ConnectAsync(tomCookie);
            var felixHub = await Game.ConnectAsync(felixCookie);
            await using var _ = tomHub;
            await using var __ = felixHub;
            var felixHears = new Recorder(felixHub);
            await tomHub.InvokeAsync<RoomSnapshot>("EnterWorld", WorldCatalog.PreviewId);
            var away = await Assert.ThrowsAsync<HubException>(() => tomHub.InvokeAsync<TourBoothView>("OpenTourBooth"));
            await tomHub.InvokeAsync<RoomSnapshot>("GoToRoom", "cafe");

            var young = await tomHub.InvokeAsync<TourBoothView>("OpenTourBooth");
            Assert.Multiple(() =>
            {
                Assert.That(away!.Message, Does.Contain("Peakside Village"), "only at the booth");
                Assert.That((young.IsGuide, young.DaysLeft, young.MinimumAgeDays, young.PassMark), Is.EqualTo((false, 45, 45, 7)));
                Assert.That(young.Questions, Is.Empty, "no quiz for a cat too young");
            });

            await db.Database.ExecuteSqlAsync($"UPDATE players SET created_at = created_at - interval '46 days' WHERE id = {tom.Id}", ct);
            var undealt = await Assert.ThrowsAsync<HubException>(() => tomHub.InvokeAsync<TourResultView>("AnswerTourQuiz", Answers(TourQuiz.Questions.Take(8), wrong: 0)));
            var first = await tomHub.InvokeAsync<TourBoothView>("OpenTourBooth");
            // Eight questions the browser picks, all right, but not the ones it was dealt.
            var picked = Answers(TourQuiz.Questions.OrderBy(q => first.Questions.Any(d => d.Id == q.Id)).Take(8), wrong: 0);
            var chosen = await Assert.ThrowsAsync<HubException>(() => tomHub.InvokeAsync<TourResultView>("AnswerTourQuiz", picked));
            var failed = await tomHub.InvokeAsync<TourResultView>("AnswerTourQuiz", Answers(first, wrong: 2));
            var second = await tomHub.InvokeAsync<TourBoothView>("OpenTourBooth");
            var passed = await tomHub.InvokeAsync<TourResultView>("AnswerTourQuiz", Answers(second, wrong: 1));
            var guide = await tomHub.InvokeAsync<TourBoothView>("OpenTourBooth");
            var again = await Assert.ThrowsAsync<HubException>(() => tomHub.InvokeAsync<TourResultView>("AnswerTourQuiz", Answers(second, wrong: 0)));
            await using var check = Db();
            var saved = await check.Players.AsNoTracking().SingleAsync(p => p.Id == tom.Id, ct);
            var hats = saved.Items.Count(item => item.ItemId == ShopCatalog.TourGuideHatId);

            Assert.Multiple(() =>
            {
                Assert.That((first.DaysLeft, first.Questions.Count), Is.EqualTo((0, TourQuiz.Length)), "eight questions, once 45 days old");
                Assert.That(first.Questions.Select(q => q.Id), Is.Unique);
                Assert.That(undealt!.Message, Does.Contain("Open the tour booth"), "no quiz was dealt");
                Assert.That(chosen!.Message, Does.Contain("questions you were given"), "only the dealt questions are marked");
                Assert.That(failed, Is.EqualTo(new TourResultView(6, 8, false, false)));
                Assert.That(second.Questions, Has.Count.EqualTo(TourQuiz.Length), "a failed quiz is taken again at once");
                Assert.That(passed, Is.EqualTo(new TourResultView(7, 8, true, true)));
                Assert.That((guide.IsGuide, guide.Questions.Count), Is.EqualTo((true, 0)));
                Assert.That(again!.Message, Does.Contain("tour guide already"));
                Assert.That(hats, Is.EqualTo(1), "the hat, saved once");
            });

            var bareHeaded = await Assert.ThrowsAsync<HubException>(() => tomHub.InvokeAsync("GiveTour"));
            await tomHub.InvokeAsync<ShopView>("Wear", ShopCatalog.TourGuideHatId);
            await felixHub.InvokeAsync<RoomSnapshot>("EnterWorld", WorldCatalog.PreviewId);
            await felixHub.InvokeAsync<RoomSnapshot>("GoToRoom", "cafe");
            await tomHub.InvokeAsync("GiveTour");
            var line = await felixHears.Next<ChatView>("ChatSaid", c => c.PlayerId == tom.Id);
            var tooSoon = await Assert.ThrowsAsync<HubException>(() => tomHub.InvokeAsync("GiveTour"));
            await tomHub.InvokeAsync<RoomSnapshot>("GoHome");
            var atHome = await Assert.ThrowsAsync<HubException>(() => tomHub.InvokeAsync("GiveTour"));

            Assert.Multiple(() =>
            {
                Assert.That(bareHeaded!.Message, Does.Contain("tour guide hat"));
                Assert.That(line.Text, Is.EqualTo(TourLines.For("cafe")), "the Café's line, said in the room");
                Assert.That(tooSoon!.Message, Does.Contain("Not so fast"), "one tour every ten seconds");
                Assert.That(atHome!.Message, Does.Contain("no tour"), "a home has no tour");
            });
        }
        finally
        {
            await editor.DiscardDraftAsync("cafe", tom.Id, ct);
        }
    }
}
