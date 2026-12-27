using Pspsps.Domain.Flight;
using Pspsps.Domain.Runs;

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
        run.Take([901, IslandFlight.Right, 902, 0], AfterTicks(1210));

        Assert.That(run.Moves, Is.EqualTo(new[]
        {
            new FlightMove(100 + RunClock.Slack, IslandFlight.Up), new FlightMove(1210 - FlightRun.Lag, IslandFlight.Right), new FlightMove(1211 - FlightRun.Lag, 0),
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
            Assert.That(run.Fly(9000, AfterTicks(60)).Tick, Is.EqualTo(60 + RunClock.Slack));
            Assert.That(run.Fly(50, AfterTicks(60)).Tick, Is.EqualTo(50));
            Assert.That(run.Fly(-1, AfterTicks(3000)).Tick, Is.EqualTo(41));
        });
    }

    /// <summary>A batch sent again, its answer having been lost, adds nothing: alone, or with what came after it.</summary>
    [Test]
    public void ABatchHeardTwice_CountsOnce()
    {
        var run = FlightRun.Start(1, Noon);
        run.Take([0, IslandFlight.Up, 12, 0], AfterTicks(15));
        run.Take([0, IslandFlight.Up, 12, 0], AfterTicks(60));
        run.Take([12, 0, 65, IslandFlight.Right], AfterTicks(70));

        Assert.That(run.Moves, Is.EqualTo(new[] { new FlightMove(0, IslandFlight.Up), new FlightMove(12, 0), new FlightMove(65, IslandFlight.Right) }));
    }

    /// <summary>
    /// The whole way round, sent as the browser sends it (a batch a quarter second, a beat a second), with a batch's answer
    /// lost or the connection gone: the browser stops its flight five seconds after its last answer and sends what it kept
    /// when it is back. It scores and pays exactly what it does undisturbed.
    /// </summary>
    [Test]
    public void AnOutageAnywhere_OrALostAnswer_CostsNothing([Values(400, 1300, 2900, 5200)] int at, [Values(0, 3, 12, 15, 60)] int seconds)
    {
        var moves = CaseMoves("every level, every can");
        var ticks = moves[^2] + 100;
        var flight = Sent(moves, ticks, at, TimeSpan.FromSeconds(seconds));
        var clean = IslandFlight.Fly([.. moves.Chunk(2).Select(move => new FlightMove(move[0], move[1]))], ticks);

        Assert.Multiple(() =>
        {
            Assert.That(clean.Completed, Is.True);
            Assert.That((flight.Points, flight.Completed, flight.Fuel), Is.EqualTo((clean.Points, clean.Completed, clean.Fuel)));
            Assert.That(FlightPay.Coins(flight), Is.EqualTo(FlightPay.Coins(clean)));
        });
    }

    /// <summary>The clock stops only for a page that beats, and for no longer than its allowance: then the flight is over.</summary>
    [Test]
    public void TheClock_StopsForABrowserThatBeats_UntilItsAllowanceIsSpent()
    {
        var beating = FlightRun.Start(1, Noon);
        beating.Take([], Noon);
        var silent = FlightRun.Start(2, Noon);
        silent.Take([0, 0], Noon);
        var minute = Noon + TimeSpan.FromMinutes(1);

        Assert.Multiple(() =>
        {
            Assert.That(beating.TickAt(minute), Is.EqualTo((int)RunClock.Silence.TotalSeconds * IslandFlight.TicksPerSecond));
            Assert.That(silent.TickAt(minute), Is.EqualTo(60 * IslandFlight.TicksPerSecond));
            Assert.That(beating.IsSpent(Noon + FlightRun.MostStopped), Is.False);
            Assert.That(beating.IsSpent(Noon + FlightRun.MostStopped + RunClock.Silence + TimeSpan.FromSeconds(1)), Is.True);
            Assert.That(silent.IsSpent(Noon + TimeSpan.FromHours(1)), Is.False, "a clock that never stops has none to spend");
        });
    }

    // Sends <moves> as the browser does, the connection gone from tick <at> for <outage>, and the batch before that sent twice.
    private static IslandFlight Sent(List<int> moves, int ticks, int at, TimeSpan outage)
    {
        const int batch = 8;
        var latency = TimeSpan.FromMilliseconds(80);
        var run = FlightRun.Start(1, Noon);
        run.Take([], Noon);

        // The browser stops the silence after it sent the last batch that was answered, and goes on from there once it is back.
        var stopsAt = ((at - 3) / batch * batch) + (int)(RunClock.Silence.TotalSeconds * IslandFlight.TicksPerSecond);
        static DateTimeOffset Undisturbed(int tick) => Noon + TimeSpan.FromSeconds((double)tick / IslandFlight.TicksPerSecond);
        var gone = Undisturbed(at);
        var back = gone + outage;
        var stopped = back > Undisturbed(stopsAt) ? back - Undisturbed(stopsAt) : TimeSpan.Zero;
        DateTimeOffset When(int tick) => Undisturbed(tick) + (tick > stopsAt ? stopped : TimeSpan.Zero);

        List<int[]> kept = [];
        var resend = true;
        for (var until = batch; until < ticks + batch; until += batch)
        {
            var arrives = When(until) + latency;
            if (until > stopsAt && until - batch <= stopsAt && stopped > TimeSpan.Zero)
            {
                kept.ForEach(part => run.Take(part, back));
                kept = [];
            }

            // The moves made since the last batch, and how far the flight is: what is held, at its last tick.
            var made = moves.Chunk(2).Where(move => move[0] < until).ToList();
            var held = made.Count > 0 ? made[^1][1] : 0;
            kept.Add([.. made.Where(move => move[0] >= until - batch && move[0] < until - 1).SelectMany(move => move), until - 1, held]);
            if (arrives >= gone && arrives < back)
            {
                continue;
            }

            kept.ForEach(part => run.Take(part, arrives));
            kept = resend && until + batch >= at ? [kept[^1]] : [];
            resend = resend && until + batch < at;
        }

        return run.Fly(ticks, When(ticks) + latency);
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

    private static List<int> CaseMoves(string name)
    {
        using var file = System.Text.Json.JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "flight-cases.json")));
        return [.. file.RootElement.EnumerateArray().Single(flown => flown.GetProperty("name").GetString() == name).GetProperty("moves").EnumerateArray().Select(number => number.GetInt32())];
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
