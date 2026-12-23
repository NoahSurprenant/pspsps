using Pspsps.Domain.Dojo;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Test;

/// <summary>The Sensei at Fire Stones: a computer player with fixed rules, who always holds the winning card when rigged.</summary>
public sealed class FireSenseiTests
{
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Sensei = Guid.NewGuid();
    private static readonly DateTimeOffset Then = new(2026, 12, 19, 12, 0, 0, TimeSpan.Zero);

    private static FireStones Against(bool rigged, Func<int, int> random, Func<IReadOnlyList<int>>? shuffles = null)
    {
        var game = new FireStones(2, random, shuffles, rigged);
        game.Join(Ann, "Ann", Then);
        game.Join(Sensei, "Sensei", Then, computer: true);
        return game;
    }

    private static DuelCard Card(int id, Element element, int value) => new(id, element, value, CardColour.Red);

    /// <summary>What winning the battle earns: a point in a duel; in an element's battle the winner only keeps its energy.</summary>
    private static int WinnersGain(FireBattle battle) => battle.Kind == FireBattleKind.Duel ? 1 : 0;

    private static void Hold(FireCat cat, params DuelCard[] cards)
    {
        var hand = (List<DuelCard>)cat.Hand;
        hand.Clear();
        hand.AddRange(cards);
    }

    [Test]
    public void HisHabit_IsLowSnowCards_AndHighFireAndWaterCards()
    {
        var game = Against(rigged: false, new Random(1).Next);
        var sensei = game.Cat(Sensei)!;
        Hold(sensei, Card(1, Element.Snow, 9), Card(2, Element.Snow, 3), Card(3, Element.Fire, 4), Card(4, Element.Fire, 11), Card(5, Element.Water, 7));

        Assert.Multiple(() =>
        {
            Assert.That(FireSenseiBrain.Habit(sensei, Element.Snow)?.Id, Is.EqualTo(2), "his lowest snow card");
            Assert.That(FireSenseiBrain.Habit(sensei, Element.Fire)?.Id, Is.EqualTo(4), "his highest fire card");
            Assert.That(FireSenseiBrain.Habit(sensei, Element.Water)?.Id, Is.EqualTo(5));
            Assert.That(FireSenseiBrain.Worth(sensei, Element.Snow), Is.EqualTo(3));
        });
    }

    [Test]
    public void HeWaitsAMoment_BeforeEachChoice_ThenPicksMovesAndPlaysByHisRules()
    {
        // Ann's spin is 1, the Sensei's 2: from 8 he reaches stone 10 (snow) or 6 (water). Every pick, his too, is the
        // first inner stone (and every card red: the only other draw of six).
        var spins = new Queue<int>([1, 2]);
        var rng = new Random(3);
        var game = Against(rigged: false, n => n == FireStones.InnerStones ? 0 : rng.Next(n), () => NumbersStartingWith(spins.Count > 0 ? spins.Dequeue() : 1));
        var sensei = game.Cat(Sensei)!;
        var ann = game.Cat(Ann)!;

        // Ann moves on 1 to stone 1, water: both play water.
        game.PickStone(Ann, 0, Then);
        game.Move(Ann, 1, Then);
        var hisCardAtOnce = sensei.Picked;
        Hold(ann, Card(901, Element.Water, 12), Card(902, Element.Water, 2), Card(903, Element.Water, 2), Card(904, Element.Water, 2), Card(905, Element.Water, 2));
        game.Pick(Ann, 901, Then);

        // His turn: he waits before picking a stone, and again before moving.
        var turnStarts = Then;
        var tooSoon = game.Hurry(turnStarts + FireStones.ComputerPicksAfter - TimeSpan.FromMilliseconds(1));
        game.Hurry(turnStarts + FireStones.ComputerPicksAfter);
        var picked = game.Phase;
        Hold(sensei, Card(1, Element.Snow, 3), Card(2, Element.Water, 9), Card(3, Element.Fire, 4), Card(4, Element.Fire, 5), Card(5, Element.Snow, 11));
        var notYet = game.Hurry(game.Deadline - TimeSpan.FromMilliseconds(1));
        game.Hurry(game.Deadline);

        Assert.Multiple(() =>
        {
            Assert.That(hisCardAtOnce, Is.Not.Null, "he chooses his card as the battle starts, not seeing hers");
            Assert.That(tooSoon, Is.False);
            Assert.That(picked, Is.EqualTo(FirePhase.Move));
            Assert.That(game.Spin, Is.EqualTo(2));
            Assert.That(notYet, Is.False);
            Assert.That(sensei.Stone, Is.EqualTo(6), "water, where his 9 counts, over snow, where his habit plays a 3");
            Assert.That((game.Battle, game.BattleElement), Is.EqualTo(((FireBattleKind?)FireBattleKind.Element, (Element?)Element.Water)));
            Assert.That(sensei.Picked?.Id, Is.EqualTo(2));
        });
    }

    [Test]
    public void OnTheAllElementsStone_HeChoosesTheElementWorthMostToHim()
    {
        var game = Against(rigged: false, new Random(5).Next);
        var sensei = game.Cat(Sensei)!;
        Hold(sensei, Card(1, Element.Snow, 12), Card(2, Element.Snow, 2), Card(3, Element.Fire, 6), Card(4, Element.Water, 5), Card(5, Element.Water, 4));

        Assert.Multiple(() =>
        {
            Assert.That(FireSenseiBrain.ElementFor(game, sensei), Is.EqualTo(Element.Fire), "fire 6 over water 5 and his low snow 2");
            Assert.That(FireSenseiBrain.Worth(game, sensei, 4), Is.EqualTo(6), "the all-elements stone is worth the best element");
            Assert.That(FireSenseiBrain.Worth(game, sensei, 0), Is.EqualTo(FireSenseiBrain.DuelWorth), "a card-duel stone");
        });
    }

    [Test]
    public void Rigged_HeWinsEveryBattle_AndEveryGame_WithCardsThatLookLikeAnyOthers()
    {
        var random = new Random(11);
        var chooser = new Random(12);
        var battles = 0;
        var cardsSeen = new List<DuelCard>();
        var hers = new List<DuelCard>();
        for (var n = 0; n < 200; n++)
        {
            var game = Against(rigged: true, random.Next);
            var last = 0;
            PlayOut(game, chooser, sensible: n % 2 == 0, battle =>
            {
                battles++;
                last = battle.Number;
                var herPlay = battle.Plays.Single(p => p.Seat == 0);
                var his = battle.Plays.Single(p => p.Seat == 1);
                cardsSeen.Add(his.Card);
                hers.Add(herPlay.Card);
                Assert.That((herPlay.Change, his.Change), Is.EqualTo((-1, WinnersGain(battle))), $"battle {battle.Number}: he wins it");
            });

            Assert.That(game.Winner, Is.EqualTo(Sensei), $"game {n}");
            Assert.That(game.Cat(Ann)!.Energy, Is.Zero);
            Assert.That(last, Is.EqualTo(FireStones.StartEnergy), "six battles, six points");
        }

        Assert.Multiple(() =>
        {
            Assert.That(battles, Is.EqualTo(200 * FireStones.StartEnergy));
            Assert.That(cardsSeen.Select(c => c.Value), Has.All.InRange(2, 12), "cards like anyone's");
            Assert.That(hers.Select(c => c.Value), Has.All.InRange(2, 11));
            Assert.That(cardsSeen.Select(c => c.Element).Distinct().Count(), Is.EqualTo(3));
        });
    }

    [Test]
    public void Rigged_TheOtherCatsCardsStopShortOfTheHighest()
    {
        var game = Against(rigged: true, new Random(2).Next);
        var fair = Against(rigged: false, new Random(2).Next);

        Assert.Multiple(() =>
        {
            Assert.That(game.Cat(Ann)!.Hand.Select(c => c.Value), Has.All.LessThan(12));
            Assert.That(game.Rigged && !fair.Rigged, Is.True);
        });
    }

    [Test]
    public void Rigged_ACardPlayedForTheCatOutOfTime_StillLosesToHis()
    {
        var game = Against(rigged: true, new Random(21).Next);
        game.PickStone(Ann, 0, Then);
        game.Move(Ann, game.Choices[0], Then);
        // On the all-elements stone, the element is chosen for her first.
        if (game.Phase == FirePhase.Element)
        {
            game.Hurry(game.Deadline + FireStones.Grace);
        }

        var hurried = game.Hurry(game.Deadline + FireStones.Grace);

        var plays = game.LastBattle!.Plays;
        Assert.Multiple(() =>
        {
            Assert.That(hurried, Is.True);
            Assert.That(plays.Single(p => p.Seat == 0), Has.Property(nameof(FirePlay.Late)).True.And.Property(nameof(FirePlay.Change)).EqualTo(-1));
            Assert.That(plays.Single(p => p.Seat == 1).Change, Is.EqualTo(WinnersGain(game.LastBattle!)), "he answers the card played for her, and wins");
        });
    }

    [Test]
    public void Fair_AndAtTheTables_A12IsDealt_AndHeNeverChangesACardInHisHand()
    {
        var random = new Random(31);
        var chooser = new Random(32);
        var dealt = new List<DuelCard>();
        var swapped = 0;
        for (var n = 0; n < 100; n++)
        {
            var game = Against(rigged: false, random.Next);
            var sensei = game.Cat(Sensei)!;
            var held = new HashSet<int>(sensei.Hand.Select(c => c.Id));
            PlayOut(game, chooser, sensible: true, battle =>
            {
                var his = battle.Plays.Single(p => p.Seat == 1).Card;
                swapped += held.Contains(his.Id) ? 0 : 1;
                dealt.AddRange(battle.Plays.Select(p => p.Card));
            }, after: () => held = [.. sensei.Hand.Select(c => c.Id)]);
        }

        // At a table of two cats (no computer), the hands dealt.
        var tableValues = Enumerable.Range(0, 400).SelectMany(_ =>
        {
            var deal = new FireStones(2, random.Next);
            deal.Join(Ann, "Ann", Then);
            deal.Join(Sensei, "Bo", Then);
            return deal.Cats.SelectMany(c => c.Hand).Select(c => c.Value);
        }).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(swapped, Is.Zero, "every card he played was in his hand as dealt");
            Assert.That(dealt.Select(c => c.Value), Does.Contain(12), "a 12 in a fair game against him");
            Assert.That(tableValues, Does.Contain(12), "a 12 at the tables");
        });
    }

    // How often a cat beats the Sensei at Fire Stones when he plays fair (the cat owns the whole fire suit), over many
    // seeded games: a cat that plays sensibly (its highest card of the element, its highest in a duel, moves where its cards
    // count most), and one that plays any card it may and moves either way. A tie after the turns wins nobody.
    [TestCase(true, 0.35, 0.65)]
    [TestCase(false, 0.15, 0.42)]
    public void Fair_HeIsBeatenAsOftenAsHeShouldBe(bool sensible, double least, double most)
    {
        const int Games = 2000;
        var random = new Random(7);
        var chooser = new Random(8);
        var won = 0;
        for (var n = 0; n < Games; n++)
        {
            var game = Against(rigged: false, random.Next);
            PlayOut(game, chooser, sensible, _ => { });
            won += game.Winner == Ann ? 1 : 0;
        }

        var share = won / (double)Games;
        Assert.That(share, Is.InRange(least, most), $"won {share:P1}");
    }

    [Test]
    public void ACatThatLeaves_LosesToHim_AndHisWinIsNeverCounted()
    {
        var game = Against(rigged: false, new Random(4).Next);

        game.Leave(Ann, Then);

        Assert.Multiple(() =>
        {
            Assert.That((game.State, game.Winner), Is.EqualTo((FireStonesState.Over, (Guid?)Sensei)));
            Assert.That(game.WinToCount, Is.Null);
            Assert.That(game.SecondsToCount, Is.Empty, "nobody is second to him");
        });
    }

    [Test]
    public void AWinOverHim_IsCountedHoweverQuick()
    {
        var random = new Random(9);
        var chooser = new Random(10);
        var game = Against(rigged: false, random.Next);
        // The first game she wins within a minute (by the clock the game is played on here: his waits).
        for (var n = 0; n < 500 && (game.Winner != Ann || game.Counts); n++)
        {
            game = Against(rigged: false, random.Next);
            PlayOut(game, chooser, sensible: true, _ => { });
        }

        Assert.Multiple(() =>
        {
            Assert.That((game.Winner, game.Counts), Is.EqualTo(((Guid?)Ann, false)), "a quick win over him");
            Assert.That(game.WinToCount, Is.EqualTo(Ann));
        });
    }

    [Test]
    public void TheAmulet_IsGivenOnce_NeverSold_AndWornAsACollar()
    {
        var player = Player.CreateGuest("Ember", FurColor.Grey, Then);
        player.EarnCoins(500);
        var shop = RoomCatalog.Find(RoomCatalog.ShopId)!;
        var before = Assert.Throws<DomainException>(() => player.Wear(ShopCatalog.AmuletId));
        var bought = Assert.Throws<DomainException>(() => player.Buy(ShopCatalog.AmuletId, shop, Then));

        var first = player.ReceiveAmulet(Then);
        var again = player.ReceiveAmulet(Then);
        player.Wear(ShopCatalog.AmuletId);

        Assert.Multiple(() =>
        {
            Assert.That(ShopCatalog.Find(ShopCatalog.AmuletId), Is.EqualTo(new ShopItem(ShopCatalog.AmuletId, "Amulet", ItemKind.Collar, 0, Earned: true)));
            Assert.That(before?.Message, Is.EqualTo(ShopCatalog.AmuletFromTheSensei));
            Assert.That(bought?.Message, Is.EqualTo(ShopCatalog.AmuletFromTheSensei));
            Assert.That((first, again), Is.EqualTo((true, false)));
            Assert.That(player.Items.Count(i => i.ItemId == ShopCatalog.AmuletId), Is.EqualTo(1));
            Assert.That(player.Collar, Is.EqualTo(ShopCatalog.AmuletId));
            Assert.That(player.Gems, Is.Null, "an empty socket");
            Assert.That(player.Coins, Is.EqualTo(500));
        });
    }

    [Test]
    public void TheFireGem_IsOnlyForACatWithTheWholeSuit_AndEarnedOnce()
    {
        var player = Player.CreateGuest("Ember", FurColor.Grey, Then);
        for (var game = 0; game < 36; game++)
        {
            player.PlaceAtFireStones(1, cats: 2);
        }

        var short1 = Assert.Throws<DomainException>(() => player.EarnFireGem(Then));
        player.PlaceAtFireStones(1, cats: 2);
        var outfit = player.OutfitVersion;
        var first = player.EarnFireGem(Then);
        var again = player.EarnFireGem(Then);

        Assert.Multiple(() =>
        {
            Assert.That(short1, Is.Not.Null, "36 wins of two cats: three pieces and 99% of the helmet");
            Assert.That((first, again), Is.EqualTo((true, false)));
            Assert.That(player.HasFireGem, Is.True);
            Assert.That(player.Gems, Is.EqualTo(Player.FireGem));
            Assert.That(player.Owns(ShopCatalog.AmuletId), Is.True, "the amulet comes with it for a cat that had none");
            Assert.That(player.OutfitVersion, Is.EqualTo(outfit + 1), "the amulet looks different: once");
            Assert.That((player.FireWins, player.FireSuitXp), Is.EqualTo((37, FireSuit.Full)), "no fire win nor suit points for it");
        });
    }

    // The cat plays the game out against the Sensei, who is waited for; <battled> sees each battle finished.
    private static void PlayOut(FireStones game, Random chooser, bool sensible, Action<FireBattle> battled, Action? after = null)
    {
        var now = Then;
        var seen = 0;
        for (var step = 0; step < 500 && game.State == FireStonesState.Playing; step++)
        {
            if (game.Phase != FirePhase.Battle && game.Turn == 1)
            {
                now = game.Deadline;
                game.Hurry(now);
            }
            else
            {
                Choose(game, chooser, sensible, now);
            }

            if (game.LastBattle is { } battle && battle.Number != seen)
            {
                seen = battle.Number;
                battled(battle);
            }

            after?.Invoke();
        }

        Assert.That(game.State, Is.EqualTo(FireStonesState.Over));
    }

    // The cat's choice now: its turn's stone, way, element, or its card in the battle.
    private static void Choose(FireStones game, Random chooser, bool sensible, DateTimeOffset now)
    {
        var me = game.Cat(Ann)!;
        switch (game.Phase)
        {
            case FirePhase.Stone:
                game.PickStone(Ann, chooser.Next(FireStones.InnerStones), now);
                break;
            case FirePhase.Move:
                game.Move(Ann, WayFor(game, me, chooser, sensible), now);
                break;
            case FirePhase.Element:
                var element = sensible
                    ? Enum.GetValues<Element>().OrderByDescending(e => Highest(me, e)?.Value ?? 0).First()
                    : (Element)chooser.Next(3);
                game.ChooseElement(Ann, element, now);
                break;
            case FirePhase.Opponent:
                game.ChooseOpponent(Ann, game.Opponents[0], now);
                break;
            default:
                game.Pick(Ann, CardFor(game, me, chooser, sensible).Id, now);
                break;
        }
    }

    // A sensible cat moves where its cards count most, on round the ring of equals.
    private static int WayFor(FireStones game, FireCat me, Random chooser, bool sensible)
    {
        var choices = game.Choices;
        if (!sensible)
        {
            return choices[chooser.Next(2)];
        }

        return Worth(game, me, choices[1]) > Worth(game, me, choices[0]) ? choices[1] : choices[0];
    }

    // A sensible cat plays its highest card of the element (its lowest when it holds none, which loses anyway), its highest in a duel.
    private static DuelCard CardFor(FireStones game, FireCat me, Random chooser, bool sensible)
    {
        var element = game.Battle == FireBattleKind.Element ? game.BattleElement : null;
        var ofElement = me.Hand.Where(c => c.Element == element).ToList();
        var mayPlay = ofElement.Count > 0 ? ofElement : [.. me.Hand];
        if (!sensible)
        {
            return mayPlay[chooser.Next(mayPlay.Count)];
        }

        return element is not null && ofElement.Count == 0 ? mayPlay.MinBy(c => c.Value)! : mayPlay.MaxBy(c => c.Value)!;
    }

    private static DuelCard? Highest(FireCat me, Element element) => me.Hand.Where(c => c.Element == element).MaxBy(c => c.Value);

    // What a stone is worth to a sensible cat: as to the Sensei, but its highest card of every element.
    private static int Worth(FireStones game, FireCat me, int stone)
    {
        var kind = FireStones.KindOf(stone);
        if (kind == FireStone.Duel || game.Cats.Any(c => c != me && !c.Out && c.Stone == stone))
        {
            return 6;
        }

        int Of(Element element) => Highest(me, element)?.Value ?? -5;
        return kind switch
        {
            FireStone.Fire => Of(Element.Fire),
            FireStone.Water => Of(Element.Water),
            FireStone.Snow => Of(Element.Snow),
            _ => Enum.GetValues<Element>().Max(Of),
        };
    }

    private static int[] NumbersStartingWith(int first) => [first, .. Enumerable.Range(1, 6).Where(n => n != first)];
}
