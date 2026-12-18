using Pspsps.Domain.Dojo;

namespace Pspsps.Domain.Test;

public sealed class FireStonesTests
{
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Bo = Guid.NewGuid();
    private static readonly Guid Cy = Guid.NewGuid();
    private static readonly Guid Di = Guid.NewGuid();
    private static readonly Guid[] Everyone = [Ann, Bo, Cy, Di];
    private static readonly DateTimeOffset Then = new(2026, 1, 1, 12, 0, 0, TimeSpan.Zero);

    /// <summary>A table of <paramref name="seats"/> with every seat taken, its cards dealt from a fixed seed and its spins as given (then 1s).</summary>
    private static FireStones Seated(int seats, params int[] spins)
    {
        var queue = new Queue<int>(spins);
        var game = new FireStones(seats, new Random(7).Next, () => queue.Count > 0 ? queue.Dequeue() : 1);
        foreach (var cat in Everyone.Take(seats))
        {
            game.Join(cat, Name(cat), Then);
        }

        return game;
    }

    private static readonly Dictionary<Guid, string> Names = new() { [Ann] = "Ann", [Bo] = "Bo", [Cy] = "Cy", [Di] = "Di" };

    private static string Name(Guid cat) => Names[cat];

    /// <summary>Puts <paramref name="card"/> in the cat's hand in place of its first, and returns its ID.</summary>
    private static int Give(FireStones game, Guid cat, DuelCard card)
    {
        var hand = (List<DuelCard>)game.Cat(cat)!.Hand;
        hand[0] = card;
        return card.Id;
    }

    private static DuelCard Card(int id, Element element, int value) => new(id, element, value, CardColour.Red);

    private static int _ids = 1000;

    /// <summary>Each cat in the battle going plays the card given for it.</summary>
    private static void Play(FireStones game, params (Guid Cat, Element Element, int Value)[] cards)
    {
        foreach (var (cat, element, value) in cards)
        {
            var id = Give(game, cat, Card(Interlocked.Increment(ref _ids), element, value));
            game.Pick(cat, id, Then);
        }
    }

    private static int Energy(FireStones game, Guid cat) => game.Cat(cat)!.Energy;

    [TestCase(2, new[] { 0, 8 })]
    [TestCase(3, new[] { 0, 5, 10 })]
    [TestCase(4, new[] { 0, 4, 8, 12 })]
    public void AGame_StartsWhenEverySeatIsTaken_EachCatOnItsOwnStone_With6EnergyAndFiveCards(int seats, int[] stones)
    {
        var queue = new Queue<int>([3]);
        var game = new FireStones(seats, new Random(1).Next, queue.Dequeue);
        foreach (var cat in Everyone.Take(seats - 1))
        {
            game.Join(cat, Name(cat), Then);
        }

        var waited = game.State;
        game.Join(Everyone[seats - 1], "Last", Then);

        Assert.Multiple(() =>
        {
            Assert.That(waited, Is.EqualTo(FireStonesState.Waiting));
            Assert.That(game.State, Is.EqualTo(FireStonesState.Playing));
            Assert.That(game.Cats.Select(c => c.Stone), Is.EqualTo(stones));
            Assert.That(game.Cats.Select(c => c.Energy), Has.All.EqualTo(FireStones.StartEnergy));
            Assert.That(game.Cats.Select(c => c.Hand.Count), Has.All.EqualTo(FireStones.HandSize));
            Assert.That(game.Cats.SelectMany(c => c.Hand).Select(c => c.Power), Has.All.EqualTo(CardPower.None), "no powers in Fire Stones");
            Assert.That((game.Turn, game.Phase, game.Spin), Is.EqualTo((0, FirePhase.Move, 3)));
            Assert.That(game.Deadline, Is.EqualTo(Then + FireStones.MoveWithin));
            Assert.That(game.TurnsLeft, Is.EqualTo(FireStones.Rounds * seats));
        });
    }

    [Test]
    public void AFifthCat_OrOneSeatedTwice_ChangesNothing()
    {
        var game = Seated(4);
        var version = game.Version;

        game.Join(Guid.NewGuid(), "Eve", Then);
        game.Join(Ann, "Ann", Then);

        Assert.Multiple(() =>
        {
            Assert.That(game.Cats, Has.Count.EqualTo(4));
            Assert.That(game.Version, Is.EqualTo(version));
        });
    }

    [TestCase(1)]
    [TestCase(5)]
    public void ATable_SeatsTwoToFour(int seats) =>
        Assert.That(() => new FireStones(seats, new Random(1).Next), Throws.TypeOf<DomainException>());

    [Test]
    public void TheRing_IsAQuietStoneThenFireWaterAndSnow_RoundAndRound() =>
        Assert.That(Enumerable.Range(0, 8).Select(FireStones.KindOf), Is.EqualTo(new[]
        {
            FireStone.Quiet, FireStone.Fire, FireStone.Water, FireStone.Snow, FireStone.Quiet, FireStone.Fire, FireStone.Water, FireStone.Snow,
        }));

    [Test]
    public void TheCatWhoseTurnItIs_MovesItsSpinEitherWayRound_AndNoOtherStone()
    {
        var game = Seated(2, 3);

        Assert.Multiple(() =>
        {
            Assert.That(game.Choices, Is.EqualTo(new[] { 3, 13 }), "on from stone 0, or back round past it");
            Assert.That(() => game.Move(Bo, 3, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("It's not your turn."));
            Assert.That(() => game.Move(Ann, 4, Then), Throws.TypeOf<DomainException>());
        });
    }

    [Test]
    public void LandingOnAQuietStone_PassesTheTurn_WithANewSpin()
    {
        var game = Seated(2, 4, 5);

        game.Move(Ann, 4, Then);

        Assert.Multiple(() =>
        {
            Assert.That(game.Cat(Ann)!.Stone, Is.EqualTo(4));
            Assert.That((game.Turn, game.Phase, game.Spin), Is.EqualTo((1, FirePhase.Move, 5)));
            Assert.That(game.Choices, Is.EqualTo(new[] { 13, 3 }));
            Assert.That(game.Cats.Select(c => c.Energy), Has.All.EqualTo(6));
        });
    }

    /// <summary>A fire stone: every cat plays, only fire counts, the highest fire wins a point (none above 6) and every other cat loses one.</summary>
    [Test]
    public void LandingOnAnElementsStone_EveryCatPlays_AndOnlyThatElementCounts()
    {
        var game = Seated(3, 1);

        game.Move(Ann, 1, Then);
        var (phase, kind, element, fighting) = (game.Phase, game.Battle, game.BattleElement, game.Fighting.ToList());
        Play(game, (Ann, Element.Fire, 4), (Bo, Element.Water, 12), (Cy, Element.Fire, 7));

        Assert.Multiple(() =>
        {
            Assert.That(phase, Is.EqualTo(FirePhase.Battle));
            Assert.That(kind, Is.EqualTo(FireBattleKind.Element));
            Assert.That(element, Is.EqualTo(Element.Fire));
            Assert.That(fighting, Is.EqualTo(new[] { 0, 1, 2 }), "every cat still in");
            Assert.That(game.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 5, 5, 6 }), "Cy's fire 7 beats Ann's fire 4; Bo's water 12 counts nothing");
            Assert.That(game.LastBattle!.Plays.Select(p => (p.Seat, p.Card.Value, p.Change)), Is.EqualTo(new[] { (0, 4, -1), (1, 12, -1), (2, 7, 1) }));
            Assert.That(game.LastBattle.Element, Is.EqualTo(Element.Fire));
            Assert.That(game.Cats.Select(c => c.Hand.Count), Has.All.EqualTo(5), "each draws a card for the one played");
            Assert.That((game.Turn, game.Phase), Is.EqualTo((1, FirePhase.Move)));
        });
    }

    [Test]
    public void AnElementsBattle_WonByTwoEqualCards_GoesToBoth_AndOneNobodyHoldsTheElementFor_CostsNothing()
    {
        var game = Seated(3, 2, 4);

        game.Move(Ann, 2, Then);
        Play(game, (Ann, Element.Water, 9), (Bo, Element.Water, 9), (Cy, Element.Water, 3));
        var tied = game.Cats.Select(c => c.Energy).ToList();
        game.Move(Bo, 9, Then);
        Play(game, (Ann, Element.Fire, 9), (Bo, Element.Water, 9), (Cy, Element.Snow, 2));

        Assert.Multiple(() =>
        {
            Assert.That(tied, Is.EqualTo(new[] { 6, 6, 5 }), "both 9s win (no more than 6), the 3 loses");
            Assert.That(FireStones.KindOf(9), Is.EqualTo(FireStone.Fire));
            Assert.That(game.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 6, 5, 4 }), "only Ann held fire: she gains (no more than 6), the others lose");
        });
    }

    [Test]
    public void AnElementsBattle_NobodyPlaysTheElementIn_ChangesNoEnergy()
    {
        var game = Seated(2, 3);

        game.Move(Ann, 3, Then);
        Play(game, (Ann, Element.Fire, 12), (Bo, Element.Water, 2));

        Assert.That(game.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 6, 6 }));
        Assert.That(game.LastBattle!.Plays.Select(p => p.Change), Has.All.EqualTo(0));
    }

    [TestCase(Element.Fire, Element.Snow)]
    [TestCase(Element.Snow, Element.Water)]
    [TestCase(Element.Water, Element.Fire)]
    public void LandingOnAnotherCat_StartsADuelOfTheTwo_ByTheDojosRules(Element winner, Element loser)
    {
        // Ann from 0 lands on Bo at 5 (a fire stone: the cat there matters, not the stone).
        var game = Seated(3, 5);

        game.Move(Ann, 5, Then);
        var fighting = game.Fighting.ToList();
        Play(game, (Ann, loser, 12), (Bo, winner, 2));

        Assert.Multiple(() =>
        {
            Assert.That(fighting, Is.EqualTo(new[] { 0, 1 }), "only the two, the cat that moved first");
            Assert.That(game.LastBattle!.Kind, Is.EqualTo(FireBattleKind.Duel));
            Assert.That(game.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 5, 6, 6 }), "Bo is at 6 already; Cy is out of it");
        });
    }

    [Test]
    public void ADuelOfTheSameElement_GoesToTheHigherNumber_AndEqualCardsToNeither()
    {
        // Ann (0) lands on Bo (4); then Bo lands on Cy (8).
        var game = Seated(4, 4, 4);

        game.Move(Ann, 4, Then);
        Play(game, (Ann, Element.Snow, 10), (Bo, Element.Snow, 4));
        var higher = game.Cats.Select(c => c.Energy).ToList();
        game.Move(Bo, 8, Then);
        Play(game, (Bo, Element.Fire, 6), (Cy, Element.Fire, 6));

        Assert.Multiple(() =>
        {
            Assert.That(higher, Is.EqualTo(new[] { 6, 5, 6, 6 }));
            Assert.That(game.LastBattle!.Plays.Select(p => p.Change), Has.All.EqualTo(0));
            Assert.That(game.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 6, 5, 6, 6 }));
        });
    }

    /// <summary>
    /// Ann moves onto a water stone (nobody plays water); Bo lands on her; Cy moves away; Di lands where both stand and duels
    /// the one with more energy, or the first seated of two equals.
    /// </summary>
    [TestCase(true, 1)]
    [TestCase(false, 0)]
    public void ACatLandingWhereTwoStand_DuelsTheStrongest_TheFirstSeatedOfEquals(bool annLoses, int duelled)
    {
        var game = Seated(4, 2, 2, 4, 6);
        game.Move(Ann, 2, Then);
        Play(game, (Ann, Element.Fire, 3), (Bo, Element.Fire, 3), (Cy, Element.Fire, 3), (Di, Element.Fire, 3));
        game.Move(Bo, 2, Then);
        if (annLoses)
        {
            Play(game, (Ann, Element.Snow, 2), (Bo, Element.Fire, 2));
        }
        else
        {
            Play(game, (Ann, Element.Fire, 5), (Bo, Element.Fire, 5));
        }

        game.Move(Cy, 4, Then);
        game.Move(Di, 2, Then);

        Assert.That(game.Fighting, Is.EqualTo(new[] { 3, duelled }));
    }

    [Test]
    public void OutOfTime_TheCatIsMovedOnForIt_AndACardPlayedForAnyCatInABattle_Loses()
    {
        var game = Seated(2, 1);
        var hurriedEarly = game.Hurry(Then + FireStones.MoveWithin);

        var moved = game.Hurry(Then + FireStones.MoveWithin + FireStones.Grace);
        var battle = game.Phase;
        Give(game, Ann, Card(900, Element.Fire, 2));
        game.Pick(Ann, 900, Then + TimeSpan.FromSeconds(20));
        game.Hurry(Then + FireStones.MoveWithin + FireStones.Grace + FireStones.PickWithin + FireStones.Grace);

        Assert.Multiple(() =>
        {
            Assert.That(hurriedEarly, Is.False, "the clock shows 0, but a move on its way still counts");
            Assert.That(moved, Is.True);
            Assert.That(battle, Is.EqualTo(FirePhase.Battle), "moved on to stone 1, fire");
            Assert.That(game.LastBattle!.Plays.Single(p => p.Seat == 1).Late, Is.True);
            Assert.That(game.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 6, 5 }), "Bo's late card counts nothing, so Ann's fire 2 wins");
        });
    }

    [Test]
    public void AMoveOrCardAfterTheTimeAndItsGrace_IsTooLate_AndTheTurnIsPlayedWithoutIt()
    {
        var game = Seated(2, 4);

        game.MoveInTime(Ann, 12, Then + FireStones.MoveWithin + FireStones.Grace);

        Assert.That(game.Cat(Ann)!.Stone, Is.EqualTo(4), "moved on, not back to 12");
    }

    [Test]
    public void AMoveWithinItsGrace_StillCounts()
    {
        var game = Seated(2, 4);

        game.MoveInTime(Ann, 12, Then + FireStones.MoveWithin + TimeSpan.FromSeconds(1));

        Assert.That(game.Cat(Ann)!.Stone, Is.EqualTo(12));
    }

    [Test]
    public void ChoosingTwice_OrOutOfTheBattle_OrNotInIt_IsRefused()
    {
        var game = Seated(3, 5);
        game.Move(Ann, 5, Then);
        var card = game.Cat(Ann)!.Hand[0].Id;
        game.Pick(Ann, card, Then);

        Assert.Multiple(() =>
        {
            Assert.That(() => game.Pick(Ann, game.Cat(Ann)!.Hand[1].Id, Then), Throws.TypeOf<DomainException>());
            Assert.That(() => game.Pick(Cy, game.Cat(Cy)!.Hand[0].Id, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("You're not in this battle."));
            Assert.That(() => game.Pick(Bo, 99999, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("That card isn't in your hand."));
            Assert.That(() => game.Move(Bo, 6, Then), Throws.TypeOf<DomainException>());
        });
    }

    /// <summary>Six battles lost take a cat out; the last cat in wins, and the win counts once the game lasted a minute.</summary>
    [Test]
    public void ACatWithNoEnergyLeft_IsOut_AndTheLastCatInWins()
    {
        // Both step on round the ring a stone a turn, eight apart: every battle is of a stone's element, and Ann wins each.
        var game = Seated(2);
        var late = Then + FireStones.CountsAfter;
        for (var turn = 0; turn < 40 && game.State == FireStonesState.Playing; turn++)
        {
            game.Move(game.Cats[game.Turn].Id, game.Choices[0], late);
            if (game.Phase == FirePhase.Battle && game.BattleElement is { } element)
            {
                var ann = Give(game, Ann, Card(Interlocked.Increment(ref _ids), element, 12));
                var bo = Give(game, Bo, Card(Interlocked.Increment(ref _ids), element, 2));
                game.Pick(Ann, ann, late);
                game.Pick(Bo, bo, late);
            }
        }

        Assert.Multiple(() =>
        {
            Assert.That(game.Cat(Bo)!.Out, Is.True);
            Assert.That(game.Cat(Bo)!.Energy, Is.Zero);
            Assert.That(game.Cat(Ann)!.Energy, Is.EqualTo(FireStones.StartEnergy));
            Assert.That(game.State, Is.EqualTo(FireStonesState.Over));
            Assert.That(game.Winner, Is.EqualTo(Ann));
            Assert.That(game.Counts, Is.True);
            Assert.That(() => game.Move(Ann, 0, late), Throws.TypeOf<DomainException>());
        });
    }

    [Test]
    public void AGameWonWithinAMinute_CountsForNobody()
    {
        var game = Seated(2, 8);

        game.Leave(Bo, Then + TimeSpan.FromSeconds(59));

        Assert.Multiple(() =>
        {
            Assert.That(game.Winner, Is.EqualTo(Ann));
            Assert.That(game.Counts, Is.False);
        });
    }

    [Test]
    public void AfterEightTurnsEach_TheCatWithTheMostEnergyWins_AndATieWinsNobody()
    {
        var won = Seated(2);
        var tied = Seated(2);
        foreach (var game in new[] { won, tied })
        {
            for (var turn = 0; turn < FireStones.Rounds * 2; turn++)
            {
                // A spin of 1, from stone 0 or 8 to 1 or 9 (fire) and back: a battle every other turn.
                var mover = game.Cats[game.Turn];
                game.Move(mover.Id, game.Choices[mover.Stone % 2 == 0 ? 0 : 1], Then);
                if (game.Phase == FirePhase.Battle)
                {
                    // Ann wins the first battle of the one game; every other battle nobody plays fire, which changes nothing.
                    if (game == won && turn == 0)
                    {
                        Play(game, (Ann, Element.Fire, 9), (Bo, Element.Fire, 2));
                    }
                    else
                    {
                        Play(game, (Ann, Element.Water, 5), (Bo, Element.Water, 5));
                    }
                }
            }
        }

        Assert.Multiple(() =>
        {
            Assert.That((won.State, won.Winner), Is.EqualTo((FireStonesState.Over, (Guid?)Ann)));
            Assert.That(won.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 6, 5 }));
            Assert.That((tied.State, tied.Winner), Is.EqualTo((FireStonesState.Over, (Guid?)null)));
            Assert.That(tied.TurnsLeft, Is.Zero);
        });
    }

    [Test]
    public void LeavingBeforeTheStart_FreesTheSeat()
    {
        var game = new FireStones(3, new Random(1).Next);
        game.Join(Ann, "Ann", Then);
        game.Join(Bo, "Bo", Then);

        game.Leave(Ann, Then);
        game.Join(Cy, "Cy", Then);

        Assert.Multiple(() =>
        {
            Assert.That(game.Cats.Select(c => c.Id), Is.EqualTo(new[] { Bo, Cy }));
            Assert.That(game.State, Is.EqualTo(FireStonesState.Waiting));
        });
    }

    [Test]
    public void LeavingADuel_CallsItOff_AndTheTurnPasses()
    {
        var game = Seated(3, 5);
        game.Move(Ann, 5, Then);
        game.Pick(Ann, game.Cat(Ann)!.Hand[0].Id, Then);

        game.Leave(Bo, Then);

        Assert.Multiple(() =>
        {
            Assert.That(game.Cat(Bo)!.Out, Is.True);
            Assert.That(game.Cat(Ann)!.Energy, Is.EqualTo(6));
            Assert.That(game.Cat(Ann)!.Hand, Has.Count.EqualTo(5), "Ann's card goes back in her hand");
            Assert.That(game.Cat(Ann)!.Picked, Is.Null);
            Assert.That((game.Turn, game.Phase), Is.EqualTo((2, FirePhase.Move)), "Cy's turn: Bo is out");
            Assert.That(game.State, Is.EqualTo(FireStonesState.Playing));
        });
    }

    [Test]
    public void LeavingAnElementsBattle_PlaysItOutWithoutTheCat()
    {
        var game = Seated(3, 1);
        game.Move(Ann, 1, Then);
        Play(game, (Ann, Element.Fire, 3), (Bo, Element.Fire, 4));

        game.Leave(Cy, Then);

        Assert.Multiple(() =>
        {
            Assert.That(game.LastBattle!.Plays.Select(p => p.Seat), Is.EqualTo(new[] { 0, 1 }));
            Assert.That(game.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 5, 6, 6 }));
            Assert.That(game.Cat(Cy)!.Out, Is.True);
            Assert.That(game.Turn, Is.EqualTo(1));
        });
    }

    [Test]
    public void LeavingOnYourTurn_PassesIt_AndTheTurnsSkipACatThatIsOut()
    {
        var game = Seated(3, 4, 4);

        game.Leave(Ann, Then);
        game.Move(Bo, 9, Then);
        Play(game, (Bo, Element.Fire, 3), (Cy, Element.Fire, 2));

        Assert.That(game.Turn, Is.EqualTo(2), "Bo, then Cy, never Ann");
        game.Move(Cy, 11, Then);
        Play(game, (Bo, Element.Water, 2), (Cy, Element.Water, 2));
        Assert.That(game.Turn, Is.EqualTo(1));
    }

    [Test]
    public void LeavingAfterTheGame_ChangesNothing()
    {
        var game = Seated(2);
        game.Leave(Bo, Then);
        var version = game.Version;

        game.Leave(Ann, Then);

        Assert.Multiple(() =>
        {
            Assert.That(game.Version, Is.EqualTo(version));
            Assert.That(game.Winner, Is.EqualTo(Ann));
        });
    }

    /// <summary>Whole games of random play, from fixed seeds: each ends, energy stays from 0 to 6, and hands stay full.</summary>
    [Test]
    public void GamesOfRandomPlay_FromFixedSeeds_AlwaysEnd_WithinTheirTurns()
    {
        for (var seed = 1; seed <= 30; seed++)
        {
            var seats = 2 + (seed % 3);
            var random = new Random(seed);
            var game = new FireStones(seats, random.Next);
            foreach (var cat in Everyone.Take(seats))
            {
                game.Join(cat, Name(cat), Then);
            }

            var steps = 0;
            while (game.State == FireStonesState.Playing && steps++ < 1000)
            {
                Step(game, random);
                Assert.That(game.Cats.Select(c => c.Energy), Has.All.InRange(0, FireStones.StartEnergy), $"seed {seed}");
                Assert.That(game.Cats.Where(c => !c.Out).Select(c => c.Hand.Count), Has.All.EqualTo(FireStones.HandSize), $"seed {seed}");
            }

            Assert.That(game.State, Is.EqualTo(FireStonesState.Over), $"seed {seed}");
            Assert.That(game.Turns, Is.LessThanOrEqualTo(FireStones.Rounds * seats), $"seed {seed}");
        }
    }

    private static void Step(FireStones game, Random random)
    {
        if (game.Phase == FirePhase.Move)
        {
            game.Move(game.Cats[game.Turn].Id, game.Choices[random.Next(2)], Then);
            return;
        }

        foreach (var seat in game.Fighting.ToList())
        {
            var cat = game.Cats[seat];
            if (game.State == FireStonesState.Playing && game.Phase == FirePhase.Battle && cat.Picked is null)
            {
                game.Pick(cat.Id, cat.Hand[random.Next(cat.Hand.Count)].Id, Then);
            }
        }
    }
}
