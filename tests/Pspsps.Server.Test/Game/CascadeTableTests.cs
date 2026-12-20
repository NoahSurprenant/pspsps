using Microsoft.Extensions.Time.Testing;
using Pspsps.Domain;
using Pspsps.Domain.Dojo;
using Pspsps.Server.Game;

namespace Pspsps.Server.Test.Game;

/// <summary>A table of Cascade Run as its grain keeps it (CascadeTable), on a fake clock, and the race as each cat is shown it.</summary>
public sealed class CascadeTableTests
{
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Bo = Guid.NewGuid();
    private static readonly Guid Cy = Guid.NewGuid();

    private readonly FakeTimeProvider _clock = new(new DateTimeOffset(2026, 12, 19, 12, 0, 0, TimeSpan.Zero));

    private CascadeTable Table() => new(2, _clock, seats => new CascadeRun(seats, new Random(5).Next));

    [TestCase("tabby/water-dojo#water0", 0)]
    [TestCase("tabby/water-dojo#water12", 12)]
    [TestCase("water-sensei:00000000-0000-0000-0000-000000000001/tab", -1)]
    public void ATablesNumber_IsTheEndOfItsGrainsKey(string key, int number) =>
        Assert.That(CascadeTable.NumberOf(key), Is.EqualTo(number));

    [Test]
    public void TheFirstCat_WaitsForTheRest_SeeingNoRiverYet()
    {
        var answer = Table().Sit(Ann, "Ann", 2);

        Assert.Multiple(() =>
        {
            Assert.That(answer.View.State, Is.EqualTo("waiting"));
            Assert.That(answer.View.Table, Is.EqualTo(2));
            Assert.That(answer.View.YourSeat, Is.EqualTo(0));
            Assert.That(answer.View.Rows, Is.Empty);
            Assert.That(answer.View.Stream, Is.Empty);
            Assert.That(answer.WonBy, Is.Null);
        });
    }

    [Test]
    public void OnceEverySeatIsTaken_EachCatSeesTheRiverInSight_AndOnlyItsOwnStream()
    {
        var table = Table();
        table.Sit(Ann, "Ann", 2);

        var bo = table.Sit(Bo, "Bo", 2).View;
        var ann = table.Look(Ann).View;
        var watcher = table.Sit(Cy, "Cy", 2).View;

        Assert.Multiple(() =>
        {
            Assert.That(bo.State, Is.EqualTo("playing"));
            Assert.That((bo.Back, bo.Front), Is.EqualTo((0, CascadeRun.WindowRows - 1)));
            Assert.That(bo.Rows, Has.Count.EqualTo(CascadeRun.WindowRows));
            Assert.That(bo.Rows[0], Is.EqualTo(string.Concat(Enumerable.Repeat("-0", CascadeRun.Columns))), "the near bank is clear");
            Assert.That(bo.Rows[1], Does.Match("^([fws][1-3]){7}$"), "the river's stones, each an element and a size");
            Assert.That(bo.MsToFall, Is.EqualTo((int)CascadeRun.FirstFallAfter.TotalMilliseconds));
            Assert.That(bo.Cats.Select(c => (c.Row, c.Column)), Is.EqualTo(new[] { (0, 2), (0, 4) }));
            Assert.That(bo.Stream, Has.Count.EqualTo(CascadeRun.StreamLength * 2), "the cards there and those coming");
            Assert.That(bo.Stream.Take(CascadeRun.StreamLength).Select(c => c.MsIn), Has.All.EqualTo(0));
            Assert.That(bo.Stream[CascadeRun.StreamLength].MsIn, Is.EqualTo(1500));
            Assert.That(bo.Stream.Select(c => c.Card.Id).Intersect(ann.Stream.Select(c => c.Card.Id)), Is.Empty);
            Assert.That((watcher.YourSeat, watcher.Stream.Count), Is.EqualTo((-1, 0)), "a third cat at a table for two only watches");
        });
    }

    [Test]
    public void AsTimeGoes_TheWaterfallTakesTheBackRow_WhenACatLooks()
    {
        var table = Table();
        table.Sit(Ann, "Ann", 2);
        table.Sit(Bo, "Bo", 2);

        _clock.Advance(CascadeRun.FirstFallAfter + CascadeRun.Grace);
        var answer = table.Look(Ann);

        Assert.Multiple(() =>
        {
            Assert.That(answer.View.State, Is.EqualTo("over"), "both cats were still on the near bank");
            Assert.That(answer.View.Cats.Select(c => c.Swept), Has.All.True);
            Assert.That(answer.View.Back, Is.EqualTo(1));
            Assert.That(answer.View.WinnerId, Is.Null);
            Assert.That(answer.WonBy, Is.Null, "nobody won");
        });
    }

    [Test]
    public void ARaceWonWithinAMinute_IsWonByNobodysCount()
    {
        var table = Table();
        table.Sit(Ann, "Ann", 2);
        table.Sit(Bo, "Bo", 2);

        var left = table.Leave(Bo);

        Assert.Multiple(() =>
        {
            Assert.That((left.View.State, left.View.WinnerId), Is.EqualTo(("over", (Guid?)Ann)));
            Assert.That(left.WonBy, Is.Null);
            Assert.That(left.Places, Is.Empty);
        });
    }

    /// <summary>On a river of clear stones both cats keep a step ahead of the waterfall for a minute; then Bo gets up.</summary>
    [Test]
    public void AWinAfterAMinute_IsHandedOutToBeCounted_Once()
    {
        var table = new CascadeTable(0, _clock, seats => new CascadeRun(seats, new Random(1).Next, (_, _) => CascadeStone.Clear));
        var start = _clock.GetUtcNow();
        table.Sit(Ann, "Ann", 2);
        var front = table.Sit(Bo, "Bo", 2).View.Front;
        var row = 0;
        while (_clock.GetUtcNow() - start < CascadeRun.CountsAfter)
        {
            for (; row < front; row++)
            {
                table.Move(Ann, row + 1, 2);
                table.Move(Bo, row + 1, 4);
            }

            _clock.Advance(TimeSpan.FromSeconds(1));
            front = table.Look(Ann).View.Front;
        }

        var won = table.Leave(Bo);
        var again = table.Look(Ann);

        Assert.Multiple(() =>
        {
            Assert.That(won.View.State, Is.EqualTo("over"));
            Assert.That(won.WonBy, Is.EqualTo(Ann));
            Assert.That(won.Places, Is.EqualTo(new[] { Ann }), "Bo got up: no place");
            Assert.That(won.Cats, Is.EqualTo(2), "a race of two");
            Assert.That(won.Swept, Is.Empty, "nobody swept off");
            Assert.That(again.WonBy, Is.Null, "handed out once");
            Assert.That(again.Places, Is.Empty);
            Assert.That(again.Cats, Is.Zero);
        });
    }

    /// <summary>
    /// Bo stops at row 8 and is swept off at the fall after a minute; nobody looks, so the first call after it is a new cat
    /// sitting down. The race it ends is still Ann's win to count, handed out with that call, before the new race replaces it.
    /// </summary>
    [Test]
    public void ARaceThatEndedUnseen_StillHandsOutItsWin_WhenANewCatSitsDown()
    {
        var table = new CascadeTable(0, _clock, seats => new CascadeRun(seats, new Random(1).Next, (_, _) => CascadeStone.Clear));
        var start = _clock.GetUtcNow();
        table.Sit(Ann, "Ann", 2);
        var front = table.Sit(Bo, "Bo", 2).View.Front;
        var (ann, bo) = (0, 0);
        while (_clock.GetUtcNow() - start < TimeSpan.FromSeconds(62))
        {
            for (; ann < front; ann++)
            {
                table.Move(Ann, ann + 1, 2);
            }

            for (; bo < Math.Min(front, 8); bo++)
            {
                table.Move(Bo, bo + 1, 4);
            }

            _clock.Advance(TimeSpan.FromSeconds(1));
            front = table.Look(Ann).View.Front;
        }

        _clock.Advance(TimeSpan.FromSeconds(10));
        var cy = table.Sit(Cy, "Cy", 2);

        Assert.Multiple(() =>
        {
            Assert.That(cy.WonBy, Is.EqualTo(Ann), "the unseen race's win");
            Assert.That(cy.Places, Is.EqualTo(new[] { Ann, Bo }), "and Bo second, swept off");
            Assert.That(cy.View.State, Is.EqualTo("waiting"), "and a new race for Cy");
            Assert.That(table.Look(Cy).WonBy, Is.Null, "handed out once");
        });
    }

    [Test]
    public void APowerCard_IsSentWithNoElement()
    {
        Assert.Multiple(() =>
        {
            Assert.That(WaterCardView.From(new CascadeCard(3, Element.Water, 0, Power: true)), Is.EqualTo(new WaterCardView(3, "", 0, true)));
            Assert.That(WaterCardView.From(new CascadeCard(4, Element.Snow, 7, Power: false)), Is.EqualTo(new WaterCardView(4, "snow", 7, false)));
        });
    }

    [Test]
    public void AfterARaceIsOver_SittingDownStartsANewOne()
    {
        var table = Table();
        table.Sit(Ann, "Ann", 2);
        table.Sit(Bo, "Bo", 2);
        table.Leave(Bo);

        var answer = table.Sit(Bo, "Bo", 2);

        Assert.Multiple(() =>
        {
            Assert.That(answer.View.State, Is.EqualTo("waiting"));
            Assert.That(answer.View.Cats.Select(c => c.Name), Is.EqualTo(new[] { "Bo" }));
        });
    }

    [Test]
    public void ARefusedMove_IsARuleOfTheGame()
    {
        var table = Table();
        table.Sit(Ann, "Ann", 2);
        table.Sit(Bo, "Bo", 2);

        Assert.Multiple(() =>
        {
            Assert.That(() => table.Move(Ann, 3, 3), Throws.TypeOf<DomainException>().With.Message.Contains("next to you"));
            Assert.That(() => new CascadeTable(0, _clock, seats => new CascadeRun(seats, new Random(1).Next)).Move(Ann, 1, 1), Throws.TypeOf<DomainException>().With.Message.Contains("no race"));
        });
    }

    [Test]
    public void TheLastThrow_IsShownToEveryCat_WithWhatItDid()
    {
        var table = Table();
        table.Sit(Ann, "Ann", 2);
        var view = table.Sit(Bo, "Bo", 2).View;
        var card = view.Stream[0].Card;

        var thrown = card.Power ? table.Throw(Bo, card.Id, 0, 0) : table.Throw(Bo, card.Id, 1, 4);
        var seen = table.Look(Ann).View.Last;

        Assert.Multiple(() =>
        {
            Assert.That(seen, Is.EqualTo(thrown.View.Last));
            Assert.That(seen!.Seat, Is.EqualTo(1));
            Assert.That(seen.Card, Is.EqualTo(card));
            Assert.That(seen.Outcome, Is.AnyOf("cleared", "grew", "tooSmall", "washed", "power"));
            Assert.That(thrown.View.Stream.Select(c => c.Card.Id), Does.Not.Contain(card.Id));
        });
    }

    [Test]
    public void AStone_IsSentAsItsElementsLetterAndItsSize()
    {
        var game = new CascadeRun(2, new Random(1).Next, (_, column) => column switch
        {
            0 => new CascadeStone(Element.Fire, 1),
            1 => new CascadeStone(Element.Water, 2),
            2 => new CascadeStone(Element.Snow, 3),
            _ => CascadeStone.Clear,
        });
        game.Join(Ann, "Ann", _clock.GetUtcNow());
        game.Join(Bo, "Bo", _clock.GetUtcNow());

        var view = WaterView.From(0, game, Ann, _clock.GetUtcNow());

        Assert.That(view.Rows[1], Is.EqualTo("f1w2s3-0-0-0-0"));
    }

    // A player's own race against the Sensei, as CascadeRunGrain keeps it: rigged or not, as the cat's suit says.
    private CascadeTable SenseiTable() => new(-1, _clock, seats => new CascadeRun(seats, new Random(5).Next), rigged => new CascadeRun(2, new Random(6).Next, rigged: rigged));

    [Test]
    public void SittingDownWithTheSensei_StartsARaceForTwo_TheCatFirst_OnTableMinusOne()
    {
        var answer = SenseiTable().SitWithSensei(Ann, "Ann", suitComplete: false);

        Assert.Multiple(() =>
        {
            Assert.That((answer.View.Table, answer.View.Seats, answer.View.State), Is.EqualTo((-1, 2, "playing")));
            Assert.That(answer.View.Cats.Select(c => (c.PlayerId, c.Name)), Is.EqualTo(new[] { (Ann, "Ann"), (CascadeTable.Sensei, "Sensei") }));
            Assert.That(answer.View.YourSeat, Is.EqualTo(0));
            Assert.That(answer.WonBy, Is.Null);
        });
    }

    [Test]
    public void ARaceWithTheSensei_IsGoneOnWith_UntilTheSuitIsComplete_ThenAFairOneBegins()
    {
        var table = SenseiTable();
        table.SitWithSensei(Ann, "Ann", suitComplete: false);
        _clock.Advance(TimeSpan.FromSeconds(3));
        var going = table.Look(Ann).View;

        var again = table.SitWithSensei(Ann, "Ann", suitComplete: false).View;
        var fair = table.SitWithSensei(Ann, "Ann", suitComplete: true).View;
        var still = table.SitWithSensei(Ann, "Ann", suitComplete: true).View;

        // The clock to the first fall says how long a race has gone on.
        var first = (int)CascadeRun.FirstFallAfter.TotalMilliseconds;
        Assert.Multiple(() =>
        {
            Assert.That((going.MsToFall, again.MsToFall), Is.EqualTo((first - 3000, first - 3000)), "the same race");
            Assert.That(again.Version, Is.EqualTo(going.Version));
            Assert.That(fair.MsToFall, Is.EqualTo(first), "a new race");
            Assert.That((still.MsToFall, still.Version), Is.EqualTo((first, fair.Version)), "the fair race goes on");
        });
    }

    [Test]
    public void ARaceWithTheSensei_HandsOutNoPlaces_AndANewOneFollowsTheLast()
    {
        var table = SenseiTable();
        table.SitWithSensei(Ann, "Ann", suitComplete: true);

        var left = table.Leave(Ann);
        var next = table.SitWithSensei(Ann, "Ann", suitComplete: true);

        Assert.Multiple(() =>
        {
            Assert.That((left.View.State, left.View.WinnerId), Is.EqualTo(("over", (Guid?)CascadeTable.Sensei)));
            Assert.That(left.WonBy, Is.Null, "the Sensei's win counts for nobody");
            Assert.That(left.Places, Is.Empty);
            Assert.That((next.View.State, next.View.Cats.Count), Is.EqualTo(("playing", 2)));
        });
    }
}
