using System.Text.Json;
using Pspsps.Domain.Slide;

namespace Pspsps.Domain.Test;

/// <summary>
/// The ride down the Alpine Slide: the cases in slide-ride-cases.json, which the browser's copy of the ride
/// (client/src/slide.test.ts) reads too, so both ride every sled alike; and what each kind of obstacle does.
/// </summary>
public sealed class SlideRideTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public sealed record SledCase(int S, int X, int Speed, int Down, int Boost, int FinishTick, int Overshoot, int Crashes);

    public sealed record RideCase(string Name, int Seat, int Seats, IReadOnlyList<int> Track, IReadOnlyList<IReadOnlyList<int>> Steers, int Ticks, int? StopAt, SledCase Sled);

    private sealed record RideCases(IReadOnlyList<RideCase> Cases);

    internal static IReadOnlyList<RideCase> All()
    {
        var text = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "slide-ride-cases.json"));
        return (JsonSerializer.Deserialize<RideCases>(text, Json) ?? throw new InvalidOperationException("No cases.")).Cases;
    }

    private static IEnumerable<TestCaseData> Cases() => All().Select(c => new TestCaseData(c).SetArgDisplayNames(c.Name));

    [Test]
    public void TheFile_HasCases() => Assert.That(All(), Has.Count.GreaterThanOrEqualTo(8));

    [TestCaseSource(nameof(Cases))]
    public void TheServer_RidesAsTheCaseSays(RideCase ride)
    {
        ArgumentNullException.ThrowIfNull(ride);
        var steers = ride.Steers.Select(pair => (pair[0], pair[1])).ToList();
        var sled = SlideRide.Ride(ride.Seat, ride.Seats, steers, ride.Track, ride.Ticks, ride.StopAt ?? int.MaxValue);

        Assert.That(
            new SledCase(sled.S, sled.X, sled.Speed, sled.Down, sled.Boost, sled.FinishTick, sled.Overshoot, sled.Crashes),
            Is.EqualTo(ride.Sled));
    }

    /// <summary>A straight track with one segment of <paramref name="kind"/>, the fifth.</summary>
    private static int[] WithOne(int kind)
    {
        var track = new int[SlideTrack.Length];
        track[0] = SlideTrack.Start;
        track[^1] = SlideTrack.Finish;
        track[4] = kind;
        return track;
    }

    [TestCase(5, 0, false)]
    [TestCase(5, -700, true)]
    [TestCase(6, 700, false)]
    [TestCase(6, 0, true)]
    [TestCase(7, -700, false)]
    [TestCase(7, 0, true)]
    [TestCase(11, 700, false)]
    [TestCase(11, 0, true)]
    [TestCase(13, -600, false)]
    [TestCase(13, 100, true)]
    [TestCase(22, 0, false)]
    [TestCase(22, 600, true)]
    public void RocksAndLogs_ThrowTheCatOff_UnlessItSteersThroughTheGap(int kind, int x, bool crashes)
    {
        var sled = new SlideSled { X = x, S = 4400, Speed = SlideRide.Cruise };

        SlideRide.Step(sled, 0, WithOne(kind), 0);

        Assert.That(sled.Crashes, Is.EqualTo(crashes ? 1 : 0));
        if (crashes)
        {
            Assert.That((sled.S, sled.Speed, sled.Down), Is.EqualTo((4500, 0, SlideRide.CrashTicks)), "it stops at the obstacle and sits");
        }
    }

    [Test]
    public void AFall_CostsTime_ItSitsThenRidesOnFromStanding()
    {
        var track = WithOne(13);
        var crashed = SlideRide.Ride(0, 1, [], track, 400);
        var clear = SlideRide.Ride(0, 1, [(0, -2), (14, 0)], track, 400);

        Assert.Multiple(() =>
        {
            Assert.That(crashed.Crashes, Is.EqualTo(1));
            Assert.That(clear.Crashes, Is.Zero);
            // Sitting out the fall, then speeding up again from nothing: well over a second and a half behind.
            Assert.That(clear.S - crashed.S, Is.GreaterThan(SlideRide.Cruise * (SlideRide.CrashTicks + 10)));
        });
    }

    [TestCase(2, 0)]
    [TestCase(14, 0)]
    [TestCase(1, 500)]
    [TestCase(3, 700)]
    [TestCase(4, -700)]
    [TestCase(17, 0)]
    [TestCase(18, 700)]
    [TestCase(19, -700)]
    public void BumpsAndCliffs_AreJumps_ThatSlowTheSled(int kind, int x)
    {
        var sled = new SlideSled { X = x, S = 4450, Speed = SlideRide.Cruise };

        SlideRide.Step(sled, 0, WithOne(kind), 0);

        Assert.That((sled.Speed, sled.Crashes, sled.S), Is.EqualTo((SlideRide.JumpSpeed, 0, 4550)));
    }

    [TestCase(20, -700)]
    [TestCase(21, 700)]
    public void AnIcePatch_SpeedsTheSledUpAMoment(int kind, int x)
    {
        var sled = new SlideSled { X = x, S = 4450, Speed = SlideRide.Cruise };
        var track = WithOne(kind);

        SlideRide.Step(sled, 0, track, 0);
        SlideRide.Step(sled, 0, track, 1);
        var fast = sled.Speed;
        for (var tick = 2; tick < 2 + SlideRide.BoostTicks + 30; tick++)
        {
            SlideRide.Step(sled, 0, track, tick);
        }

        Assert.Multiple(() =>
        {
            Assert.That(fast, Is.EqualTo(SlideRide.Boosted));
            Assert.That(sled.Speed, Is.EqualTo(SlideRide.Cruise), "and back to cruising after");
        });
    }

    [TestCase(20, 700)]
    [TestCase(21, -700)]
    [TestCase(8, 0)]
    [TestCase(9, 0)]
    [TestCase(10, 0)]
    [TestCase(16, 0)]
    [TestCase(0, 0)]
    [TestCase(12, 0)]
    [TestCase(15, 0)]
    public void ClearTrackAndTheTreesRocksAndSignsBesideIt_DoNothing(int kind, int x)
    {
        var sled = new SlideSled { X = x, S = 4450, Speed = SlideRide.Cruise };

        SlideRide.Step(sled, 0, WithOne(kind), 0);

        Assert.That((sled.Speed, sled.Crashes, sled.Boost, sled.S), Is.EqualTo((SlideRide.Cruise, 0, 0, 4550)));
    }

    [Test]
    public void TwoKeysOneWay_SteerTwiceAsFast_AndTheSidesHoldTheSled()
    {
        var one = new SlideSled();
        var two = new SlideSled();
        var track = WithOne(0);

        SlideRide.Step(one, -1, track, 0);
        SlideRide.Step(two, -2, track, 0);
        var against = SlideRide.Ride(0, 1, [(0, 2)], track, 100);

        Assert.Multiple(() =>
        {
            Assert.That((one.X, two.X), Is.EqualTo((-SlideRide.SteerStep, -2 * SlideRide.SteerStep)));
            Assert.That(against.X, Is.EqualTo(SlideRide.Half - SlideRide.SledHalf));
        });
    }

    [Test]
    public void ASledOverTheLine_StaysThere_WithTheTickItCrossed()
    {
        var sled = SlideRide.Ride(0, 1, [], WithOne(0), 2000);
        var later = SlideRide.Ride(0, 1, [], WithOne(0), 3000);

        Assert.Multiple(() =>
        {
            Assert.That(sled.Finished, Is.True);
            Assert.That(sled.S, Is.GreaterThanOrEqualTo(SlideRide.Finish));
            Assert.That((later.FinishTick, later.S), Is.EqualTo((sled.FinishTick, sled.S)));
        });
    }

    [TestCase(2, new[] { -375, 375 })]
    [TestCase(3, new[] { -500, 0, 500 })]
    [TestCase(4, new[] { -562, -187, 187, 562 })]
    public void TheSleds_StartSpreadAcrossTheTrack(int seats, int[] xs) =>
        Assert.That(Enumerable.Range(0, seats).Select(seat => SlideRide.StartX(seat, seats)), Is.EqualTo(xs));
}
