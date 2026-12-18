using Pspsps.Domain;
using Pspsps.Domain.Dojo;
using Pspsps.Domain.Rooms;
using Pspsps.Server.Game;

namespace Pspsps.Server.Test.Game;

/// <summary>A player's Snow Forts table: who plays it, leaving, the wait after a game left, and paying a game once.</summary>
public sealed class SnowFortsTableTests
{
    private const string TabA = "tab-a";
    private const string TabB = "tab-b";
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly DateTimeOffset Then = new(2026, 1, 1, 12, 0, 0, TimeSpan.Zero);

    private static SnowFortsTable Table() => new(new Random(3).Next);

    private static FortsAnswer Sit(SnowFortsTable table, string tab, DateTimeOffset at) => table.Sit(Ann, "Ann", 0, ninja: true, tab, at);

    /// <summary>Places the first card of the hand in the first fort with room, <paramref name="pace"/> after <paramref name="at"/>.</summary>
    private static FortsAnswer PlaceOne(SnowFortsTable table, FortsAnswer seen, ref DateTimeOffset at, double pace = 9)
    {
        at += TimeSpan.FromSeconds(pace);
        var lane = Enumerable.Range(0, 3).First(l => seen.View.Lanes[l].Mine.Count < SnowForts.LaneHolds);
        return table.Place(Ann, seen.View.Hand[0].Id, lane, at);
    }

    /// <summary>Plays a game to its end from tab A, a card every nine seconds; the answer that ended it.</summary>
    private static FortsAnswer Played(SnowFortsTable table, ref DateTimeOffset at)
    {
        var seen = Sit(table, TabA, at);
        while (seen.View.State == "playing")
        {
            seen = PlaceOne(table, seen, ref at);
        }

        return seen;
    }

    [Test]
    public void ACatThatIsNoNinja_IsRefused()
    {
        Assert.That(() => Table().Sit(Ann, "Ann", 0, ninja: false, TabA, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo(DoorGates.SealedMessage));
    }

    [Test]
    public void ASecondTab_SitsBackDownToTheGameGoing_AndTheFirstTabLeavingThenLeavesNothing()
    {
        var table = Table();
        var first = Sit(table, TabA, Then);

        var second = Sit(table, TabB, Then + TimeSpan.FromSeconds(5));
        var left = table.Leave(Ann, TabA, Then + TimeSpan.FromSeconds(6));

        Assert.Multiple(() =>
        {
            Assert.That(second.View.Hand.Select(c => c.Id), Is.EqualTo(first.View.Hand.Select(c => c.Id)), "the same game");
            Assert.That(left.View.State, Is.EqualTo("playing"));
            Assert.That(left.View.Forfeited, Is.False);
        });

        var leftByB = table.Leave(Ann, TabB, Then + TimeSpan.FromSeconds(7));
        Assert.That((leftByB.View.State, leftByB.View.Forfeited, leftByB.Coins), Is.EqualTo(("over", true, 0)));
    }

    [Test]
    public void AReload_SitsBackDownToTheGameGoing_WithTheCardsPlaced()
    {
        var table = Table();
        var at = Then;
        var seen = Sit(table, TabA, at);
        seen = PlaceOne(table, seen, ref at);

        // The page reloads: its old tab is gone (it leaves nothing), and the new one sits down.
        var back = Sit(table, TabB, at + TimeSpan.FromSeconds(3));

        Assert.Multiple(() =>
        {
            Assert.That(back.View.Round, Is.EqualTo(2));
            Assert.That(back.View.Lanes.Sum(l => l.Mine.Count), Is.EqualTo(1));
            Assert.That(back.View.Hand.Select(c => c.Id), Is.EqualTo(seen.View.Hand.Select(c => c.Id)));
        });
    }

    [Test]
    public void AGameLeftAlone_FinishesByTheClock_AndPaysNothing()
    {
        var table = Table();
        Sit(table, TabA, Then);

        var at = Then;
        FortsAnswer seen;
        do
        {
            at += SnowForts.PickWithin + SnowForts.Grace;
            seen = table.Look(Ann, at);
        }
        while (seen.View.State == "playing");

        Assert.Multiple(() =>
        {
            Assert.That(seen.View.Lanes.SelectMany(l => l.Mine), Has.All.Property(nameof(FortCardView.Late)).True);
            Assert.That(seen.View.Coins, Is.Zero);
            Assert.That(seen.Ended, Is.False, "nothing to pay");
        });
    }

    [Test]
    public void AfterLeavingAGameBeforeItsEnd_TheNextWaitsWhileTheFortIsRebuilt()
    {
        var table = Table();
        Sit(table, TabA, Then);
        table.Leave(Ann, TabA, Then + TimeSpan.FromSeconds(3));

        var refused = Assert.Throws<DomainException>(() => Sit(table, TabA, Then + TimeSpan.FromSeconds(10)));
        var later = Sit(table, TabA, Then + TimeSpan.FromSeconds(3) + SnowForts.RebuildFor);

        Assert.Multiple(() =>
        {
            Assert.That(refused!.Message, Is.EqualTo("The fort is being rebuilt, please wait 13 s."));
            Assert.That(later.View.State, Is.EqualTo("playing"));
        });
    }

    [Test]
    public void ANewGame_StartsNoSoonerThanAMomentAfterTheLastStarted()
    {
        var table = Table();
        var at = Then;
        var seen = Sit(table, TabA, at);
        while (seen.View.State == "playing")
        {
            seen = PlaceOne(table, seen, ref at, pace: 0.1);
        }

        Assert.Multiple(() =>
        {
            Assert.That(() => Sit(table, TabA, at), Throws.TypeOf<DomainException>().With.Message.EqualTo("Wait a moment before the next game."));
            Assert.That(Sit(table, TabA, Then + SnowForts.StartsEvery).View.State, Is.EqualTo("playing"));
        });
    }

    [Test]
    public void AGameEnded_IsHandedOutToBePaidOnce_UntilSettled()
    {
        var table = Table();
        var at = Then;
        var ended = Played(table, ref at);

        var again = table.Look(Ann, at);

        Assert.Multiple(() =>
        {
            Assert.That(ended.Ended, Is.True);
            Assert.That(ended.Coins, Is.GreaterThanOrEqualTo(FortsPay.Loss));
            Assert.That(ended.Coins, Is.EqualTo(ended.View.Coins));
            Assert.That(again.Ended, Is.False, "handed out already: a second answer before it is settled pays nothing");
        });
    }

    [Test]
    public void APaymentThatFailed_IsHandedOutAgain_AndOneThatWentThrough_Never()
    {
        var table = Table();
        var at = Then;
        var ended = Played(table, ref at);

        table.Settle(ended.Game, paid: false);
        var retried = table.Look(Ann, at);
        table.Settle(ended.Game, paid: true);
        var after = table.Look(Ann, at);
        table.Settle(ended.Game, paid: false);
        var replayed = table.Look(Ann, at);

        Assert.Multiple(() =>
        {
            Assert.That((retried.Ended, retried.Coins, retried.Won), Is.EqualTo((true, ended.Coins, ended.Won)));
            Assert.That(after.Ended, Is.False);
            Assert.That(replayed.Ended, Is.False, "a late failure for a game paid already changes nothing");
        });
    }

    [Test]
    public void ASettlementForAnEarlierGame_ChangesNothingOfTheNext()
    {
        var table = Table();
        var at = Then;
        var first = Played(table, ref at);
        table.Settle(first.Game, paid: true);
        var second = Played(table, ref at);

        table.Settle(first.Game, paid: false);

        Assert.Multiple(() =>
        {
            Assert.That(second.Game, Is.Not.EqualTo(first.Game));
            Assert.That(second.Ended, Is.True);
            Assert.That(table.Look(Ann, at).Ended, Is.False);
        });
    }
}
