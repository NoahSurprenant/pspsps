using Pspsps.Domain.Slide;

namespace Pspsps.Domain.Test;

public sealed class SlideRaceTests
{
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Bo = Guid.NewGuid();
    private static readonly Guid Cy = Guid.NewGuid();
    private static readonly Guid Di = Guid.NewGuid();
    private static readonly Guid[] Everyone = [Ann, Bo, Cy, Di];
    private static readonly DateTimeOffset Then = new(2026, 7, 1, 12, 0, 0, TimeSpan.Zero);

    /// <summary>Run <paramref name="run"/> with every seat taken at <see cref="Then"/>: it starts <see cref="SlideRace.GetReady"/> later.</summary>
    private static SlideRace Full(int run)
    {
        var race = new SlideRace(run, SlideTrack.Seats[run - 1]);
        foreach (var cat in Everyone.Take(race.Seats))
        {
            race.Join(cat, cat.ToString(), Then);
        }

        return race;
    }

    /// <summary>The moment of tick <paramref name="tick"/> of a race filled at <see cref="Then"/>.</summary>
    private static DateTimeOffset AtTick(int tick) => Then + SlideRace.GetReady + TimeSpan.FromMilliseconds(tick * SlideRide.TickMs);

    /// <summary>Long enough after the start for any sled to be over the line, and for that to be final.</summary>
    private static readonly DateTimeOffset Done = AtTick(SlideRace.MostTicks - 100);

    [TestCase(1, 2)]
    [TestCase(2, 2)]
    [TestCase(3, 3)]
    [TestCase(4, 4)]
    public void ARun_StartsAsSoonAsEverySeatIsTaken_AndNotBefore(int run, int seats)
    {
        var race = new SlideRace(run, seats);
        foreach (var cat in Everyone.Take(seats - 1))
        {
            race.Join(cat, "Cat", Then);
        }

        var waited = (race.State, race.StartsAt);
        race.Join(Everyone[seats - 1], "Last", Then);

        Assert.Multiple(() =>
        {
            Assert.That(waited, Is.EqualTo((SlideRaceState.Waiting, (DateTimeOffset?)null)), "no starting with fewer");
            Assert.That(race.State, Is.EqualTo(SlideRaceState.Racing));
            Assert.That(race.StartsAt, Is.EqualTo(Then + SlideRace.GetReady));
            Assert.That(race.Cats.Select(c => c.Seat), Is.EqualTo(Enumerable.Range(0, seats)));
        });
    }

    [Test]
    public void ASeatLeftBeforeTheStart_IsFreeAgain_ForTheNextCat()
    {
        var race = new SlideRace(3, 3);
        race.Join(Ann, "Ann", Then);
        race.Join(Bo, "Bo", Then);
        race.Leave(Ann, Then);
        race.Join(Cy, "Cy", Then);

        Assert.Multiple(() =>
        {
            Assert.That(race.State, Is.EqualTo(SlideRaceState.Waiting));
            Assert.That(race.Cats.Select(c => (c.Id, c.Seat)), Is.EqualTo(new[] { (Cy, 0), (Bo, 1) }), "the first free seat");
        });
    }

    [Test]
    public void AFullRace_TakesNobodyElse() =>
        Assert.Throws<DomainException>(() => Full(1).Join(Cy, "Cy", Then));

    [Test]
    public void ACat_SteersFromTheTickItSays_NoFurtherBackThanTheLag_AndNeverAhead()
    {
        var race = Full(1);
        var now = AtTick(100);

        race.Steer(Ann, -1, 95, now);
        race.Steer(Ann, 1, 20, now);
        race.Steer(Ann, 0, 500, now);
        race.Steer(Bo, 2, -5, AtTick(-30));

        Assert.Multiple(() =>
        {
            Assert.That(race.Cat(Ann)!.Steers, Is.EqualTo(new[] { (95, 1), (100, 0) }), "dated 20 is dated 95, its last (the same tick twice keeps the later), and 500 is now");
            Assert.That(race.Cat(Bo)!.Steers, Is.EqualTo(new[] { (0, 2) }), "a key held in the count-down holds from the start");
        });
    }

    [Test]
    public void ASteerDatedFarBack_IsDatedTheLagBack_SoWhatAlreadyHappenedStays()
    {
        var race = Full(1);

        race.Steer(Ann, 2, 0, AtTick(400));

        Assert.That(race.Cat(Ann)!.Steers, Is.EqualTo(new[] { (400 - SlideRace.Lag, 2) }));
    }

    [Test]
    public void OnlyLeftOrRightOneOrTwoKeys_IsSteering() =>
        Assert.Throws<DomainException>(() => Full(1).Steer(Ann, 3, 0, AtTick(5)));

    [Test]
    public void TheFirstOverTheLine_IsFirst_PaidTwentyThenTenThenFiveAndFive()
    {
        var race = Full(4);
        // Ann rides the cases' line round every obstacle she can; the others ride straight and fall off more.
        race.Steer(Bo, 1, 0, AtTick(0));
        race.Steer(Cy, -1, 0, AtTick(0));

        var places = race.PlacesAt(Done);
        race.Settle(Done);

        Assert.Multiple(() =>
        {
            Assert.That(places.Select(p => p.Place), Is.EqualTo(new[] { 1, 2, 3, 4 }));
            Assert.That(places.Select(p => p.Coins), Is.EqualTo(new[] { 20, 10, 5, 5 }));
            Assert.That(places.Select(p => p.FinishTick), Is.Ordered);
            Assert.That(race.State, Is.EqualTo(SlideRaceState.Over));
        });
    }

    [Test]
    public void APlace_IsFinalOnlyOnceNoSteerCouldChangeIt()
    {
        var race = Full(1);
        var finish = race.RideOf(race.Cat(Ann)!, SlideRace.MostTicks).FinishTick;

        var tooSoon = race.PlacesAt(AtTick(finish + 1));
        var final = race.PlacesAt(AtTick(finish + SlideRace.Lag + 1));

        Assert.Multiple(() =>
        {
            Assert.That(tooSoon.Select(p => p.Cat.Id), Does.Not.Contain(Ann));
            Assert.That(final.Select(p => p.Cat.Id), Does.Contain(Ann));
        });
    }

    [Test]
    public void ACatThatLeavesARaceGoing_IsOutOfIt_UnpaidAndUnplaced_AndTheOthersAreFirstAndSecond()
    {
        var race = Full(3);
        race.Leave(Bo, AtTick(200));

        var places = race.PlacesAt(Done);
        race.Settle(Done);

        Assert.Multiple(() =>
        {
            Assert.That(race.Cat(Bo)!.Left, Is.True);
            Assert.That(places.Select(p => p.Cat.Id), Is.EquivalentTo(new[] { Ann, Cy }));
            Assert.That(places.Select(p => p.Coins), Is.EqualTo(new[] { 20, 10 }));
            Assert.That(race.State, Is.EqualTo(SlideRaceState.Over));
            Assert.That(race.RideOf(race.Cat(Bo)!, SlideRace.MostTicks).S, Is.LessThan(SlideRide.Finish), "its sled stopped where it left");
        });
    }

    [Test]
    public void ACatThatLeavesAfterCrossingTheLine_KeepsItsPlace()
    {
        var race = Full(1);
        var finish = race.Cats.Max(cat => race.RideOf(cat, SlideRace.MostTicks).FinishTick);
        race.Leave(Ann, AtTick(finish + 5));

        Assert.That(race.PlacesAt(Done).Select(p => p.Cat.Id), Is.EquivalentTo(new[] { Ann, Bo }));
    }

    [Test]
    public void ARaceEveryCatLeft_IsOver_WithNobodyPlaced()
    {
        var race = Full(2);
        race.Leave(Ann, AtTick(10));
        race.Leave(Bo, AtTick(12));

        Assert.Multiple(() =>
        {
            Assert.That(race.State, Is.EqualTo(SlideRaceState.Over));
            Assert.That(race.PlacesAt(Done), Is.Empty);
        });
    }

    [Test]
    public void TheSteeringIsCapped()
    {
        var race = Full(1);
        for (var n = 0; n < SlideRace.MostSteers; n++)
        {
            race.Steer(Ann, n % 2 == 0 ? 1 : -1, n, AtTick(n));
        }

        Assert.Throws<DomainException>(() => race.Steer(Ann, 0, SlideRace.MostSteers, AtTick(SlideRace.MostSteers)));
    }
}
