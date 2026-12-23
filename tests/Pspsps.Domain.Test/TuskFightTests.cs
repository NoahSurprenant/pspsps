using Pspsps.Domain.Dojo;

namespace Pspsps.Domain.Test;

public sealed class TuskFightTests
{
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Bo = Guid.NewGuid();
    private static readonly Guid Cy = Guid.NewGuid();
    private static readonly DateTimeOffset Then = new(2026, 1, 1, 12, 0, 0, TimeSpan.Zero);

    /// <summary>A draw that comes out at the top of any range: never a chance taken.</summary>
    private const int High = int.MaxValue;

    private static DateTimeOffset At(double seconds) => Then + TimeSpan.FromSeconds(seconds);

    /// <summary>The draws given, in order (each kept within its range), then 0.</summary>
    private static Func<int, int> Script(params int[] draws)
    {
        var queue = new Queue<int>(draws);
        return range => queue.Count > 0 ? Math.Min(queue.Dequeue(), range - 1) : 0;
    }

    /// <summary>
    /// A fight against Tusk with Ann as fire, then Bo as water, then Cy as snow, as many as <paramref name="team"/>, on the
    /// tiles given (by default the start tiles in order), started at <see cref="Then"/> (by Ann, when short).
    /// </summary>
    private static SummitSiege Fight(
        Func<int, int> random, int team = 3, (int X, int Y)? fire = null, (int X, int Y)? water = null, (int X, int Y)? snow = null,
        Func<int, int>? health = null)
    {
        var game = SummitSiege.AgainstTusk(random, role => role switch
        {
            Element.Fire => fire ?? (0, 1),
            Element.Water => water ?? (1, 2),
            _ => snow ?? (0, 3),
        }, health);
        var cats = new[] { (Ann, "Ann", Element.Fire), (Bo, "Bo", Element.Water), (Cy, "Cy", Element.Snow) };
        foreach (var (id, name, role) in cats.Take(team))
        {
            game.Join(id, name, role, Then);
        }

        if (team < 3)
        {
            game.Begin(Ann, Then);
        }

        return game;
    }

    /// <summary>A fight of one water ninja (Bo) on <paramref name="water"/>.</summary>
    private static SummitSiege Alone(Func<int, int> random, (int X, int Y) water, Func<int, int>? health = null)
    {
        var game = SummitSiege.AgainstTusk(random, _ => water, health);
        game.Join(Bo, "Bo", Element.Water, Then);
        game.Begin(Bo, Then);
        return game;
    }

    private static SummitPlan Stay(SummitNinja ninja) => new(ninja.X, ninja.Y, SummitAction.None, 0, 0);

    private static SummitPlan Go(int x, int y) => new(x, y, SummitAction.None, 0, 0);

    /// <summary>Every ninja still in plans to stay and do nothing, but those planned for: the last plan plays the turn out.</summary>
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

    private static IEnumerable<SummitStep> Steps(SummitSiege game, SummitStepKind kind) => game.LastTurn.Where(step => step.Kind == kind);

    // What Tusk did in the last turn: "push", the rows of paired icicles ("rows 0,1"), "icicles" by lot, or "" for nothing.
    private static string Attack(SummitSiege game)
    {
        if (Steps(game, SummitStepKind.Push).Any())
        {
            return "push";
        }

        var icicles = Steps(game, SummitStepKind.Icicle).ToList();
        if (icicles.Count == 2 * SummitSiege.Columns)
        {
            return $"rows {string.Join(",", icicles.Select(i => i.Y).Distinct().Order())}";
        }

        return icicles.Count > 0 ? "icicles" : "";
    }

    [TestCase(1, 300)]
    [TestCase(2, 500)]
    [TestCase(3, 800)]
    public void TusksHealth_IsByHowManyNinjasStarted(int team, int health)
    {
        var game = Fight(Script(), team);

        Assert.Multiple(() =>
        {
            Assert.That(game.State, Is.EqualTo(SummitState.Playing));
            Assert.That(game.Team, Is.EqualTo(team));
            Assert.That(game.Tusk?.Kind, Is.EqualTo(SnowmanKind.Tusk));
            Assert.That((game.Tusk!.Health, game.Tusk.MaxHealth), Is.EqualTo((health, health)));
            Assert.That(SummitSiege.TuskHealthFor(team), Is.EqualTo(health));
        });
    }

    [Test]
    public void TheFight_WaitsForThreeNinjas_UnlessACatSeatedStartsItShort()
    {
        var game = SummitSiege.AgainstTusk(Script());
        game.Join(Ann, "Ann", Element.Fire, Then);
        game.Join(Bo, "Bo", Element.Water, Then);
        var waiting = game.State;
        var stranger = Assert.Throws<DomainException>(() => game.Begin(Cy, Then));
        game.Begin(Bo, At(1));

        var full = SummitSiege.AgainstTusk(Script());
        full.Join(Ann, "Ann", Element.Fire, Then);
        full.Join(Bo, "Bo", Element.Water, Then);
        full.Join(Cy, "Cy", Element.Snow, Then);

        Assert.Multiple(() =>
        {
            Assert.That(waiting, Is.EqualTo(SummitState.Waiting), "two of three wait");
            Assert.That(stranger?.Message, Is.EqualTo("Take a role first."));
            Assert.That((game.State, game.Team, game.StartedAt), Is.EqualTo((SummitState.Playing, 2, At(1))));
            Assert.That((full.State, full.Team), Is.EqualTo((SummitState.Playing, 3)), "the third ninja starts it");
        });
    }

    [Test]
    public void OnlyTheFightAgainstTusk_StartsShort()
    {
        var game = new SummitSiege(Script());
        game.Join(Ann, "Ann", Element.Fire, Then);

        Assert.Throws<DomainException>(() => game.Begin(Ann, Then));
    }

    [Test]
    public void TheNinjasStartRoundTheSensei_Shuffled_TuskOnTheRight_FillingTheTilesRoundHim()
    {
        var game = SummitSiege.AgainstTusk(new Random(5).Next);
        game.Join(Ann, "Ann", Element.Fire, Then);
        game.Join(Bo, "Bo", Element.Water, Then);
        game.Join(Cy, "Cy", Element.Snow, Then);
        var blocked = Enumerable.Range(0, SummitSiege.Columns * SummitSiege.Rows)
            .Select(n => (X: n % SummitSiege.Columns, Y: n / SummitSiege.Columns)).Where(t => game.Blocked(t.X, t.Y)).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(game.Ninjas.Select(n => (n.X, n.Y)), Is.EquivalentTo(SummitSiege.TuskStarts));
            Assert.That(game.Snowmen.Select(s => (s.Kind, s.X, s.Y)), Is.EqualTo(new[] { (SnowmanKind.Tusk, 8, 2) }));
            Assert.That(blocked, Is.EquivalentTo(new[] { (0, 2), (7, 1), (7, 2), (7, 3), (8, 1), (8, 3) }), "the Sensei's tile, and Tusk's bulk");
            Assert.That(game.Taken(8, 2), Is.True);
            Assert.That(game.Moves(game.Ninja(Element.Snow)!), Has.None.Matches<(int X, int Y)>(t => game.Blocked(t.X, t.Y)));
            Assert.That(game.LastTurn.Select(s => s.Kind), Is.EqualTo(new[] { SummitStepKind.Round, SummitStepKind.Spawn }));
            Assert.That((game.SenseiElement, game.SenseiPower), Is.EqualTo((Element.Snow, 0)));
        });
    }

    [Test]
    public void TheSensei_BeamsEveryThirdTurn_SnowThenFireThenWater_AndTuskOutOfReachOfEveryNinja_DoesNothing()
    {
        // The one ninja in the corner, ten tiles from Tusk: out of his reach.
        var game = Fight(Script(0), team: 1, fire: (0, 0));
        var powers = new List<int>();
        var charges = new List<(int Turn, Element? Element)>();
        var beams = new List<(int Turn, Element? Element, int X, int Y, int Combo)>();
        var health = new List<int>();
        var attacks = new List<string>();
        for (var turn = 1; turn <= 12; turn++)
        {
            Turn(game, At(turn));
            powers.Add(game.SenseiPower);
            charges.AddRange(Steps(game, SummitStepKind.Charge).Select(s => (turn, s.Ninja)));
            beams.AddRange(Steps(game, SummitStepKind.Beam).Select(s => (turn, s.Ninja, s.X, s.Y, s.Amount)));
            health.Add(game.Tusk!.Health);
            attacks.Add(Attack(game));
        }

        Assert.Multiple(() =>
        {
            Assert.That(powers, Is.EqualTo(new[] { 1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 2, 3 }));
            Assert.That(charges, Is.EqualTo(new (int, Element?)[] { (2, Element.Snow), (5, Element.Fire), (8, Element.Water), (11, Element.Snow) }));
            Assert.That(beams.Select(b => (b.Turn, b.Element)).Distinct(), Is.EqualTo(new (int, Element?)[] { (3, Element.Snow), (6, Element.Fire), (9, Element.Water), (12, Element.Snow) }));
            Assert.That(beams.Where(b => b.Turn == 3).Select(b => (b.X, b.Y)), Is.EqualTo(SummitSiege.BeamTiles), "three tiles along the middle row");
            Assert.That(beams.Select(b => b.Combo), Has.All.EqualTo(0), "no ninja played a card with it");
            // Its last landing is next to Tusk: snow and fire take 10, water 20.
            Assert.That(health.Where((_, n) => n % 3 == 2), Is.EqualTo(new[] { 290, 280, 260, 250 }));
            Assert.That(attacks, Has.All.Empty, "no ninja within his reach");
            Assert.That(game.NextAttack, Is.EqualTo(TuskAttack.Push), "his attack waits for one");
        });
    }

    [Test]
    public void Tusk_PushesThenPairedIcicles_ThenRandomOnesOrAPush_AndTheSenseisFireBeamStunsHim()
    {
        // Bo, a water ninja, seven tiles from Tusk in the middle row (the Sensei on its left: the push leaves it there).
        var game = Alone(Script(0, High, 0, 0, High, High, 0, 0, High), water: (1, 2));
        var attacks = new List<string>();
        var health = new List<int>();
        var next = new List<TuskAttack>();
        for (var turn = 1; turn <= 7; turn++)
        {
            Turn(game, At(turn));
            attacks.Add(Attack(game));
            health.Add(game.Ninja(Bo)!.Health);
            next.Add(game.NextAttack);
        }

        Assert.Multiple(() =>
        {
            Assert.That(attacks, Is.EqualTo(new[] { "push", "rows 0,1", "icicles", "rows 1,2", "icicles", "", "rows 2,3" }));
            // Pushed (10), healed by the snow beam (10), hit in row 2 (10 each).
            Assert.That(health, Is.EqualTo(new[] { 30, 30, 40, 30, 30, 30, 20 }));
            Assert.That(next.Take(6), Is.EqualTo(new[]
            {
                TuskAttack.IciclePaired, TuskAttack.IcicleRandom, TuskAttack.IciclePaired, TuskAttack.IcicleRandom, TuskAttack.IciclePaired,
                TuskAttack.IciclePaired,
            }), "stunned, his attack waits a turn");
            Assert.That(game.Ninja(Bo)!.X, Is.EqualTo(1), "no tile free to its left");
        });
    }

    [TestCase(0, TuskAttack.Push)]
    [TestCase(High, TuskAttack.IcicleRandom)]
    public void AfterPairedIcicles_APushComesByChance(int draw, TuskAttack after)
    {
        var game = Alone(Script(0, draw), water: (1, 2));
        Turn(game, At(1));
        Turn(game, At(2));

        Assert.That(game.NextAttack, Is.EqualTo(after));
    }

    [TestCase(1, 1.0)]
    [TestCase(2, 6 / 7.0)]
    [TestCase(5, 3 / 7.0)]
    [TestCase(8, 0.0)]
    [TestCase(9, 1 / 7.0)]
    public void APush_IsLikelierTheNearerTheNinjaTuskAimsAt(int distance, double chance) =>
        Assert.That(SummitSiege.PushChance(distance), Is.EqualTo(chance).Within(1e-9));

    [Test]
    public void APush_SendsEachNinjaToTheLeftMostFreeTileOfItsRow_AndHurtsEachStanding()
    {
        var game = Fight(Script(0), fire: (4, 1), water: (2, 3), snow: (6, 1));
        Turn(game, At(1));

        Assert.Multiple(() =>
        {
            Assert.That(game.Ninjas.Select(n => (n.Role, n.X, n.Y)), Is.EqualTo(new[] { (Element.Fire, 0, 1), (Element.Water, 0, 3), (Element.Snow, 1, 1) }),
                "the snow ninja lands beside the fire ninja pushed before it");
            Assert.That(game.Ninjas.Select(n => n.Health), Is.EqualTo(new[] { 20, 30, 15 }));
            Assert.That(game.LastTurn.SkipWhile(s => s.Kind != SummitStepKind.Push).Select(s => s.Kind).Take(4),
                Is.EqualTo(new[] { SummitStepKind.Push, SummitStepKind.Move, SummitStepKind.Move, SummitStepKind.Move }));
        });
    }

    [Test]
    public void RandomIcicles_FallOnTilesByLot_AndAtTheirChanceOnNinjas()
    {
        // His first attack random icicles: two tiles (the field's last, then its first), then all three ninjas.
        var game = Fight(Script(1, 1, 44, 0, 0, 2, 0, 0, 0));
        Turn(game, At(1));

        Assert.Multiple(() =>
        {
            Assert.That(Steps(game, SummitStepKind.Icicle).Select(s => (s.X, s.Y)), Is.EqualTo(new[] { (8, 4), (0, 0), (0, 1), (1, 2), (0, 3) }));
            Assert.That(game.Ninjas.Select(n => n.Health), Is.EqualTo(new[] { 20, 30, 15 }));
        });
    }

    [Test]
    public void RandomIcicles_MissTheNinjas_WhenTheirChanceIsNotDrawn()
    {
        var game = Fight(Script(1, 2, 0, 1, 2, High));
        Turn(game, At(1));

        Assert.Multiple(() =>
        {
            Assert.That(Steps(game, SummitStepKind.Icicle).Select(s => (s.X, s.Y)), Is.EqualTo(new[] { (0, 0), (0, 2), (0, 4) }));
            Assert.That(game.Ninjas.Select(n => n.Health), Is.EqualTo(new[] { 30, 40, 25 }));
        });
    }

    [Test]
    public void ANinja_StrikesTusk_FromWithinItsReachOfAnyTileOfHisBulk()
    {
        // Bo, the water ninja (reach 1), beside his bulk: (7,2) is one of its tiles.
        var game = Alone(Script(1, 0, 0, High), water: (6, 2));
        Turn(game, At(1), (Bo, new SummitPlan(6, 2, SummitAction.Target, 8, 2)));
        var onHim = game.Tusk!.Health;
        Turn(game, At(2), (Bo, new SummitPlan(6, 2, SummitAction.Target, 7, 2)));

        Assert.Multiple(() =>
        {
            Assert.That(onHim, Is.EqualTo(300 - 10), "aimed at his own tile");
            Assert.That(game.Tusk!.Health, Is.EqualTo(300 - 20), "aimed at a tile of his bulk");
            Assert.That(game.TuskPay, Is.EqualTo((90, 60)), "hurt at all");
        });
    }

    [Test]
    public void ANinja_OutOfReachOfEveryTileOfHisBulk_CantStrikeTusk()
    {
        var game = Alone(Script(1, 0, 0, High), water: (5, 2));
        var far = Assert.Throws<DomainException>(() => game.Plan(Bo, new SummitPlan(5, 2, SummitAction.Target, 8, 2), ready: false, At(1)));

        Assert.That(far?.Message, Is.EqualTo("That snowman is out of your reach."));
    }

    [Test]
    public void APowerCard_OnTheTurnTheSenseiBeams_IsACombo_AndHisFireBeamSetsTuskBurning()
    {
        // Bo steps between the corner, out of Tusk's reach, and the tile beside it; a card after its fourth move.
        var game = Alone(Script(1, 0, 0, High, High, 0, 0, High), water: (0, 0));
        for (var turn = 1; turn <= 5; turn++)
        {
            Turn(game, At(turn), (Bo, turn % 2 == 1 ? Go(1, 0) : Go(0, 0)));
        }

        var cards = game.Ninja(Bo)!.Cards;
        Turn(game, At(6), (Bo, new SummitPlan(1, 0, SummitAction.Card, 1, 0)));

        Assert.Multiple(() =>
        {
            Assert.That(cards, Is.EqualTo(1));
            Assert.That(Steps(game, SummitStepKind.Card).Select(s => s.Amount), Is.EqualTo(new[] { 1 }), "a combo with the Sensei's beam");
            Assert.That(Steps(game, SummitStepKind.Beam).Select(s => (s.Ninja, s.Amount)), Has.All.EqualTo(((Element?)Element.Fire, 1)));
            Assert.That(game.Tusk!.Burning, Is.EqualTo(SummitSiege.FlameTurns - 1), "set burning, and burnt once");
            Assert.That(Attack(game), Is.Empty, "stunned by the fire beam");
        });
    }

    // 241 of 800 is 30.1%, 30 in whole percent; 4 of 800 is a half percent, which goes to the even 0: paid as beaten.
    [TestCase(800, 800, 0, 0)]
    [TestCase(799, 800, 90, 60)]
    [TestCase(248, 800, 90, 60)]
    [TestCase(241, 800, 340, 180)]
    [TestCase(240, 800, 340, 180)]
    [TestCase(160, 800, 1050, 300)]
    [TestCase(80, 800, 1290, 420)]
    [TestCase(20, 800, 1290, 420)]
    [TestCase(5, 800, 1290, 420)]
    [TestCase(4, 800, 2100, 660)]
    [TestCase(0, 300, 2100, 660)]
    public void TheFightPays_ByTheShareOfTusksHealthLeft(int health, int max, int experience, int coins) =>
        Assert.That(SummitSiege.TuskPayFor(health, max), Is.EqualTo((experience, coins)));

    [TestCase(20, true)]
    [TestCase(1, false)]
    public void AFightLost_PaysForTheHealthTaken_OnlyAfterAMinute_AndWinsNothing(double each, bool pays)
    {
        // Ann alone in Tusk's reach: pushed, iced in row 1, pushed again (the snow beam heals her and hurts him), iced.
        var game = Fight(Script(0), team: 1);
        for (var turn = 1; turn <= 10 && game.State == SummitState.Playing; turn++)
        {
            Turn(game, At(turn * each));
        }

        Assert.Multiple(() =>
        {
            Assert.That((game.State, game.Won, game.Turns), Is.EqualTo((SummitState.Over, false, 4)));
            Assert.That(game.Tusk!.Health, Is.EqualTo(290));
            Assert.That(game.Pays, Is.EqualTo(pays));
            Assert.That(game.Paid, Is.EqualTo(pays ? new[] { Ann } : Array.Empty<Guid>()));
            Assert.That(game.TuskPay, Is.EqualTo((90, 60)));
            Assert.That(game.RoundsCleared, Is.Zero, "a boss has no rounds");
            Assert.That(game.Winners, Is.Empty);
        });
    }

    [Test]
    public void BeatingTusk_WinsTheFight_AndPaysTheMost()
    {
        var game = Fight(Script(0), team: 1, fire: (0, 0), health: _ => 10);
        for (var turn = 1; turn <= 3; turn++)
        {
            Turn(game, At(turn * 25));
        }

        Assert.Multiple(() =>
        {
            Assert.That((game.State, game.Won, game.Counts), Is.EqualTo((SummitState.Over, true, true)));
            Assert.That(Steps(game, SummitStepKind.Melted).Count(), Is.EqualTo(1));
            Assert.That(game.Snowmen, Is.Empty);
            Assert.That(game.TuskPay, Is.EqualTo((2100, 660)));
            Assert.That(game.Pays, Is.True);
            Assert.That(game.Paid, Is.EqualTo(new[] { Ann }));
            Assert.That(game.Winners, Is.EqualTo(new[] { Ann }));
        });
    }
}
