using Pspsps.Domain.Runs;
using Pspsps.Domain.Surf;

namespace Pspsps.Domain.Test;

/// <summary>
/// A run as the server keeps it: the browser's moves, dated by its ticks and held to this clock, and the run ridden from
/// them, never further than the time since it started allows.
/// </summary>
public sealed class SurfRunTests
{
    private static readonly DateTimeOffset Noon = new(2026, 12, 26, 12, 0, 0, TimeSpan.Zero);

    // Half way through the tick, so no rounding of the clock lands it on the one before.
    private static DateTimeOffset AfterTicks(int ticks) => Noon + TimeSpan.FromMilliseconds((ticks + 0.5) * 1000.0 / SurfRide.TicksPerSecond);

    [Test]
    public void TheClock_CountsTwentyFourTicksASecond_AndNeverGoesBack()
    {
        var run = SurfRun.Start(SurfMode.Freestyle, 1, Noon);

        Assert.Multiple(() =>
        {
            Assert.That(run.TickAt(Noon + TimeSpan.FromSeconds(2)), Is.EqualTo(48));
            Assert.That(run.TickAt(Noon + TimeSpan.FromSeconds(1)), Is.EqualTo(48), "a clock set back");
        });
    }

    [Test]
    public void AMoveDatedAhead_IsTakenAsNow_AndOneLongPast_AsTheLagAllows()
    {
        var run = SurfRun.Start(SurfMode.Freestyle, 1, Noon);
        run.Take([500, 480, 240, 0], AfterTicks(100));
        run.Take([501, 480, 300, 0], AfterTicks(900));

        Assert.That(run.Moves.Select(m => m.Tick), Is.EqualTo(new[] { 100 + RunClock.Slack, 900 - SurfRun.Lag }));
    }

    /// <summary>Moves later than the lag allows are moved up, but each after the one before: none collapse onto one tick.</summary>
    [Test]
    public void MovesArrivingTooLate_KeepTheirOrder_AndNoneIsLost()
    {
        var run = SurfRun.Start(SurfMode.Competition, 1, Noon);
        run.Take([10, 480, 240, SurfRide.GoOn, 11, 480, 240, 0, 12, 500, 240, 0], AfterTicks(400));

        Assert.That(run.Moves, Is.EqualTo(new[]
        {
            new SurfMove(400 + RunClock.Slack - SurfRun.Lag - RunClock.Slack, 480, 240, SurfRide.GoOn),
            new SurfMove(400 - SurfRun.Lag + 1, 480, 240, 0),
            new SurfMove(400 - SurfRun.Lag + 2, 500, 240, 0),
        }));
    }

    /// <summary>A between-waves go-on pressed and let go a tick later is still a press, however late it arrives.</summary>
    [Test]
    public void AGoOnPulse_ArrivingLate_IsStillAPress()
    {
        var run = SurfRun.Start(SurfMode.Competition, 1, Noon);
        run.Take([3000, 480, 240, SurfRide.GoOn, 3001, 480, 240, 0], AfterTicks(3300));

        Assert.That(run.Moves.Select(m => m.Buttons & SurfRide.GoOn), Is.EqualTo(new[] { SurfRide.GoOn, 0 }));
    }

    [Test]
    public void AMove_KeepsThePointerNearTheStage_AndOnlyKnownButtons_AndOneHeardAlreadyIsPassedOver()
    {
        var run = SurfRun.Start(SurfMode.Freestyle, 1, Noon);
        run.Take([20, 99999, -99999, 255], AfterTicks(30));
        var first = run.Moves[0];
        run.Take([10, 480, 240, 1], AfterTicks(30));

        Assert.Multiple(() =>
        {
            Assert.That(first, Is.EqualTo(new SurfMove(20, SurfRide.StageWidth + SurfRide.Margin, -SurfRide.Margin, SurfRide.AllButtons)));
            Assert.That(run.Moves, Has.Count.EqualTo(1));
        });
    }

    [Test]
    public void MovesNotInFours_AndTooMany_AreRefused()
    {
        var run = SurfRun.Start(SurfMode.Freestyle, 1, Noon);

        Assert.Multiple(() =>
        {
            Assert.That(() => run.Take([1, 2, 3], Noon), Throws.TypeOf<DomainException>());
            Assert.That(() => run.Take(new int[(SurfRun.MostMoves + 1) * 4], Noon), Throws.TypeOf<DomainException>());
        });
    }

    [Test]
    public void AnUnknownMode_IsRefused() =>
        Assert.That(() => SurfRun.Start((SurfMode)9, 1, Noon), Throws.TypeOf<DomainException>());

    /// <summary>
    /// The browser can't claim a run it had no time to ride: one finished a second after it started is ridden one second,
    /// whatever count of ticks it gives, and a trick timed later than that never happened.
    /// </summary>
    [Test]
    public void ARun_IsRiddenNoFurtherThanTheClockAllows()
    {
        var run = SurfRun.Start(SurfMode.Freestyle, 1, Noon);
        run.Take([0, 480, 240, 0, 60, 480, 240, SurfRide.KeyW, 70, 480, 240, 0], AfterTicks(24));

        var early = run.Ride(3000, AfterTicks(24));

        Assert.Multiple(() =>
        {
            Assert.That(early.Tick, Is.EqualTo(24 + RunClock.Slack));
            Assert.That(early.Style, Is.Zero);
        });
    }

    /// <summary>Ridden in time, the same moves pay what they scored: the trick's 10 points.</summary>
    [Test]
    public void ARun_RiddenInTime_ScoresWhatItsMovesDid()
    {
        var run = SurfRun.Start(SurfMode.Freestyle, 1, Noon);
        run.Take([0, 480, 240, 0], AfterTicks(1));
        run.Take([60, 480, 240, SurfRide.KeyW, 70, 480, 240, 0], AfterTicks(71));

        Assert.That(run.Ride(66, AfterTicks(80)).Style, Is.EqualTo(10));
    }

    /// <summary>
    /// A connection gone for longer than the lag, on a page that beats: the run stands still on both sides, so the moves sent
    /// after it (and those sent again, their answer lost) count at the ticks they were made.
    /// </summary>
    [Test]
    public void AnOutage_AndABatchSentAgain_CostNothing()
    {
        var run = SurfRun.Start(SurfMode.Freestyle, 1, Noon);
        run.Take([], Noon);
        run.Take([0, 480, 240, 0], AfterTicks(24));
        var back = AfterTicks(24) + TimeSpan.FromSeconds(30);
        run.Take([0, 480, 240, 0], back);
        run.Take([60, 480, 240, SurfRide.KeyW, 70, 480, 240, 0], back);
        run.Take([60, 480, 240, SurfRide.KeyW, 70, 480, 240, 0], back + TimeSpan.FromSeconds(1));

        Assert.Multiple(() =>
        {
            Assert.That(run.Moves.Select(m => m.Tick), Is.EqualTo(new[] { 0, 60, 70 }));
            Assert.That(run.TickAt(back), Is.LessThan(24 * 10));
            Assert.That(run.Ride(66, back + TimeSpan.FromSeconds(1)).Style, Is.EqualTo(10));
        });
    }

    /// <summary>
    /// Outages one after another, in each a batch heard late whose answer is lost: the browser stopped sooner than the clock
    /// knew, every time. The clock goes back to it, so the moves after still count at the ticks they were made; and what it
    /// goes back is spent from the same allowance as the stops.
    /// </summary>
    [Test]
    public void OutagesInARow_EachWithABatchHeardButNotAnswered_DontAddUp()
    {
        var run = SurfRun.Start(SurfMode.Freestyle, 1, Noon);
        run.Take([], Noon);
        var now = Noon;
        List<int> said = [];
        void Say(int tick)
        {
            said.Add(tick);
            run.Take([tick, 480, 240, tick % 2], now);
        }

        for (var tick = 23; said.Count < 60; tick += 24)
        {
            // Every fifth second the connection goes; what the browser says four seconds on is heard, its answer lost, and it
            // stops a second later. Ten seconds after that it is back, and goes on from where it stopped.
            now += TimeSpan.FromSeconds(1);
            Say(tick);
            if (said.Count % 10 == 5)
            {
                now += TimeSpan.FromSeconds(5);
                run.Take([], now);
                now += TimeSpan.FromSeconds(5);
            }
        }

        Assert.Multiple(() =>
        {
            Assert.That(run.Moves.Select(move => move.Tick), Is.EqualTo(said));
            Assert.That(run.TickAt(now) - said[^1], Is.LessThan(SurfRun.Lag));
            Assert.That(run.IsSpent(now + TimeSpan.FromMinutes(2)), Is.True);
        });
    }

    /// <summary>A batch four seconds on its way, the browser going on meanwhile: the next is no later for it, and still counts at its tick.</summary>
    [Test]
    public void ABatchSlowOnItsWay_DoesntMoveTheNext()
    {
        var run = SurfRun.Start(SurfMode.Freestyle, 1, Noon);
        run.Take([], Noon);
        run.Take([10, 480, 240, 0, 20, 490, 240, 0], AfterTicks(24 * 5));
        run.Take([44, 500, 240, 0, 118, 510, 240, 0], AfterTicks((24 * 5) + 2));

        Assert.That(run.Moves.Select(move => move.Tick), Is.EqualTo(new[] { 10, 20, 44, 118 }));
    }

    /// <summary>A page from before the beats has the clock that never stops, as it had.</summary>
    [Test]
    public void APageThatNeverBeats_KeepsTheClockThatGoesOn()
    {
        var run = SurfRun.Start(SurfMode.Freestyle, 1, Noon);
        run.Take([0, 480, 240, 0], AfterTicks(1));

        Assert.That(run.TickAt(AfterTicks(720)), Is.EqualTo(720));
    }

    /// <summary>A tab that went away is ridden to the last move it sent, not on to the clock.</summary>
    [Test]
    public void ARunLeft_IsRiddenToItsLastMove()
    {
        var run = SurfRun.Start(SurfMode.Freestyle, 1, Noon);
        run.Take([0, 480, 240, 0, 40, 480, 250, 0], AfterTicks(45));

        Assert.That(run.Ride(-1, AfterTicks(3000)).Tick, Is.EqualTo(41));
    }
}
