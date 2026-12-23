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

    /// <summary>
    /// A table of <paramref name="seats"/> with every seat taken, its cards dealt from a fixed seed, and each turn's spin as
    /// given (then 1s) the number under the first inner stone.
    /// </summary>
    private static FireStones Seated(int seats, params int[] spins) =>
        SeatedWith(seats, [.. spins.Select(spin => new[] { spin }.Concat(Enumerable.Range(1, 6).Where(n => n != spin)).ToArray())]);

    /// <summary>A table of <paramref name="seats"/> with every seat taken, and each turn's numbers under the inner stones as given (then 1 to 6 in order).</summary>
    private static FireStones SeatedWith(int seats, params int[][] shuffles) => SeatedWith(seats, new Random(7).Next, shuffles);

    private static FireStones SeatedWith(int seats, Func<int, int> random, params int[][] shuffles)
    {
        var queue = new Queue<int[]>(shuffles);
        var game = new FireStones(seats, random, () => queue.Count > 0 ? queue.Dequeue() : [1, 2, 3, 4, 5, 6]);
        foreach (var cat in Everyone.Take(seats))
        {
            game.Join(cat, Name(cat), Then);
        }

        return game;
    }

    private static readonly Dictionary<Guid, string> Names = new() { [Ann] = "Ann", [Bo] = "Bo", [Cy] = "Cy", [Di] = "Di" };

    private static string Name(Guid cat) => Names[cat];

    /// <summary>The cat picks the first inner stone, then moves to <paramref name="stone"/>.</summary>
    private static void Go(FireStones game, Guid cat, int stone, DateTimeOffset? at = null)
    {
        game.PickStone(cat, 0, at ?? Then);
        game.Move(cat, stone, at ?? Then);
    }

    /// <summary>The cat whose turn it is picks the first inner stone and moves on (0) or back (1).</summary>
    private static void GoWay(FireStones game, int way, DateTimeOffset at)
    {
        var cat = game.Cats[game.Turn].Id;
        game.PickStone(cat, 0, at);
        game.Move(cat, game.Choices[way], at);
    }

    /// <summary>Gives the cat a hand of five cards, all of <paramref name="element"/>, the first of them <paramref name="value"/>, and returns that one's ID.</summary>
    private static int Give(FireStones game, Guid cat, Element element, int value)
    {
        var hand = (List<DuelCard>)game.Cat(cat)!.Hand;
        hand.Clear();
        hand.Add(Card(Interlocked.Increment(ref _ids), element, value));
        for (var n = 1; n < FireStones.HandSize; n++)
        {
            hand.Add(Card(Interlocked.Increment(ref _ids), element, 2));
        }

        return hand[0].Id;
    }

    private static DuelCard Card(int id, Element element, int value) => new(id, element, value, CardColour.Red);

    private static int _ids = 1000;

    /// <summary>
    /// Each cat in the battle going plays the card given for it, from a hand all of that card's element: a cat playing
    /// another element than the battle's holds none of it.
    /// </summary>
    private static void Play(FireStones game, params (Guid Cat, Element Element, int Value)[] cards)
    {
        foreach (var (cat, element, value) in cards)
        {
            game.Pick(cat, Give(game, cat, element, value), Then);
        }
    }

    [TestCase(2, new[] { 0, 8 })]
    [TestCase(3, new[] { 0, 5, 10 })]
    [TestCase(4, new[] { 0, 4, 8, 12 })]
    public void AGame_StartsWhenEverySeatIsTaken_EachCatOnItsOwnStone_With6EnergyAndFiveCards(int seats, int[] stones)
    {
        var game = new FireStones(seats, new Random(1).Next);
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
            Assert.That((game.Turn, game.Phase, game.Spin), Is.EqualTo((0, FirePhase.Stone, 0)), "the first cat picks an inner stone");
            Assert.That(game.Choices, Is.Empty);
            Assert.That(game.LastDraw, Is.Null, "no numbers shown before a stone is picked");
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

    /// <summary>The outer ring, clockwise from the back: four each of fire, water and snow, and two each of all elements and card duels, opposite each other; no quiet stone.</summary>
    [Test]
    public void TheOuterRing_IsSixteenStones_FireWaterAndSnow_TwoAllElements_AndTwoCardDuels()
    {
        var ring = Enumerable.Range(0, FireStones.StoneCount).Select(FireStones.KindOf).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(ring, Is.EqualTo(new[]
            {
                FireStone.Duel, FireStone.Water, FireStone.Fire, FireStone.Snow, FireStone.All, FireStone.Fire, FireStone.Water, FireStone.Snow,
                FireStone.Duel, FireStone.Fire, FireStone.Snow, FireStone.Water, FireStone.All, FireStone.Fire, FireStone.Water, FireStone.Snow,
            }));
            Assert.That(ring.Count(k => k == FireStone.Fire), Is.EqualTo(4));
            Assert.That(ring.Count(k => k == FireStone.Water), Is.EqualTo(4));
            Assert.That(ring.Count(k => k == FireStone.Snow), Is.EqualTo(4));
            Assert.That(FireStones.KindOf(16), Is.EqualTo(FireStone.Duel), "round and round");
            Assert.That(FireStones.KindOf(-4), Is.EqualTo(FireStone.All));
        });
    }

    [Test]
    public void BeforeItPicksAStone_TheCatWhoseTurnItIs_HasNoNumberAndCannotMove()
    {
        var game = Seated(2, 3);

        Assert.Multiple(() =>
        {
            Assert.That((game.Phase, game.Spin, game.Choices.Count), Is.EqualTo((FirePhase.Stone, 0, 0)));
            Assert.That(() => game.Move(Ann, 3, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("Pick one of the six stones first."));
        });
    }

    [Test]
    public void PickingAnInnerStone_TurnsAllSixUp_AndTheNumberUnderItIsHowFarTheCatMoves()
    {
        var game = SeatedWith(2, new[] { 3, 1, 6, 2, 5, 4 });
        var at = Then + TimeSpan.FromSeconds(5);

        game.PickStone(Ann, 2, at);

        Assert.Multiple(() =>
        {
            Assert.That((game.Phase, game.Spin), Is.EqualTo((FirePhase.Move, 6)));
            Assert.That(game.LastDraw, Is.EqualTo(new FireDraw(1, 0, 2, game.LastDraw!.Numbers)));
            Assert.That(game.LastDraw.Numbers, Is.EqualTo(new[] { 3, 1, 6, 2, 5, 4 }), "every number shown, in the stones' order");
            Assert.That(game.Choices, Is.EqualTo(new[] { 6, 10 }), "6 on round the ring, or back round past stone 0");
            Assert.That(game.Deadline, Is.EqualTo(at + FireStones.MoveWithin), "the turn's time again to choose the way");
        });
    }

    [Test]
    public void PickingAStone_OffTurn_OutsideTheSix_OrTwice_IsRefused()
    {
        var game = Seated(2, 3);

        Assert.Multiple(() =>
        {
            Assert.That(() => game.PickStone(Bo, 0, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("It's not your turn."));
            Assert.That(() => game.PickStone(Ann, -1, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("Pick one of the six stones."));
            Assert.That(() => game.PickStone(Ann, 6, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("Pick one of the six stones."));
        });

        game.PickStone(Ann, 0, Then);

        Assert.Multiple(() =>
        {
            Assert.That(() => game.PickStone(Ann, 1, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("You've picked your stone this turn."));
            Assert.That(game.LastDraw!.Number, Is.EqualTo(1));
            Assert.That(() => game.Move(Bo, 3, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("It's not your turn."));
            Assert.That(() => game.Move(Ann, 4, Then), Throws.TypeOf<DomainException>());
        });
    }

    /// <summary>The numbers go face down again for the next turn, shuffled anew; the last pick stays shown until the next.</summary>
    [Test]
    public void EachTurn_TheNumbersAreShuffledAgain_UnderTheSixStones()
    {
        var game = SeatedWith(2, new[] { 1, 2, 3, 4, 5, 6 }, new[] { 6, 5, 4, 3, 2, 1 });
        game.PickStone(Ann, 5, Then);
        game.Move(Ann, 6, Then);
        Play(game, (Ann, Element.Water, 5), (Bo, Element.Water, 5));
        var (phase, spin, shown) = (game.Phase, game.Spin, game.LastDraw!.Number);

        game.PickStone(Bo, 5, Then);

        Assert.Multiple(() =>
        {
            Assert.That((game.Turn, phase, spin, shown), Is.EqualTo((1, FirePhase.Stone, 0, 1)));
            Assert.That(game.LastDraw, Is.EqualTo(new FireDraw(2, 1, 5, game.LastDraw!.Numbers)));
            Assert.That(game.LastDraw.Numbers, Is.EqualTo(new[] { 6, 5, 4, 3, 2, 1 }));
            Assert.That(game.Spin, Is.EqualTo(1));
        });
    }

    [Test]
    public void TheShuffle_FromAFixedSeed_IsAlwaysTheSame()
    {
        var again = new Random(7);

        Assert.Multiple(() =>
        {
            Assert.That(FireStones.Shuffle(new Random(7).Next), Is.EqualTo(new[] { 2, 4, 1, 6, 5, 3 }));
            Assert.That(FireStones.Shuffle(again.Next), Is.EqualTo(new[] { 2, 4, 1, 6, 5, 3 }));
            Assert.That(FireStones.Shuffle(again.Next), Is.EqualTo(new[] { 6, 2, 3, 4, 1, 5 }), "the next turn's, from the same seed");
        });
    }

    /// <summary>Every number is as likely under every stone: 60,000 shuffles from a fixed seed, each number 10,000 times under each stone, give or take 5%.</summary>
    [Test]
    public void TheShuffle_PutsEachNumberUnderEachStone_AsOftenAsAnyOther()
    {
        var random = new Random(1);
        var counts = new int[FireStones.InnerStones, FireStones.InnerStones];
        for (var n = 0; n < 60_000; n++)
        {
            var numbers = FireStones.Shuffle(random.Next);
            for (var stone = 0; stone < FireStones.InnerStones; stone++)
            {
                counts[stone, numbers[stone] - 1]++;
            }
        }

        Assert.That(counts.Cast<int>(), Has.All.InRange(9_500, 10_500));
    }

    /// <summary>
    /// Every one of the 720 orders is as likely, not only each number under each stone (a shuffle that only turned the six
    /// round would pass that): 144,000 shuffles from a fixed seed, each order 200 times, give or take 40%.
    /// </summary>
    [Test]
    public void TheShuffle_DealsEveryOrderOfTheSixNumbers_AsOftenAsAnyOther()
    {
        var random = new Random(1);
        var counts = new Dictionary<string, int>();
        for (var n = 0; n < 144_000; n++)
        {
            var order = string.Concat(FireStones.Shuffle(random.Next));
            counts[order] = counts.GetValueOrDefault(order) + 1;
        }

        Assert.Multiple(() =>
        {
            Assert.That(counts, Has.Count.EqualTo(720), "every order dealt");
            Assert.That(counts.Values, Has.All.InRange(120, 280));
        });
    }

    [Test]
    public void NumbersThatAreNotOneToSixEachOnce_AreNoShuffle()
    {
        var game = new FireStones(2, new Random(1).Next, () => [1, 1, 2, 3, 4, 5]);
        game.Join(Ann, "Ann", Then);

        Assert.That(() => game.Join(Bo, "Bo", Then), Throws.TypeOf<InvalidOperationException>());
    }

    /// <summary>A fire stone: every cat plays, only fire counts, the highest fire keeps its energy and every other cat loses a point.</summary>
    [Test]
    public void LandingOnAnElementsStone_EveryCatPlays_AndOnlyThatElementCounts()
    {
        var game = Seated(3, 2);

        Go(game, Ann, 2);
        var (phase, kind, element, fighting) = (game.Phase, game.Battle, game.BattleElement, game.Fighting.ToList());
        Play(game, (Ann, Element.Fire, 4), (Bo, Element.Water, 12), (Cy, Element.Fire, 7));

        Assert.Multiple(() =>
        {
            Assert.That(phase, Is.EqualTo(FirePhase.Battle));
            Assert.That(kind, Is.EqualTo(FireBattleKind.Element));
            Assert.That(element, Is.EqualTo(Element.Fire));
            Assert.That(fighting, Is.EqualTo(new[] { 0, 1, 2 }), "every cat still in");
            Assert.That(game.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 5, 5, 6 }), "Cy's fire 7 beats Ann's fire 4; Bo's water 12 counts nothing");
            Assert.That(game.LastBattle!.Plays.Select(p => (p.Seat, p.Card.Value, p.Change, p.Won)), Is.EqualTo(new[] { (0, 4, -1, false), (1, 12, -1, false), (2, 7, 0, true) }), "Cy won it, at no gain");
            Assert.That(game.LastBattle.Element, Is.EqualTo(Element.Fire));
            Assert.That(game.Cats.Select(c => c.Hand.Count), Has.All.EqualTo(5), "each draws a card for the one played");
            Assert.That((game.Turn, game.Phase), Is.EqualTo((1, FirePhase.Stone)));
        });
    }

    /// <summary>The winner of an element's battle gains nothing: it keeps its energy, below the start too, while every other cat loses a point.</summary>
    [Test]
    public void AnElementsBattlesWinner_KeepsItsEnergy_EvenBelowTheStart()
    {
        var game = Seated(2, 2, 1);

        Go(game, Ann, 2);
        Play(game, (Ann, Element.Fire, 3), (Bo, Element.Fire, 9));
        var first = game.Cats.Select(c => c.Energy).ToList();
        Go(game, Bo, 9);
        Play(game, (Ann, Element.Fire, 12), (Bo, Element.Fire, 2));

        Assert.Multiple(() =>
        {
            Assert.That(first, Is.EqualTo(new[] { 5, 6 }), "Bo's fire 9 wins and keeps 6; Ann's fire 3 loses a point");
            Assert.That(FireStones.KindOf(9), Is.EqualTo(FireStone.Fire));
            Assert.That(game.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 5, 5 }), "Ann's fire 12 wins: she keeps her 5, Bo loses one");
            Assert.That(game.LastBattle!.Plays.Select(p => (p.Change, p.Won)), Is.EqualTo(new[] { (0, true), (-1, false) }));
        });
    }

    /// <summary>
    /// Cats holding the element but playing none of it in time (their cards played for them) win nothing and lose nothing:
    /// nobody wins the battle. A cat holding none of the element still loses a point.
    /// </summary>
    [Test]
    public void AnElementsBattle_TheHoldersAllOutOfTime_NobodyWins_AndOnlyTheCatHoldingNoneLoses()
    {
        var game = Seated(3, 2);
        Go(game, Ann, 2);
        Give(game, Ann, Element.Fire, 9);
        Give(game, Bo, Element.Fire, 7);
        game.Pick(Cy, Give(game, Cy, Element.Water, 12), Then);

        var hurried = game.Hurry(Then + FireStones.PickWithin + FireStones.Grace);

        Assert.Multiple(() =>
        {
            Assert.That(hurried, Is.True);
            Assert.That(game.LastBattle!.Plays.Select(p => (p.Seat, p.Late, p.Change, p.Won)), Is.EqualTo(new[] { (0, true, 0, false), (1, true, 0, false), (2, false, -1, false) }));
            Assert.That(game.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 6, 6, 5 }));
        });
    }

    [Test]
    public void AnElementsBattle_WonByTwoEqualCards_BothKeepTheirEnergy_AndACatHoldingNoneOfTheElementLoses()
    {
        var game = Seated(3, 1, 4);

        Go(game, Ann, 1);
        Play(game, (Ann, Element.Water, 9), (Bo, Element.Water, 9), (Cy, Element.Water, 3));
        var tied = game.Cats.Select(c => c.Energy).ToList();
        Go(game, Bo, 9);
        Play(game, (Ann, Element.Fire, 9), (Bo, Element.Water, 9), (Cy, Element.Snow, 2));

        Assert.Multiple(() =>
        {
            Assert.That(tied, Is.EqualTo(new[] { 6, 6, 5 }), "both 9s keep their energy, the 3 loses");
            Assert.That(FireStones.KindOf(9), Is.EqualTo(FireStone.Fire));
            Assert.That(game.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 6, 5, 4 }), "only Ann held fire: she keeps hers, the others lose");
            Assert.That(game.LastBattle!.Plays.Select(p => p.Won), Is.EqualTo(new[] { true, false, false }));
        });
    }

    /// <summary>A cat holding no card of the element plays any card, and loses a point whatever it plays: even when nobody holds the element.</summary>
    [Test]
    public void ACatHoldingNoCardOfTheElement_PlaysAnyCard_AndLosesAPointWhateverItPlays()
    {
        var nobody = Seated(2, 2);
        var one = Seated(2, 2);

        Go(nobody, Ann, 2);
        Play(nobody, (Ann, Element.Water, 12), (Bo, Element.Snow, 2));
        Go(one, Ann, 2);
        Play(one, (Ann, Element.Fire, 3), (Bo, Element.Water, 12));

        Assert.Multiple(() =>
        {
            Assert.That(nobody.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 5, 5 }));
            Assert.That(nobody.LastBattle!.Plays.Select(p => p.Change), Has.All.EqualTo(-1));
            Assert.That(one.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 6, 5 }), "Ann's fire 3 wins; Bo's water 12 counts nothing");
            Assert.That(one.LastBattle!.Plays.Select(p => p.Change), Is.EqualTo(new[] { 0, -1 }));
        });
    }

    [Test]
    public void ACatHoldingACardOfTheElement_MustPlayOneOfThem()
    {
        var game = Seated(2, 2);
        Go(game, Ann, 2);
        Give(game, Ann, Element.Water, 9);
        var hand = (List<DuelCard>)game.Cat(Ann)!.Hand;
        hand[4] = Card(Interlocked.Increment(ref _ids), Element.Fire, 2);

        Assert.Multiple(() =>
        {
            Assert.That(() => game.Pick(Ann, hand[0].Id, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("You hold a fire card: play one of those."));
            Assert.That(() => game.Pick(Ann, hand[4].Id, Then), Throws.Nothing);
        });
    }

    [TestCase(Element.Fire, Element.Snow)]
    [TestCase(Element.Snow, Element.Water)]
    [TestCase(Element.Water, Element.Fire)]
    public void LandingOnAnotherCat_StartsADuelOfTheTwo_ByTheDojosRules(Element winner, Element loser)
    {
        // Ann from 0 lands on Bo at 5 (a fire stone: the cat there matters, not the stone).
        var game = Seated(3, 5);

        Go(game, Ann, 5);
        var fighting = game.Fighting.ToList();
        Play(game, (Ann, loser, 12), (Bo, winner, 2));

        Assert.Multiple(() =>
        {
            Assert.That(fighting, Is.EqualTo(new[] { 0, 1 }), "only the two, the cat that moved first");
            Assert.That(game.LastBattle!.Kind, Is.EqualTo(FireBattleKind.Duel));
            Assert.That(game.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 5, 6, 6 }), "Bo is at 6 already; Cy is out of it");
        });
    }

    /// <summary>On a card-duel stone the cat chooses whom to duel from every cat still in, a cat standing there or not.</summary>
    [Test]
    public void ADuelOfTheSameElement_GoesToTheHigherNumber_AndOnACardDuelStoneTheCatChoosesWhom()
    {
        // Ann (0) lands on Bo (4, an all-elements stone: the cat there matters); then Bo lands on the card-duel stone 8, where Cy stands.
        var game = Seated(4, 4, 4);

        Go(game, Ann, 4);
        Play(game, (Ann, Element.Snow, 10), (Bo, Element.Snow, 4));
        var higher = game.Cats.Select(c => c.Energy).ToList();
        Go(game, Bo, 8);
        var (phase, opponents) = (game.Phase, game.Opponents.ToList());
        game.ChooseOpponent(Bo, 2, Then);
        var fighting = game.Fighting.ToList();
        Play(game, (Bo, Element.Fire, 6), (Cy, Element.Fire, 6));

        Assert.Multiple(() =>
        {
            Assert.That(higher, Is.EqualTo(new[] { 6, 5, 6, 6 }));
            Assert.That(phase, Is.EqualTo(FirePhase.Opponent));
            Assert.That(opponents, Is.EqualTo(new[] { 0, 2, 3 }), "Ann, Cy (standing there) and Di");
            Assert.That(fighting, Is.EqualTo(new[] { 1, 2 }));
            Assert.That(game.LastBattle!.Kind, Is.EqualTo(FireBattleKind.Duel));
            Assert.That(game.LastBattle.Plays.Select(p => p.Change), Has.All.EqualTo(0));
            Assert.That(game.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 6, 5, 6, 6 }));
        });
    }

    [Test]
    public void ChoosingWhomToDuel_IsRefused_ForItself_ACatThatIsOut_OrOffTurn()
    {
        // Ann to 2 (fire, a battle of all three); Bo from 5 to the card-duel stone 8.
        var game = Seated(3, 2, 3);
        Go(game, Ann, 2);
        Play(game, (Ann, Element.Fire, 5), (Bo, Element.Fire, 5), (Cy, Element.Fire, 5));
        Go(game, Bo, 8);

        Assert.Multiple(() =>
        {
            Assert.That(game.Opponents, Is.EqualTo(new[] { 0, 2 }));
            Assert.That(() => game.ChooseOpponent(Bo, 1, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("Choose a cat still in the game."));
            Assert.That(() => game.ChooseOpponent(Bo, 3, Then), Throws.TypeOf<DomainException>());
            Assert.That(() => game.ChooseOpponent(Ann, 2, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("It's not your turn."));
            Assert.That(() => game.ChooseElement(Bo, Element.Fire, Then), Throws.TypeOf<DomainException>());
        });
    }

    [Test]
    public void OnACardDuelStone_WithOnlyOneOtherCatIn_TheDuelIsWithIt()
    {
        // Ann to 2 and Bo to 9 (fire, each a battle nobody wins); Ann back 2 to the card-duel stone 0.
        var game = Seated(2, 2, 1, 2);
        Go(game, Ann, 2);
        Play(game, (Ann, Element.Fire, 5), (Bo, Element.Fire, 5));
        Go(game, Bo, 9);
        Play(game, (Ann, Element.Fire, 5), (Bo, Element.Fire, 5));

        Go(game, Ann, 0);

        Assert.Multiple(() =>
        {
            Assert.That((game.Phase, game.Battle), Is.EqualTo((FirePhase.Battle, (FireBattleKind?)FireBattleKind.Duel)));
            Assert.That(game.Fighting, Is.EqualTo(new[] { 0, 1 }));
        });
    }

    [TestCase(Element.Fire)]
    [TestCase(Element.Water)]
    [TestCase(Element.Snow)]
    public void OnTheAllElementsStone_TheCatChoosesTheElement_AndEveryCatPlaysItsBattle(Element chosen)
    {
        var game = Seated(3, 4);
        Go(game, Ann, 4);
        var phase = game.Phase;

        Assert.That(() => game.ChooseElement(Bo, chosen, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("It's not your turn."));
        game.ChooseElement(Ann, chosen, Then);

        Assert.Multiple(() =>
        {
            Assert.That(phase, Is.EqualTo(FirePhase.Element));
            Assert.That((game.Phase, game.Battle, game.BattleElement), Is.EqualTo((FirePhase.Battle, (FireBattleKind?)FireBattleKind.Element, (Element?)chosen)));
            Assert.That(game.Fighting, Is.EqualTo(new[] { 0, 1, 2 }));
            Assert.That(() => game.ChooseElement(Ann, chosen, Then), Throws.TypeOf<DomainException>());
        });
    }

    /// <summary>
    /// Ann moves onto a fire stone (a battle all tie); Bo lands on her; Cy moves to a snow stone (nobody holds snow: each
    /// loses a point); Di lands where both stand and duels the one with more energy, or the first seated of two equals.
    /// </summary>
    [TestCase(true, 1)]
    [TestCase(false, 0)]
    public void ACatLandingWhereTwoStand_DuelsTheStrongest_TheFirstSeatedOfEquals(bool annLoses, int duelled)
    {
        var game = Seated(4, 2, 2, 2, 6);
        Go(game, Ann, 2);
        Play(game, (Ann, Element.Fire, 3), (Bo, Element.Fire, 3), (Cy, Element.Fire, 3), (Di, Element.Fire, 3));
        Go(game, Bo, 2);
        if (annLoses)
        {
            Play(game, (Ann, Element.Snow, 2), (Bo, Element.Fire, 2));
        }
        else
        {
            Play(game, (Ann, Element.Fire, 5), (Bo, Element.Fire, 5));
        }

        Go(game, Cy, 10);
        Play(game, (Ann, Element.Water, 3), (Bo, Element.Water, 3), (Cy, Element.Water, 3), (Di, Element.Water, 3));
        Go(game, Di, 2);

        Assert.That(game.Fighting, Is.EqualTo(new[] { 3, duelled }));
    }

    [Test]
    public void OutOfTime_TheCatIsMovedOnForIt_AndACardPlayedForAnyCatInABattle_Loses()
    {
        var game = Seated(2, 1);
        game.PickStone(Ann, 0, Then);
        var hurriedEarly = game.Hurry(Then + FireStones.MoveWithin);

        var moved = game.Hurry(Then + FireStones.MoveWithin + FireStones.Grace);
        var battle = game.Phase;
        game.Pick(Ann, Give(game, Ann, Element.Water, 2), Then + TimeSpan.FromSeconds(20));
        game.Hurry(Then + FireStones.MoveWithin + FireStones.Grace + FireStones.PickWithin + FireStones.Grace);

        Assert.Multiple(() =>
        {
            Assert.That(hurriedEarly, Is.False, "the clock shows 0, but a move on its way still counts");
            Assert.That(moved, Is.True);
            Assert.That(battle, Is.EqualTo(FirePhase.Battle), "moved on to stone 1, water");
            Assert.That(game.LastBattle!.Plays.Single(p => p.Seat == 1).Late, Is.True);
            Assert.That(game.Cats.Select(c => c.Energy), Is.EqualTo(new[] { 6, 5 }), "Bo's late card counts nothing, so Ann's water 2 wins");
        });
    }

    /// <summary>Out of time before picking, a stone is picked for the cat at random, and it moves on round the ring by its number.</summary>
    [Test]
    public void OutOfTime_BeforePickingAStone_OneIsPickedAtRandom_AndTheCatMovesOn()
    {
        // Every random choice is 0 but the stone's, which is the fifth (number 5); every card is a fire 2.
        var game = SeatedWith(2, n => n == FireStones.InnerStones ? 4 : 0, new[] { 1, 2, 3, 4, 5, 6 });

        game.PickStoneInTime(Ann, 0, Then + FireStones.MoveWithin + FireStones.Grace);

        Assert.Multiple(() =>
        {
            Assert.That(game.LastDraw, Is.EqualTo(new FireDraw(1, 0, 4, game.LastDraw!.Numbers)), "not the stone sent too late");
            Assert.That(game.Cat(Ann)!.Stone, Is.EqualTo(5), "on 5, to a fire stone");
            Assert.That((game.Phase, game.BattleElement), Is.EqualTo((FirePhase.Battle, (Element?)Element.Fire)));
        });
    }

    [Test]
    public void APickWithinItsGrace_StillPicksTheStoneSent()
    {
        var game = SeatedWith(2, new[] { 3, 1, 6, 2, 5, 4 });

        game.PickStoneInTime(Ann, 1, Then + FireStones.MoveWithin + TimeSpan.FromSeconds(1));

        Assert.Multiple(() =>
        {
            Assert.That((game.LastDraw!.Stone, game.Spin, game.Phase), Is.EqualTo((1, 1, FirePhase.Move)));
            Assert.That(game.Cat(Ann)!.Stone, Is.Zero, "not moved yet: the cat chooses the way");
        });
    }

    /// <summary>Choosing whom to duel, the cats to choose from are those still in: one leaving leaves the other; the last leaving ends the game.</summary>
    [Test]
    public void ACatLeavingWhileAnotherChoosesWhomToDuel_IsNoLongerOffered_AndTheLastLeavingEndsTheGame()
    {
        // Ann to 2 (fire, a battle of all three); Bo from 5 to the card-duel stone 8: Ann or Cy.
        var game = Seated(3, 2, 3);
        Go(game, Ann, 2);
        Play(game, (Ann, Element.Fire, 5), (Bo, Element.Fire, 5), (Cy, Element.Fire, 5));
        Go(game, Bo, 8);

        game.Leave(Cy, Then);
        var (phase, left) = (game.Phase, game.Opponents.ToList());
        Assert.That(() => game.ChooseOpponent(Bo, 2, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("Choose a cat still in the game."));
        game.Leave(Ann, Then);

        Assert.Multiple(() =>
        {
            Assert.That(phase, Is.EqualTo(FirePhase.Opponent));
            Assert.That(left, Is.EqualTo(new[] { 0 }), "only Ann is left to duel");
            Assert.That((game.State, game.Winner), Is.EqualTo((FireStonesState.Over, (Guid?)Bo)));
            Assert.That(game.Opponents, Is.Empty);
        });
    }

    [Test]
    public void OutOfTime_ChoosingAnElementOrACatToDuel_OneIsChosenAtRandom()
    {
        var element = Seated(2, 4);
        Go(element, Ann, 4);
        var dueller = Seated(3, 2, 3);
        Go(dueller, Ann, 2);
        Play(dueller, (Ann, Element.Fire, 5), (Bo, Element.Fire, 5), (Cy, Element.Fire, 5));
        Go(dueller, Bo, 8);
        var late = Then + FireStones.MoveWithin + FireStones.Grace;

        element.ChooseElementInTime(Ann, Element.Snow, late);
        dueller.ChooseOpponentInTime(Bo, 0, late);

        Assert.Multiple(() =>
        {
            Assert.That((element.Phase, element.Battle), Is.EqualTo((FirePhase.Battle, (FireBattleKind?)FireBattleKind.Element)));
            Assert.That(element.BattleElement, Is.Not.Null);
            Assert.That((dueller.Phase, dueller.Battle), Is.EqualTo((FirePhase.Battle, (FireBattleKind?)FireBattleKind.Duel)));
            Assert.That(dueller.Fighting[0], Is.EqualTo(1));
            Assert.That(dueller.Fighting[1], Is.AnyOf(0, 2));
        });
    }

    [Test]
    public void AMoveOrCardAfterTheTimeAndItsGrace_IsTooLate_AndTheTurnIsPlayedWithoutIt()
    {
        var game = Seated(2, 4);
        game.PickStone(Ann, 0, Then);

        game.MoveInTime(Ann, 12, Then + FireStones.MoveWithin + FireStones.Grace);

        Assert.That(game.Cat(Ann)!.Stone, Is.EqualTo(4), "moved on, not back to 12");
    }

    [Test]
    public void AMoveWithinItsGrace_StillCounts()
    {
        var game = Seated(2, 4);
        game.PickStone(Ann, 0, Then);

        game.MoveInTime(Ann, 12, Then + FireStones.MoveWithin + TimeSpan.FromSeconds(1));

        Assert.That(game.Cat(Ann)!.Stone, Is.EqualTo(12));
    }

    [Test]
    public void ChoosingTwice_OrOutOfTheBattle_OrNotInIt_IsRefused()
    {
        var game = Seated(3, 5);
        Go(game, Ann, 5);
        var card = game.Cat(Ann)!.Hand[0].Id;
        game.Pick(Ann, card, Then);

        Assert.Multiple(() =>
        {
            Assert.That(() => game.Pick(Ann, game.Cat(Ann)!.Hand[1].Id, Then), Throws.TypeOf<DomainException>());
            Assert.That(() => game.Pick(Cy, game.Cat(Cy)!.Hand[0].Id, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("You're not in this battle."));
            Assert.That(() => game.Pick(Bo, 99999, Then), Throws.TypeOf<DomainException>().With.Message.EqualTo("That card isn't in your hand."));
            Assert.That(() => game.Move(Bo, 6, Then), Throws.TypeOf<DomainException>());
            Assert.That(() => game.PickStone(Bo, 0, Then), Throws.TypeOf<DomainException>());
        });
    }

    /// <summary>Six battles lost take a cat out; the last cat in wins, and the win counts once the game lasted a minute.</summary>
    [Test]
    public void ACatWithNoEnergyLeft_IsOut_AndTheLastCatInWins()
    {
        // Both step on round the ring a stone a turn, eight apart: every stone is a battle (choosing fire on all elements), and Ann wins each.
        var game = Seated(2);
        var late = Then + FireStones.CountsAfter;
        for (var turn = 0; turn < 40 && game.State == FireStonesState.Playing; turn++)
        {
            GoWay(game, 0, late);
            if (game.Phase == FirePhase.Element)
            {
                game.ChooseElement(game.Cats[game.Turn].Id, Element.Fire, late);
            }

            var element = game.BattleElement ?? Element.Fire;
            game.Pick(Ann, Give(game, Ann, element, 12), late);
            game.Pick(Bo, Give(game, Bo, element, 2), late);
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
            Assert.That(() => game.PickStone(Ann, 0, late), Throws.TypeOf<DomainException>());
        });
    }

    [Test]
    public void AGameWonWithinAMinute_CountsForNobody()
    {
        var game = Seated(2);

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
                // A 1, from stone 0 or 8 (card duels) to 1 (water) or 9 (fire) and back: a battle every turn.
                var mover = game.Cats[game.Turn];
                GoWay(game, mover.Stone % 2 == 0 ? 0 : 1, Then);

                // Ann wins the last battle of the one game (a duel on the card-duel stone 8); every other battle is played with
                // equal cards, which changes nothing (both keep their energy).
                var element = game.BattleElement ?? Element.Water;
                if (game == won && turn == (FireStones.Rounds * 2) - 1)
                {
                    Play(game, (Ann, element, 9), (Bo, element, 2));
                }
                else
                {
                    Play(game, (Ann, element, 5), (Bo, element, 5));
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

    /// <summary>
    /// Plays a game out: the cat whose turn it is picks the first inner stone and moves on, chooses fire on an all-elements
    /// stone and the first cat it may on a card-duel stone, and every cat in a battle plays a card of the battle's element (fire
    /// in a duel) numbered as <paramref name="value"/> says for it then.
    /// </summary>
    private static void PlayOut(FireStones game, Func<Guid, int> value, DateTimeOffset at)
    {
        for (var steps = 0; game.State == FireStonesState.Playing && steps < 500; steps++)
        {
            var mover = game.Cats[game.Turn].Id;
            switch (game.Phase)
            {
                case FirePhase.Stone:
                    game.PickStone(mover, 0, at);
                    break;
                case FirePhase.Move:
                    game.Move(mover, game.Choices[0], at);
                    break;
                case FirePhase.Element:
                    game.ChooseElement(mover, Element.Fire, at);
                    break;
                case FirePhase.Opponent:
                    game.ChooseOpponent(mover, game.Opponents[0], at);
                    break;
                default:
                    PlayBattle(game, value, at);
                    break;
            }
        }
    }

    private static void PlayBattle(FireStones game, Func<Guid, int> value, DateTimeOffset at)
    {
        var element = game.BattleElement ?? Element.Fire;
        foreach (var seat in game.Fighting.ToList())
        {
            var cat = game.Cats[seat].Id;
            game.Pick(cat, Give(game, cat, element, value(cat)), at);
        }
    }

    [Test]
    public void TheWinnerIsFirst_AndSecondIsTheLastCatKnockedOutBeforeIt()
    {
        // Cy loses every battle she is in while Bo ties Ann's cards; once Cy is out, Bo loses every battle: Cy is out first, Bo last.
        var game = Seated(3);

        PlayOut(game, cat => cat == Ann || (cat == Bo && !game.Cat(Cy)!.Out) ? 12 : 2, Then + FireStones.CountsAfter);

        Assert.Multiple(() =>
        {
            Assert.That((game.State, game.Winner), Is.EqualTo((FireStonesState.Over, (Guid?)Ann)));
            Assert.That(game.Cat(Cy)!.KnockedOutIn, Is.Positive.And.LessThan(game.Cat(Bo)!.KnockedOutIn));
            Assert.That(game.Cat(Ann)!.KnockedOutIn, Is.Zero);
            Assert.That(game.Seconds, Is.EqualTo(new[] { Bo }));
            Assert.That(game.Places, Is.EqualTo(new FirePlace[] { new(Ann, 1), new(Bo, 2), new(Cy, 3) }), "Cy, out first, is third");
            Assert.That(game.PlacesToCount, Is.EqualTo(game.Places));
        });
    }

    [Test]
    public void AKnockedOutCatThatGetsUpAfter_IsStillSecond_ButACatThatLeavesAGameStillIn_IsNot()
    {
        var knockedOut = Seated(3);
        PlayOut(knockedOut, cat => cat == Ann || (cat == Bo && !knockedOut.Cat(Cy)!.Out) ? 12 : 2, Then + FireStones.CountsAfter);
        var quit = Seated(2);
        quit.Leave(Bo, Then + FireStones.CountsAfter);

        Assert.Multiple(() =>
        {
            Assert.That(knockedOut.Seconds, Is.EqualTo(new[] { Bo }));
            Assert.That((quit.Winner, quit.Counts), Is.EqualTo(((Guid?)Ann, true)));
            Assert.That(quit.Seconds, Is.Empty, "Bo left a game going");
            Assert.That(quit.Places, Is.EqualTo(new FirePlace[] { new(Ann, 1) }), "a cat that left a game going has no place");
        });
    }

    [Test]
    public void AfterEightTurnsEach_TheOtherCatStillIn_IsSecond()
    {
        // Every battle is played with equal cards, which changes nothing, but for the last: Ann wins it.
        var game = Seated(2);

        PlayOut(game, cat => cat == Ann && game.TurnsLeft == 1 ? 12 : 5, Then);

        Assert.Multiple(() =>
        {
            Assert.That((game.Winner, game.TurnsLeft), Is.EqualTo(((Guid?)Ann, 0)));
            Assert.That(game.Seconds, Is.EqualTo(new[] { Bo }));
        });
    }

    [Test]
    public void AGameWonByNobody_OrNotOver_HasNoSecond()
    {
        var playing = Seated(3);
        var tied = Seated(2);
        PlayOut(tied, _ => 5, Then);

        Assert.Multiple(() =>
        {
            Assert.That(playing.Seconds, Is.Empty);
            Assert.That((tied.State, tied.Winner), Is.EqualTo((FireStonesState.Over, (Guid?)null)));
            Assert.That(tied.Seconds, Is.Empty);
        });
    }

    [Test]
    public void Second_IsTheCatStillInWithTheMostEnergy_OfEqualsTheLaterSeat_BeforeAnyKnockedOut()
    {
        FireStanding[] cats = [new(Ann, 6, false, 0), new(Bo, 3, false, 0), new(Cy, 3, false, 0), new(Di, 0, false, 9)];

        Assert.Multiple(() =>
        {
            Assert.That(FireStones.SecondsOf(Ann, cats), Is.EqualTo(new[] { Cy }), "Bo and Cy equal: Cy sits later");
            Assert.That(FireStones.SecondsOf(Ann, [cats[0], cats[1], cats[3]]), Is.EqualTo(new[] { Bo }));
        });
    }

    [Test]
    public void Second_WithEveryOtherCatKnockedOut_IsTheOneKnockedOutLast_LeavingOutCatsThatQuit()
    {
        FireStanding[] cats = [new(Ann, 0, false, 4), new(Bo, 5, false, 0), new(Cy, 0, false, 7), new(Di, 2, true, 0)];
        FireStanding[] together = [new(Ann, 0, false, 7), new(Bo, 5, false, 0), new(Cy, 0, false, 7), new(Di, 0, false, 2)];

        Assert.Multiple(() =>
        {
            Assert.That(FireStones.SecondsOf(Bo, cats), Is.EqualTo(new[] { Cy }), "Di quit, still in: no place");
            Assert.That(FireStones.SecondsOf(Bo, together), Is.EqualTo(new[] { Cy }), "out in the same battle: the later seat is second");
            Assert.That(FireStones.SecondsOf(Bo, [cats[1], cats[3]]), Is.Empty, "the only other cat quit");
            Assert.That(FireStones.SecondsOf(null, cats), Is.Empty, "nobody won");
        });
    }

    [Test]
    public void Places_AreTheWinnerFirst_ThenTheCatsKnockedOutLatest_OneBattlesByLaterSeatFirst_EachPlaceOnce()
    {
        FireStanding[] knockedOut = [new(Ann, 4, false, 0), new(Bo, 0, false, 9), new(Cy, 0, false, 5), new(Di, 0, false, 5)];
        FireStanding[] inOrder = [new(Ann, 4, false, 0), new(Bo, 0, false, 3), new(Cy, 0, false, 8), new(Di, 0, false, 5)];

        Assert.Multiple(() =>
        {
            Assert.That(FireStones.PlacesOf(Ann, knockedOut), Is.EqualTo(new FirePlace[] { new(Ann, 1), new(Bo, 2), new(Di, 3), new(Cy, 4) }), "Cy and Di out in one battle: Di sits later");
            Assert.That(FireStones.PlacesOf(Ann, inOrder), Is.EqualTo(new FirePlace[] { new(Ann, 1), new(Cy, 2), new(Di, 3), new(Bo, 4) }));
            Assert.That(FireStones.PlacesOf(null, inOrder), Is.Empty, "nobody won");
        });
    }

    [Test]
    public void Places_AfterTheTurnsRunOut_PutTheCatsStillInByEnergy_AheadOfTheKnockedOut_AndLeaveOutCatsThatQuit()
    {
        FireStanding[] cats = [new(Ann, 6, false, 0), new(Bo, 3, false, 0), new(Cy, 3, false, 0), new(Di, 0, false, 9)];
        FireStanding[] quit = [new(Ann, 6, false, 0), new(Bo, 2, false, 0), new(Cy, 4, true, 0), new(Di, 0, false, 9)];

        Assert.Multiple(() =>
        {
            Assert.That(FireStones.PlacesOf(Ann, cats), Is.EqualTo(new FirePlace[] { new(Ann, 1), new(Cy, 2), new(Bo, 3), new(Di, 4) }), "Bo and Cy equal: Cy sits later");
            Assert.That(FireStones.PlacesOf(Ann, quit), Is.EqualTo(new FirePlace[] { new(Ann, 1), new(Bo, 2), new(Di, 3) }), "Cy quit still in: no place");
        });
    }

    [Test]
    public void ACatThatLeavesStillIn_TakesThePlaceItLeftAt_AndIsNotListed_SoTheCatOutBeforeItIsBelow()
    {
        // Four cats: Ann knocked out in battle 3, then Bo leaves, then Cy beats Di (out in battle 5).
        FireStanding[] four = [new(Ann, 0, false, 3), new(Bo, 0, true, 0, LeftAfter: 3), new(Cy, 4, false, 0), new(Di, 0, false, 5)];
        // Three cats: Ann knocked out in battle 3, then Bo leaves: Cy is the last one in.
        FireStanding[] three = [new(Ann, 0, false, 3), new(Bo, 0, true, 0, LeftAfter: 3), new(Cy, 4, false, 0)];
        // Bo leaves before any battle: out before Ann, knocked out in battle 1.
        FireStanding[] early = [new(Ann, 0, false, 1), new(Bo, 0, true, 0, LeftAfter: 0), new(Cy, 4, false, 0)];

        Assert.Multiple(() =>
        {
            Assert.That(FireStones.PlacesOf(Cy, four), Is.EqualTo(new FirePlace[] { new(Cy, 1), new(Di, 2), new(Ann, 4) }), "Bo took third, Ann is fourth");
            Assert.That(FireSuit.PointsFor(4, 4), Is.EqualTo(3), "fourth of four");
            Assert.That(FireStones.PlacesOf(Cy, three), Is.EqualTo(new FirePlace[] { new(Cy, 1), new(Ann, 3) }), "Bo took second, Ann is third");
            Assert.That(FireStones.PlacesOf(Cy, early), Is.EqualTo(new FirePlace[] { new(Cy, 1), new(Ann, 2) }), "Bo left first: third, unlisted");
            Assert.That(FireStones.SecondsOf(Cy, three), Is.Empty, "the cat second left: nobody is paid second");
        });
    }

    [Test]
    public void LeavingStillIn_RecordsWhenTheCatWentOut_ButLeavingKnockedOutChangesNothing()
    {
        var game = Seated(4);
        game.Leave(Cy, Then);
        game.Leave(Bo, Then);

        Assert.Multiple(() =>
        {
            Assert.That((game.Cat(Cy)!.LeftAfter, game.Cat(Cy)!.OutOrder), Is.EqualTo((0, 1)));
            Assert.That((game.Cat(Bo)!.LeftAfter, game.Cat(Bo)!.OutOrder), Is.EqualTo((0, 2)), "out after Cy: placed ahead of her");
            Assert.That(game.Cat(Ann)!.OutOrder, Is.Zero, "still in");
        });
    }

    [Test]
    public void Seconds_AreThePlacesSecond()
    {
        FireStanding[] cats = [new(Ann, 0, false, 7), new(Bo, 5, false, 0), new(Cy, 0, false, 7), new(Di, 0, false, 2)];

        Assert.That(FireStones.SecondsOf(Bo, cats), Is.EqualTo(FireStones.PlacesOf(Bo, cats).Where(p => p.Place == 2).Select(p => p.Id)));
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
        Go(game, Ann, 5);
        game.Pick(Ann, game.Cat(Ann)!.Hand[0].Id, Then);

        game.Leave(Bo, Then);

        Assert.Multiple(() =>
        {
            Assert.That(game.Cat(Bo)!.Out, Is.True);
            Assert.That(game.Cat(Ann)!.Energy, Is.EqualTo(6));
            Assert.That(game.Cat(Ann)!.Hand, Has.Count.EqualTo(5), "Ann's card goes back in her hand");
            Assert.That(game.Cat(Ann)!.Picked, Is.Null);
            Assert.That((game.Turn, game.Phase), Is.EqualTo((2, FirePhase.Stone)), "Cy's turn: Bo is out");
            Assert.That(game.State, Is.EqualTo(FireStonesState.Playing));
        });
    }

    [Test]
    public void LeavingAnElementsBattle_PlaysItOutWithoutTheCat()
    {
        var game = Seated(3, 1);
        Go(game, Ann, 1);
        Play(game, (Ann, Element.Water, 3), (Bo, Element.Water, 4));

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
        Go(game, Bo, 9);
        Play(game, (Bo, Element.Fire, 3), (Cy, Element.Fire, 2));

        Assert.That(game.Turn, Is.EqualTo(2), "Bo, then Cy, never Ann");
        Go(game, Cy, 11);
        Play(game, (Bo, Element.Water, 2), (Cy, Element.Water, 2));
        Assert.That(game.Turn, Is.EqualTo(1));
    }

    [Test]
    public void LeavingWhileChoosingAnElement_PassesTheTurn()
    {
        var game = Seated(3, 4);
        Go(game, Ann, 4);

        game.Leave(Ann, Then);

        Assert.That((game.Turn, game.Phase), Is.EqualTo((1, FirePhase.Stone)));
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
        var mover = game.Cats[game.Turn].Id;
        switch (game.Phase)
        {
            case FirePhase.Stone:
                game.PickStone(mover, random.Next(FireStones.InnerStones), Then);
                return;
            case FirePhase.Move:
                game.Move(mover, game.Choices[random.Next(2)], Then);
                return;
            case FirePhase.Element:
                game.ChooseElement(mover, (Element)random.Next(3), Then);
                return;
            case FirePhase.Opponent:
                game.ChooseOpponent(mover, game.Opponents[random.Next(game.Opponents.Count)], Then);
                return;
        }

        foreach (var seat in game.Fighting.ToList())
        {
            var cat = game.Cats[seat];
            if (game.State == FireStonesState.Playing && game.Phase == FirePhase.Battle && cat.Picked is null)
            {
                // A card of the battle's element if the cat holds one, as it must.
                var element = game.BattleElement;
                var allowed = cat.Hand.Where(c => element is null || c.Element == element).ToList();
                var from = allowed.Count > 0 ? allowed : [.. cat.Hand];
                game.Pick(cat.Id, from[random.Next(from.Count)].Id, Then);
            }
        }
    }
}
