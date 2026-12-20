using Pspsps.Domain.Dojo;

namespace Pspsps.Domain.Test;

public sealed class CascadeRunTests
{
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Bo = Guid.NewGuid();
    private static readonly Guid Cy = Guid.NewGuid();
    private static readonly Guid Di = Guid.NewGuid();
    private static readonly Guid[] Everyone = [Ann, Bo, Cy, Di];
    private static readonly DateTimeOffset Then = new(2026, 1, 1, 12, 0, 0, TimeSpan.Zero);

    private static CascadeStone Small(Element element) => new(element, 1);

    private static CascadeCard Card(Element element, int value) => new(0, element, value, Power: false);

    private static readonly CascadeCard PowerCard = new(0, Element.Water, 0, Power: true);

    /// <summary>
    /// A table of <paramref name="seats"/> with every seat taken at <see cref="Then"/>: every stone of the river as
    /// <paramref name="course"/> lays it (else a small snow obstacle), every card as <paramref name="deal"/> deals it (else fire 12).
    /// </summary>
    private static CascadeRun Seated(int seats, Func<int, int, CascadeStone>? course = null, Func<int, int, CascadeCard>? deal = null)
    {
        var game = new CascadeRun(seats, new Random(7).Next, course ?? ((_, _) => Small(Element.Snow)), deal ?? ((_, _) => Card(Element.Fire, 12)));
        foreach (var cat in Everyone.Take(seats))
        {
            game.Join(cat, cat.ToString(), Then);
        }

        return game;
    }

    private static DateTimeOffset At(double seconds) => Then + TimeSpan.FromSeconds(seconds);

    /// <summary>The ID of the first card floating past the cat now.</summary>
    private static int First(CascadeRun game, Guid cat, DateTimeOffset now) => game.StreamOf(cat, now)[0].Card.Id;

    [TestCase(2, new[] { 2, 4 })]
    [TestCase(3, new[] { 1, 3, 5 })]
    [TestCase(4, new[] { 0, 2, 4, 6 })]
    public void ARace_StartsWhenEverySeatIsTaken_EachCatOnTheNearBank_SpreadAcrossIt(int seats, int[] columns)
    {
        var game = new CascadeRun(seats, new Random(1).Next);
        foreach (var cat in Everyone.Take(seats - 1))
        {
            game.Join(cat, "Cat", Then);
        }

        var waited = game.State;
        game.Join(Everyone[seats - 1], "Last", Then);

        Assert.Multiple(() =>
        {
            Assert.That(waited, Is.EqualTo(CascadeRunState.Waiting));
            Assert.That(game.State, Is.EqualTo(CascadeRunState.Playing));
            Assert.That(game.Cats.Select(c => c.Row), Has.All.EqualTo(0));
            Assert.That(game.Cats.Select(c => c.Column), Is.EqualTo(columns));
            Assert.That((game.Back, game.Front), Is.EqualTo((0, CascadeRun.WindowRows - 1)));
            Assert.That(game.NextFall, Is.EqualTo(Then + CascadeRun.FirstFallAfter));
            Assert.That(Enumerable.Range(0, CascadeRun.Columns).Select(c => game.StoneAt(0, c)!.IsClear), Has.All.True, "the near bank is clear");
            Assert.That(Enumerable.Range(0, CascadeRun.Columns).Select(c => game.StoneAt(1, c)!.Size), Has.All.InRange(1, 3), "every stone of the river has an obstacle");
            Assert.That(game.StreamOf(Everyone[0], Then), Has.Count.EqualTo(CascadeRun.StreamLength), "the stream is full from the start");
        });
    }

    [TestCase(1, 2)]
    [TestCase(2, 6)]
    [TestCase(3, 10)]
    public void AnObstacle_NeedsACardOfAtLeastANumber_ForItsSize(int size, int needs) =>
        Assert.That(CascadeRun.Needs(size), Is.EqualTo(needs));

    [TestCase(Element.Fire, Element.Snow)]
    [TestCase(Element.Snow, Element.Water)]
    [TestCase(Element.Water, Element.Fire)]
    public void ACardWhoseElementBeatsTheStones_AndIsHighEnough_ClearsIt(Element card, Element stone)
    {
        var game = Seated(2, (_, _) => new CascadeStone(stone, 2), (_, _) => Card(card, 6));

        var outcome = game.Throw(Ann, First(game, Ann, Then), 1, 2, Then);

        Assert.Multiple(() =>
        {
            Assert.That(outcome, Is.EqualTo(CascadeOutcome.Cleared));
            Assert.That(game.StoneAt(1, 2)!.IsClear, Is.True);
            Assert.That(game.StoneAt(1, 3)!.IsClear, Is.False, "only the stone thrown at");
            Assert.That(game.LastThrow, Is.EqualTo(new CascadeThrow(1, 0, game.LastThrow!.Card, 1, 2, CascadeOutcome.Cleared)));
        });
    }

    [Test]
    public void ACardTooLowForTheObstaclesSize_LeavesIt_AndIsGone()
    {
        var game = Seated(2, (_, _) => new CascadeStone(Element.Snow, 3), (_, _) => Card(Element.Fire, 9));
        var card = First(game, Ann, Then);

        var outcome = game.Throw(Ann, card, 1, 1, Then);

        Assert.Multiple(() =>
        {
            Assert.That(outcome, Is.EqualTo(CascadeOutcome.TooSmall));
            Assert.That(game.StoneAt(1, 1), Is.EqualTo(new CascadeStone(Element.Snow, 3)));
            Assert.That(game.StreamOf(Ann, Then).Select(c => c.Card.Id), Does.Not.Contain(card));
            Assert.That(() => game.Throw(Ann, card, 1, 1, Then), Throws.TypeOf<DomainException>(), "a card is thrown once");
        });
    }

    [Test]
    public void TheSameElementAsTheStones_MakesItsObstacleBigger_UpToLarge()
    {
        var game = Seated(2, (_, _) => Small(Element.Water), (_, _) => Card(Element.Water, 12));

        var first = game.Throw(Ann, First(game, Ann, Then), 1, 2, Then);
        var medium = game.StoneAt(1, 2)!.Size;
        game.Throw(Ann, First(game, Ann, Then), 1, 2, Then);
        game.Throw(Ann, First(game, Ann, Then), 1, 2, Then);

        Assert.Multiple(() =>
        {
            Assert.That(first, Is.EqualTo(CascadeOutcome.Grew));
            Assert.That(medium, Is.EqualTo(2));
            Assert.That(game.StoneAt(1, 2), Is.EqualTo(new CascadeStone(Element.Water, 3)));
        });
    }

    [Test]
    public void AnElementTheStoneBeats_DoesNothing()
    {
        var game = Seated(2, (_, _) => Small(Element.Fire), (_, _) => Card(Element.Snow, 12));

        var outcome = game.Throw(Ann, First(game, Ann, Then), 1, 2, Then);

        Assert.Multiple(() =>
        {
            Assert.That(outcome, Is.EqualTo(CascadeOutcome.Washed));
            Assert.That(game.StoneAt(1, 2), Is.EqualTo(Small(Element.Fire)));
        });
    }

    [Test]
    public void ACat_ThrowsOnlyAtTheStonesNextToIt_ThatHaveAnObstacle_AndKeepsItsCardWhenRefused()
    {
        var game = Seated(2);
        var card = First(game, Ann, Then);

        Assert.Multiple(() =>
        {
            Assert.That(() => game.Throw(Ann, card, 2, 2, Then), Throws.TypeOf<DomainException>().With.Message.Contains("next to you"));
            Assert.That(() => game.Throw(Ann, card, 1, 4, Then), Throws.TypeOf<DomainException>().With.Message.Contains("next to you"));
            Assert.That(() => game.Throw(Ann, card, 0, 1, Then), Throws.TypeOf<DomainException>().With.Message.Contains("clear already"));
            Assert.That(game.StreamOf(Ann, Then).Select(c => c.Card.Id), Does.Contain(card));
        });
    }

    [Test]
    public void APowerCard_ClearsEveryStoneRoundTheCat()
    {
        var game = Seated(2, (_, _) => new CascadeStone(Element.Snow, 3), (seat, n) => seat == 0 && n == 0 ? PowerCard : Card(Element.Snow, 2));

        var outcome = game.Throw(Ann, First(game, Ann, Then), 0, 0, Then);

        Assert.Multiple(() =>
        {
            Assert.That(outcome, Is.EqualTo(CascadeOutcome.Power));
            Assert.That(new[] { 1, 2, 3 }.Select(c => game.StoneAt(1, c)!.IsClear), Has.All.True);
            Assert.That(game.StoneAt(1, 4)!.IsClear, Is.False);
            Assert.That(game.StoneAt(2, 2)!.IsClear, Is.False);
        });
    }

    [Test]
    public void ACat_MovesOneStone_AnyWay_OntoAClearStoneNoOtherCatStandsOn()
    {
        var game = Seated(2, (row, column) => row == 1 && column == 3 ? CascadeStone.Clear : Small(Element.Snow));

        Assert.Multiple(() =>
        {
            Assert.That(() => game.Move(Ann, 1, 2, Then), Throws.TypeOf<DomainException>().With.Message.Contains("Clear that stone"));
            Assert.That(() => game.Move(Ann, 0, 4, Then), Throws.TypeOf<DomainException>().With.Message.Contains("next to you"), "two stones along");
            Assert.That(() => game.Move(Ann, 0, 2, Then), Throws.TypeOf<DomainException>().With.Message.Contains("next to you"), "where it stands");
        });

        game.Move(Ann, 1, 3, Then);
        Assert.That(() => game.Move(Bo, 1, 3, Then), Throws.TypeOf<DomainException>().With.Message.Contains("Another cat"));
        game.Move(Bo, 0, 3, Then);
        game.Move(Ann, 0, 2, Then);

        Assert.Multiple(() =>
        {
            Assert.That((game.Cats[0].Row, game.Cats[0].Column), Is.EqualTo((0, 2)), "back and sideways too");
            Assert.That((game.Cats[1].Row, game.Cats[1].Column), Is.EqualTo((0, 3)));
        });
    }

    [Test]
    public void TheStream_BringsACardEvery1AndAHalfSeconds_EachThereFor7AndAHalf()
    {
        var game = Seated(2);
        var first = game.StreamOf(Ann, Then);

        var later = game.StreamOf(Ann, At(1.5));

        Assert.Multiple(() =>
        {
            Assert.That(first.Select(c => c.Gone), Is.EqualTo(Enumerable.Range(1, 5).Select(n => At(1.5 * n))), "soonest gone first");
            Assert.That(later, Has.Count.EqualTo(CascadeRun.StreamLength));
            Assert.That(later[0].Card.Id, Is.EqualTo(first[1].Card.Id), "the first floated away, a new one came");
            Assert.That(game.StreamOf(Bo, Then).Select(c => c.Card.Id).Intersect(first.Select(c => c.Card.Id)), Is.Empty, "each cat has its own");
        });
    }

    [Test]
    public void TheStream_AlsoShowsTheCardsComing_WhichCantBeThrownBeforeTheyCome()
    {
        var game = Seated(2);

        var coming = game.StreamOf(Ann, Then, CascadeRun.CardFor);
        var next = coming[CascadeRun.StreamLength];

        Assert.Multiple(() =>
        {
            Assert.That(coming, Has.Count.EqualTo(CascadeRun.StreamLength * 2));
            Assert.That(next.Arrives, Is.EqualTo(At(1.5)));
            Assert.That(coming.Take(CascadeRun.StreamLength).Select(c => c.Card), Is.EqualTo(game.StreamOf(Ann, Then).Select(c => c.Card)));
            Assert.That(() => game.Throw(Ann, next.Card.Id, 1, 2, Then), Throws.TypeOf<DomainException>().With.Message.Contains("hasn't come"));
            Assert.That(game.Throw(Ann, next.Card.Id, 1, 2, At(1.5)), Is.EqualTo(CascadeOutcome.Cleared));
        });
    }

    [Test]
    public void ACardThatFloatedPast_CantBeThrown_ButOneOnItsWayAsItWent_Can()
    {
        var game = Seated(2);
        var first = First(game, Ann, Then);
        var second = game.StreamOf(Ann, Then)[1].Card.Id;

        Assert.Multiple(() =>
        {
            Assert.That(game.StreamOf(Ann, At(1.6)).Select(c => c.Card.Id), Does.Not.Contain(first));
            Assert.That(game.Throw(Ann, first, 1, 2, At(1.5) + CascadeRun.Grace - TimeSpan.FromMilliseconds(1)), Is.EqualTo(CascadeOutcome.Cleared));
            Assert.That(() => game.Throw(Ann, second, 1, 3, At(3) + CascadeRun.Grace), Throws.TypeOf<DomainException>().With.Message.Contains("floated past"));
        });
    }

    [Test]
    public void TheBackRow_FallsAfter10Seconds_ThenEvery7_SweepingOffACatOnIt_AndANewRowComesInFront()
    {
        var game = Seated(3, (row, column) => row == 1 && column == 1 ? CascadeStone.Clear : Small(Element.Snow));
        game.Move(Ann, 1, 1, Then);

        var early = game.Flow(Then + CascadeRun.FirstFallAfter + CascadeRun.Grace - TimeSpan.FromMilliseconds(1));
        var fell = game.Flow(Then + CascadeRun.FirstFallAfter + CascadeRun.Grace);

        Assert.Multiple(() =>
        {
            Assert.That((early, fell), Is.EqualTo((false, true)), "a move on its way as the row went still counts");
            Assert.That((game.Back, game.Front), Is.EqualTo((1, CascadeRun.WindowRows)));
            Assert.That(game.StoneAt(0, 2), Is.Null, "fallen");
            Assert.That(game.StoneAt(CascadeRun.WindowRows, 0), Is.EqualTo(Small(Element.Snow)), "the next row of the course");
            Assert.That(game.Cats.Select(c => c.Swept), Is.EqualTo(new[] { false, true, true }));
            Assert.That(game.State, Is.EqualTo(CascadeRunState.Over), "one cat left in");
            Assert.That(game.Winner, Is.EqualTo(Ann));
            Assert.That(game.Counts, Is.False, "won within a minute");
            Assert.That(game.NextFall, Is.EqualTo(Then + CascadeRun.FirstFallAfter + CascadeRun.FallEvery));
        });
    }

    [Test]
    public void AMoveMadeWithinTheFallsGrace_SavesACatOnTheBackRow()
    {
        var game = Seated(2, (row, column) => row == 1 ? CascadeStone.Clear : Small(Element.Snow));
        var late = Then + CascadeRun.FirstFallAfter + CascadeRun.Grace - TimeSpan.FromMilliseconds(1);

        game.Move(Ann, 1, 2, late);
        game.Flow(late + TimeSpan.FromMilliseconds(1));

        Assert.Multiple(() =>
        {
            Assert.That(game.Back, Is.EqualTo(1), "the row fell");
            Assert.That(game.Cats[0].Swept, Is.False, "Ann stepped off it in time");
            Assert.That(game.Cats[1].Swept, Is.True);
        });
    }

    [Test]
    public void ACatCantMoveOntoAFallenRow()
    {
        var game = Seated(3, (row, column) => row <= 2 && column <= 2 ? CascadeStone.Clear : Small(Element.Snow));
        game.Move(Ann, 1, 1, Then);
        game.Move(Bo, 1, 2, Then);
        game.Move(Ann, 2, 1, Then);
        game.Move(Bo, 1, 1, Then);
        game.Flow(At(10.75));

        Assert.That(() => game.Move(Bo, 0, 1, At(10.75)), Throws.TypeOf<DomainException>().With.Message.Contains("next to you"));
    }

    [Test]
    public void TheFirstCatOntoTheFarBank_RingsTheGong_AndWins_AndAfterAMinuteItCounts()
    {
        var game = Seated(2, (_, column) => column is 2 or 4 ? CascadeStone.Clear : Small(Element.Snow));
        var now = Then;
        for (var row = 1; row <= CascadeRun.GongRow; row++)
        {
            // Each row as soon as it comes into sight.
            while (game.Front < row)
            {
                now = game.NextFall + CascadeRun.Grace;
                game.Flow(now);
            }

            // Bo keeps up a step behind, so the race isn't won by Bo being swept off.
            if (row < CascadeRun.GongRow)
            {
                game.Move(Bo, row, 4, now);
            }

            game.Move(Ann, row, 2, now);
        }

        Assert.Multiple(() =>
        {
            Assert.That(game.State, Is.EqualTo(CascadeRunState.Over));
            Assert.That(game.Winner, Is.EqualTo(Ann));
            Assert.That(game.Cats[1].Out, Is.False, "Bo was still in the race");
            Assert.That(game.EndedAt! - game.StartedAt, Is.GreaterThanOrEqualTo(CascadeRun.CountsAfter), "the gong comes into sight after a minute");
            Assert.That(game.Counts, Is.True);
        });
    }

    [Test]
    public void BeforeAnyoneReachesTheGong_ASweptCatsRivalWinsAtOnce()
    {
        var game = Seated(2, (row, column) => row == 1 && column == 2 ? CascadeStone.Clear : Small(Element.Snow));
        game.Move(Ann, 1, 2, Then);

        game.Flow(At(11));

        Assert.That((game.State, game.Winner), Is.EqualTo((CascadeRunState.Over, (Guid?)Ann)));
    }

    [Test]
    public void EveryCatSweptOffAtOnce_IsATie_AndNobodyWins()
    {
        var game = Seated(3);

        game.Flow(At(11));

        Assert.Multiple(() =>
        {
            Assert.That(game.State, Is.EqualTo(CascadeRunState.Over));
            Assert.That(game.Winner, Is.Null);
            Assert.That(game.Counts, Is.False);
            Assert.That(game.EndedAt, Is.EqualTo(Then + CascadeRun.FirstFallAfter), "when the row fell");
        });
    }

    [Test]
    public void ThePlaces_AreTheWinnerFirst_ThenTheOthersByHowCloseEachIsToTheGong_TheLeftmostFirstOnARow()
    {
        var places = CascadeRun.PlacesOf(Ann, [new(Bo, 9, 4, false), new(Ann, CascadeRun.GongRow, 2, false), new(Cy, 11, 6, false), new(Di, 11, 1, false)]);

        Assert.That(places, Is.EqualTo(new[] { Ann, Di, Cy, Bo }));
    }

    [Test]
    public void ACatSweptOff_IsPlacedByTheRowItWasSweptFrom_BehindEveryCatStillIn()
    {
        // Bo swept from row 3, Cy from row 5; Di still in on row 7: Ann won as the last cat in, or at the gong.
        var places = CascadeRun.PlacesOf(Ann, [new(Ann, 8, 3, false), new(Bo, 3, 1, false), new(Cy, 5, 0, false), new(Di, 7, 6, false)]);

        Assert.That(places, Is.EqualTo(new[] { Ann, Di, Cy, Bo }));
    }

    [Test]
    public void ACatThatLeftTheRace_HasNoPlace_AndARaceNobodyWonHasNone()
    {
        Assert.Multiple(() =>
        {
            Assert.That(CascadeRun.PlacesOf(Ann, [new(Ann, 4, 3, false), new(Bo, 6, 1, true), new(Cy, 2, 0, false)]), Is.EqualTo(new[] { Ann, Cy }));
            Assert.That(CascadeRun.PlacesOf(null, [new(Ann, 0, 3, false), new(Bo, 0, 1, false)]), Is.Empty);
        });
    }

    [Test]
    public void ARaceWonAtTheGongAfterAMinute_CountsItsPlaces_AndAQuickOneOnlyShowsThem()
    {
        var slow = Seated(2, (_, column) => column is 2 or 4 ? CascadeStone.Clear : Small(Element.Snow));
        var now = Then;
        for (var row = 1; row <= CascadeRun.GongRow; row++)
        {
            while (slow.Front < row)
            {
                now = slow.NextFall + CascadeRun.Grace;
                slow.Flow(now);
            }

            if (row < CascadeRun.GongRow)
            {
                slow.Move(Bo, row, 4, now);
            }

            slow.Move(Ann, row, 2, now);
        }

        var quick = Seated(2, (row, column) => row == 1 && column == 2 ? CascadeStone.Clear : Small(Element.Snow));
        var going = quick.Places;
        quick.Move(Ann, 1, 2, Then);
        quick.Flow(At(11));

        Assert.Multiple(() =>
        {
            Assert.That(going, Is.Empty, "no places while the race goes on");
            Assert.That(slow.Places, Is.EqualTo(new[] { Ann, Bo }));
            Assert.That(slow.PlacesToCount, Is.EqualTo(new[] { Ann, Bo }));
            Assert.That(quick.Places, Is.EqualTo(new[] { Ann, Bo }));
            Assert.That(quick.PlacesToCount, Is.Empty, "won within a minute: nothing counts");
        });
    }

    [Test]
    public void ACatSweptOff_ThatThenGetsUp_KeepsItsPlace_ButOneLeavingARaceGoing_HasNone()
    {
        var swept = Seated(3, (row, column) => row == 1 && column == 2 ? CascadeStone.Clear : Small(Element.Snow));
        swept.Move(Ann, 1, 2, Then);
        swept.Flow(At(11));
        swept.Leave(Bo, At(12));

        var left = Seated(3);
        left.Leave(Cy, Then);
        left.Leave(Bo, Then);

        Assert.Multiple(() =>
        {
            Assert.That((swept.Cats[1].Swept, swept.Cats[1].Left), Is.EqualTo((true, false)));
            Assert.That(swept.Places, Is.EqualTo(new[] { Ann, Bo, Cy }), "both swept from the near bank: Bo is further left");
            Assert.That(left.Places, Is.EqualTo(new[] { Ann }));
            Assert.That(swept.SweptPlaces, Is.EqualTo(new[] { Bo, Cy }), "both swept off, for five eighths of their places");
            Assert.That(left.SweptPlaces, Is.Empty, "Ann won; the others left, with no place");
        });
    }

    [Test]
    public void LeavingBeforeTheStart_FreesTheSeat_AndDuringTheRace_PutsTheCatOut()
    {
        var waiting = new CascadeRun(3, new Random(2).Next);
        waiting.Join(Ann, "Ann", Then);
        waiting.Join(Bo, "Bo", Then);
        waiting.Leave(Ann, Then);

        var racing = Seated(3);
        racing.Leave(Cy, Then);
        var stillOn = racing.State;
        racing.Leave(Bo, Then);

        Assert.Multiple(() =>
        {
            Assert.That(waiting.Cats.Select(c => c.Id), Is.EqualTo(new[] { Bo }));
            Assert.That(waiting.State, Is.EqualTo(CascadeRunState.Waiting));
            Assert.That(stillOn, Is.EqualTo(CascadeRunState.Playing));
            Assert.That((racing.State, racing.Winner), Is.EqualTo((CascadeRunState.Over, (Guid?)Ann)));
            Assert.That(() => racing.Move(Ann, 1, 2, Then), Throws.TypeOf<DomainException>().With.Message.Contains("isn't on"));
        });
    }

    [Test]
    public void ACatOutOfTheRace_CantThrowOrMove_AndHasNoStream()
    {
        var game = Seated(3);
        game.Leave(Cy, Then);

        Assert.Multiple(() =>
        {
            Assert.That(game.StreamOf(Cy, Then), Is.Empty);
            Assert.That(() => game.Move(Cy, 1, 5, Then), Throws.TypeOf<DomainException>().With.Message.Contains("out of this race"));
            Assert.That(() => game.Move(Guid.NewGuid(), 1, 5, Then), Throws.TypeOf<DomainException>().With.Message.Contains("not in this race"));
        });
    }

    [Test]
    public void ATableSeats2To4() =>
        Assert.Multiple(() =>
        {
            Assert.That(() => new CascadeRun(1, new Random(1).Next), Throws.TypeOf<DomainException>());
            Assert.That(() => new CascadeRun(5, new Random(1).Next), Throws.TypeOf<DomainException>());
        });

    [Test]
    public void TheRiversStones_AndTheCards_AreDrawnFromTheRandom_TheSameForTheSameSeed()
    {
        static (List<CascadeStone> Stones, List<CascadeCard> Cards) Race(int seed)
        {
            var game = new CascadeRun(2, new Random(seed).Next);
            game.Join(Ann, "Ann", Then);
            game.Join(Bo, "Bo", Then);
            var stones = Enumerable.Range(1, 5).SelectMany(r => Enumerable.Range(0, CascadeRun.Columns).Select(c => game.StoneAt(r, c)!)).ToList();
            return (stones, [.. game.StreamOf(Bo, At(30)).Select(c => c.Card)]);
        }

        var (stones, cards) = Race(11);

        Assert.Multiple(() =>
        {
            Assert.That(Race(11).Stones, Is.EqualTo(stones));
            Assert.That(Race(11).Cards, Is.EqualTo(cards));
            Assert.That(stones.Select(s => s.Element).Distinct().Count(), Is.EqualTo(3), "all three elements");
            Assert.That(stones.Select(s => s.Size).Distinct().Order(), Is.EqualTo(new[] { 1, 2, 3 }), "all three sizes");
            Assert.That(cards.Where(c => !c.Power).Select(c => c.Value), Has.All.InRange(2, 12));
        });
    }

    /// <summary>
    /// Seeded races where each cat, every half second, moves forward onto a clear stone if it can, else throws its first card at
    /// the stone ahead: every one ends, within the time the waterfall takes to sweep the whole course, with one winner or none.
    /// </summary>
    [Test]
    public void SeededRaces_AlwaysEnd_BeforeTheWaterfallTakesTheWholeCourse([Range(1, 30)] int seed)
    {
        var random = new Random(seed);
        var seats = CascadeRun.MinSeats + (seed % 3);
        var game = new CascadeRun(seats, random.Next);
        foreach (var cat in Everyone.Take(seats))
        {
            game.Join(cat, "Cat", Then);
        }

        var now = Then;
        var latest = Then + CascadeRun.FirstFallAfter + (CascadeRun.FallEvery * (CascadeRun.GongRow + 1));
        while (game.State == CascadeRunState.Playing && now <= latest)
        {
            now += TimeSpan.FromSeconds(0.5);
            game.Flow(now);
            foreach (var cat in game.Cats.Where(c => !c.Out).ToList())
            {
                Step(game, cat, now, random);
            }
        }

        Assert.Multiple(() =>
        {
            Assert.That(game.State, Is.EqualTo(CascadeRunState.Over));
            Assert.That(game.Winner is null || game.Cats.Any(c => c.Id == game.Winner && !c.Out), Is.True, "the winner is in");
            Assert.That(game.Cats.Select(c => c.Row), Has.All.InRange(0, CascadeRun.GongRow));
        });
    }

    /// <summary>
    /// Seeded races where each cat plays as well as it simply can, every half second: it steps forward onto a clear stone if it
    /// can, else throws the first card that clears a stone ahead of it. The gong is reachable: nearly every race is won there,
    /// by a cat still in, after a minute; now and then the river's draw strands a cat early and its rival wins as the last in.
    /// </summary>
    [Test]
    public void SeededRaces_PlayedWell_AreNearlyAllWonAtTheGong()
    {
        var atTheGong = 0;
        for (var seed = 1; seed <= 30; seed++)
        {
            var game = PlayedWell(seed);
            var winner = game.Cats.SingleOrDefault(c => c.Id == game.Winner);
            Assert.That(game.State, Is.EqualTo(CascadeRunState.Over), $"seed {seed}");
            if (winner is { Row: CascadeRun.GongRow, Out: false } && game.Counts)
            {
                atTheGong++;
            }
        }

        Assert.That(atTheGong, Is.GreaterThanOrEqualTo(27));
    }

    private static CascadeRun PlayedWell(int seed)
    {
        var seats = CascadeRun.MinSeats + (seed % 3);
        var game = new CascadeRun(seats, new Random(seed).Next);
        foreach (var cat in Everyone.Take(seats))
        {
            game.Join(cat, "Cat", Then);
        }

        var now = Then;
        while (game.State == CascadeRunState.Playing && now < Then + TimeSpan.FromMinutes(3))
        {
            now += TimeSpan.FromSeconds(0.5);
            game.Flow(now);
            foreach (var cat in game.Cats.Where(c => !c.Out).ToList())
            {
                Clever(game, cat, now);
            }
        }

        return game;
    }

    private static void Clever(CascadeRun game, CascadeCat cat, DateTimeOffset now)
    {
        if (game.State != CascadeRunState.Playing)
        {
            return;
        }

        var ahead = game.Around(cat.Row, cat.Column).Where(s => s.Row > cat.Row).ToList();
        var free = ahead.Where(s => game.StoneAt(s.Row, s.Column)!.IsClear && !game.Cats.Any(c => !c.Out && c.Row == s.Row && c.Column == s.Column)).ToList();
        if (free.Count > 0)
        {
            game.Move(cat.Id, free[0].Row, free[0].Column, now);
            return;
        }

        foreach (var (card, _, _) in game.StreamOf(cat.Id, now))
        {
            var target = ahead.FirstOrDefault(s => game.StoneAt(s.Row, s.Column) is { IsClear: false } stone
                && DuelCard.BeatenBy(card.Element) == stone.Element && card.Value >= CascadeRun.Needs(stone.Size));
            if (card.Power || ahead.Contains(target))
            {
                game.Throw(cat.Id, card.Id, target.Row, target.Column, now);
                return;
            }
        }
    }

    private static void Step(CascadeRun game, CascadeCat cat, DateTimeOffset now, Random random)
    {
        if (game.State != CascadeRunState.Playing)
        {
            return;
        }

        var ahead = game.Around(cat.Row, cat.Column).Where(s => s.Row > cat.Row).ToList();
        var clear = ahead.Where(s => game.StoneAt(s.Row, s.Column)!.IsClear && !game.Cats.Any(c => !c.Out && c.Row == s.Row && c.Column == s.Column)).ToList();
        if (clear.Count > 0)
        {
            game.Move(cat.Id, clear[0].Row, clear[0].Column, now);
            return;
        }

        var stream = game.StreamOf(cat.Id, now);
        var target = ahead.Where(s => !game.StoneAt(s.Row, s.Column)!.IsClear).ToList();
        if (stream.Count > 0 && target.Count > 0)
        {
            var at = target[random.Next(target.Count)];
            game.Throw(cat.Id, stream[0].Card.Id, at.Row, at.Column, now);
        }
    }
}
