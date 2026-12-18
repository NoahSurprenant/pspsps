using Pspsps.Domain.Dojo;

namespace Pspsps.Domain.Test;

public sealed class DuelTests
{
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Bo = Guid.NewGuid();
    private static readonly DateTimeOffset Then = new(2026, 1, 1, 12, 0, 0, TimeSpan.Zero);

    private static Duel Seated(DuelKind kind = DuelKind.Mat, int seed = 1)
    {
        var random = new Random(seed);
        var duel = new Duel(kind, random.Next);
        duel.Join(Ann, "Ann", Then);
        duel.Join(Bo, "Bo", Then, computer: kind != DuelKind.Mat);
        return duel;
    }

    /// <summary>Puts <paramref name="card"/> in the player's hand in place of the first, and returns its ID.</summary>
    private static int Give(Duel duel, Guid player, DuelCard card)
    {
        var hand = (List<DuelCard>)duel.Player(player)!.Hand;
        hand[0] = card;
        return card.Id;
    }

    private static void Play(Duel duel, DuelCard ann, DuelCard bo)
    {
        var a = Give(duel, Ann, ann);
        var b = Give(duel, Bo, bo);
        duel.Pick(Ann, a, Then);
        duel.Pick(Bo, b, Then);
    }

    private static DuelCard Card(int id, Element element, int value, CardColour colour = CardColour.Red, CardPower power = CardPower.None) =>
        new(id, element, value, colour, power);

    [Test]
    public void ADuel_StartsWithTwo_EachHoldingFive()
    {
        var duel = Seated();

        Assert.Multiple(() =>
        {
            Assert.That(duel.Started, Is.True);
            Assert.That(duel.Players.Select(p => p.Hand.Count), Is.EqualTo(new[] { 5, 5 }));
            Assert.That(duel.Deadline, Is.EqualTo(Then + Duel.PickWithin));
        });
    }

    [TestCase(Element.Fire, Element.Snow)]
    [TestCase(Element.Snow, Element.Water)]
    [TestCase(Element.Water, Element.Fire)]
    public void TheElements_BeatEachOtherInACircle_WhateverTheNumbers(Element winner, Element loser)
    {
        var duel = Seated();

        Play(duel, Card(500, winner, 2), Card(501, loser, 12));

        Assert.That(duel.LastRound!.Winner, Is.EqualTo(Ann));
        Assert.That(duel.Player(Ann)!.Won.Select(c => c.Id), Is.EqualTo(new[] { 500 }));
        Assert.That(duel.Player(Ann)!.Hand, Has.Count.EqualTo(5));
    }

    // A card's element is drawn as a number from 0 to 2 (Duel's Draw): snow took leaf's place, so a seed deals the same cards.
    [Test]
    public void TheElements_KeepTheirNumbers_SoASeedDealsAsItDid()
    {
        Assert.That(Enum.GetValues<Element>().Select(e => (int)e), Is.EqualTo(new[] { 0, 1, 2 }));
        Assert.That(Enum.GetValues<Element>(), Is.EqualTo(new[] { Element.Fire, Element.Water, Element.Snow }));
    }

    [Test]
    public void TheSameElement_GoesToTheHigherNumber_AndEqualCardsToNeither()
    {
        var duel = Seated();
        Play(duel, Card(500, Element.Fire, 4), Card(501, Element.Fire, 9));
        Assert.That(duel.LastRound!.Winner, Is.EqualTo(Bo));

        Play(duel, Card(502, Element.Water, 7), Card(503, Element.Water, 7));
        Assert.That(duel.LastRound!.Winner, Is.Null);
    }

    [Test]
    public void AChoiceStaysHidden_AndTheRoundWaitsForBoth()
    {
        var duel = Seated();
        duel.Pick(Ann, duel.Player(Ann)!.Hand[0].Id, Then);

        Assert.That(duel.LastRound, Is.Null);
        Assert.Throws<DomainException>(() => duel.Pick(Ann, duel.Player(Ann)!.Hand[1].Id, Then));
        Assert.Throws<DomainException>(() => duel.Pick(Bo, -5, Then));
    }

    [Test]
    public void ASet_IsThreeColours_OfOneElement_OrOneOfEach()
    {
        DuelCard[] same = [Card(1, Element.Fire, 2, CardColour.Red), Card(2, Element.Fire, 3, CardColour.Blue), Card(3, Element.Fire, 4, CardColour.Green)];
        DuelCard[] each = [Card(1, Element.Fire, 2, CardColour.Red), Card(2, Element.Water, 3, CardColour.Blue), Card(3, Element.Snow, 4, CardColour.Green)];
        DuelCard[] colourTwice = [each[0], each[1], Card(3, Element.Snow, 4, CardColour.Red)];
        DuelCard[] twoElements = [same[0], same[1], each[1] with { Colour = CardColour.Green }];

        Assert.Multiple(() =>
        {
            Assert.That(Duel.SetIn(same), Has.Count.EqualTo(3));
            Assert.That(Duel.SetIn(each), Has.Count.EqualTo(3));
            Assert.That(Duel.SetIn(colourTwice), Is.Empty);
            Assert.That(Duel.SetIn(twoElements), Is.Empty);
        });
    }

    [Test]
    public void TheFirstWithASet_Wins()
    {
        var duel = Seated();
        Play(duel, Card(500, Element.Fire, 9, CardColour.Red), Card(501, Element.Fire, 2));
        Play(duel, Card(502, Element.Fire, 9, CardColour.Blue), Card(503, Element.Fire, 2));
        Assert.That(duel.Over, Is.False);
        Play(duel, Card(504, Element.Fire, 9, CardColour.Green), Card(505, Element.Fire, 2));

        Assert.Multiple(() =>
        {
            Assert.That(duel.Winner, Is.EqualTo(Ann));
            Assert.That(duel.WinningSet, Has.Count.EqualTo(3));
            Assert.Throws<DomainException>(() => duel.Pick(Ann, duel.Player(Ann)!.Hand[0].Id, Then));
        });
    }

    [Test]
    public void WhenTimeIsUp_ACardIsChosenForWhoeverHasNot_AndALateCardLosesTheRound()
    {
        var duel = Seated();
        duel.Pick(Ann, Give(duel, Ann, Card(500, Element.Snow, 2)), Then);

        duel.Hurry(Then.AddSeconds(19));
        Assert.That(duel.LastRound, Is.Null);
        duel.Hurry(Then + Duel.PickWithin + Duel.Grace);

        Assert.Multiple(() =>
        {
            Assert.That(duel.Round, Is.EqualTo(2));
            Assert.That(duel.LastRound!.Winner, Is.EqualTo(Ann), "Bo's card came late: Ann's snow 2 takes the round");
            Assert.That((duel.LastRound.First.Late, duel.LastRound.Second.Late), Is.EqualTo((false, true)));
        });

        duel.Hurry(duel.Deadline + Duel.Grace);

        Assert.That(duel.LastRound!.Winner, Is.Null, "both late: nobody takes it");
    }

    [Test]
    public void TheSensei_IsNotBeaten_ByLettingTheClockRunOut()
    {
        var duel = Seated(DuelKind.Sensei, seed: 5);

        for (var round = 0; round < 50 && !duel.Over; round++)
        {
            duel.Hurry(duel.Deadline + Duel.Grace);
            Assert.That(duel.LastRound!.Winner, Is.EqualTo(Bo), $"round {round + 1}");
        }

        Assert.That(duel.Winner, Is.EqualTo(Bo));
    }

    [Test]
    public void ACardChosenJustAfterTheClock_WithinTheGrace_IsPlayedInItsRound()
    {
        var duel = Seated(DuelKind.Practice);
        var late = duel.Deadline + TimeSpan.FromSeconds(1);
        var card = duel.Player(Ann)!.Hand[0].Id;

        duel.Hurry(late);
        Assert.That(duel.LastRound, Is.Null, "the clock waits out the grace");
        duel.PickInTime(Ann, card, late);

        Assert.That((duel.Round, duel.LastRound!.First.Card.Id, duel.LastRound.First.Late), Is.EqualTo((2, card, false)));
    }

    [Test]
    public void ACardChosenAfterTheGrace_IsNotPlayedInTheNextRound()
    {
        var duel = Seated(DuelKind.Practice);
        var late = duel.Deadline + Duel.Grace + TimeSpan.FromSeconds(1);
        var card = duel.Player(Ann)!.Hand[0].Id;

        duel.PickInTime(Ann, card, late);

        Assert.Multiple(() =>
        {
            Assert.That(duel.Round, Is.EqualTo(2), "one round, played out of time, and no more");
            Assert.That(duel.LastRound!.First.Late, Is.True);
            Assert.That(duel.Player(Ann)!.Picked, Is.Null);
        });
    }

    [Test]
    public void ARaiseAndALower_CountOnTheNextCard()
    {
        var duel = Seated();
        Play(duel, Card(500, Element.Fire, 10, power: CardPower.Raise), Card(501, Element.Fire, 2));
        Play(duel, Card(502, Element.Fire, 5), Card(503, Element.Fire, 6));
        Assert.That(duel.LastRound!.Winner, Is.EqualTo(Ann));

        Play(duel, Card(504, Element.Fire, 10, power: CardPower.Lower), Card(505, Element.Fire, 2));
        Play(duel, Card(506, Element.Fire, 5), Card(507, Element.Fire, 6));
        Assert.That(duel.LastRound!.Winner, Is.EqualTo(Ann));
    }

    [Test]
    public void LowWins_GivesEqualElementsToTheLowerNumber_AndTheWinnersCardCountsTwoLower_ForOneRound()
    {
        var duel = Seated();
        Play(duel, Card(500, Element.Fire, 10, power: CardPower.LowWins), Card(501, Element.Fire, 2));
        Assert.That((duel.LowWins, duel.Player(Ann)!.Bonus), Is.EqualTo((true, -2)));

        // Ann's water 5 counts 3, lower than Bo's 4.
        Play(duel, Card(502, Element.Water, 5), Card(503, Element.Water, 4));
        Assert.That(duel.LastRound!.Winner, Is.EqualTo(Ann));
        Assert.That(duel.LowWins, Is.False);

        Play(duel, Card(504, Element.Water, 3), Card(505, Element.Water, 8));
        Assert.That(duel.LastRound!.Winner, Is.EqualTo(Bo));
    }

    [Test]
    public void Change_RunsTheCircleBackwards_AndTheWinnersCardCountsTwoHigher_ForOneRound()
    {
        var duel = Seated();
        Play(duel, Card(500, Element.Fire, 10, power: CardPower.Change), Card(501, Element.Fire, 2));
        Assert.That((duel.Changed, duel.Player(Ann)!.Bonus), Is.EqualTo((true, 2)));

        // Backwards: fire beats water, water beats snow, snow beats fire.
        Play(duel, Card(502, Element.Fire, 3), Card(503, Element.Water, 8));
        Assert.That(duel.LastRound!.Winner, Is.EqualTo(Ann));
        Assert.That(duel.LastRound.First.Element, Is.EqualTo(Element.Fire), "a card keeps its element");
        Assert.That(duel.Changed, Is.False);

        Play(duel, Card(504, Element.Fire, 3), Card(505, Element.Water, 8));
        Assert.That(duel.LastRound!.Winner, Is.EqualTo(Bo));
    }

    [Test]
    public void Block_BarsTheElementThatBeatsTheWinningCard_ForOneRound()
    {
        var duel = Seated();
        Play(duel, Card(500, Element.Fire, 10, power: CardPower.Block), Card(501, Element.Fire, 2));

        Assert.That(duel.Player(Bo)!.Barred, Is.EqualTo(Element.Water));
        var barred = Give(duel, Bo, Card(502, Element.Water, 4));
        Assert.Throws<DomainException>(() => duel.Pick(Bo, barred, Then));
    }

    [Test]
    public void Discard_ThrowsAwayTheWonCardThatBringsTheOpponentClosestToASet()
    {
        var duel = Seated();
        Play(duel, Card(500, Element.Snow, 2), Card(501, Element.Fire, 9, CardColour.Red));
        Play(duel, Card(502, Element.Snow, 2), Card(503, Element.Fire, 9, CardColour.Blue));
        Play(duel, Card(504, Element.Fire, 2), Card(505, Element.Water, 9, CardColour.Red));

        // Red fire and blue fire want a fire of a third colour, blue fire and red water a snow: without the blue fire, the
        // two red cards can't be finished at all.
        Play(duel, Card(506, Element.Water, 10, power: CardPower.Discard), Card(507, Element.Water, 2));

        Assert.That(duel.Player(Bo)!.Won.Select(c => c.Id), Is.EqualTo(new[] { 501, 505 }));
    }

    [Test]
    public void Wipe_ThrowsAwayTheOpponentsWonCardsOfItsColour()
    {
        var duel = Seated();
        Play(duel, Card(500, Element.Fire, 2), Card(501, Element.Water, 5, CardColour.Blue));
        Play(duel, Card(502, Element.Snow, 2), Card(503, Element.Fire, 5, CardColour.Red));

        Play(duel, Card(504, Element.Water, 10, CardColour.Blue, CardPower.Wipe), Card(505, Element.Water, 2));

        Assert.That(duel.Player(Bo)!.Won.Select(c => c.Id), Is.EqualTo(new[] { 503 }));
    }

    [Test]
    public void LeavingAMatDuelBeforeRoundThree_CallsItOff_WithNoWinner()
    {
        var duel = Seated();
        Play(duel, Card(500, Element.Fire, 5), Card(501, Element.Fire, 5));

        duel.Leave(Ann, Then);

        Assert.Multiple(() =>
        {
            Assert.That(duel.Over, Is.True);
            Assert.That(duel.CalledOff, Is.True);
            Assert.That(duel.Winner, Is.Null);
        });
    }

    [Test]
    public void LeavingADuelFromRoundThree_GivesItToTheOther()
    {
        var duel = Seated();
        Play(duel, Card(500, Element.Fire, 5), Card(501, Element.Fire, 5));
        Play(duel, Card(502, Element.Fire, 5), Card(503, Element.Fire, 5));

        duel.Leave(Ann, Then);

        Assert.That((duel.Winner, duel.CalledOff), Is.EqualTo((Bo, false)));
    }

    [TestCase(DuelKind.Practice)]
    [TestCase(DuelKind.Sensei)]
    public void LeavingADuelWithTheComputer_AtOnce_GivesItToTheComputer(DuelKind kind)
    {
        var duel = Seated(kind);

        duel.Leave(Ann, Then);

        Assert.That((duel.Winner, duel.CalledOff, duel.Counts), Is.EqualTo((Bo, false, true)));
    }

    [Test]
    public void AMatDuelWon_CountsOnlyWhenItLastedLongEnough()
    {
        // Three rounds Ann wins with red, blue and green fire, the last at the time given.
        static Duel WonAt(DateTimeOffset end)
        {
            var duel = Seated();
            Play(duel, Card(500, Element.Fire, 9, CardColour.Red), Card(501, Element.Fire, 2));
            Play(duel, Card(502, Element.Fire, 9, CardColour.Blue), Card(503, Element.Fire, 2));
            duel.Pick(Ann, Give(duel, Ann, Card(504, Element.Fire, 9, CardColour.Green)), end);
            duel.Pick(Bo, Give(duel, Bo, Card(505, Element.Fire, 2)), end);
            return duel;
        }

        var quick = WonAt(Then + Duel.MatCountsAfter - TimeSpan.FromSeconds(1));
        var lasting = WonAt(Then + Duel.MatCountsAfter);

        Assert.Multiple(() =>
        {
            Assert.That((quick.Winner, quick.Counts), Is.EqualTo((Ann, false)));
            Assert.That((lasting.Winner, lasting.Counts), Is.EqualTo((Ann, true)));
        });
    }

    [Test]
    public void AMatDuelLeftFromRoundThree_CountsOnlyWhenItLastedLongEnough()
    {
        var duel = Seated();
        Play(duel, Card(500, Element.Fire, 5), Card(501, Element.Fire, 5));
        Play(duel, Card(502, Element.Fire, 5), Card(503, Element.Fire, 5));

        duel.Leave(Ann, Then + TimeSpan.FromSeconds(10));

        Assert.That((duel.Winner, duel.Counts), Is.EqualTo((Bo, false)));
    }

    [Test]
    public void APracticeDuelsFirstRound_GivesTimeToReadTheFirstDuelsWords()
    {
        var duel = Seated(DuelKind.Practice);

        Assert.That(duel.Deadline, Is.EqualTo(Then + Duel.FirstPracticePickWithin));
        duel.Pick(Ann, duel.Player(Ann)!.Hand[0].Id, Then);
        Assert.That(duel.Deadline, Is.EqualTo(Then + Duel.PickWithin));
    }

    [Test]
    public void ThePracticeStudent_AnswersAtOnce()
    {
        var duel = Seated(DuelKind.Practice);

        duel.Pick(Ann, duel.Player(Ann)!.Hand[0].Id, Then);

        Assert.That(duel.Round, Is.EqualTo(2));
    }

    // How often a player wins against the Student and the Sensei, over many seeded duels: a player who plays sensibly
    // (DuelBrain.Sensible, as the computer does) and one who plays any card they may.
    [TestCase(DuelKind.Practice, true, 0.48, 0.60)]
    [TestCase(DuelKind.Practice, false, 0.30, 0.42)]
    [TestCase(DuelKind.Sensei, true, 0.20, 0.31)]
    [TestCase(DuelKind.Sensei, false, 0.09, 0.18)]
    public void TheComputer_IsBeatenAsOftenAsItShouldBe(DuelKind kind, bool sensible, double least, double most)
    {
        const int Duels = 2000;
        var random = new Random(7);
        var chooser = new Random(8);
        var won = 0;
        var rounds = 0;
        for (var n = 0; n < Duels; n++)
        {
            var duel = new Duel(kind, random.Next);
            duel.Join(Ann, "Ann", Then);
            duel.Join(Bo, "Bo", Then, computer: true);
            while (!duel.Over && duel.Round < 200)
            {
                var ann = duel.Player(Ann)!;
                var may = ann.Hand.Where(ann.May).ToList();
                var card = sensible ? DuelBrain.Sensible(duel, ann) : may[chooser.Next(may.Count)];
                duel.Pick(Ann, card.Id, Then);
            }

            won += duel.Winner == Ann ? 1 : 0;
            rounds += duel.Round - 1;
        }

        var share = won / (double)Duels;
        Assert.That(share, Is.InRange(least, most), $"won {share:P1} in {rounds / (double)Duels:F1} rounds a duel");
    }

    [TestCase(0, null)]
    [TestCase(5, "White")]
    [TestCase(40, "Blue")]
    [TestCase(76, "Brown")]
    [TestCase(200, "Brown")]
    public void Belts_UpToBrown_AreEarnedByWins(int wins, string? belt) => Assert.That(Belt.Of(wins, ninja: false), Is.EqualTo(belt));

    [TestCase(0, "White", 5)]
    [TestCase(5, "Yellow", 13)]
    [TestCase(40, "Red", 52)]
    [TestCase(75, "Brown", 76)]
    public void TheNextBelt_IsTheNextByWins(int wins, string next, int at) => Assert.That(Belt.Next(wins), Is.EqualTo((next, at)));

    [Test]
    public void TheBlackBelt_IsTheSenseisToGive_AndHeTakesOnlyBrownBelts() =>
        Assert.Multiple(() =>
        {
            Assert.That(Belt.Next(76), Is.Null, "no number of wins earns black");
            Assert.That(Belt.Of(3, ninja: true), Is.EqualTo(Belt.Black));
            Assert.That(Belt.MayChallengeSensei(75, ninja: false), Is.False);
            Assert.That(Belt.MayChallengeSensei(76, ninja: false), Is.True);
            Assert.That(Belt.MayChallengeSensei(0, ninja: true), Is.True);
        });
}
