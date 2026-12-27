using Pspsps.Domain.Flight;

namespace Pspsps.Domain.Test;

/// <summary>
/// A flight as the server keeps it: the browser's moves, dated by its ticks and held to this clock, and the flight flown
/// from them, never further than the time since it started allows; and what it pays.
/// </summary>
public sealed class FlightRunTests
{
    private static readonly DateTimeOffset Noon = new(2026, 12, 27, 12, 0, 0, TimeSpan.Zero);

    // Half way through the tick, so no rounding of the clock lands it on the one before.
    private static DateTimeOffset AfterTicks(int ticks) => Noon + TimeSpan.FromMilliseconds((ticks + 0.5) * 1000.0 / IslandFlight.TicksPerSecond);

    [Test]
    public void TheClock_CountsThirtyTicksASecond_AndNeverGoesBack()
    {
        var run = FlightRun.Start(1, Noon);

        Assert.Multiple(() =>
        {
            Assert.That(run.TickAt(Noon + TimeSpan.FromSeconds(2)), Is.EqualTo(60));
            Assert.That(run.TickAt(Noon + TimeSpan.FromSeconds(1)), Is.EqualTo(60), "a clock set back");
            Assert.That(run.TickAt(Noon + TimeSpan.FromDays(1)), Is.EqualTo(IslandFlight.MostTicks));
        });
    }

    [Test]
    public void AMoveDatedAhead_IsTakenAsNow_AndOneLongPast_AsTheLagAllows_InOrder()
    {
        var run = FlightRun.Start(1, Noon);
        run.Take([900, IslandFlight.Up], AfterTicks(100));
        run.Take([10, IslandFlight.Right, 11, 0], AfterTicks(1000));

        Assert.That(run.Moves, Is.EqualTo(new[]
        {
            new FlightMove(100 + FlightRun.Slack, IslandFlight.Up), new FlightMove(1000 - FlightRun.Lag, IslandFlight.Right), new FlightMove(1001 - FlightRun.Lag, 0),
        }));
    }

    [Test]
    public void OnlyKnownButtonsCount_MovesComeInTwos_AndNoMoreThanAFlightHasTicks()
    {
        var run = FlightRun.Start(1, Noon);
        run.Take([0, 0xFFFF], Noon);

        Assert.Multiple(() =>
        {
            Assert.That(run.Moves[0].Buttons, Is.EqualTo(IslandFlight.AllButtons));
            Assert.That(() => run.Take([1, 2, 3], Noon), Throws.TypeOf<DomainException>());
            Assert.That(() => run.Take(new int[(FlightRun.MostMoves + 1) * 2], Noon), Throws.TypeOf<DomainException>());
        });
    }

    [Test]
    public void NoMovesAtAll_OnlySayThePlayerIsStillThere()
    {
        var run = FlightRun.Start(1, Noon);
        run.Take([], AfterTicks(300));

        Assert.Multiple(() =>
        {
            Assert.That(run.Moves, Is.Empty);
            Assert.That(run.LastHeard, Is.EqualTo(AfterTicks(300)));
        });
    }

    /// <summary>A flight can't be flown further than the clock, however many ticks the browser says; left, it goes to its last move.</summary>
    [Test]
    public void AFlight_IsFlownNoFurtherThanTheClockAllows_AndOneLeft_ToItsLastMove()
    {
        var run = FlightRun.Start(1, Noon);
        run.Take([0, IslandFlight.Up, 40, 0], AfterTicks(45));

        Assert.Multiple(() =>
        {
            Assert.That(run.Fly(9000, AfterTicks(60)).Tick, Is.EqualTo(60 + FlightRun.Slack));
            Assert.That(run.Fly(50, AfterTicks(60)).Tick, Is.EqualTo(50));
            Assert.That(run.Fly(-1, AfterTicks(3000)).Tick, Is.EqualTo(41));
        });
    }

    [Test]
    public void AFlight_IsPaid_NoMoreThanFortyCoinsAMinuteFlown()
    {
        const int minute = IslandFlight.TicksPerSecond * 60;
        Assert.Multiple(() =>
        {
            Assert.That(FlightPay.Cap(0), Is.Zero);
            Assert.That(FlightPay.Cap(minute), Is.EqualTo(FlightPay.CoinsPerMinute));
            Assert.That(FlightPay.Cap(minute / 2), Is.EqualTo(FlightPay.CoinsPerMinute / 2));
            Assert.That(FlightPay.Cap(-5), Is.Zero);
        });
    }

    /// <summary>Every shared flight pays its points' worth or the cap, whichever is less; one left part-way, for its finished levels.</summary>
    [Test]
    public void TheSharedFlights_PayTheirPointsOrTheCap()
    {
        foreach (var flight in SharedFlights())
        {
            var worth = flight.PaidPoints / FlightPay.PointsPerCoin;
            Assert.That(FlightPay.Coins(flight), Is.EqualTo(Math.Min(worth, FlightPay.Cap(flight.PaidTicks))));
        }
    }

    [Test]
    public void TheWholeWayRound_FlownFast_PaysTheCap()
    {
        var home = SharedFlights().First(flight => flight.Completed);

        Assert.That(FlightPay.Coins(home), Is.EqualTo(FlightPay.Cap(home.Flown)).And.GreaterThan(100));
    }

    private static List<IslandFlight> SharedFlights()
    {
        using var file = System.Text.Json.JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "flight-cases.json")));
        return
        [
            .. file.RootElement.EnumerateArray().Select(flown =>
            {
                var moves = flown.GetProperty("moves").EnumerateArray().Select(number => number.GetInt32()).Chunk(2).Select(move => new FlightMove(move[0], move[1]));
                return IslandFlight.Fly([.. moves], flown.GetProperty("ticks").GetInt32());
            }),
        ];
    }
}
