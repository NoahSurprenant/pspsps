using Pspsps.Domain.Fishing;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Surf;

namespace Pspsps.Domain.Test;

/// <summary>
/// What a run at the surf spot pays: the reference's coins (a coin a ten style points, rounded, a competition's place
/// prize, survival's distance and end), but never more than <see cref="SurfPay.CoinsPerMinute"/> a minute ridden.
/// </summary>
public sealed class SurfPayTests
{
    [TestCase(SurfMode.Freestyle, 0, 0, 0, false, 0)]
    [TestCase(SurfMode.Freestyle, 4, 0, 0, false, 0)]
    [TestCase(SurfMode.Freestyle, 5, 0, 0, false, 1)]
    [TestCase(SurfMode.Lesson, 1234, 0, 0, false, 123)]
    [TestCase(SurfMode.Competition, 1000, 1, 0, false, 600)]
    [TestCase(SurfMode.Competition, 1000, 2, 0, false, 400)]
    [TestCase(SurfMode.Competition, 1000, 3, 0, false, 200)]
    [TestCase(SurfMode.Competition, 1000, 0, 0, false, 100)]
    [TestCase(SurfMode.Survival, 100, 0, 1000, false, 10 + 200)]
    [TestCase(SurfMode.Survival, 100, 0, 10000, true, 10 + 2000 + 500)]
    [TestCase(SurfMode.Freestyle, 100, 1, 10000, true, 10)]
    public void ARun_EarnsWhatTheReferencePaid(SurfMode mode, int style, int place, int distance, bool completed, int coins) =>
        Assert.That(SurfPay.Earned(mode, style, place, distance, completed), Is.EqualTo(coins));

    [Test]
    public void ARun_IsPaid_NoMoreThanFortyCoinsAMinuteRidden()
    {
        const int minute = SurfRide.TicksPerSecond * 60;
        Assert.Multiple(() =>
        {
            Assert.That(SurfPay.Cap(0), Is.Zero);
            Assert.That(SurfPay.Cap(minute), Is.EqualTo(SurfPay.CoinsPerMinute));
            Assert.That(SurfPay.Cap(minute / 2), Is.EqualTo(SurfPay.CoinsPerMinute / 2));
            Assert.That(SurfPay.Cap(-5), Is.Zero);
        });
    }

    /// <summary>A run that earned less than its cap is paid all of it; a wipeout straight away pays nothing.</summary>
    [Test]
    public void ARide_IsPaid_WhatItEarned_UpToItsCap()
    {
        var brief = SurfRide.Ride(SurfMode.Freestyle, 1, [new SurfMove(0, 480, 240, 0), new SurfMove(60, 480, 240, SurfRide.KeyW), new SurfMove(70, 480, 240, 0)], 66);
        var wiped = SurfRide.Ride(SurfMode.Freestyle, 1, [new SurfMove(0, 480, 500, 0)], 3000);

        Assert.Multiple(() =>
        {
            Assert.That(SurfPay.Earned(brief), Is.EqualTo(1), "10 points");
            Assert.That(SurfPay.Coins(brief), Is.EqualTo(Math.Min(1, SurfPay.Cap(66))));
            Assert.That(SurfPay.Coins(wiped), Is.Zero);
        });
    }

    /// <summary>
    /// Every scripted run of surf-ride-cases.json (the long tube, the placed competition, survival to its end among them),
    /// ridden and paid as the server pays it, earns less a minute than fishing does: its whole cycle, from the game's own
    /// timings (the bite's average wait, reeling half way through its window, the cast cooldown), pays about 56 coins a minute.
    /// The best of them would earn more than the cap without it: the cap is what keeps surfing under fishing.
    /// </summary>
    [Test]
    public void EveryScriptedRun_PaysLessAMinuteThanFishing_TheCapHoldingTheBest()
    {
        var cycle = ((FishingLine.ShortestWait + FishingLine.LongestWait) / 2) + (FishingLine.BiteWindow / 2) + RoomState.CastCooldown;
        var fishingPerMinute = FishCatalog.All.Sum(f => f.Coins * f.Weight) / (double)FishCatalog.All.Sum(f => f.Weight) * 60 / cycle.TotalSeconds;
        var rides = SurfRideTests.Runs().Select(run => SurfRide.Ride(Enum.Parse<SurfMode>(run.Mode, ignoreCase: true), run.Seed, SurfRideTests.MovesOf(run.Moves), run.Ticks)).ToList();
        double PerMinute(SurfRide ride, int coins) => coins / (ride.Ridden / (SurfRide.TicksPerSecond * 60.0));

        Assert.Multiple(() =>
        {
            foreach (var ride in rides)
            {
                Assert.That(PerMinute(ride, SurfPay.Coins(ride)), Is.LessThan(fishingPerMinute), $"{ride.Mode} scoring {ride.Style}");
            }

            Assert.That(rides.Max(ride => PerMinute(ride, SurfPay.Earned(ride))), Is.GreaterThan(SurfPay.CoinsPerMinute), "the best earns past the cap");
        });
    }
}
