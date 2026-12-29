using Microsoft.Extensions.Time.Testing;
using Pspsps.Domain;
using Pspsps.Domain.Dojo;
using Pspsps.Server.Game;

namespace Pspsps.Server.Test.Game;

/// <summary>A table of Summit Siege as its grain keeps it (SummitTable), on a fake clock, and the game as each cat is shown it.</summary>
public sealed class SummitTableTests
{
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Bo = Guid.NewGuid();
    private static readonly Guid Cy = Guid.NewGuid();
    private static readonly Guid Dan = Guid.NewGuid();

    private readonly FakeTimeProvider _clock = new(new DateTimeOffset(2026, 12, 20, 12, 0, 0, TimeSpan.Zero));

    /// <summary>Every game: the ninjas on the left edge's rows 0 (fire), 2 (water) and 4 (snow), one brute on the far right.</summary>
    private SummitTable Table() => new(1, _clock, () => new SummitSiege(_ => 0, _ => [new SummitSpawn(SnowmanKind.Brute, 8, 2)]));

    /// <summary>Every round without a snowman: each is over after a turn, and the third wins.</summary>
    private SummitTable EmptyRounds() => new(1, _clock, () => new SummitSiege(_ => 0, _ => []));

    private static SummitTable Full(SummitTable table)
    {
        table.Sit(Ann, "Ann", "fire");
        table.Sit(Bo, "Bo", "water");
        table.Sit(Cy, "Cy", "snow");
        return table;
    }

    /// <summary>
    /// Every cat at the table plans to stay where it is, ready: the last plays the turn out (or the first, its time up, and
    /// the game ends).
    /// </summary>
    private static SnowAnswer Stay(SummitTable table, int turn)
    {
        SnowAnswer last = null!;
        foreach (var (cat, row) in new[] { (Ann, 0), (Bo, 2), (Cy, 4) })
        {
            last = table.Plan(cat, 0, row, "none", 0, 0, ready: true, turn);
            if (last.View.State != "playing")
            {
                break;
            }
        }

        return last;
    }

    [TestCase("tabby/snow-dojo#snow0", 0)]
    [TestCase("tabby/snow-dojo#snow3", 3)]
    public void ATablesNumber_IsTheEndOfItsGrainsKey(string key, int number) =>
        Assert.That(SummitTable.NumberOf(key), Is.EqualTo(number));

    [Test]
    public void ACatAskingNoRole_OnlyLooks_AndSeesEveryRoleFree()
    {
        var answer = Table().Sit(Ann, "Ann", "");

        Assert.Multiple(() =>
        {
            Assert.That(answer.View.State, Is.EqualTo("none"));
            Assert.That(answer.View.Table, Is.EqualTo(1));
            Assert.That(answer.View.YourRole, Is.Empty);
            Assert.That(answer.View.FreeRoles, Is.EqualTo(new[] { "fire", "water", "snow" }));
            Assert.That(answer.WonBy, Is.Empty);
        });
    }

    [Test]
    public void ARoleTaken_IsOnlyWatched_AndACatWaiting_MayChangeToAFreeRole()
    {
        var table = Table();
        table.Sit(Ann, "Ann", "fire");
        var bo = table.Sit(Bo, "Bo", "fire").View;
        var changed = table.Sit(Ann, "Ann", "snow").View;

        Assert.Multiple(() =>
        {
            Assert.That((bo.State, bo.YourRole), Is.EqualTo(("waiting", "")));
            Assert.That(changed.YourRole, Is.EqualTo("snow"));
            Assert.That(changed.FreeRoles, Is.EqualTo(new[] { "fire", "water" }));
        });
    }

    [Test]
    public void OnceEveryRoleIsTaken_TheGameStarts_WithTheTimeToPlanAfterTheRoundIsShown()
    {
        var table = Full(Table());
        var view = table.Look(Bo).View;

        Assert.Multiple(() =>
        {
            Assert.That(view.State, Is.EqualTo("playing"));
            Assert.That(view.Round, Is.EqualTo(1));
            Assert.That(view.YourRole, Is.EqualTo("water"));
            Assert.That(view.Ninjas.Select(n => (n.Role, n.X, n.Y, n.Health, n.MaxHealth)), Is.EqualTo(new[] { ("fire", 0, 0, 30, 30), ("water", 0, 2, 40, 40), ("snow", 0, 4, 25, 25) }));
            Assert.That(view.Snowmen.Select(s => (s.Kind, s.X, s.Y, s.Health)), Is.EqualTo(new[] { ("brute", 8, 2, 60) }));
            Assert.That(view.MsLeft, Is.EqualTo((int)(SummitSiege.ShowFor + SummitSiege.PlanWithin).TotalMilliseconds));
            Assert.That(view.Last.Select(s => s.Kind), Is.EqualTo(new[] { "round", "spawn" }));
            Assert.That(view.YourPlan, Is.Null);
        });
    }

    [Test]
    public void APlan_IsShownOnlyToItsCat_TheOthersSeeOnlyWhetherItIsReady()
    {
        var table = Full(Table());
        var ann = table.Plan(Ann, 1, 0, "none", 0, 0, ready: false, turn: 0).View;
        var bo = table.Look(Bo).View;
        var readied = table.Plan(Ann, 1, 1, "none", 0, 0, ready: true, turn: 0).View;

        Assert.Multiple(() =>
        {
            Assert.That(ann.YourPlan, Is.EqualTo(new SnowPlanView(1, 0, "none", 0, 0, false)));
            Assert.That(bo.YourPlan, Is.Null);
            Assert.That(bo.Ninjas[0].Ready, Is.False);
            Assert.That(readied.YourPlan, Is.EqualTo(new SnowPlanView(1, 1, "none", 0, 0, true)), "changed, and ready");
            Assert.That(table.Look(Bo).View.Ninjas[0].Ready, Is.True);
            Assert.That(() => table.Plan(Bo, 0, 2, "dance", 0, 0, ready: true, turn: 0), Throws.TypeOf<DomainException>());
        });
    }

    [Test]
    public void ATurnsTimeUp_PlaysItOut_WhenACatLooks()
    {
        var table = Full(Table());
        table.Plan(Ann, 1, 0, "none", 0, 0, ready: false, turn: 0);

        _clock.Advance(SummitSiege.ShowFor + SummitSiege.PlanWithin + SummitSiege.Grace);
        var view = table.Look(Cy).View;

        Assert.Multiple(() =>
        {
            Assert.That(view.Turns, Is.EqualTo(1));
            Assert.That(view.Ninjas[0].X, Is.EqualTo(1), "fire's plan played out");
            Assert.That(view.Last.Select(s => s.Kind), Does.Contain("move"));
        });
    }

    [Test]
    public void AGameWon_HandsItsWinOutOnce_ForEveryCatOfTheTeam()
    {
        var table = Full(EmptyRounds());
        Stay(table, 0);
        Stay(table, 1);
        _clock.Advance(SummitSiege.CountsAfter);
        var won = Stay(table, 2);
        var after = table.Look(Ann);

        Assert.Multiple(() =>
        {
            Assert.That((won.View.State, won.View.Won), Is.EqualTo(("over", true)));
            Assert.That(won.WonBy, Is.EquivalentTo(new[] { Ann, Bo, Cy }));
            Assert.That(won.Paid, Is.EquivalentTo(new[] { Ann, Bo, Cy }), "paid to the team");
            Assert.That(won.Rounds, Is.EqualTo(SummitSiege.Rounds), "every round cleared");
            Assert.That(after.WonBy, Is.Empty);
            Assert.That((after.Paid?.Count, after.Rounds), Is.EqualTo((0, 0)), "handed out once");
        });
    }

    [Test]
    public void ACatThatLeftMidGame_IsLeftOutOfThePay_AndThePayIsHandedOutOnce()
    {
        var table = Full(EmptyRounds());
        Stay(table, 0);
        table.Leave(Ann);
        table.Plan(Bo, 0, 2, "none", 0, 0, ready: true, 1);
        table.Plan(Cy, 0, 4, "none", 0, 0, ready: true, 1);
        // A minute on, the last turn's time is up: the first call plays it out, and the game is won.
        _clock.Advance(SummitSiege.CountsAfter);
        var won = table.Plan(Bo, 0, 2, "none", 0, 0, ready: true, 2);
        var bo = table.Look(Bo);

        Assert.Multiple(() =>
        {
            Assert.That((won.View.State, won.View.Won, won.View.Pays), Is.EqualTo(("over", true, true)));
            Assert.That(won.Paid, Is.EquivalentTo(new[] { Bo, Cy }), "Ann left before the end");
            Assert.That(won.Rounds, Is.EqualTo(SummitSiege.Rounds));
            Assert.That((bo.Paid?.Count, bo.Rounds, bo.WonBy.Count), Is.EqualTo((0, 0, 0)), "handed out once, to the call that saw it end");
        });
    }

    [Test]
    public void AGameWonWithinAMinute_HandsOutNoWin()
    {
        var table = Full(EmptyRounds());
        Stay(table, 0);
        Stay(table, 1);
        var won = Stay(table, 2);

        Assert.Multiple(() =>
        {
            Assert.That(won.View.Won, Is.True);
            Assert.That(won.WonBy, Is.Empty);
            Assert.That((won.Paid?.Count, won.Rounds), Is.EqualTo((0, 0)), "nor any pay");
        });
    }

    [Test]
    public void AGameThatEndsUnseen_StillHandsOutItsWin_WhenANewCatSitsDown()
    {
        var table = Full(EmptyRounds());
        Stay(table, 0);
        Stay(table, 1);
        _clock.Advance(SummitSiege.CountsAfter);
        var dan = table.Sit(Dan, "Dan", "fire");

        Assert.Multiple(() =>
        {
            Assert.That(dan.WonBy, Is.EquivalentTo(new[] { Ann, Bo, Cy }), "the last turn's time was up: it played out first");
            Assert.That(dan.View.State, Is.EqualTo("waiting"), "and a new game waits");
            Assert.That(dan.View.YourRole, Is.EqualTo("fire"));
        });
    }

    [Test]
    public void AGameLeftAlone_IsClearedForANewcomer()
    {
        var table = Full(Table());

        _clock.Advance(SummitSiege.ShowFor + SummitSiege.PlanWithin + SummitTable.Abandoned + TimeSpan.FromSeconds(1));
        var dan = table.Sit(Dan, "Dan", "water").View;

        Assert.Multiple(() =>
        {
            Assert.That(dan.State, Is.EqualTo("waiting"));
            Assert.That(dan.Ninjas.Select(n => n.Name), Is.EqualTo(new[] { "Dan" }));
        });
    }

    /// <summary>A game left alone whose overdue turn wins it: the turn plays out first, and its win is handed out before the newcomer's game.</summary>
    [Test]
    public void AGameLeftAlone_PlaysItsOverdueTurnFirst_AndHandsOutTheWinItEndsIn()
    {
        var table = Full(EmptyRounds());
        Stay(table, 0);
        Stay(table, 1);

        _clock.Advance(SummitSiege.ShowFor + SummitSiege.PlanWithin + SummitTable.Abandoned + TimeSpan.FromSeconds(1));
        var dan = table.Sit(Dan, "Dan", "fire");

        Assert.Multiple(() =>
        {
            Assert.That(dan.WonBy, Is.EquivalentTo(new[] { Ann, Bo, Cy }));
            Assert.That((dan.View.State, dan.View.YourRole), Is.EqualTo(("waiting", "fire")));
        });
    }

    [Test]
    public void ATableWaitingLong_WithNobodySittingDown_IsClearedForANewcomer()
    {
        var table = Table();
        table.Sit(Ann, "Ann", "fire");
        _clock.Advance(SummitTable.WaitingAbandoned - TimeSpan.FromSeconds(1));
        var early = table.Sit(Bo, "Bo", "water").View;
        _clock.Advance(SummitTable.WaitingAbandoned + TimeSpan.FromSeconds(1));
        var late = table.Sit(Cy, "Cy", "snow").View;

        Assert.Multiple(() =>
        {
            Assert.That(early.Ninjas.Select(n => n.Name), Is.EqualTo(new[] { "Ann", "Bo" }), "a cat sitting down keeps the table going");
            Assert.That(late.Ninjas.Select(n => n.Name), Is.EqualTo(new[] { "Cy" }));
        });
    }

    [Test]
    public void APlanForATurnAlreadyPlayed_IsRefused()
    {
        var table = Full(Table());
        Stay(table, 0);

        Assert.That(() => table.Plan(Ann, 1, 0, "none", 0, 0, ready: true, turn: 0), Throws.TypeOf<DomainException>());
    }

    /// <summary>A tab whose connection dropped got up; the cat comes back to the table and takes its role again.</summary>
    [Test]
    public void ACatThatLeftAGameGoing_SitsBackDownInItsRole()
    {
        var table = Full(Table());
        table.Leave(Bo);
        var back = table.Sit(Bo, "Bo", "water").View;

        Assert.Multiple(() =>
        {
            Assert.That(back.State, Is.EqualTo("playing"));
            Assert.That(back.YourRole, Is.EqualTo("water"));
            Assert.That(back.Ninjas[1].Left, Is.False);
        });
    }

    [Test]
    public void ACatLeaving_LeavesTheMountain_AndTheRestPlayOn()
    {
        var table = Full(Table());
        var view = table.Leave(Bo).View;

        Assert.Multiple(() =>
        {
            Assert.That(view.State, Is.EqualTo("playing"));
            Assert.That(view.Ninjas[1].Left, Is.True);
            Assert.That(view.YourRole, Is.EqualTo("water"), "it still sees its seat, left");
        });
    }

    /// <summary>
    /// Snow in a corner behind its two stuck teammates, where the brute can't get to it, and nobody at the table plans a thing:
    /// each turn is played out by a teammate's look, which has the others told (Changed), and snow's look then sees it. It is
    /// warned for the last of them, and the game ends.
    /// </summary>
    [Test]
    public void AGameNobodyPlays_InWhichNobodyCanBeGotTo_WarnsAndEnds()
    {
        var table = Full(new SummitTable(1, _clock, () => new SummitSiege(_ => 0, _ => [new SummitSpawn(SnowmanKind.Brute, 1, 1)], role => role switch
        {
            Element.Fire => (1, 0),
            Element.Water => (0, 1),
            _ => (0, 3),
        })));
        (SnowAnswer Played, SnowAnswer Seen) RunOut()
        {
            _clock.Advance(SummitSiege.ShowFor + SummitSiege.PlanWithin + SummitSiege.Grace);
            return (table.Look(Ann), table.Look(Cy));
        }

        var view = table.Look(Cy).View;
        while (view.Ninjas.Count(n => n.Stuck) < 2)
        {
            view = RunOut().Seen.View;
        }

        table.Plan(Cy, 0, 0, "none", 0, 0, ready: false, view.Turns);
        RunOut();
        var warned = new List<bool>();
        var last = RunOut();
        for (; last.Seen.View.State == "playing" && warned.Count < 20; last = RunOut())
        {
            warned.Add(last.Seen.View.LastChance);
        }

        Assert.Multiple(() =>
        {
            Assert.That(warned, Is.EqualTo(new[] { false, false, false, true }));
            Assert.That((last.Played.Changed, last.Seen.Changed), Is.EqualTo((true, true)), "the others are told to look");
            Assert.That((last.Seen.View.State, last.Seen.View.Won, last.Seen.View.LastChance), Is.EqualTo(("over", false, false)));
            Assert.That(table.Look(Ann).Changed, Is.False, "a look that changes nothing tells nobody");
        });
    }
}
