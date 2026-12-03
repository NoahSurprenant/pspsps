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

    [TestCase(Element.Fire, Element.Leaf)]
    [TestCase(Element.Leaf, Element.Water)]
    [TestCase(Element.Water, Element.Fire)]
    public void TheElements_BeatEachOtherInACircle_WhateverTheNumbers(Element winner, Element loser)
    {
        var duel = Seated();

        Play(duel, Card(500, winner, 2), Card(501, loser, 12));

        Assert.That(duel.LastRound!.Winner, Is.EqualTo(Ann));
        Assert.That(duel.Player(Ann)!.Won.Select(c => c.Id), Is.EqualTo(new[] { 500 }));
        Assert.That(duel.Player(Ann)!.Hand, Has.Count.EqualTo(5));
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
    public void WhenTimeIsUp_CardsAreChosenForWhoeverHasNot()
    {
        var duel = Seated();

        duel.Hurry(Then.AddSeconds(19));
        Assert.That(duel.LastRound, Is.Null);
        duel.Hurry(Then.AddSeconds(20));

        Assert.That(duel.Round, Is.EqualTo(2));
    }

    [Test]
    public void ASet_IsThreeColours_OfOneElement_OrOneOfEach()
    {
        DuelCard[] same = [Card(1, Element.Fire, 2, CardColour.Red), Card(2, Element.Fire, 3, CardColour.Blue), Card(3, Element.Fire, 4, CardColour.Green)];
        DuelCard[] each = [Card(1, Element.Fire, 2, CardColour.Red), Card(2, Element.Water, 3, CardColour.Blue), Card(3, Element.Leaf, 4, CardColour.Green)];
        DuelCard[] colourTwice = [each[0], each[1], Card(3, Element.Leaf, 4, CardColour.Red)];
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
    public void LowWins_Change_AndBlock_RuleTheNextRoundOnly()
    {
        var duel = Seated();
        Play(duel, Card(500, Element.Fire, 10, power: CardPower.LowWins), Card(501, Element.Fire, 2));
        Play(duel, Card(502, Element.Water, 3), Card(503, Element.Water, 8));
        Assert.That(duel.LastRound!.Winner, Is.EqualTo(Ann));
        Assert.That(duel.LowWins, Is.False);

        Play(duel, Card(504, Element.Fire, 10, power: CardPower.Change), Card(505, Element.Fire, 2));
        // Water turns to fire, fire to leaf: Ann's water now beats Bo's fire turned leaf.
        Play(duel, Card(506, Element.Water, 3), Card(507, Element.Fire, 8));
        Assert.That(duel.LastRound!.Winner, Is.EqualTo(Ann));

        Play(duel, Card(508, Element.Fire, 10, power: CardPower.Block), Card(509, Element.Fire, 2));
        Assert.That(duel.Player(Bo)!.Barred, Is.EqualTo(Element.Leaf));
        var barred = Give(duel, Bo, Card(510, Element.Leaf, 4));
        Assert.Throws<DomainException>(() => duel.Pick(Bo, barred, Then));
    }

    [Test]
    public void DiscardAndWipe_ThrowAwayTheOpponentsWonCards()
    {
        var duel = Seated();
        Play(duel, Card(500, Element.Fire, 2), Card(501, Element.Water, 5, CardColour.Blue));
        Play(duel, Card(502, Element.Water, 10, power: CardPower.Discard), Card(503, Element.Water, 2));
        // Water beats fire: the discard takes a fire card from Bo, who holds none, and leaves the water one.
        Assert.That(duel.Player(Bo)!.Won, Has.Count.EqualTo(1));

        Play(duel, Card(504, Element.Water, 10, CardColour.Blue, CardPower.Wipe), Card(505, Element.Water, 2));

        Assert.That(duel.Player(Bo)!.Won, Is.Empty);
    }

    [Test]
    public void LeavingADuelGoing_GivesItToTheOther()
    {
        var duel = Seated();

        duel.Leave(Ann);

        Assert.That(duel.Winner, Is.EqualTo(Bo));
    }

    [Test]
    public void ThePracticeStudent_AnswersAtOnce()
    {
        var duel = Seated(DuelKind.Practice);

        duel.Pick(Ann, duel.Player(Ann)!.Hand[0].Id, Then);

        Assert.That(duel.Round, Is.EqualTo(2));
    }

    [Test]
    public void TheSensei_CannotBeBeaten_WithoutTheBlackBelt()
    {
        var duel = Seated(DuelKind.Sensei, seed: 5);

        for (var round = 0; round < 30 && !duel.Over; round++)
        {
            var ann = duel.Player(Ann)!;
            duel.Pick(Ann, ann.Hand.First(ann.May).Id, Then, senseiUnbeatable: true);
            Assert.That(duel.LastRound!.Winner, Is.Not.EqualTo(Ann), $"round {round + 1}");
        }

        Assert.That(duel.Winner, Is.EqualTo(Bo));
    }

    [TestCase(0, null, "White", 5)]
    [TestCase(5, "White", "Yellow", 13)]
    [TestCase(40, "Blue", "Red", 52)]
    [TestCase(87, "Brown", "Black", 88)]
    public void Belts_AreEarnedByWins(int wins, string? belt, string next, int at)
    {
        Assert.Multiple(() =>
        {
            Assert.That(Belt.Of(wins), Is.EqualTo(belt));
            Assert.That(Belt.Next(wins), Is.EqualTo((next, at)));
        });
    }

    [Test]
    public void TheBlackBelt_IsTheLast() =>
        Assert.Multiple(() =>
        {
            Assert.That(Belt.Of(200), Is.EqualTo("Black"));
            Assert.That(Belt.Next(88), Is.Null);
            Assert.That(Belt.IsBlack(87), Is.False);
        });
}
