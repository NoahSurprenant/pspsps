using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;
using Pspsps.Infrastructure.Persistence;

namespace Pspsps.Integration.Test;

/// <summary>
/// The rounded rink's way into a game whose rink is live with the frozen one (frozen-rink-before.json, as it was before it) and has no
/// drafts, whose versions say nothing of overlays: imported, published, rolled back and published again.
/// </summary>
public sealed class RinkRollbackTests
{
    private const string Rink = "ice-rink";

    private const string Cafe = "cafe";

    /// <summary>The starting rooms are all indoors and the square, so the rink is walked to by a door between it and the café, clear of both rinks' boards.</summary>
    private static readonly DoorLayout FromTheCafe = new("rink", RoomEdge.West, 1.5, Rink, Cafe);

    private static readonly DoorLayout ToTheCafe = new(Cafe, RoomEdge.South, 0, Cafe, FromTheCafe.Id) { Inset = 3 };

    private static readonly DateTimeOffset January = new(2027, 1, 15, 12, 0, 0, TimeSpan.Zero);

    private static readonly DateTimeOffset July = new(2027, 7, 15, 12, 0, 0, TimeSpan.Zero);

    private Guid _admin;

    private static IRoomEditor Editor => PostgresFixture.Game.Get<IRoomEditor>();

    private static PspspsDbContext Db() => new(new DbContextOptionsBuilder<PspspsDbContext>()
        .UseNpgsql(PostgresFixture.ConnectionString)
        .UseSnakeCaseNamingConvention()
        .Options);

    private static RoomOverlay Before => JsonSerializer.Deserialize<RoomOverlay>(
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "frozen-rink-before.json")), ContentFile.Json)!;

    private static ContentFile FileWith(RoomOverlay overlay)
    {
        var all = ContentFile.Embedded();
        return new ContentFile(Rooms: [.. all.RoomList.Where(room => room.Id == Rink).Select(room => room with { Layout = room.Layout with { Doors = [ToTheCafe] } })], Looks: new DraftLooks(Variants: all.VariantList), Painters: all.PainterList, Overlays: [overlay]);
    }

    /// <summary>Gives the live café the door to the rink, or takes it away again.</summary>
    private static async Task CafeLeadsToTheRinkAsync(bool leads)
    {
        await using var db = Db();
        var cafe = await db.RoomVersions.SingleAsync(v => v.RoomId == Cafe && v.State == RoomVersionState.Published);
        var others = cafe.Layout.Doors.Where(door => door.Id != FromTheCafe.Id);
        db.Entry(cafe).Property(v => v.Layout).CurrentValue = cafe.Layout with { Doors = [.. leads ? others.Append(FromTheCafe) : others] };
        await db.SaveChangesAsync();
    }

    /// <summary>The live overlay of that ID as it is written: what it adds and takes away, its look, its name and its dates.</summary>
    private static async Task<string?> LiveAsync(string id = "winter")
    {
        await using var db = Db();
        var entry = await db.RoomOverlays.AsNoTracking().SingleOrDefaultAsync(o => o.RoomId == Rink && o.Id == id);
        return entry is null ? null : JsonSerializer.Serialize(entry.ToOverlay(), ContentFile.Json);
    }

    /// <summary>The rink as players have it on a day.</summary>
    private static async Task<RoomDefinition> RinkOnAsync(DateTimeOffset day)
    {
        await using var db = Db();
        var layout = (await db.RoomVersions.AsNoTracking().SingleAsync(v => v.RoomId == Rink && v.State == RoomVersionState.Published)).Layout;
        var overlays = (await db.RoomOverlays.AsNoTracking().Where(o => o.RoomId == Rink).ToListAsync()).Select(o => o.ToOverlay());
        return RoomOverlays.Apply(layout.ToDefinition(Rink), overlays, day);
    }

    /// <summary>How far east a puck pushed into the rink's corner gets: 10.8 m between square boards, less on a rounded one's arc.</summary>
    private static double CornerOf(RoomDefinition rink)
    {
        var puck = PitchBall.Of(rink, spot => spot)!;
        for (var i = 0; i < 12; i++)
        {
            puck.Kick(new Position(puck.Position.X - 0.2, puck.Position.Z - 0.2), puck.Position);
            puck.Step(0.25);
        }

        return puck.Position.X;
    }

    [SetUp]
    public async Task TheRinkIsLive_WithTheFrozenOneAsItWas_AndNothingRecorded()
    {
        var (player, _) = await PostgresFixture.Game.SignInGuestAsync();
        _admin = player.Id;
        PostgresFixture.Game.Admins.Add(_admin);
        await ClearAsync();
        // The looks and painters both rinks are drawn with; the rink and its overlay go straight in, as the live game has them.
        var file = FileWith(Before);
        var report = await Editor.ImportAsync(file with { Rooms = null, Overlays = null }, _admin, CancellationToken.None);
        Assert.That(report.Problems, Is.Empty);

        var now = DateTimeOffset.UtcNow;
        var rink = file.RoomList.Single();
        await using (var db = Db())
        {
            db.RoomVersions.Add(RoomVersion.Published(Rink, rink.Layout, now));
            db.RoomOverlays.Add(RoomOverlayEntry.Of(Before));
            if (rink.Look is { } look)
            {
                var painters = await db.PainterRecipes.AsNoTracking().Select(r => new { r.Surface, r.Id }).ToListAsync();
                db.RoomLooks.Add(RoomLookEntry.Of(Rink, look, now, LookNames.BuiltIn.With(painters.Select(p => (p.Surface, p.Id)), [])));
            }

            await db.SaveChangesAsync();
        }

        await CafeLeadsToTheRinkAsync(true);
        await PostgresFixture.Game.Get<IRoomLibrary>().RefreshAsync(CancellationToken.None);
        await using var saved = Db();
        Assert.That((await saved.RoomVersions.AsNoTracking().SingleAsync(v => v.RoomId == Rink)).Overlays, Is.Null, "as the versions of before this was recorded are");
    }

    [TearDown]
    public async Task ClearAsync()
    {
        await using var db = Db();
        db.RoomVersions.RemoveRange(await db.RoomVersions.Where(v => v.RoomId == Rink).ToListAsync());
        db.RoomOverlays.RemoveRange(await db.RoomOverlays.Where(o => o.RoomId == Rink).ToListAsync());
        db.RoomLooks.RemoveRange(await db.RoomLooks.Where(l => l.Id == Rink).ToListAsync());
        await db.SaveChangesAsync();
        await CafeLeadsToTheRinkAsync(false);
        await PostgresFixture.Game.Get<IRoomLibrary>().RefreshAsync(CancellationToken.None);
    }

    [Test]
    public async Task TheRoundedRink_IsImported_Published_RolledBackToExactlyTheOldOne_AndPublishedAgain()
    {
        var rounded = ContentFile.Embedded().OverlayList.Single(o => o.RoomId == Rink);
        var (live, winter, summer) = (await LiveAsync(), await RinkOnAsync(January), await RinkOnAsync(July));

        var report = await Editor.ImportAsync(FileWith(rounded), _admin, CancellationToken.None);
        var imported = await LiveAsync();
        await Editor.PublishAsync(Rink, [], _admin, CancellationToken.None);
        var published = await RinkOnAsync(January);

        await Editor.RollbackAsync(Rink, 1, _admin, CancellationToken.None);
        var (liveBack, winterBack, summerBack) = (await LiveAsync(), await RinkOnAsync(January), await RinkOnAsync(July));
        var detail = await Editor.GetAsync(Rink, CancellationToken.None);

        var again = await Editor.ImportAsync(FileWith(rounded), _admin, CancellationToken.None);
        await Editor.PublishAsync(Rink, [], _admin, CancellationToken.None);
        var publishedAgain = await RinkOnAsync(January);
        // And back and forth by the versions alone: 2 was the rounded one, 3 the way back.
        await Editor.RollbackAsync(Rink, 3, _admin, CancellationToken.None);
        var third = await LiveAsync();
        await Editor.RollbackAsync(Rink, 2, _admin, CancellationToken.None);
        var second = await RinkOnAsync(January);

        Assert.Multiple(() =>
        {
            Assert.That(live, Does.Contain("rink-board").And.Contain("frozen-rink"), "it starts as it is live today");
            Assert.That(CornerOf(winter), Is.EqualTo(10.8).Within(1e-6));
            Assert.That(report.Drafts, Is.EqualTo(new[] { Rink }));
            Assert.That(imported, Is.EqualTo(live), "the import changes nothing");

            Assert.That((published.Name, published.Look), Is.EqualTo(("Ice Rink", "rounded-rink")));
            Assert.That(CornerOf(published), Is.LessThan(9.8), "the puck keeps to the arcs");

            Assert.That(liveBack, Is.EqualTo(live), "its boards, look, name and dates");
            Assert.That(winterBack.SameAs(winter), Is.True);
            Assert.That((winterBack.Name, winterBack.Look), Is.EqualTo(("Ice Rink", "frozen-rink")));
            Assert.That(CornerOf(winterBack), Is.EqualTo(10.8).Within(1e-6), "and the puck's square corners");
            Assert.That(summerBack.SameAs(summer), Is.True);
            Assert.That(detail!.Draft, Is.Null);
            Assert.That(detail.LiveOverlays, Is.EqualTo(new[] { "winter" }));

            Assert.That(again.Drafts, Is.EqualTo(new[] { Rink }), "the file's rink waits again");
            Assert.That(publishedAgain.SameAs(published), Is.True);
            Assert.That(third, Is.EqualTo(live));
            Assert.That(second.SameAs(published), Is.True);
        });
    }

    [Test]
    public async Task RollingBack_TakesAwayAnOverlayThatWasNotThereThen_AndGoingForwardBringsItBack()
    {
        var party = new RoomOverlay("party", Rink, "Party", new OverlayWindow(January, January.AddDays(1))) { RoomName = "Party Rink" };
        // By hand, on the live room: it goes with the version that is live when that is replaced.
        await Editor.SaveDraftAsync(Rink, (await Editor.GetAsync(Rink, CancellationToken.None))!.Published!, _admin, null, CancellationToken.None);
        await Editor.PublishAsync(Rink, [], _admin, CancellationToken.None);
        await Editor.SaveOverlayAsync(party, _admin, CancellationToken.None);
        var had = await LiveAsync("party");

        await Editor.RollbackAsync(Rink, 1, _admin, CancellationToken.None);
        var (gone, winter) = (await LiveAsync("party"), await LiveAsync());
        await Editor.RollbackAsync(Rink, 2, _admin, CancellationToken.None);

        await Assert.MultipleAsync(async () =>
        {
            Assert.That(had, Is.Not.Null);
            Assert.That(gone, Is.Null, "version 1 had no party");
            Assert.That(winter, Is.Not.Null, "and had its winter");
            Assert.That(await LiveAsync("party"), Is.EqualTo(had));
        });
    }

    [Test]
    public async Task DeletingAWaitingChange_LeavesTheLiveOne_AndDeletingTheLiveOneWaitsForThePublish()
    {
        var live = await LiveAsync();
        await Editor.ImportAsync(FileWith(ContentFile.Embedded().OverlayList.Single(o => o.RoomId == Rink)), _admin, CancellationToken.None);

        await Editor.DeleteOverlayAsync(Rink, "winter", _admin, CancellationToken.None);
        var (dropped, afterDrop) = (await Editor.GetAsync(Rink, CancellationToken.None), await LiveAsync());

        await Editor.DeleteOverlayAsync(Rink, "winter", _admin, CancellationToken.None);
        var (leaving, afterDelete) = (await Editor.GetAsync(Rink, CancellationToken.None), await LiveAsync());

        await Editor.PublishAsync(Rink, [], _admin, CancellationToken.None);
        var afterPublish = await LiveAsync();
        await Editor.RollbackAsync(Rink, 1, _admin, CancellationToken.None);
        var afterRollback = await LiveAsync();

        Assert.Multiple(() =>
        {
            Assert.That(dropped!.WaitingOverlays, Is.Empty, "the change is dropped");
            Assert.That(dropped.Overlays.Select(o => o.Look), Is.EqualTo(new[] { "frozen-rink" }));
            Assert.That(afterDrop, Is.EqualTo(live), "and the live one stays");
            Assert.That(leaving!.LeavingOverlays!.Select(o => o.Id), Is.EqualTo(new[] { "winter" }));
            Assert.That(leaving.Overlays, Is.Empty, "what the room has once it is published");
            Assert.That(afterDelete, Is.EqualTo(live), "still live until then");
            Assert.That(afterPublish, Is.Null);
            Assert.That(afterRollback, Is.EqualTo(live), "and it can be brought back");
        });
    }
}
