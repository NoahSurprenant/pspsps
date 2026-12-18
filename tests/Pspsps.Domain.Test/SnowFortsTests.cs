using Pspsps.Domain.Dojo;

namespace Pspsps.Domain.Test;

public sealed class SnowFortsTests
{
    private const int Fire = 0;
    private const int Water = 1;
    private const int Leaf = 2;
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Bo = Guid.NewGuid();
    private static readonly DateTimeOffset Then = new(2026, 1, 1, 12, 0, 0, TimeSpan.Zero);

    /// <summary>A game of two cats (or Ann and the computer), dealt from <paramref name="seed"/>.</summary>
    private static SnowForts Seated(bool computer = false, int seed = 1, int level = 1)
    {
        var random = new Random(seed);
        var game = new SnowForts(level, random.Next);
        game.Join(Ann, "Ann", Then);
        game.Join(Bo, "Bo", Then, computer);
        return game;
    }

    /// <summary>Gives the player exactly <paramref name="cards"/> as their hand.</summary>
    private static void Deal(SnowForts game, Guid player, params DuelCard[] cards)
    {
        var hand = (List<DuelCard>)game.Player(player)!.Hand;
        hand.Clear();
        hand.AddRange(cards);
    }

    private static DuelCard Card(int id, Element element, int value) => new(id, element, value, CardColour.Red);

    /// <summary>Plays a whole game: Ann's and Bo's cards (dealt in order) into the lanes given, round by round.</summary>
    private static SnowForts Played((DuelCard Card, int Lane)[] ann, (DuelCard Card, int Lane)[] bo)
    {
        var game = Seated();
        Deal(game, Ann, [.. ann.Select(a => a.Card)]);
        Deal(game, Bo, [.. bo.Select(b => b.Card)]);
        for (var round = 0; round < SnowForts.Rounds; round++)
        {
            game.Place(Ann, ann[round].Card.Id, ann[round].Lane, Then);
            game.Place(Bo, bo[round].Card.Id, bo[round].Lane, Then);
        }

        return game;
    }

    private static (DuelCard, int)[] Six(Element element, int value, params int[] lanes) =>
        [.. lanes.Select((lane, i) => (Card(i, element, value), lane))];

    [Test]
    public void AGame_StartsWithTwo_EachHoldingSix_AndTheLanesFlyFireWaterAndLeaf()
    {
        var game = Seated();

        Assert.Multiple(() =>
        {
            Assert.That(game.Started, Is.True);
            Assert.That(game.Players.Select(p => p.Hand.Count), Is.All.EqualTo(SnowForts.HandSize));
            Assert.That(game.Players.SelectMany(p => p.Hand).Select(c => c.Value), Is.All.InRange(2, 10));
            Assert.That(game.Players.SelectMany(p => p.Hand).Select(c => c.Power), Is.All.EqualTo(CardPower.None));
            Assert.That(SnowForts.Banners, Is.EqualTo(new[] { Element.Fire, Element.Water, Element.Leaf }));
            Assert.That(game.Round, Is.EqualTo(1));
            Assert.That(game.Deadline, Is.EqualTo(Then + TimeSpan.FromSeconds(20)));
        });
    }

    [Test]
    public void ALanesStrength_IsItsNumbers_AndFourMoreForEachCardOfItsBanner()
    {
        var game = Seated();
        Deal(game, Ann, Card(1, Element.Fire, 5), Card(2, Element.Water, 7), Card(3, Element.Fire, 2));
        Deal(game, Bo, Card(1, Element.Leaf, 3), Card(2, Element.Leaf, 3), Card(3, Element.Leaf, 3));

        foreach (var id in new[] { 1, 2, 3 })
        {
            game.Place(Ann, id, Fire, Then);
            game.Place(Bo, id, Leaf, Then);
        }

        Assert.Multiple(() =>
        {
            Assert.That(game.Player(Ann)!.Strength(Fire), Is.EqualTo(5 + 4 + 7 + 2 + 4));
            Assert.That(game.Player(Bo)!.Strength(Leaf), Is.EqualTo(3 * (3 + 4)));
            Assert.That(game.Player(Ann)!.Strength(Water), Is.Zero);
        });
    }

    [Test]
    public void ACardPlaced_StaysHidden_UntilBothHavePlaced()
    {
        var game = Seated();
        var card = game.Player(Ann)!.Hand[0];

        game.Place(Ann, card.Id, Water, Then);

        Assert.Multiple(() =>
        {
            Assert.That(game.Player(Ann)!.Placed, Is.Empty);
            Assert.That(game.LastRound, Is.Null);
            Assert.That(game.Round, Is.EqualTo(1));
            Assert.That(() => game.Place(Ann, game.Player(Ann)!.Hand[1].Id, Fire, Then), Throws.TypeOf<DomainException>());
        });

        game.Place(Bo, game.Player(Bo)!.Hand[0].Id, Leaf, Then);

        Assert.Multiple(() =>
        {
            Assert.That(game.Player(Ann)!.Placed.Single(), Is.EqualTo(new FortCard(card, Water)));
            Assert.That(game.LastRound!.Number, Is.EqualTo(1));
            Assert.That(game.Round, Is.EqualTo(2));
            Assert.That(game.Player(Ann)!.Hand, Has.Count.EqualTo(5));
        });
    }

    [Test]
    public void ALane_HoldsThreeOfAPlayersCards_AndThereAreOnlyThreeLanes()
    {
        var game = Seated();
        for (var round = 0; round < 3; round++)
        {
            game.Place(Ann, game.Player(Ann)!.Hand[0].Id, Fire, Then);
            game.Place(Bo, game.Player(Bo)!.Hand[0].Id, Fire, Then);
        }

        var next = game.Player(Ann)!.Hand[0].Id;
        Assert.Multiple(() =>
        {
            Assert.That(() => game.Place(Ann, next, Fire, Then), Throws.TypeOf<DomainException>().With.Message.Contains("three"));
            Assert.That(() => game.Place(Ann, next, 3, Then), Throws.TypeOf<DomainException>());
            Assert.That(() => game.Place(Ann, next, -1, Then), Throws.TypeOf<DomainException>());
            Assert.That(() => game.Place(Ann, 999, Water, Then), Throws.TypeOf<DomainException>());
        });
    }

    [Test]
    public void AGame_IsAlwaysSixRounds_WithNoCardsDrawn()
    {
        var game = Seated(computer: true);
        while (!game.Over)
        {
            var ann = game.Player(Ann)!;
            game.Place(Ann, ann.Hand[0].Id, Enumerable.Range(0, 3).First(ann.HasRoom), Then);
        }

        Assert.Multiple(() =>
        {
            Assert.That(game.LastRound!.Number, Is.EqualTo(6));
            Assert.That(game.Players.Select(p => p.Hand.Count), Is.All.Zero);
            Assert.That(game.Players.Select(p => p.Placed.Count), Is.All.EqualTo(6));
            Assert.That(() => game.Place(Ann, 0, Fire, Then), Throws.TypeOf<DomainException>());
        });
    }

    [Test]
    public void WinningTwoLanes_WinsTheGame_HoweverStrongTheThird()
    {
        var bo = Six(Element.Fire, 10, Fire, Fire, Fire, Water, Leaf, Leaf);
        for (var i = 3; i < 6; i++)
        {
            bo[i] = (Card(i, Element.Fire, 2), bo[i].Item2);
        }

        var game = Played(Six(Element.Water, 2, Water, Water, Water, Leaf, Leaf, Leaf), bo);

        // Ann: water 3 x (2 + 4) = 18, leaf 6. Bo: fire 3 x (10 + 4) = 42, water 2, leaf 4. Ann's total is smaller.
        Assert.Multiple(() =>
        {
            Assert.That(game.Player(Bo)!.TotalStrength, Is.GreaterThan(game.Player(Ann)!.TotalStrength));
            Assert.That(game.Winner, Is.EqualTo(Ann));
            Assert.That(game.OutcomeFor(Ann), Is.EqualTo(FortsOutcome.Won));
            Assert.That(game.OutcomeFor(Bo), Is.EqualTo(FortsOutcome.Lost));
        });
    }

    [Test]
    public void OneLaneEachAndOneLevel_GoesToTheBiggerTotal()
    {
        var bo = Six(Element.Fire, 10, Fire, Fire, Fire, Water, Water, Water);
        for (var i = 3; i < 6; i++)
        {
            bo[i] = (Card(i, Element.Fire, 2), Water);
        }

        var game = Played(Six(Element.Leaf, 2, Water, Water, Leaf, Leaf, Leaf, Water), bo);

        // Ann: water 6, leaf 18. Bo: fire 42, water 6. Water is level, Ann wins leaf and Bo fire: Bo's total is bigger.
        Assert.Multiple(() =>
        {
            Assert.That(game.Player(Ann)!.Strength(Water), Is.EqualTo(game.Player(Bo)!.Strength(Water)));
            Assert.That(game.Winner, Is.EqualTo(Bo));
        });
    }

    [Test]
    public void OneLaneWon_AndTwoLevel_IsNotTwoLanes_SoTheTotalsDecide_AndEqualTotalsDraw()
    {
        // Ann's fire card is one higher than Bo's; every other card is the same, in the same lane.
        var ann = Six(Element.Water, 3, Fire, Fire, Water, Water, Leaf, Leaf);
        ann[0] = (Card(0, Element.Water, 4), Fire);
        var onlyOne = Played(ann, Six(Element.Water, 3, Fire, Fire, Water, Water, Leaf, Leaf));
        var level = Played(Six(Element.Leaf, 5, Fire, Water, Leaf, Fire, Water, Leaf), Six(Element.Leaf, 5, Leaf, Water, Fire, Fire, Water, Leaf));

        Assert.Multiple(() =>
        {
            Assert.That(onlyOne.Winner, Is.EqualTo(Ann));
            Assert.That(level.Winner, Is.Null);
            Assert.That(level.Over, Is.True);
            Assert.That(level.OutcomeFor(Ann), Is.EqualTo(FortsOutcome.Drawn));
            Assert.That(level.OutcomeFor(Bo), Is.EqualTo(FortsOutcome.Drawn));
        });
    }

    [Test]
    public void WhenTimeIsUp_TheClockPlacesTheIdlePlayersBestCard_WhichCountsNothing_AndTakesARoundOnly()
    {
        var game = Seated(computer: true);
        Deal(game, Ann, Card(1, Element.Fire, 3), Card(2, Element.Leaf, 9), Card(3, Element.Water, 9), Card(4, Element.Water, 2), Card(5, Element.Fire, 5), Card(6, Element.Leaf, 4));
        game.Place(Ann, 1, Fire, Then);

        Assert.That(game.Hurry(game.Deadline + SnowForts.Grace - TimeSpan.FromMilliseconds(1)), Is.False);
        Assert.That(game.Hurry(game.Deadline + SnowForts.Grace), Is.True);

        var late = game.Player(Ann)!.Placed[^1];
        Assert.Multiple(() =>
        {
            Assert.That(late.Card.Id, Is.EqualTo(2), "the best card: the highest number, the first of equals");
            Assert.That(late.Late, Is.True);
            Assert.That(late.Lane, Is.EqualTo(Water), "the first lane with fewest of hers");
            Assert.That(SnowForts.Worth(late.Card, late.Lane, late.Late), Is.Zero);
            Assert.That(game.Player(Ann)!.Strength(Fire), Is.EqualTo(3 + 4));
            Assert.That(game.Player(Ann)!.Strength(Water), Is.Zero);
            Assert.That(game.Round, Is.EqualTo(3));
            Assert.That(game.Deadline, Is.EqualTo(Then + SnowForts.PickWithin + SnowForts.Grace + SnowForts.PickWithin));
        });
    }

    [Test]
    public void TheClock_NeverHelpsAnIdlePlayer()
    {
        for (var seed = 1; seed <= 200; seed++)
        {
            var game = Seated(computer: true, seed: seed, level: 1 + (seed % 3));
            var idleFrom = 1 + (seed % SnowForts.Rounds);
            while (!game.Over)
            {
                var ann = game.Player(Ann)!;
                if (game.Round < idleFrom)
                {
                    var (card, lane) = FortsBrain.Sensible(game, ann);
                    game.Place(Ann, card.Id, lane, Then);
                    continue;
                }

                var before = Enumerable.Range(0, 3).Select(ann.Strength).ToList();
                var best = ann.Hand.Max(c => c.Value);
                game.Hurry(game.Deadline + SnowForts.Grace);
                var after = Enumerable.Range(0, 3).Select(ann.Strength).ToList();
                Assert.Multiple(() =>
                {
                    Assert.That(after, Is.EqualTo(before), $"seed {seed}: the clock's card adds nothing to any lane");
                    Assert.That(ann.Placed[^1].Card.Value, Is.EqualTo(best), $"seed {seed}: it spends the best card");
                    Assert.That(ann.Placed[^1].Late, Is.True);
                });
            }
        }
    }

    [Test]
    public void ACardPlacedJustAfterTheClock_WithinTheGrace_IsPlacedInItsRound()
    {
        var game = Seated(computer: true);
        var card = game.Player(Ann)!.Hand[0];

        game.PlaceInTime(Ann, card.Id, Leaf, game.Deadline + TimeSpan.FromSeconds(1));

        Assert.Multiple(() =>
        {
            Assert.That(game.Player(Ann)!.Placed.Single(), Is.EqualTo(new FortCard(card, Leaf)));
            Assert.That(game.Round, Is.EqualTo(2));
        });
    }

    [Test]
    public void ACardPlacedAfterTheGrace_IsNotPlaced_TheClocksIs_AndTheCardStaysInHand()
    {
        var game = Seated(computer: true);
        var hand = game.Player(Ann)!.Hand;
        var low = hand.OrderBy(c => c.Value).First();

        game.PlaceInTime(Ann, low.Id, Leaf, game.Deadline + SnowForts.Grace + TimeSpan.FromSeconds(1));

        Assert.Multiple(() =>
        {
            Assert.That(game.Player(Ann)!.Placed.Single().Late, Is.True);
            Assert.That(game.Player(Ann)!.Hand, Does.Contain(low));
            Assert.That(game.Round, Is.EqualTo(2));
        });
    }

    [Test]
    public void TheComputer_ChoosesBeforeThePlayerPlaces_AndNeverSeesTheirCard()
    {
        for (var seed = 1; seed <= 50; seed++)
        {
            var chosen = new List<FortCard>();
            for (var way = 0; way < SnowForts.HandSize * SnowForts.Lanes; way++)
            {
                var game = Seated(computer: true, seed: seed, level: 3);
                var computer = game.Player(Bo)!;
                Assert.That(computer.Choice, Is.Not.Null, "chosen at the start of the round");
                var ann = game.Player(Ann)!;
                game.Place(Ann, ann.Hand[way / SnowForts.Lanes].Id, way % SnowForts.Lanes, Then);
                chosen.Add(game.LastRound!.Second);
            }

            Assert.That(chosen.Distinct().Count(), Is.EqualTo(1), $"seed {seed}: whatever Ann placed, the computer placed the same");
        }
    }

    [Test]
    public void TheComputer_IsNeverLate()
    {
        var game = Seated(computer: true);

        game.Hurry(game.Deadline + SnowForts.Grace);

        Assert.Multiple(() =>
        {
            Assert.That(game.LastRound!.Second.Late, Is.False);
            Assert.That(game.LastRound!.First.Late, Is.True);
        });
    }

    [Test]
    public void LeavingAGameGoing_GivesItToTheOther_AsAForfeit_PaidNothing()
    {
        var game = Seated(computer: true);
        game.Place(Ann, game.Player(Ann)!.Hand[0].Id, Fire, Then);

        game.Leave(Ann, Then + TimeSpan.FromMinutes(5));

        Assert.Multiple(() =>
        {
            Assert.That(game.Over, Is.True);
            Assert.That(game.Forfeited, Is.True);
            Assert.That(game.Winner, Is.EqualTo(Bo));
            Assert.That(FortsPay.Coins(game, Ann), Is.Zero);
        });
    }

    [TestCase(0, 1, 10)]
    [TestCase(9, 1, 10)]
    [TestCase(10, 2, 25)]
    [TestCase(24, 2, 25)]
    [TestCase(25, 3, null)]
    [TestCase(400, 3, null)]
    public void TheComputersLevel_RisesWithTheWins(int wins, int level, int? next)
    {
        Assert.Multiple(() =>
        {
            Assert.That(SnowForts.LevelFor(wins), Is.EqualTo(level));
            Assert.That(SnowForts.NextLevelAt(wins), Is.EqualTo(next));
        });
    }

    // How often a player beats the computer at each level, over many seeded games: a player who plays sensibly (FortsBrain.Sensible,
    // the computer's own plan without its slips) and one who places any card in any lane.
    [TestCase(1, true, 0.67, 0.80)]
    [TestCase(1, false, 0.23, 0.37)]
    [TestCase(2, true, 0.58, 0.72)]
    [TestCase(2, false, 0.13, 0.27)]
    [TestCase(3, true, 0.48, 0.62)]
    [TestCase(3, false, 0.08, 0.21)]
    public void TheComputer_IsBeatenAsOftenAsItShouldBe(int level, bool sensible, double least, double most)
    {
        var (won, drawn) = Results(level, sensible, games: 3000);

        Assert.That(won, Is.InRange(least, most), $"won {won:P1}, drew {drawn:P1}");
    }

    /// <summary>The share of <paramref name="games"/> seeded games a player wins and draws against the computer at <paramref name="level"/>.</summary>
    internal static (double Won, double Drawn) Results(int level, bool sensible, int games)
    {
        var random = new Random(7);
        var chooser = new Random(8);
        var won = 0;
        var drawn = 0;
        for (var n = 0; n < games; n++)
        {
            var game = new SnowForts(level, random.Next);
            game.Join(Ann, "Ann", Then);
            game.Join(Bo, "Bo", Then, computer: true);
            while (!game.Over)
            {
                var ann = game.Player(Ann)!;
                var (card, lane) = sensible ? FortsBrain.Sensible(game, ann) : FortsBrain.Any(ann, chooser.Next);
                game.Place(Ann, card.Id, lane, Then);
            }

            won += game.OutcomeFor(Ann) == FortsOutcome.Won ? 1 : 0;
            drawn += game.OutcomeFor(Ann) == FortsOutcome.Drawn ? 1 : 0;
        }

        return (won / (double)games, drawn / (double)games);
    }

    [Test]
    public void AGame_Pays45ForAWin_20ForADraw_10ForALoss()
    {
        var full = FortsPay.FullPayAfter;

        Assert.Multiple(() =>
        {
            Assert.That(FortsPay.Coins(FortsOutcome.Won, full, 6), Is.EqualTo(45));
            Assert.That(FortsPay.Coins(FortsOutcome.Drawn, full, 6), Is.EqualTo(20));
            Assert.That(FortsPay.Coins(FortsOutcome.Lost, TimeSpan.FromMinutes(2), 6), Is.EqualTo(10));
            Assert.That(FortsPay.Coins(FortsOutcome.None, full, 6), Is.Zero);
        });
    }

    [Test]
    public void AQuickGame_PaysItsShare_AndOneTheClockPlayed_PaysNothing()
    {
        Assert.Multiple(() =>
        {
            Assert.That(FortsPay.Coins(FortsOutcome.Won, FortsPay.FullPayAfter / 3, 6), Is.EqualTo(15));
            Assert.That(FortsPay.Coins(FortsOutcome.Won, TimeSpan.FromSeconds(1), 6), Is.EqualTo(1));
            Assert.That(FortsPay.Coins(FortsOutcome.Won, TimeSpan.Zero, 6), Is.Zero);
            Assert.That(FortsPay.Coins(FortsOutcome.Won, FortsPay.FullPayAfter, 4), Is.EqualTo(45));
            Assert.That(FortsPay.Coins(FortsOutcome.Won, FortsPay.FullPayAfter, 3), Is.Zero, "the clock placed three of six");
        });
    }

    [Test]
    public void AFinishedGame_IsPaidByItsOutcome_AndHowLongItLasted()
    {
        var game = Seated(computer: true);
        var at = Then;
        while (!game.Over)
        {
            at += TimeSpan.FromSeconds(9);
            var (card, lane) = FortsBrain.Sensible(game, game.Player(Ann)!);
            game.Place(Ann, card.Id, lane, at);
        }

        var full = game.OutcomeFor(Ann) switch { FortsOutcome.Won => 45, FortsOutcome.Drawn => 20, _ => 10 };
        Assert.Multiple(() =>
        {
            Assert.That(game.EndedAt, Is.EqualTo(Then + TimeSpan.FromSeconds(54)));
            Assert.That(FortsPay.Coins(game, Ann), Is.EqualTo(full));
            Assert.That(FortsPay.Coins(game, Guid.NewGuid()), Is.Zero);
        });
    }
}
