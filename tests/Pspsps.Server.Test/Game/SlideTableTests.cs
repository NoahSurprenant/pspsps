using Microsoft.Extensions.Time.Testing;
using Pspsps.Domain.Slide;
using Pspsps.Server.Game;

namespace Pspsps.Server.Test.Game;

/// <summary>A run of the Alpine Slide as its grain keeps it (SlideTable), on a fake clock: its start's sleds, its races and their pay.</summary>
public sealed class SlideTableTests
{
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Bo = Guid.NewGuid();
    private static readonly Guid Cy = Guid.NewGuid();
    private static readonly Guid Di = Guid.NewGuid();

    private readonly FakeTimeProvider _clock = new(new DateTimeOffset(2026, 7, 1, 12, 0, 0, TimeSpan.Zero));

    /// <summary>Moves the clock on <paramref name="ticks"/> ticks of the ride.</summary>
    private void Ride(int ticks) => _clock.Advance(TimeSpan.FromMilliseconds(ticks * SlideRide.TickMs));

    /// <summary>The getting-ready ticks between the last seat taken and the start.</summary>
    private static int ReadyTicks => (int)(SlideRace.GetReady.TotalMilliseconds / SlideRide.TickMs);

    private static SlideAnswer Sit(SlideTable table, Guid cat, int seats) => table.Sit(cat, cat.ToString(), seats, $"tab-{cat}");

    /// <summary>The tick a cat in <paramref name="seat"/> of run <paramref name="run"/> crosses the line, steering nothing.</summary>
    private static int FinishOf(int run, int seat) =>
        SlideRide.Ride(seat, SlideTrack.Seats[run - 1], [], SlideTrack.For(run), SlideRace.MostTicks).FinishTick;

    [TestCase("tabby/overworld#slide:scratching-peaks:1", 1)]
    [TestCase("tabby/town-square#slide:town-square:4", 4)]
    public void ARunsNumber_IsTheEndOfItsGrainsKey(string key, int run) => Assert.That(SlideTable.RunOf(key), Is.EqualTo(run));

    [Test]
    public void TheFirstCat_WaitsOnItsSled_ForTheRest()
    {
        var answer = Sit(new SlideTable(2, _clock), Ann, 2);

        Assert.Multiple(() =>
        {
            Assert.That((answer.View.Run, answer.View.Seats, answer.View.State, answer.View.YourSeat), Is.EqualTo((2, 2, "waiting", 0)));
            Assert.That(answer.View.Cats, Has.Count.EqualTo(1));
            Assert.That(answer.View.Track, Is.EqualTo(SlideTrack.For(2)));
            Assert.That(answer.Paid, Is.Empty);
        });
    }

    /// <summary>As soon as the last sled is taken its race starts, and the start's sleds are free again for the next cats.</summary>
    [Test]
    public void TheLastSledTaken_StartsTheRace_AndFreesTheStartForTheNext()
    {
        var table = new SlideTable(1, _clock);
        Sit(table, Ann, 2);

        var bo = Sit(table, Bo, 2).View;
        var cy = Sit(table, Cy, 2).View;
        var ann = table.Look(Ann).View;

        Assert.Multiple(() =>
        {
            Assert.That((bo.State, bo.YourSeat, bo.MsFromStart), Is.EqualTo(("racing", 1, -3000)), "counting down to the start");
            Assert.That(ann.Cats.Select(c => c.PlayerId), Is.EqualTo(new[] { Ann, Bo }));
            Assert.That((cy.State, cy.YourSeat), Is.EqualTo(("waiting", 0)));
            Assert.That(cy.Cats.Select(c => c.PlayerId), Is.EqualTo(new[] { Cy }));
        });
    }

    [Test]
    public void ACatRacing_ThatSitsAgain_IsShownItsRace()
    {
        var table = new SlideTable(1, _clock);
        Sit(table, Ann, 2);
        Sit(table, Bo, 2);

        var again = Sit(table, Ann, 2).View;

        Assert.That((again.State, again.Cats.Count), Is.EqualTo(("racing", 2)));
    }

    [Test]
    public void TheSteering_IsTheCatsAlone_AndShownToEveryCat()
    {
        var table = new SlideTable(1, _clock);
        Sit(table, Ann, 2);
        Sit(table, Bo, 2);
        Ride(ReadyTicks + 20);

        table.Steer(Ann, -1, 20);
        var bo = table.Look(Bo).View;

        Assert.Multiple(() =>
        {
            Assert.That(bo.Cats.Single(c => c.PlayerId == Ann).Steers, Is.EqualTo(new[] { 20, -1 }));
            Assert.That(bo.Cats.Single(c => c.PlayerId == Bo).Steers, Is.Empty);
        });
    }

    /// <summary>Each place is handed out to be paid once, by whichever call sees it final.</summary>
    [Test]
    public void EveryPlace_IsHandedOutOnce_WithItsCoins()
    {
        var table = new SlideTable(4, _clock);
        foreach (var cat in new[] { Ann, Bo, Cy, Di })
        {
            Sit(table, cat, 4);
        }

        Ride(ReadyTicks + SlideRace.MostTicks - 100);
        var first = table.Look(Ann);
        var second = table.Look(Bo);
        var tick = table.Tick();

        Assert.Multiple(() =>
        {
            Assert.That(first.Paid.Select(p => (p.Place, p.Coins)), Is.EqualTo(new[] { (1, 20), (2, 10), (3, 5), (4, 5) }));
            Assert.That(first.Paid.Select(p => p.PlayerId), Is.EquivalentTo(new[] { Ann, Bo, Cy, Di }));
            Assert.That(second.Paid, Is.Empty, "never twice");
            Assert.That(tick, Is.Empty, "nor by the timer");
            Assert.That(first.View.State, Is.EqualTo("over"));
            Assert.That(first.View.Cats.Select(c => c.Place), Is.EquivalentTo(new[] { 1, 2, 3, 4 }));
        });
    }

    /// <summary>
    /// The cats cross the line and close the panel three ticks later, before the last place is final, and nobody calls again:
    /// the grain's timer (still running: the race isn't over while a place is to come) hands it out all the same, once.
    /// </summary>
    [Test]
    public void APlaceFinalAfterTheLastCall_IsHandedOutByTheTimer()
    {
        var table = new SlideTable(1, _clock);
        Sit(table, Ann, 2);
        Sit(table, Bo, 2);
        var last = Math.Max(FinishOf(1, 0), FinishOf(1, 1));
        Ride(ReadyTicks + last + 3);

        var paidByCalls = table.Leave(Ann, $"tab-{Ann}").Paid.Concat(table.Leave(Bo, $"tab-{Bo}").Paid).ToList();
        var busy = table.Busy;
        Ride(SlideRace.Lag + 1);
        var paidByTimer = table.Tick();
        var again = table.Tick();

        var paid = paidByCalls.Concat(paidByTimer).ToList();
        Assert.Multiple(() =>
        {
            Assert.That(busy, Is.True, "the timer keeps going");
            Assert.That(paid.Select(p => p.PlayerId), Is.EquivalentTo(new[] { Ann, Bo }));
            Assert.That(paid.Select(p => p.Coins).Order(), Is.EqualTo(new[] { 10, 20 }));
            Assert.That(paidByTimer, Is.Not.Empty, "the last place became final after the last call");
            Assert.That(again, Is.Empty);
            Assert.That(table.Busy, Is.False, "and then stops");
        });
    }

    [Test]
    public void ACatThatLeavesTheRace_IsPaidNothing_TheOtherWins()
    {
        var table = new SlideTable(1, _clock);
        Sit(table, Ann, 2);
        Sit(table, Bo, 2);
        Ride(ReadyTicks + 100);

        table.Leave(Bo, $"tab-{Bo}");
        Ride(SlideRace.MostTicks);
        var paid = table.Look(Ann).Paid;

        Assert.That(paid, Is.EqualTo(new[] { new SlidePaid(Ann, 1, 20) }));
    }

    [Test]
    public void ACatGettingUpBeforeTheStart_FreesItsSled()
    {
        var table = new SlideTable(3, _clock);
        Sit(table, Ann, 3);
        Sit(table, Bo, 3);

        table.Leave(Ann, $"tab-{Ann}");
        var view = Sit(table, Cy, 3).View;

        Assert.Multiple(() =>
        {
            Assert.That(view.State, Is.EqualTo("waiting"));
            Assert.That(view.Cats.Select(c => (c.PlayerId, c.Seat)), Is.EqualTo(new[] { (Cy, 0), (Bo, 1) }));
        });
    }

    /// <summary>An old tab of Ann's closing late can't get her up from the sled her new tab sat on.</summary>
    [Test]
    public void AnotherTabsLeave_LeavesTheSeatBe()
    {
        var table = new SlideTable(3, _clock);
        table.Sit(Ann, "Ann", 3, "old-tab");
        table.Sit(Ann, "Ann", 3, "new-tab");

        var stale = table.Leave(Ann, "old-tab").View;
        var own = table.Leave(Ann, "new-tab").View;

        Assert.Multiple(() =>
        {
            Assert.That(stale.YourSeat, Is.Zero, "still seated");
            Assert.That(own.YourSeat, Is.EqualTo(-1));
        });
    }

    /// <summary>A cat that sat down and was never heard from again (its tab gone without a word) doesn't start a race with nobody.</summary>
    [Test]
    public void ACatAtTheStartNotHeardFrom_IsGotUp_BeforeTheNextCanStartARaceWithIt()
    {
        var table = new SlideTable(1, _clock);
        Sit(table, Ann, 2);
        _clock.Advance(SlideTable.WaitingGone + TimeSpan.FromSeconds(1));

        var bo = Sit(table, Bo, 2).View;

        Assert.Multiple(() =>
        {
            Assert.That(bo.State, Is.EqualTo("waiting"));
            Assert.That(bo.Cats.Select(c => (c.PlayerId, c.Seat)), Is.EqualTo(new[] { (Bo, 0) }));
        });
    }

    [Test]
    public void ACatAtTheStartThatLooks_KeepsItsSled()
    {
        var table = new SlideTable(1, _clock);
        Sit(table, Ann, 2);
        for (var n = 0; n < 10; n++)
        {
            _clock.Advance(TimeSpan.FromSeconds(2));
            table.Look(Ann);
        }

        Assert.That(Sit(table, Bo, 2).View.State, Is.EqualTo("racing"));
    }

    [Test]
    public void ACatInARaceNotHeardFrom_IsOutOfIt()
    {
        var table = new SlideTable(1, _clock);
        Sit(table, Ann, 2);
        Sit(table, Bo, 2);
        Ride(ReadyTicks);
        for (var n = 0; n < 40; n++)
        {
            _clock.Advance(TimeSpan.FromMilliseconds(500));
            table.Look(Ann);
        }

        var view = table.Look(Ann).View;

        Assert.That(view.Cats.Single(c => c.PlayerId == Bo).Left, Is.True);
    }

    /// <summary>A race over is kept for its cats to see a while, then forgotten: the start's sleds are what is shown.</summary>
    [Test]
    public void ARaceOver_IsForgottenAfterAWhile()
    {
        var table = new SlideTable(1, _clock);
        Sit(table, Ann, 2);
        Sit(table, Bo, 2);
        Ride(ReadyTicks + SlideRace.MostTicks);
        var over = table.Look(Ann).View;

        _clock.Advance(SlideTable.KeptOver + TimeSpan.FromSeconds(1));
        var later = table.Look(Ann).View;

        Assert.Multiple(() =>
        {
            Assert.That(over.State, Is.EqualTo("over"));
            Assert.That((later.State, later.YourSeat, later.Cats.Count), Is.EqualTo(("waiting", -1, 0)));
        });
    }
}
