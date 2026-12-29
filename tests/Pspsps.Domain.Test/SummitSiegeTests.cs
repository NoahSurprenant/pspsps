using Pspsps.Domain.Dojo;

namespace Pspsps.Domain.Test;

public sealed class SummitSiegeTests
{
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Bo = Guid.NewGuid();
    private static readonly Guid Cy = Guid.NewGuid();
    private static readonly DateTimeOffset Then = new(2026, 1, 1, 12, 0, 0, TimeSpan.Zero);

    private static DateTimeOffset At(double seconds) => Then + TimeSpan.FromSeconds(seconds);

    /// <summary>A snowman's choice between equals always falls on the first (tiles left to right, each top to bottom; ninjas fire, water, snow).</summary>
    private static readonly Func<int, int> First = _ => 0;

    /// <summary>
    /// A game with Ann as fire, Bo as water and Cy as snow, started at <see cref="Then"/>: the ninjas on the tiles given, every
    /// round's snowmen as <paramref name="spawns"/> lays them.
    /// </summary>
    private static SummitSiege Arena((int X, int Y) fire, (int X, int Y) water, (int X, int Y) snow, params SummitSpawn[] spawns)
    {
        var game = new SummitSiege(First, _ => spawns, role => role switch
        {
            Element.Fire => fire,
            Element.Water => water,
            _ => snow,
        });
        game.Join(Ann, "Ann", Element.Fire, Then);
        game.Join(Bo, "Bo", Element.Water, Then);
        game.Join(Cy, "Cy", Element.Snow, Then);
        return game;
    }

    private static SummitNinja Fire(SummitSiege game) => game.Ninja(Element.Fire)!;

    private static SummitNinja Water(SummitSiege game) => game.Ninja(Element.Water)!;

    private static SummitNinja Snow(SummitSiege game) => game.Ninja(Element.Snow)!;

    private static SummitPlan Stay(SummitNinja ninja) => new(ninja.X, ninja.Y, SummitAction.None, 0, 0);

    /// <summary>Every ninja still in plans to stay where it is and do nothing, but those planned for: the last plan plays the turn out.</summary>
    private static void Turn(SummitSiege game, DateTimeOffset now, params (Guid Cat, SummitPlan Plan)[] plans)
    {
        foreach (var ninja in game.Ninjas.Where(n => !n.Left && !plans.Any(p => p.Cat == n.Id)))
        {
            game.Plan(ninja.Id, Stay(ninja), ready: true, now);
        }

        foreach (var (cat, plan) in plans)
        {
            game.Plan(cat, plan, ready: true, now);
        }
    }

    /// <summary>Five turns of each ninja stepping off its tile on the left edge and back: a full power meter, and a card, each.</summary>
    private static void WarmUp(SummitSiege game)
    {
        for (var turn = 0; turn < 5; turn++)
        {
            var plans = game.Ninjas.Select(n => (n.Id, new SummitPlan(1 - n.X, n.Y, SummitAction.None, 0, 0))).ToArray();
            Turn(game, At(turn), plans);
        }
    }

    private static SummitSpawn Brute(int x, int y) => new(SnowmanKind.Brute, x, y);

    private static IEnumerable<SummitStepKind> Kinds(SummitSiege game) => game.LastTurn.Select(step => step.Kind);

    [Test]
    public void AGame_StartsWhenEveryRoleIsTaken_TheNinjasOnTheLeftEdge_TheSnowmenOnTheRight()
    {
        var game = new SummitSiege(new Random(3).Next);
        game.Join(Ann, "Ann", Element.Snow, Then);
        game.Join(Bo, "Bo", Element.Fire, Then);
        var waited = game.State;
        var free = game.FreeRoles.ToList();
        game.Join(Cy, "Cy", Element.Water, Then);

        Assert.Multiple(() =>
        {
            Assert.That(waited, Is.EqualTo(SummitState.Waiting));
            Assert.That(free, Is.EqualTo(new[] { Element.Water }));
            Assert.That(game.State, Is.EqualTo(SummitState.Playing));
            Assert.That(game.Ninjas.Select(n => n.Role), Is.EqualTo(new[] { Element.Fire, Element.Water, Element.Snow }), "fire, water and snow, in that order");
            Assert.That(game.Ninjas.Select(n => n.X), Has.All.EqualTo(0));
            Assert.That(game.Ninjas.Select(n => n.Y), Is.EquivalentTo(new[] { 0, 2, 4 }));
            Assert.That(game.Ninjas.Select(n => n.Health), Is.EqualTo(new[] { 30, 40, 25 }));
            Assert.That(game.Round, Is.EqualTo(1));
            Assert.That(game.Snowmen, Has.Count.InRange(1, SummitSiege.MostSnowmen));
            Assert.That(game.Snowmen.Select(s => s.X), Has.All.InRange(SummitSiege.SpawnFrom, SummitSiege.Columns - 1));
            Assert.That(game.Snowmen.Select(s => (s.X, s.Y)).Distinct().Count(), Is.EqualTo(game.Snowmen.Count), "one snowman a tile");
            Assert.That(game.Deadline, Is.EqualTo(Then + SummitSiege.ShowFor + SummitSiege.PlanWithin));
            Assert.That(Kinds(game).First(), Is.EqualTo(SummitStepKind.Round));
        });
    }

    [Test]
    public void ARoleTaken_OrACatSeatedAlready_IsLeftAsItIs()
    {
        var game = new SummitSiege(new Random(1).Next);
        game.Join(Ann, "Ann", Element.Fire, Then);
        game.Join(Bo, "Bo", Element.Fire, Then);
        game.Join(Ann, "Ann", Element.Water, Then);

        Assert.Multiple(() =>
        {
            Assert.That(game.Ninjas.Select(n => (n.Id, n.Role)), Is.EqualTo(new[] { (Ann, Element.Fire) }));
            Assert.That(game.FreeRoles, Is.EqualTo(new[] { Element.Water, Element.Snow }));
        });
    }

    [TestCase(Element.Fire, 30, 8, 2, 2)]
    [TestCase(Element.Water, 40, 10, 1, 2)]
    [TestCase(Element.Snow, 25, 6, 3, 3)]
    public void EachRole_HasItsNumbers(Element role, int health, int attack, int range, int move) =>
        Assert.That(SummitSiege.StatsOf(role), Is.EqualTo(new SummitStats(health, attack, range, move)));

    [TestCase(SnowmanKind.Slinger, 30, 3, 3, 3)]
    [TestCase(SnowmanKind.Lobber, 45, 8, 2, 2)]
    [TestCase(SnowmanKind.Brute, 60, 10, 1, 1)]
    public void EachSnowman_HasItsNumbers(SnowmanKind kind, int health, int attack, int range, int move) =>
        Assert.That(SummitSiege.StatsOf(kind), Is.EqualTo(new SummitStats(health, attack, range, move)));

    [TestCase(1, 3)]
    [TestCase(2, 4)]
    [TestCase(3, 5)]
    public void ASlingersThrow_HitsHarderFromAfar(int distance, int damage) =>
        Assert.That(SummitSiege.SlingerDamage(distance), Is.EqualTo(damage));

    [Test]
    public void AMove_GoesOnlyToAnEmptyTileWithinReach_ThatNoTeammatePlannedFirst()
    {
        var game = Arena((0, 0), (0, 2), (0, 4), Brute(8, 2));
        game.Plan(Ann, new SummitPlan(1, 1, SummitAction.None, 0, 0), ready: false, Then);

        Assert.Multiple(() =>
        {
            Assert.That(() => game.Plan(Ann, new SummitPlan(3, 0, SummitAction.None, 0, 0), false, Then), Throws.TypeOf<DomainException>(), "fire moves 2");
            Assert.That(() => game.Plan(Bo, new SummitPlan(1, 1, SummitAction.None, 0, 0), false, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("A teammate is moving there."), "fire is going there");
            Assert.That(() => game.Plan(Cy, new SummitPlan(0, 2, SummitAction.None, 0, 0), false, Then), Throws.TypeOf<DomainException>(), "water stands there");
            Assert.That(game.Moves(Snow(game)), Does.Contain((3, 4)).And.Contain((0, 4)).And.Not.Contain((1, 1)), "snow moves 3, or stays");
            Assert.That(game.Turns, Is.Zero, "nobody is ready yet");
        });
    }

    [Test]
    public void APlan_ThatCantBeDone_IsRefused()
    {
        var game = Arena((0, 0), (0, 2), (0, 4), Brute(2, 2));

        Assert.Multiple(() =>
        {
            Assert.That(() => game.Plan(Bo, new SummitPlan(0, 2, SummitAction.Target, 2, 2), false, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("That snowman is out of your reach."));
            Assert.That(() => game.Plan(Bo, new SummitPlan(0, 2, SummitAction.Card, 1, 2), false, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("You hold no power card."));
            Assert.That(() => game.Plan(Bo, new SummitPlan(0, 2, SummitAction.Revive, 0, 0), false, Then), Throws.TypeOf<DomainException>());
            Assert.That(() => game.Plan(Bo, new SummitPlan(0, 2, SummitAction.Target, 4, 4), false, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("There's nothing there to aim at."));
            Assert.That(() => game.Plan(Ann, new SummitPlan(0, 1, SummitAction.Target, 0, 2), false, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("Only the snow ninja heals."));
            Assert.That(() => game.Plan(Cy, new SummitPlan(0, 3, SummitAction.Target, 0, 2), false, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("That teammate has full health."));
            Assert.That(() => game.Plan(Guid.NewGuid(), new SummitPlan(0, 0, SummitAction.None, 0, 0), false, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("You're not in this game."));
            Assert.That(() => new SummitSiege(First).Plan(Ann, new SummitPlan(0, 0, SummitAction.None, 0, 0), false, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("The game isn't on."));
        });
    }

    /// <summary>Water steps up to the brute and strikes it for 10; the brute, with only water in reach, strikes back for 10.</summary>
    [Test]
    public void TheTurn_PlaysOutWhenEveryPlanIsReady_NinjasFirstThenSnowmen()
    {
        var game = Arena((0, 0), (0, 2), (0, 4), Brute(2, 2));
        Turn(game, At(5), (Bo, new SummitPlan(1, 2, SummitAction.Target, 2, 2)));
        var brute = game.Snowmen.Single();

        Assert.Multiple(() =>
        {
            Assert.That(game.Turns, Is.EqualTo(1));
            Assert.That((Water(game).X, Water(game).Y), Is.EqualTo((1, 2)));
            Assert.That((brute.X, brute.Y, brute.Health), Is.EqualTo((2, 2, 50)));
            Assert.That(Water(game).Health, Is.EqualTo(30));
            Assert.That(Water(game).Meter, Is.EqualTo(6), "a move, a strike and a hit taken");
            Assert.That(Fire(game).Meter, Is.Zero, "it did nothing");
            Assert.That(Kinds(game), Is.EqualTo(new[] { SummitStepKind.Move, SummitStepKind.Throw, SummitStepKind.Hit, SummitStepKind.Throw, SummitStepKind.Hit }));
            Assert.That(game.LastTurn[2], Is.EqualTo(new SummitStep(SummitStepKind.Hit, null, brute.Id, 2, 2, 10)));
            Assert.That(game.LastTurn[4], Is.EqualTo(new SummitStep(SummitStepKind.Hit, Element.Water, -1, 1, 2, 10)));
            Assert.That(game.Deadline, Is.EqualTo(At(5) + SummitSiege.ShowFor + SummitSiege.PlanWithin), "the next turn's time to plan");
            Assert.That(game.Ninjas.Select(n => n.Ready), Has.All.False);
        });
    }

    /// <summary>The brute strikes where it hurts most: water in the middle, and its swipe takes fire and snow either side for 5.</summary>
    [Test]
    public void ABrutesSwipe_HitsTheTilesEitherSideOfItsTarget()
    {
        var game = Arena((3, 1), (3, 2), (3, 3), Brute(4, 2));
        Turn(game, At(1));

        Assert.Multiple(() =>
        {
            Assert.That(game.Ninjas.Select(n => n.Health), Is.EqualTo(new[] { 25, 30, 20 }));
            Assert.That((game.Snowmen[0].X, game.Snowmen[0].Y), Is.EqualTo((4, 2)));
        });
    }

    /// <summary>Snow heals water for 6 from a tile away; the brute strikes again after.</summary>
    [Test]
    public void TheSnowNinja_HealsATeammateInReach()
    {
        var game = Arena((3, 1), (3, 2), (3, 3), Brute(4, 2));
        Turn(game, At(1));
        Turn(game, At(2), (Cy, new SummitPlan(3, 3, SummitAction.Target, 3, 2)));

        Assert.Multiple(() =>
        {
            Assert.That(game.LastTurn, Does.Contain(new SummitStep(SummitStepKind.Heal, Element.Water, -1, 3, 2, 6)));
            Assert.That(Water(game).Health, Is.EqualTo(30 + 6 - 10));
        });
    }

    /// <summary>The heal goes after the moves: a teammate that moved out of the snow ninja's reach isn't healed.</summary>
    [Test]
    public void AHeal_MissesATeammateThatMovedOutOfReach()
    {
        var game = Arena((3, 1), (3, 2), (3, 3), Brute(4, 2));
        Turn(game, At(1));
        Turn(game, At(2), (Bo, new SummitPlan(1, 2, SummitAction.None, 0, 0)), (Cy, new SummitPlan(3, 4, SummitAction.Target, 3, 2)));

        Assert.That(game.LastTurn.Where(s => s.Kind == SummitStepKind.Heal), Is.Empty);
    }

    /// <summary>The lobber goes where its ball takes in two ninjas side by side: 8 on the one it aims at, 4 on the other.</summary>
    [Test]
    public void ALobbersBall_BurstsOnTheTilesRoundWhereItLands()
    {
        var game = Arena((3, 0), (3, 1), (0, 4), new SummitSpawn(SnowmanKind.Lobber, 6, 1));
        Turn(game, At(1));

        Assert.Multiple(() =>
        {
            Assert.That((game.Snowmen[0].X, game.Snowmen[0].Y), Is.EqualTo((4, 1)));
            Assert.That(game.Ninjas.Select(n => n.Health), Is.EqualTo(new[] { 22, 36, 25 }));
        });
    }

    [Test]
    public void ASlinger_ThrowsFromAsFarAsItCan()
    {
        var game = Arena((0, 0), (4, 2), (0, 4), new SummitSpawn(SnowmanKind.Slinger, 8, 2));
        Turn(game, At(1));

        Assert.Multiple(() =>
        {
            Assert.That((game.Snowmen[0].X, game.Snowmen[0].Y), Is.EqualTo((6, 1)), "3 tiles from water");
            Assert.That(Water(game).Health, Is.EqualTo(35));
        });
    }

    [Test]
    public void ASnowmanWithNoNinjaInReach_WalksTowardsTheNearest()
    {
        var game = Arena((0, 0), (0, 2), (0, 4), new SummitSpawn(SnowmanKind.Slinger, 8, 2));
        Turn(game, At(1));

        Assert.Multiple(() =>
        {
            Assert.That((game.Snowmen[0].X, game.Snowmen[0].Y), Is.EqualTo((5, 2)));
            Assert.That(game.Ninjas.Select(n => n.Health), Is.EqualTo(new[] { 30, 40, 25 }));
        });
    }

    /// <summary>
    /// Fire and water are stuck on the tiles between the brute and snow, which stands with full health: the tile nearest snow
    /// leads nowhere, so by that alone the brute walked to and fro behind them and the game never ended.
    /// </summary>
    [Test]
    public void ASnowman_WalksRoundStuckNinjas_ToTheOneStanding()
    {
        var game = Arena((1, 2), (1, 1), (0, 2), Brute(2, 2));
        for (var turn = 1; turn <= 5; turn++)
        {
            Turn(game, At(turn));
        }

        var before = (Fire(game).Stuck, Water(game).Stuck, Snow(game).Health);
        var walked = new List<(int X, int Y)>();
        for (var turn = 6; turn <= 8; turn++)
        {
            Turn(game, At(turn));
            walked.Add((game.Snowmen[0].X, game.Snowmen[0].Y));
        }

        Assert.Multiple(() =>
        {
            Assert.That(before, Is.EqualTo((true, true, 25)));
            Assert.That(walked, Is.EqualTo(new[] { (2, 3), (1, 3), (0, 3) }));
            Assert.That(Snow(game).Health, Is.EqualTo(15), "and strikes it");
        });
    }

    /// <summary>Snow in the corner, its stuck teammates on both tiles beside it: the brute has no way to it.</summary>
    private static SummitSiege Cornered()
    {
        var game = Arena((1, 0), (0, 1), (0, 3), Brute(1, 1));
        for (var turn = 1; turn <= 7; turn++)
        {
            Turn(game, At(turn));
        }

        Turn(game, At(8), (Cy, new SummitPlan(0, 0, SummitAction.None, 0, 0)));
        Assert.That((Fire(game).Stuck, Water(game).Stuck, Snow(game).Health, game.State), Is.EqualTo((true, true, 25, SummitState.Playing)));
        return game;
    }

    /// <summary>A turn runs out with nothing planned; then the cats given (every one, unless told) see how it ended.</summary>
    private static void RunOut(SummitSiege game, params Guid[] seenBy)
    {
        var due = game.Deadline + SummitSiege.Grace;
        game.Hurry(due);
        foreach (var cat in seenBy.Length > 0 ? seenBy : [Ann, Bo, Cy])
        {
            game.Seen(cat, due + TimeSpan.FromSeconds(1));
        }
    }

    [Test]
    public void ANinjaNoSnowmanCanGetTo_ThatLetsEveryTurnRunOut_IsWarned_ThenLosesTheGame()
    {
        var game = Cornered();
        var warned = new List<bool>();
        for (var turn = 1; turn < SummitSiege.BlockedTurns; turn++)
        {
            warned.Add(game.LastChance);
            RunOut(game);
        }

        var before = (game.State, game.LastChance);
        RunOut(game);

        Assert.Multiple(() =>
        {
            Assert.That(warned, Has.All.False);
            Assert.That(before, Is.EqualTo((SummitState.Playing, true)), "warned for the whole of the last turn");
            Assert.That((game.State, game.Won, game.LastChance), Is.EqualTo((SummitState.Over, false, false)));
        });
    }

    /// <summary>Whatever it does, if only press Ready, the count starts anew: four turns let run out, one planned, over and over.</summary>
    [TestCase(SummitAction.None, 0, 0, TestName = "ANinjaNoSnowmanCanGetTo_PlaysOn_WhenItPressesReady")]
    [TestCase(SummitAction.Target, 1, 0, TestName = "ANinjaNoSnowmanCanGetTo_PlaysOn_WhenItHelpsATeammateUp")]
    public void ANinjaNoSnowmanCanGetTo_PlaysOn(SummitAction action, int targetX, int targetY)
    {
        var game = Cornered();
        for (var round = 0; round < 3 && Fire(game).Stuck; round++)
        {
            for (var turn = 1; turn < SummitSiege.BlockedTurns; turn++)
            {
                RunOut(game);
            }

            Assert.That(game.LastChance, Is.True);
            var before = game.Deadline;
            game.Plan(Cy, new SummitPlan(0, 0, action, targetX, targetY), ready: false, before);
            Assert.That(game.LastChance, Is.False, "it has something planned");
            RunOut(game);
        }

        Assert.That((game.State, game.LastChance), Is.EqualTo((SummitState.Playing, false)));
    }

    /// <summary>Fire in the corner strikes the brute, which can't get to it, whenever it comes near, and only presses Ready when not: it wins.</summary>
    [Test]
    public void ANinjaNoSnowmanCanGetTo_ThatOnlyStrikesFromThere_MeltsTheSnowman()
    {
        var game = Arena((0, 3), (1, 0), (0, 1), Brute(1, 1));
        for (var turn = 0; turn < 20 && !(Water(game).Stuck && Snow(game).Stuck); turn++)
        {
            Turn(game, At(turn));
        }

        Turn(game, At(20), (Ann, new SummitPlan(0, 1 + 1, SummitAction.None, 0, 0)));
        Turn(game, At(21), (Ann, new SummitPlan(0, 0, SummitAction.None, 0, 0)));
        var corner = (Fire(game).X, Fire(game).Y, Fire(game).Standing);
        for (var turn = 22; turn < 200 && game.Round == 1 && game.State == SummitState.Playing; turn++)
        {
            var brute = game.Snowmen[0];
            var near = SummitSiege.Distance(0, 0, brute.X, brute.Y) <= Fire(game).Stats.Range;
            Turn(game, At(turn), (Ann, new SummitPlan(0, 0, near ? SummitAction.Target : SummitAction.None, brute.X, brute.Y)));
        }

        Assert.Multiple(() =>
        {
            Assert.That(corner, Is.EqualTo((0, 0, true)));
            Assert.That((game.State, game.Round), Is.EqualTo((SummitState.Playing, 2)));
        });
    }

    /// <summary>Its connection down, a ninja sees no turn end: those don't count, and the count starts anew once it is back.</summary>
    [Test]
    public void ANinjaNoSnowmanCanGetTo_IsNotLost_WhileItsConnectionIsDown_OrItHasJustComeBack()
    {
        var game = Cornered();
        for (var turn = 1; turn < SummitSiege.BlockedTurns; turn++)
        {
            RunOut(game);
        }

        for (var turn = 0; turn < 10; turn++)
        {
            // Only its teammates' browsers look.
            RunOut(game, Ann, Bo);
        }

        var down = (game.State, game.LastChance);
        // Seen too late, long after the turn was shown: it was away as it ended.
        RunOut(game, Ann);
        game.Seen(Cy, game.Deadline);
        for (var turn = 1; turn < SummitSiege.BlockedTurns; turn++)
        {
            RunOut(game);
        }

        var back = game.State;
        // The connection dropped for good this time, and it takes its role back.
        Assert.That(game.LastChance, Is.True);
        game.Leave(Ann, At(500));
        game.Join(Ann, "Ann", Element.Fire, At(501));

        Assert.Multiple(() =>
        {
            Assert.That(down, Is.EqualTo((SummitState.Playing, false)));
            Assert.That(back, Is.EqualTo(SummitState.Playing));
            Assert.That((game.State, game.LastChance), Is.EqualTo((SummitState.Playing, false)), "a cat back starts it anew");
        });
    }

    [Test]
    public void AFullPowerMeter_GivesAPowerCard()
    {
        var game = Arena((0, 0), (0, 2), (0, 4), Brute(8, 2));
        WarmUp(game);

        Assert.Multiple(() =>
        {
            Assert.That(game.Ninjas.Select(n => (n.Cards, n.Meter)), Has.All.EqualTo((1, 0)));
            Assert.That((game.Snowmen[0].X, game.Snowmen[0].Y), Is.EqualTo((3, 2)), "the brute walked one tile a turn");
            Assert.That(game.Ninjas.Select(n => n.Health), Is.EqualTo(new[] { 30, 40, 25 }));
        });
    }

    /// <summary>
    /// Water's card (20, twice its value) and snow's (10) in one turn are a combo: every ninja gets a shield and rage. The shield
    /// takes the brute's next hit; then fire, water and snow strike half as hard again (12, 15, 9) and melt it, and round 2 comes.
    /// </summary>
    [Test]
    public void TwoCardsInATurn_AreACombo_SnowShieldsAndWaterRages()
    {
        var game = Arena((0, 0), (0, 2), (0, 4), Brute(8, 2));
        WarmUp(game);
        Turn(game, At(6), (Bo, new SummitPlan(1, 2, SummitAction.Card, 2, 2)), (Cy, new SummitPlan(1, 4, SummitAction.Card, 2, 3)));
        var brute = game.Snowmen.Single();
        var afterCards = (brute.X, brute.Y, brute.Health, Water(game).Health, Water(game).Shield, Fire(game).Shield, Snow(game).Shield);
        var raged = game.Ninjas.Select(n => n.Rage).ToList();
        var shielded = Kinds(game).Contains(SummitStepKind.Shielded);

        Turn(
            game, At(7),
            (Ann, new SummitPlan(1, 1, SummitAction.Target, 2, 2)), (Bo, new SummitPlan(1, 2, SummitAction.Target, 2, 2)),
            (Cy, new SummitPlan(1, 4, SummitAction.Target, 2, 2)));

        Assert.Multiple(() =>
        {
            Assert.That(afterCards, Is.EqualTo((2, 2, 30, 40, false, true, true)), "the brute stepped up to water, and its shield took the hit");
            Assert.That(raged, Has.All.True);
            Assert.That(shielded, Is.True);
            Assert.That(game.Ninjas.Select(n => n.Cards), Is.EqualTo(new[] { 1, 0, 0 }));
            Assert.That(game.LastTurn.Where(s => s.Kind == SummitStepKind.Hit).Select(s => s.Amount), Is.EqualTo(new[] { 12, 15, 3 }), "the snow ninja's 9 only needed 3");
            Assert.That(game.Ninjas.Select(n => n.Rage), Has.All.False, "each used its rage");
            Assert.That(Kinds(game), Does.Contain(SummitStepKind.Melted));
            Assert.That(game.Round, Is.EqualTo(2));
            Assert.That(game.Snowmen.Select(s => (s.Kind, s.X, s.Y, s.Id)), Is.EqualTo(new[] { (SnowmanKind.Brute, 8, 2, 1) }));
            Assert.That(game.LastTurn.Select(s => s.Kind).TakeLast(2), Is.EqualTo(new[] { SummitStepKind.Round, SummitStepKind.Spawn }));
        });
    }

    /// <summary>A fire card stuns the snowmen it covers for their next turn; in a combo its flames burn them 3 a turn for three turns.</summary>
    [Test]
    public void AFireCard_Stuns_AndInAComboBurns()
    {
        var game = Arena((0, 0), (0, 2), (0, 4), Brute(8, 2));
        WarmUp(game);
        Turn(game, At(6), (Ann, new SummitPlan(1, 1, SummitAction.Card, 3, 1)), (Bo, new SummitPlan(1, 2, SummitAction.Card, 2, 2)));
        var brute = game.Snowmen.Single();
        var after = (brute.X, brute.Y, brute.Health, brute.Stunned, brute.Burning);
        var ninjas = game.Ninjas.Select(n => n.Health).ToList();
        Turn(game, At(7));
        Turn(game, At(8));

        Assert.Multiple(() =>
        {
            Assert.That(after, Is.EqualTo((3, 2, 60 - 10 - 20 - 3, false, 2)), "it stood still, stunned");
            Assert.That(ninjas, Is.EqualTo(new[] { 30, 40, 25 }));
            Assert.That((brute.Health, brute.Burning), Is.EqualTo((27 - 3 - 3, 0)));
        });
    }

    [Test]
    public void ANinjaWithNoHealthLeft_IsStuckInTheSnow_UntilItPlaysItsReviveCard_OnceAGame()
    {
        var game = Arena((0, 0), (0, 2), (4, 4), Brute(5, 4));
        Turn(game, At(1));
        Turn(game, At(2));
        Turn(game, At(3));
        var stuck = (Snow(game).Stuck, Kinds(game).Contains(SummitStepKind.Stuck));

        Assert.That(() => game.Plan(Cy, new SummitPlan(4, 4, SummitAction.Target, 5, 4), false, At(4)), Throws.TypeOf<DomainException>());
        Turn(game, At(4), (Cy, new SummitPlan(4, 4, SummitAction.Revive, 0, 0)));
        var revived = (Snow(game).Health, Snow(game).HasReviveCard, game.LastTurn.Any(s => s is { Kind: SummitStepKind.Revive, Amount: 25 }));
        Turn(game, At(5));
        Turn(game, At(6));

        Assert.Multiple(() =>
        {
            Assert.That(stuck, Is.EqualTo((true, true)));
            Assert.That(revived, Is.EqualTo((15, false, true)), "back up with full health, then struck again");
            Assert.That(Snow(game).Stuck, Is.True);
            Assert.That(Snow(game).Ready, Is.True, "with no revive card left, a stuck ninja has nothing to plan");
            Assert.That(() => game.Plan(Cy, new SummitPlan(4, 4, SummitAction.Revive, 0, 0), false, At(7)), Throws.TypeOf<DomainException>().With.Message.EqualTo("You've played your revive card."));
            Assert.That(game.State, Is.EqualTo(SummitState.Playing), "the others still stand");
        });
    }

    [Test]
    public void ATeammateNextToAStuckNinja_HelpsItUp_AtTheEndOfTheTurn()
    {
        var game = Arena((0, 0), (2, 4), (4, 4), Brute(5, 4));
        Turn(game, At(1));
        Turn(game, At(2));
        Turn(game, At(3));

        Assert.That(() => game.Plan(Bo, new SummitPlan(2, 4, SummitAction.Target, 4, 4), false, At(4)), Throws.TypeOf<DomainException>().With.Message.EqualTo("Stand next to a stuck teammate to help them up."));
        Turn(game, At(4), (Bo, new SummitPlan(3, 4, SummitAction.Target, 4, 4)));

        Assert.Multiple(() =>
        {
            Assert.That(Snow(game).Standing, Is.True);
            Assert.That(Snow(game).Health, Is.EqualTo(SummitSiege.HelpedUpWith));
            Assert.That(Snow(game).HasReviveCard, Is.True);
            Assert.That(game.LastTurn[^1], Is.EqualTo(new SummitStep(SummitStepKind.Revive, Element.Snow, -1, 4, 4, 1)));
            Assert.That((game.Snowmen[0].X, game.Snowmen[0].Y), Is.EqualTo((5, 3)), "with nobody standing in reach, the brute walked");
        });
    }

    [Test]
    public void TheGameIsLost_WhenEveryNinjaIsStuck()
    {
        var game = Arena((0, 0), (0, 2), (4, 4), Brute(5, 4));
        game.Leave(Ann, At(1));
        game.Leave(Bo, At(1));
        Turn(game, At(2));
        Turn(game, At(3));
        Turn(game, At(70));

        Assert.Multiple(() =>
        {
            Assert.That(game.State, Is.EqualTo(SummitState.Over));
            Assert.That(game.Won, Is.False);
            Assert.That(game.Counts, Is.False);
            Assert.That(game.Winners, Is.Empty);
        });
    }

    [Test]
    public void TheGameIsWon_WhenTheThirdRoundsLastSnowmanMelts_CountingOnlyAfterAMinute()
    {
        var quick = Arena((0, 0), (0, 2), (0, 4), new SummitSpawn(SnowmanKind.Slinger, 6, 2));
        var slow = Arena((0, 0), (0, 2), (0, 4), new SummitSpawn(SnowmanKind.Slinger, 6, 2));
        PlayOut(quick, TimeSpan.FromSeconds(1));
        PlayOut(slow, TimeSpan.FromSeconds(11));

        Assert.Multiple(() =>
        {
            Assert.That(quick.State, Is.EqualTo(SummitState.Over));
            Assert.That(quick.Won, Is.True);
            Assert.That(quick.Round, Is.EqualTo(SummitSiege.Rounds));
            Assert.That(quick.Turns, Is.GreaterThanOrEqualTo(6), "at least two turns a round");
            Assert.That(quick.Counts, Is.False, "won within a minute");
            Assert.That(quick.Winners, Is.EquivalentTo(new[] { Ann, Bo, Cy }));
            Assert.That(slow.Won, Is.True);
            Assert.That(slow.Counts, Is.True);
        });
    }

    [Test]
    public void AGameWon_ClearedEveryRound_AndPaysEveryCatAtTheTable_OnlyAfterAMinute()
    {
        var quick = Arena((0, 0), (0, 2), (0, 4), new SummitSpawn(SnowmanKind.Slinger, 6, 2));
        var slow = Arena((0, 0), (0, 2), (0, 4), new SummitSpawn(SnowmanKind.Slinger, 6, 2));
        var going = (slow.RoundsCleared, slow.Pays);
        PlayOut(quick, TimeSpan.FromSeconds(1));
        PlayOut(slow, TimeSpan.FromSeconds(11));

        Assert.Multiple(() =>
        {
            Assert.That(going, Is.EqualTo((0, false)), "nothing while it goes on");
            Assert.That((quick.RoundsCleared, quick.Pays, quick.Paid.Count), Is.EqualTo((SummitSiege.Rounds, false, 0)), "won within a minute");
            Assert.That((slow.RoundsCleared, slow.Pays), Is.EqualTo((SummitSiege.Rounds, true)));
            Assert.That(slow.Paid, Is.EquivalentTo(new[] { Ann, Bo, Cy }));
        });
    }

    [TestCase(11, true)]
    [TestCase(0.25, false)]
    public void AGameLost_KeepsTheRoundsCleared_AndPaysTheCatsStillAtTheTable_OnlyAfterAMinute(double each, bool pays)
    {
        // Round 1, one slinger; round 2, three lobbers the last ninja on the mountain can't beat alone.
        var game = new SummitSiege(First, round => round == 1
            ? [new SummitSpawn(SnowmanKind.Slinger, 6, 2)]
            : [new SummitSpawn(SnowmanKind.Lobber, 7, 0), new SummitSpawn(SnowmanKind.Lobber, 7, 2), new SummitSpawn(SnowmanKind.Lobber, 7, 4)],
            role => role switch { Element.Fire => (0, 0), Element.Water => (0, 2), _ => (0, 4) });
        game.Join(Ann, "Ann", Element.Fire, Then);
        game.Join(Bo, "Bo", Element.Water, Then);
        game.Join(Cy, "Cy", Element.Snow, Then);
        var now = Then;
        for (var turn = 0; turn < 100 && game.Round < 2 && game.State == SummitState.Playing; turn++)
        {
            now += TimeSpan.FromSeconds(each);
            var played = game.Turns;
            foreach (var ninja in game.Ninjas.Where(n => !n.Left).ToList().TakeWhile(_ => game.Turns == played))
            {
                game.Plan(ninja.Id, Choose(game, ninja), ready: true, now);
            }
        }

        var inRoundTwo = (game.Round, game.State);
        game.Leave(Ann, now);
        game.Leave(Bo, now);
        for (var turn = 0; turn < 100 && game.State == SummitState.Playing; turn++)
        {
            now += TimeSpan.FromSeconds(each);
            Turn(game, now);
        }

        Assert.Multiple(() =>
        {
            Assert.That(inRoundTwo, Is.EqualTo((2, SummitState.Playing)));
            Assert.That((game.State, game.Won), Is.EqualTo((SummitState.Over, false)));
            Assert.That(game.RoundsCleared, Is.EqualTo(1));
            Assert.That(game.Pays, Is.EqualTo(pays), "a game over within a minute pays nothing");
            Assert.That(game.Paid, Is.EqualTo(pays ? new[] { Cy } : Array.Empty<Guid>()), "the cats that left get nothing");
        });
    }

    [Test]
    public void AGameLostInTheFirstRound_ClearedNone_AndPaysNothing()
    {
        var game = Arena((0, 0), (0, 2), (4, 4), Brute(5, 4));
        game.Leave(Ann, At(1));
        game.Leave(Bo, At(1));
        for (var turn = 0; turn < 50 && game.State == SummitState.Playing; turn++)
        {
            Turn(game, At(70 + turn));
        }

        Assert.Multiple(() =>
        {
            Assert.That((game.State, game.Won, game.RoundsCleared), Is.EqualTo((SummitState.Over, false, 0)));
            Assert.That((game.Pays, game.Paid.Count), Is.EqualTo((false, 0)));
        });
    }

    [Test]
    public void ACatThatLeft_IsOffTheMountain_AndGetsNoWin()
    {
        var game = Arena((0, 0), (0, 2), (0, 4), new SummitSpawn(SnowmanKind.Slinger, 6, 2));
        game.Leave(Bo, Then);
        var free = !game.Taken(0, 2);
        PlayOut(game, TimeSpan.FromSeconds(11));

        Assert.Multiple(() =>
        {
            Assert.That(free, Is.True);
            Assert.That(Water(game).Left, Is.True);
            Assert.That(game.Won, Is.True, "two ninjas beat a slinger a round");
            Assert.That(game.Winners, Is.EquivalentTo(new[] { Ann, Cy }));
        });
    }

    [Test]
    public void LeavingBeforeTheStart_FreesTheRole_AndEveryoneLeaving_EndsTheGame()
    {
        var waiting = new SummitSiege(First);
        waiting.Join(Ann, "Ann", Element.Fire, Then);
        waiting.Leave(Ann, Then);
        waiting.Join(Bo, "Bo", Element.Fire, Then);

        var game = Arena((0, 0), (0, 2), (0, 4), Brute(8, 2));
        game.Leave(Ann, At(1));
        game.Leave(Bo, At(1));
        game.Leave(Cy, At(1));

        Assert.Multiple(() =>
        {
            Assert.That(waiting.Ninjas.Select(n => n.Id), Is.EqualTo(new[] { Bo }));
            Assert.That(game.State, Is.EqualTo(SummitState.Over));
            Assert.That(game.Won, Is.False);
        });
    }

    [Test]
    public void ACatLeaving_PlaysTheTurnOut_WhenEveryOtherPlanIsReady()
    {
        var game = Arena((0, 0), (0, 2), (0, 4), Brute(8, 2));
        game.Plan(Ann, new SummitPlan(1, 0, SummitAction.None, 0, 0), ready: true, At(1));
        game.Plan(Cy, Stay(Snow(game)), ready: true, At(1));
        game.Leave(Bo, At(2));

        Assert.Multiple(() =>
        {
            Assert.That(game.Turns, Is.EqualTo(1));
            Assert.That(Fire(game).X, Is.EqualTo(1));
        });
    }

    [Test]
    public void OutOfTime_TheTurnPlaysOutWithThePlansMade_ReadyOrNot()
    {
        var game = Arena((0, 0), (0, 2), (0, 4), Brute(8, 2));
        var due = game.Deadline + SummitSiege.Grace;
        game.Plan(Ann, new SummitPlan(1, 0, SummitAction.None, 0, 0), ready: false, At(1));
        var early = game.Hurry(due - TimeSpan.FromMilliseconds(1));
        game.PlanInTime(Bo, new SummitPlan(1, 2, SummitAction.None, 0, 0), ready: true, turn: 0, due);

        Assert.Multiple(() =>
        {
            Assert.That(early, Is.False);
            Assert.That(game.Turns, Is.EqualTo(1));
            Assert.That(Fire(game).X, Is.EqualTo(1), "fire's plan, not yet ready, played out");
            Assert.That(Water(game).X, Is.Zero, "water's came too late");
            Assert.That(Water(game).Plan, Is.Null, "and isn't kept for the next turn");
        });
    }

    [Test]
    public void APlanForATurnAlreadyPlayed_IsRefused_AndNotLandedOnTheNextTurn()
    {
        var game = Arena((0, 0), (0, 2), (0, 4), Brute(8, 2));
        Turn(game, At(1));

        Assert.Multiple(() =>
        {
            Assert.That(() => game.PlanInTime(Ann, new SummitPlan(1, 0, SummitAction.None, 0, 0), ready: true, turn: 0, At(2)),
                Throws.TypeOf<DomainException>().With.Message.EqualTo("That turn has been played: plan this one."));
            Assert.That((Fire(game).Plan, Fire(game).Ready), Is.EqualTo(((SummitPlan?)null, false)), "nothing planned for turn 1");
        });
        game.PlanInTime(Ann, new SummitPlan(1, 0, SummitAction.None, 0, 0), ready: true, turn: 1, At(2));
        Assert.That(Fire(game).Ready, Is.True, "a plan for the turn going is taken");
    }

    /// <summary>A cat whose connection dropped leaves; coming back, it takes its own role again (and no other), beside where it stood if that is taken.</summary>
    [Test]
    public void ACatThatLeft_TakesItsOwnRoleBack_AndPlaysOn()
    {
        var game = Arena((0, 0), (0, 2), (0, 4), Brute(8, 2));
        game.Leave(Bo, At(1));
        var dan = Guid.NewGuid();
        game.Join(dan, "Dan", Element.Water, At(1));
        Turn(game, At(2), (Ann, new SummitPlan(0, 2, SummitAction.None, 0, 0)));
        game.Join(Bo, "Bo", Element.Snow, At(3));
        var otherRole = Water(game).Left;
        game.Join(Bo, "Bo", Element.Water, At(3));

        Assert.Multiple(() =>
        {
            Assert.That(game.Ninja(dan), Is.Null, "nobody else takes the role");
            Assert.That(otherRole, Is.True, "only its own role");
            Assert.That(Water(game).Left, Is.False);
            Assert.That((Water(game).X, Water(game).Y), Is.EqualTo((0, 1)), "fire stands where it stood: the free tile nearest");
            Assert.That(Water(game).Health, Is.EqualTo(40));
            Assert.That(game.Turns, Is.EqualTo(1));
        });
        Turn(game, At(4));
        Assert.That(game.Turns, Is.EqualTo(2), "its plan counts again");
    }

    [Test]
    public void ASeed_PlaysTheSameGame()
    {
        var a = Seeded(11);
        var b = Seeded(11);
        PlayOut(a, TimeSpan.FromSeconds(5));
        PlayOut(b, TimeSpan.FromSeconds(5));

        Assert.Multiple(() =>
        {
            Assert.That((a.Turns, a.Won, a.Round), Is.EqualTo((b.Turns, b.Won, b.Round)));
            Assert.That(a.Ninjas.Select(n => (n.X, n.Y, n.Health)), Is.EqualTo(b.Ninjas.Select(n => (n.X, n.Y, n.Health))));
        });
    }

    [Test]
    public void SeededGames_PlayedWell_AlwaysEnd_AndAreWonOftenButNotAlways()
    {
        var games = Enumerable.Range(1, 40).Select(seed =>
        {
            var game = Seeded(seed);
            PlayOut(game, TimeSpan.FromSeconds(5));
            return game;
        }).ToList();
        var won = games.Count(g => g.Won);
        TestContext.Out.WriteLine($"Won {won} of {games.Count}; turns {games.Min(g => g.Turns)} to {games.Max(g => g.Turns)}");

        Assert.Multiple(() =>
        {
            Assert.That(games.Select(g => g.State), Has.All.EqualTo(SummitState.Over));
            Assert.That(won, Is.InRange(25, 39), "won often, but not always");
        });
    }

    /// <summary>
    /// Every game ends, however it is played: any plans at all, or cats that play a while and then only stand there, or never
    /// do anything, as cats waiting for the others do. A tenth of the games nobody plays used to go on for ever.
    /// </summary>
    [TestCase(int.MaxValue)]
    [TestCase(0)]
    [TestCase(6)]
    [TestCase(20)]
    public void SeededGames_PlayedAnyhowForSoManyTurns_ThenNotAtAll_AlwaysEnd(int playedFor)
    {
        var games = Enumerable.Range(1, 500).Select(seed =>
        {
            var game = Seeded(seed);
            var random = new Random(seed + 100_000);
            for (var turn = 0; turn < 1000 && game.State == SummitState.Playing; turn++)
            {
                foreach (var ninja in game.Ninjas)
                {
                    game.Plan(ninja.Id, turn < playedFor ? AnyPlan(game, ninja, random) : Stay(ninja), ready: false, At(turn));
                }

                RunOut(game);
            }

            return (Seed: seed, Game: game);
        }).ToList();
        TestContext.Out.WriteLine($"Turns {games.Min(g => g.Game.Turns)} to {games.Max(g => g.Game.Turns)}; won {games.Count(g => g.Game.Won)}");

        Assert.Multiple(() =>
        {
            Assert.That(games.Where(g => g.Game.State != SummitState.Over).Select(g => g.Seed), Is.Empty, "games that go on");
            Assert.That(games.Max(g => g.Game.Turns), Is.LessThanOrEqualTo(120));
        });
    }

    /// <summary>Any of the things the ninja may do from any tile it may move to, drawn with <paramref name="random"/>.</summary>
    private static SummitPlan AnyPlan(SummitSiege game, SummitNinja ninja, Random random)
    {
        if (ninja.Stuck)
        {
            return new SummitPlan(ninja.X, ninja.Y, ninja.HasReviveCard && random.Next(2) == 0 ? SummitAction.Revive : SummitAction.None, 0, 0);
        }

        var moves = game.Moves(ninja).ToList();
        var (x, y) = moves[random.Next(moves.Count)];
        var plans = new List<SummitPlan> { new(x, y, SummitAction.None, 0, 0) };
        foreach (var snowman in game.Snowmen.Where(s => SummitSiege.Distance(x, y, s.X, s.Y) <= ninja.Stats.Range))
        {
            plans.Add(new SummitPlan(x, y, SummitAction.Target, snowman.X, snowman.Y));
            if (ninja.Cards > 0)
            {
                plans.Add(new SummitPlan(x, y, SummitAction.Card, snowman.X, snowman.Y));
            }
        }

        plans.AddRange(game.Ninjas
            .Where(mate => mate != ninja && (mate.Stuck
                ? Math.Abs(x - mate.X) <= 1 && Math.Abs(y - mate.Y) <= 1
                : ninja.Role == Element.Snow && mate.Health < mate.Stats.Health && SummitSiege.Distance(x, y, mate.X, mate.Y) <= ninja.Stats.Range))
            .Select(mate => new SummitPlan(x, y, SummitAction.Target, mate.X, mate.Y)));
        return plans[random.Next(plans.Count)];
    }

    private static SummitSiege Seeded(int seed)
    {
        var game = new SummitSiege(new Random(seed).Next);
        game.Join(Ann, "Ann", Element.Fire, Then);
        game.Join(Bo, "Bo", Element.Water, Then);
        game.Join(Cy, "Cy", Element.Snow, Then);
        return game;
    }

    /// <summary>Plays turns as a team that plays well (<see cref="Choose"/>) would, <paramref name="each"/> apart, until the game ends (or 300 turns).</summary>
    private static void PlayOut(SummitSiege game, TimeSpan each)
    {
        var now = Then;
        for (var turn = 0; turn < 300 && game.State == SummitState.Playing; turn++)
        {
            now += each;
            var played = game.Turns;
            foreach (var ninja in game.Ninjas.Where(n => !n.Left).ToList())
            {
                if (game.State != SummitState.Playing || game.Turns != played)
                {
                    break;
                }

                game.Plan(ninja.Id, Choose(game, ninja), ready: true, now);
            }
        }
    }

    /// <summary>
    /// A plan that plays well enough: stuck, the revive card; the snow ninja heals a teammate below half; a card on a snowman
    /// in reach; a strike from as near where it stands as can be; else help a stuck teammate up; else a step towards the
    /// nearest snowman.
    /// </summary>
    private static SummitPlan Choose(SummitSiege game, SummitNinja ninja)
    {
        if (ninja.Stuck)
        {
            return new SummitPlan(ninja.X, ninja.Y, ninja.HasReviveCard ? SummitAction.Revive : SummitAction.None, 0, 0);
        }

        var moves = game.Moves(ninja).OrderBy(t => SummitSiege.Distance(t.X, t.Y, ninja.X, ninja.Y)).ToList();
        var reach = ninja.Stats.Range;
        if (ninja.Role == Element.Snow && game.Ninjas.FirstOrDefault(m => m != ninja && m.Standing && m.Health * 2 < m.Stats.Health) is { } hurt)
        {
            foreach (var (x, y) in moves.Where(t => SummitSiege.Distance(t.X, t.Y, hurt.X, hurt.Y) <= reach))
            {
                return new SummitPlan(x, y, SummitAction.Target, hurt.X, hurt.Y);
            }
        }

        var action = ninja.Cards > 0 ? SummitAction.Card : SummitAction.Target;
        foreach (var (x, y) in moves)
        {
            if (game.Snowmen.FirstOrDefault(s => SummitSiege.Distance(x, y, s.X, s.Y) <= reach) is { } snowman)
            {
                return new SummitPlan(x, y, action, snowman.X, snowman.Y);
            }
        }

        foreach (var mate in game.Ninjas.Where(m => m.Stuck))
        {
            foreach (var (x, y) in moves.Where(t => Math.Abs(t.X - mate.X) <= 1 && Math.Abs(t.Y - mate.Y) <= 1))
            {
                return new SummitPlan(x, y, SummitAction.Target, mate.X, mate.Y);
            }
        }

        var (bx, by) = moves.MinBy(t => game.Snowmen.Min(s => SummitSiege.Distance(t.X, t.Y, s.X, s.Y)));
        return new SummitPlan(bx, by, SummitAction.None, 0, 0);
    }
}
