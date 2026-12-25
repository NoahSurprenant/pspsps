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

    [TestCase("tabby/overworld#slide:scratching-peaks:1", 1)]
    [TestCase("tabby/town-square#slide:town-square:4", 4)]
    public void ARunsNumber_IsTheEndOfItsGrainsKey(string key, int run) => Assert.That(SlideTable.RunOf(key), Is.EqualTo(run));

    [Test]
    public void TheFirstCat_WaitsOnItsSled_ForTheRest()
    {
        var answer = new SlideTable(2, _clock).Sit(Ann, "Ann", 2);

        Assert.Multiple(() =>
        {
            Assert.That((answer.View.Run, answer.View.Seats, answer.View.State, answer.View.YourSeat), Is.EqualTo((2, 2, "waiting", 0)));
            Assert.That(answer.View.Cats.Select(c => c.Name), Is.EqualTo(new[] { "Ann" }));
            Assert.That(answer.View.Track, Is.EqualTo(SlideTrack.For(2)));
            Assert.That(answer.Paid, Is.Empty);
        });
    }

    /// <summary>As soon as the last sled is taken its race starts, and the start's sleds are free again for the next cats.</summary>
    [Test]
    public void TheLastSledTaken_StartsTheRace_AndFreesTheStartForTheNext()
    {
        var table = new SlideTable(1, _clock);
        table.Sit(Ann, "Ann", 2);

        var bo = table.Sit(Bo, "Bo", 2).View;
        var cy = table.Sit(Cy, "Cy", 2).View;
        var ann = table.Look(Ann).View;

        Assert.Multiple(() =>
        {
            Assert.That((bo.State, bo.YourSeat, bo.MsFromStart), Is.EqualTo(("racing", 1, -3000)), "counting down to the start");
            Assert.That(ann.Cats.Select(c => c.Name), Is.EqualTo(new[] { "Ann", "Bo" }));
            Assert.That((cy.State, cy.YourSeat), Is.EqualTo(("waiting", 0)));
            Assert.That(cy.Cats.Select(c => c.Name), Is.EqualTo(new[] { "Cy" }));
        });
    }

    [Test]
    public void ACatRacing_ThatSitsAgain_IsShownItsRace()
    {
        var table = new SlideTable(1, _clock);
        table.Sit(Ann, "Ann", 2);
        table.Sit(Bo, "Bo", 2);

        var again = table.Sit(Ann, "Ann", 2).View;

        Assert.That((again.State, again.Cats.Count), Is.EqualTo(("racing", 2)));
    }

    [Test]
    public void TheSteering_IsTheCatsAlone_AndShownToEveryCat()
    {
        var table = new SlideTable(1, _clock);
        table.Sit(Ann, "Ann", 2);
        table.Sit(Bo, "Bo", 2);
        Ride(60 + 20);

        table.Steer(Ann, -1, 20);
        var bo = table.Look(Bo).View;

        Assert.Multiple(() =>
        {
            Assert.That(bo.Cats.Single(c => c.PlayerId == Ann).Steers, Is.EqualTo(new[] { 20, -1 }));
            Assert.That(bo.Cats.Single(c => c.PlayerId == Bo).Steers, Is.Empty);
        });
    }

    /// <summary>Each place is handed out to be paid once, by whichever call sees it final: the hub pays what it is handed.</summary>
    [Test]
    public void EveryPlace_IsHandedOutOnce_WithItsCoins()
    {
        var table = new SlideTable(4, _clock);
        foreach (var cat in new[] { Ann, Bo, Cy, Di })
        {
            table.Sit(cat, "Cat", 4);
        }

        Ride(60 + SlideRace.MostTicks - 100);
        var first = table.Look(Ann);
        var second = table.Look(Bo);

        Assert.Multiple(() =>
        {
            Assert.That(first.Paid.Select(p => (p.Place, p.Coins)), Is.EqualTo(new[] { (1, 20), (2, 10), (3, 5), (4, 5) }));
            Assert.That(first.Paid.Select(p => p.PlayerId), Is.EquivalentTo(new[] { Ann, Bo, Cy, Di }));
            Assert.That(second.Paid, Is.Empty, "never twice");
            Assert.That(first.View.State, Is.EqualTo("over"));
            Assert.That(first.View.Cats.Select(c => c.Place), Is.EquivalentTo(new[] { 1, 2, 3, 4 }));
        });
    }

    [Test]
    public void ACatThatLeavesTheRace_IsPaidNothing_TheOtherWins()
    {
        var table = new SlideTable(1, _clock);
        table.Sit(Ann, "Ann", 2);
        table.Sit(Bo, "Bo", 2);
        Ride(60 + 100);

        table.Leave(Bo);
        Ride(SlideRace.MostTicks);
        var paid = table.Look(Ann).Paid;

        Assert.That(paid, Is.EqualTo(new[] { new SlidePaid(Ann, 1, 20) }));
    }

    [Test]
    public void ACatGettingUpBeforeTheStart_FreesItsSled()
    {
        var table = new SlideTable(3, _clock);
        table.Sit(Ann, "Ann", 3);
        table.Sit(Bo, "Bo", 3);

        table.Leave(Ann);
        var view = table.Sit(Cy, "Cy", 3).View;

        Assert.Multiple(() =>
        {
            Assert.That(view.State, Is.EqualTo("waiting"));
            Assert.That(view.Cats.Select(c => (c.Name, c.Seat)), Is.EqualTo(new[] { ("Cy", 0), ("Bo", 1) }));
        });
    }
}
