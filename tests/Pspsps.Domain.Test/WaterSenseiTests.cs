using Pspsps.Domain.Dojo;
using Pspsps.Domain.Players;
using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Test;

/// <summary>
/// The Sensei at Cascade Run: a computer racer with fixed rules, taking a step at a time on his own clock, who always gets to
/// the gong first when rigged; and the water gem a cat with the whole water suit earns by beating him.
/// </summary>
public sealed class WaterSenseiTests
{
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Sensei = Guid.NewGuid();
    private static readonly DateTimeOffset Then = new(2026, 12, 20, 12, 0, 0, TimeSpan.Zero);

    /// <summary>The far bank comes into sight with the ninth fall: the soonest any cat can ring the gong.</summary>
    private static readonly DateTimeOffset GongInSight =
        Then + CascadeRun.FirstFallAfter + (CascadeRun.FallEvery * (CascadeRun.GongRow - CascadeRun.WindowRows)) + CascadeRun.Grace;

    // Ann in seat 0 (column 2), the Sensei in seat 1 (column 4).
    private static CascadeRun Against(
        bool rigged, Func<int, int> random, Func<int, int, CascadeStone>? course = null, Func<int, int, CascadeCard>? deal = null)
    {
        var game = new CascadeRun(2, random, course, deal, rigged);
        game.Join(Ann, "Ann", Then);
        game.Join(Sensei, "Sensei", Then, computer: true);
        return game;
    }

    private static CascadeCard Card(Element element, int value) => new(0, element, value, Power: false);

    private static CascadeCard Power() => new(0, Element.Water, 0, Power: true);

    private static CascadeStone Stone(Element element, int size) => new(element, size);

    private static CascadeCat Him(CascadeRun game) => game.Cat(Sensei)!;

    // The cards floating past the Sensei at the start, by what they are.
    private static int IdOf(CascadeRun game, Func<CascadeCard, bool> which) =>
        game.StreamOf(Sensei, Then).Select(floating => floating.Card).First(which).Id;

    [Test]
    public void HeJoinsAsTheComputer_AndWaitsAMomentBeforeHisFirstStep_ThenThrowsAndStepsByHisRules()
    {
        // Every stone a small fire obstacle; his stream a fire 5 (which would only grow one), then a water 3, which clears.
        var game = Against(
            rigged: false, new Random(1).Next, (_, _) => Stone(Element.Fire, 1),
            (seat, n) => seat == 1 && n == 1 ? Card(Element.Water, 3) : Card(seat == 1 ? Element.Fire : Element.Snow, 5));

        game.Flow(Then + CascadeRun.ComputerStartsAfter - TimeSpan.FromMilliseconds(1));
        var waited = game.LastThrow;
        game.Flow(Then + CascadeRun.ComputerStartsAfter);
        var thrown = game.LastThrow;
        game.Flow(Then + CascadeRun.ComputerStartsAfter + CascadeRun.ComputerStepsAfter + CascadeRun.ComputerTakesUpTo);

        Assert.Multiple(() =>
        {
            Assert.That((Him(game).Computer, game.Cat(Ann)!.Computer), Is.EqualTo((true, false)));
            Assert.That(waited, Is.Null, "nothing before his first step");
            Assert.That(thrown, Is.Not.Null);
            Assert.That((thrown!.Seat, thrown.Card.Element, thrown.Card.Value), Is.EqualTo((1, Element.Water, 3)), "the card that clears, never the one that grows it");
            Assert.That((thrown.Row, thrown.Column, thrown.Outcome), Is.EqualTo((1, 4, CascadeOutcome.Cleared)), "straight ahead");
            Assert.That((Him(game).Row, Him(game).Column), Is.EqualTo((1, 4)), "then onto it, his next step");
        });
    }

    [Test]
    public void HeStepsOntoAClearStoneAhead_StraightAheadFirst_ThenTheOneNearerTheMiddle()
    {
        // Row 1: clear either side of his column, an obstacle straight ahead of him.
        var game = Against(rigged: false, new Random(1).Next, (row, column) => row == 1 && column != 4 ? CascadeStone.Clear : Stone(Element.Snow, 3));
        var straight = Against(rigged: false, new Random(1).Next, (_, _) => CascadeStone.Clear);

        Assert.Multiple(() =>
        {
            Assert.That(CascadeSenseiBrain.Ahead(game, Him(game)), Is.EqualTo(new[] { (1, 4), (1, 3), (1, 5) }));
            Assert.That(CascadeSenseiBrain.Choose(game, Him(game), Then), Is.EqualTo(new CascadeChoice(1, 3)), "nearer the middle column");
            Assert.That(CascadeSenseiBrain.Choose(straight, Him(straight), Then), Is.EqualTo(new CascadeChoice(1, 4)));
        });
    }

    [Test]
    public void HeNeverThrowsACardThatGrowsOrIsTooLow_AndThrowsAPowerCardWhenBlocked()
    {
        // Every stone a large fire obstacle: a fire card grows it, a water 5 is too low; the power card clears them all.
        var game = Against(
            rigged: false, new Random(1).Next, (_, _) => Stone(Element.Fire, 3),
            (seat, n) => seat == 1 && n == 2 ? Power() : Card(n == 0 ? Element.Fire : Element.Water, n == 0 ? 12 : 5));
        var power = IdOf(game, card => card.Power);

        Assert.That(CascadeSenseiBrain.Choose(game, Him(game), Then), Is.EqualTo(new CascadeChoice(0, 4, power)));
    }

    [Test]
    public void BlockedAhead_HeStepsSideways_OntoAStoneWithAWayOn_OrWaits()
    {
        // Row 1 all large water obstacles but column 6, clear: from the bank's column 5 there is a way on, from 3 none.
        var game = Against(
            rigged: false, new Random(1).Next, (row, column) => row == 1 && column == 6 ? CascadeStone.Clear : Stone(Element.Water, 3),
            (_, _) => Card(Element.Fire, 3));
        var walled = Against(rigged: false, new Random(1).Next, (_, _) => Stone(Element.Water, 3), (_, _) => Card(Element.Fire, 3));

        Assert.Multiple(() =>
        {
            Assert.That(CascadeSenseiBrain.Choose(game, Him(game), Then), Is.EqualTo(new CascadeChoice(0, 5)));
            Assert.That(CascadeSenseiBrain.Choose(walled, Him(walled), Then), Is.Null, "nothing to do: he waits");
            Assert.That(CascadeSenseiBrain.Choose(game, Him(game), Then, aside: false), Is.Null, "rigged, he never steps aside: his way ahead is cleared");
        });
    }

    [Test]
    public void Rigged_HeAlwaysHasTheCardThatClears_AndStepsOntoTheStoneHeClearsAtOnce()
    {
        // Every stone a large fire obstacle, and his stream only snow 2s, which clear nothing.
        var game = Against(rigged: true, new Random(2).Next, (_, _) => Stone(Element.Fire, 3), (_, _) => Card(Element.Snow, 2));

        game.Flow(Then + CascadeRun.ComputerStartsAfter);
        var first = game.LastThrow;
        var stepped = (Him(game).Row, Him(game).Column);

        Assert.Multiple(() =>
        {
            Assert.That(first, Is.Not.Null);
            Assert.That((first!.Card.Element, first.Outcome), Is.EqualTo((Element.Water, CascadeOutcome.Cleared)));
            Assert.That(first.Card.Value, Is.InRange(10, 12), "high enough for a large obstacle");
            Assert.That(stepped, Is.EqualTo((1, 4)), "onto it in the same step: no cat takes it first");
            Assert.That(game.StreamOf(Ann, Then).Select(f => f.Card.Value), Has.All.EqualTo(2), "only his stream changes");
        });
    }

    [Test]
    public void Rigged_OtherCatsCardsStopShortOfALargeObstacle_WithoutPowerCards()
    {
        // Ann is dealt power cards and 12s; the course is clear everywhere.
        var game = Against(rigged: true, new Random(3).Next, (_, _) => CascadeStone.Clear, (seat, n) => seat == 0 && n % 2 == 0 ? Power() : Card(Element.Fire, 12));
        var fair = Against(rigged: false, new Random(3).Next, (_, _) => CascadeStone.Clear, (seat, n) => seat == 0 && n % 2 == 0 ? Power() : Card(Element.Fire, 12));
        var hers = game.StreamOf(Ann, Then).Select(f => f.Card).ToList();
        var his = game.StreamOf(Sensei, Then).Select(f => f.Card).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(hers.Select(card => (card.Power, card.Value <= CascadeRun.RiggedCatsHighest)), Has.All.EqualTo((false, true)));
            Assert.That(his.Select(card => card.Value), Has.All.EqualTo(12), "his own are as dealt");
            Assert.That(fair.StreamOf(Ann, Then).Count(f => f.Card.Power), Is.GreaterThan(0), "fair, as dealt");
        });
    }

    // A cat as quick as can be against him rigged: its best card for the stone every time, a step every tenth of a second,
    // onto any clear stone in front of him it can reach. It never stands on the river's last row, so he still rings the gong,
    // a moment after it comes into sight (each race a different moment).
    [Test]
    public void Rigged_HeRingsTheGongFirst_EvenAgainstTheQuickestCat_AMomentAfterItComesIntoSight()
    {
        var ended = new HashSet<DateTimeOffset>();
        for (var n = 0; n < 100; n++)
        {
            var elements = new[] { Element.Fire, Element.Water, Element.Snow };
            var game = Against(rigged: true, new Random(100 + n).Next, deal: (seat, k) => seat == 0 ? Card(elements[k % 3], 12) : Card(Element.Snow, 2));
            var furthest = 0;
            var smallOnTheLastRow = false;
            PlayOut(game, now =>
            {
                furthest = Math.Max(furthest, game.Cat(Ann)!.Row);
                smallOnTheLastRow |= Enumerable.Range(0, CascadeRun.Columns).Any(c => game.StoneAt(CascadeRun.GongRow - 1, c) is { IsClear: false, Size: < 3 });
                return Quickest(game, now);
            }, _ => TimeSpan.FromMilliseconds(100));
            var swept = game.Cat(Ann)!.Swept;
            Assert.Multiple(() =>
            {
                Assert.That(game.Winner, Is.EqualTo(Sensei), $"race {n}");
                Assert.That(furthest, Is.LessThan(CascadeRun.GongRow - 1), $"race {n}: she never stood on the last row");
                Assert.That(smallOnTheLastRow, Is.False, $"race {n}: the last row is all large obstacles");
            });

            // A race she was swept out of ended there; every other he ends at the gong.
            if (swept)
            {
                continue;
            }

            ended.Add(game.EndedAt ?? Then);
            Assert.Multiple(() =>
            {
                Assert.That(Him(game).Row, Is.EqualTo(CascadeRun.GongRow), $"race {n}");
                Assert.That(
                    game.EndedAt, Is.InRange(GongInSight + CascadeRun.RiggedSeesAfter, GongInSight + CascadeRun.RiggedSeesAfter + CascadeRun.ComputerTakesUpTo),
                    $"race {n}: a moment after the far bank came into sight");
            });
        }

        Assert.That(ended, Has.Count.GreaterThan(20), "races to the gong, each ending a different moment");
    }

    // How often a cat beats the Sensei at Cascade Run when he races fair (the cat owns the whole water suit), over many
    // seeded races: a cat that races sensibly (by his own rules, a step every 0.6 to 1.6 seconds), and a careless one (a
    // stone ahead at random, any card of the element that beats it whatever its number, a step every 1 to 2.5 seconds).
    [TestCase(true, 0.35, 0.65)]
    [TestCase(false, 0.15, 0.42)]
    public void Fair_HeIsBeatenAsOftenAsHeShouldBe(bool sensible, double least, double most)
    {
        const int Races = 2000;
        var random = new Random(7);
        var chooser = new Random(8);
        var won = 0;
        for (var n = 0; n < Races; n++)
        {
            var game = Against(rigged: false, random.Next);
            PlayOut(game, now => sensible ? CascadeSenseiBrain.Choose(game, game.Cat(Ann)!, now) : Careless(game, chooser, now), _ => Reaction(chooser, sensible));
            won += game.Winner == Ann ? 1 : 0;
        }

        var share = won / (double)Races;
        Assert.That(share, Is.InRange(least, most), $"won {share:P1}");
    }

    [Test]
    public void AgainstHim_NoPlaceIsEverCounted_NorHisWin_AndACatThatLeavesLoses()
    {
        var chooser = new Random(10);
        var random = new Random(9);
        var game = Against(rigged: false, random.Next);
        for (var n = 0; n < 50 && game.Winner != Ann; n++)
        {
            game = Against(rigged: false, random.Next);
            PlayOut(game, now => CascadeSenseiBrain.Choose(game, game.Cat(Ann)!, now), _ => Reaction(chooser, sensible: true));
        }

        var left = Against(rigged: false, new Random(11).Next);
        left.Leave(Ann, Then);

        Assert.Multiple(() =>
        {
            Assert.That((game.Winner, game.Counts), Is.EqualTo(((Guid?)Ann, true)), "a race of over a minute, won");
            Assert.That(game.Places, Is.EqualTo(new[] { Ann, Sensei }));
            Assert.That(game.PlacesToCount, Is.Empty);
            Assert.That((left.State, left.Winner), Is.EqualTo((CascadeRunState.Over, (Guid?)Sensei)));
            Assert.That(left.PlacesToCount, Is.Empty);
        });
    }

    [Test]
    public void TheWaterGem_IsOnlyForACatWithTheWholeWaterSuit_AndEarnedOnce_BesideTheFireGem()
    {
        var player = Player.CreateGuest("Brook", FurColor.Grey, Then);
        for (var race = 0; race < 74; race++)
        {
            player.PlaceAtCascadeRun(1, cats: 2);
        }

        var short1 = Assert.Throws<DomainException>(() => player.EarnWaterGem(Then));
        player.PlaceAtCascadeRun(1, cats: 2);
        var outfit = player.OutfitVersion;
        var first = player.EarnWaterGem(Then);
        var again = player.EarnWaterGem(Then);
        var waterOnly = player.Gems;
        for (var game = 0; game < 37; game++)
        {
            player.PlaceAtFireStones(1, cats: 2);
        }

        player.EarnFireGem(Then);

        Assert.Multiple(() =>
        {
            Assert.That(short1?.Message, Does.Contain("whole water suit"), "74 wins of two: three pieces and 98% of the helmet");
            Assert.That((first, again), Is.EqualTo((true, false)));
            Assert.That(player.HasWaterGem, Is.True);
            Assert.That(waterOnly, Is.EqualTo(Player.WaterGem));
            Assert.That(player.Gems, Is.EqualTo("fire,water"), "both gems, fire first");
            Assert.That(player.Owns(ShopCatalog.AmuletId), Is.True, "the amulet comes with it for a cat that had none");
            Assert.That(player.Items.Count(i => i.ItemId == ShopCatalog.AmuletId), Is.EqualTo(1));
            Assert.That(player.OutfitVersion, Is.EqualTo(outfit + 2), "the amulet looks different: once for each gem");
            Assert.That((player.WaterWins, player.WaterSuitXp), Is.EqualTo((75, WaterSuit.Full)), "no water win nor suit points for it");
        });
    }

    [TestCase(false, false, false, null)]
    [TestCase(true, false, false, "fire")]
    [TestCase(false, true, false, "water")]
    [TestCase(true, true, false, "fire,water")]
    [TestCase(false, false, true, "snow")]
    [TestCase(true, false, true, "fire,snow")]
    [TestCase(true, true, true, "fire,water,snow")]
    public void TheGemsInAnAmulet_AreNamedFireThenWaterThenSnow(bool fire, bool water, bool snow, string? gems) =>
        Assert.That(Player.GemsOf(fire, water, snow), Is.EqualTo(gems));

    // The cat races the race out on its own clock (<choose> its step, if any, at a time; <wait> until its next), the Sensei
    // stepping on his; until it is over, or past the last row's fall.
    private static void PlayOut(CascadeRun game, Func<DateTimeOffset, CascadeChoice?> choose, Func<int, TimeSpan> wait)
    {
        var now = Then + TimeSpan.FromSeconds(1.2);
        var end = Then + TimeSpan.FromMinutes(3);
        for (var step = 0; game.State == CascadeRunState.Playing && now < end; step++)
        {
            game.Flow(now);
            if (game.State == CascadeRunState.Playing && !game.Cat(Ann)!.Out && choose(now) is { } choice)
            {
                if (choice.CardId is { } card)
                {
                    game.Throw(Ann, card, choice.Row, choice.Column, now);
                }
                else
                {
                    game.Move(Ann, choice.Row, choice.Column, now);
                }
            }

            now += wait(step);
        }
    }

    private static TimeSpan Reaction(Random chooser, bool sensible) =>
        TimeSpan.FromMilliseconds(sensible ? 600 + chooser.Next(1000) : 1000 + chooser.Next(1500));

    // A careless cat: onto a clear stone ahead at random when there is one; else at a blocked stone ahead at random, any card
    // of the element that beats it (whatever its number), or any card when it has none of that element.
    private static CascadeChoice? Careless(CascadeRun game, Random chooser, DateTimeOffset now)
    {
        var me = game.Cat(Ann)!;
        var ahead = CascadeSenseiBrain.Ahead(game, me);
        var clear = ahead.Where(at => game.StoneAt(at.Row, at.Column)!.IsClear && !game.Cats.Any(c => c != me && !c.Out && (c.Row, c.Column) == at)).ToList();
        if (clear.Count > 0)
        {
            var (row, column) = clear[chooser.Next(clear.Count)];
            return new CascadeChoice(row, column);
        }

        var blocked = ahead.Where(at => !game.StoneAt(at.Row, at.Column)!.IsClear).ToList();
        var cards = game.StreamOf(Ann, now).Select(floating => floating.Card).ToList();
        if (blocked.Count == 0 || cards.Count == 0)
        {
            return null;
        }

        var target = blocked[chooser.Next(blocked.Count)];
        var element = game.StoneAt(target.Row, target.Column)!.Element;
        var beating = cards.Where(card => !card.Power && DuelCard.BeatenBy(card.Element) == element).ToList();
        var from = beating.Count > 0 ? beating : cards;
        return new CascadeChoice(target.Row, target.Column, from[chooser.Next(from.Count)].Id);
    }

    // The quickest cat: onto a clear stone in front of the Sensei it can reach, row for row with him or ahead; else a power
    // card, or a step forward as his rules would take it.
    private static CascadeChoice? Quickest(CascadeRun game, DateTimeOffset now)
    {
        var me = game.Cat(Ann)!;
        var him = Him(game);
        foreach (var (row, column) in CascadeSenseiBrain.Ahead(game, him))
        {
            var reachable = row >= me.Row && Math.Abs(row - me.Row) <= 1 && Math.Abs(column - me.Column) <= 1 && (row, column) != (me.Row, me.Column);
            if (reachable && game.StoneAt(row, column) is { IsClear: true } && (him.Row, him.Column) != (row, column))
            {
                return new CascadeChoice(row, column);
            }
        }

        return CascadeSenseiBrain.Choose(game, me, now);
    }
}
