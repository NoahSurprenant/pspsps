using Pspsps.Domain.CartRun;
using Pspsps.Domain.Catnip;
using Pspsps.Domain.Dojo;
using Pspsps.Domain.Pizza;
using Pspsps.Domain.Tube;

namespace Pspsps.Domain.Test;

/// <summary>
/// Each arcade game's start card says how many points a coin is paid for (client/src/gamePay.ts): the rates here are
/// the ones written there.
/// </summary>
public sealed class GamePayRateTests
{
    [Test]
    public void EachGame_PaysACoinForThePointsItsStartCardSays()
    {
        Assert.Multiple(() =>
        {
            Assert.That(CartRunPay.PointsPerCoin, Is.EqualTo(25), "Mine Cart Run");
            Assert.That(TubePay.PointsPerCoin, Is.EqualTo(10), "Tube Tow");
            Assert.That(CatnipPay.PointsPerCoin, Is.EqualTo(5), "Catnip Haul");
            Assert.That(PizzaPay.PointsPerCoin, Is.EqualTo(4), "Pizza Rush");
        });
    }

    [Test]
    public void SnowForts_PaysWhatItsStartCardSays()
    {
        Assert.Multiple(() =>
        {
            Assert.That(FortsPay.Win, Is.EqualTo(45));
            Assert.That(FortsPay.Draw, Is.EqualTo(20));
            Assert.That(FortsPay.Loss, Is.EqualTo(10));
        });
    }

    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly DateTimeOffset Then = new(2026, 1, 1, 12, 0, 0, TimeSpan.Zero);

    /// <summary>How long a round may take a player: from as fast as a page can send, to 45 seconds a game and slower.</summary>
    private static readonly double[] Paces = [1, 4, 7.5, 10];

    /// <summary>
    /// The coins a minute of a player who plays sensibly against the computer at <paramref name="level"/>, a card every
    /// <paramref name="pace"/> seconds, starting the next game as soon as they may, and leaving a game whenever
    /// <paramref name="leaves"/> says so (before placing a card): paid as FortsPay pays, waiting as SnowForts makes them.
    /// </summary>
    private static double PerMinute(int level, double pace, Func<SnowForts, FortsSide, bool>? leaves, int games)
    {
        var random = new Random(11);
        var at = Then;
        var coins = 0;
        for (var n = 0; n < games; n++)
        {
            var game = new SnowForts(level, random.Next);
            game.Join(Ann, "Ann", at);
            game.Join(Guid.Empty, "Computer", at, computer: true);
            var started = at;
            while (!game.Over)
            {
                var ann = game.Player(Ann)!;
                if (leaves?.Invoke(game, ann) == true)
                {
                    game.Leave(Ann, at);
                    break;
                }

                at += TimeSpan.FromSeconds(pace);
                var (card, lane) = FortsBrain.Sensible(game, ann);
                game.Place(Ann, card.Id, lane, at);
            }

            coins += FortsPay.Coins(game, Ann);
            var next = started + SnowForts.StartsEvery;
            at = game.Forfeited ? at + SnowForts.RebuildFor : at;
            at = at > next ? at : next;
        }

        return coins / (at - Then).TotalMinutes;
    }

    /// <summary>The best an honest sensible player earns a minute at <paramref name="level"/>, at whatever pace suits them best.</summary>
    private static double Honest(int level, int games) => Paces.Max(pace => PerMinute(level, pace, null, games));

    // Ways to leave a game that looks bad and start another: a weak hand at the start, or behind in two forts late on.
    private static readonly (string Name, Func<SnowForts, FortsSide, bool> Leaves)[] Leavers =
    [
        ("a weak hand", (game, me) => game.Round == 1 && me.Hand.Sum(c => c.Value) < 30),
        ("behind after round 3", (game, me) => game.Round == 4 && Behind(game, me)),
        ("behind after round 4", (game, me) => game.Round == 5 && Behind(game, me)),
        ("behind after round 5", (game, me) => game.Round == 6 && Behind(game, me)),
    ];

    private static bool Behind(SnowForts game, FortsSide me) =>
        Enumerable.Range(0, SnowForts.Lanes).Count(lane => game.Opponent(me.Id).Strength(lane) > me.Strength(lane)) >= 2;

    // A player who plays sensibly, as fast as pays best, earns inside the band of the other games at every level.
    [TestCase(1)]
    [TestCase(2)]
    [TestCase(3)]
    public void SnowForts_PaysAnHonestSensiblePlayerInsideTheBand(int level)
    {
        var perMinute = Honest(level, games: 2000);

        Assert.That(perMinute, Is.InRange(40, 60));
    }

    // Leaving the games that look bad and starting again never pays better than playing on: the fort is rebuilt first.
    [TestCase(1)]
    [TestCase(2)]
    [TestCase(3)]
    public void SnowForts_LeavingBadGamesToStartAgain_PaysNoMoreThanPlayingHonestlyAtTheFirstLevel(int level)
    {
        var honest = Honest(1, games: 1000);
        var best = Leavers.SelectMany(leaver => Paces.Select(pace => (leaver.Name, pace, PerMinute(level, pace, leaver.Leaves, games: 1000))))
            .MaxBy(way => way.Item3);

        Assert.Multiple(() =>
        {
            Assert.That(best.Item3, Is.LessThan(60), $"leaving at {best.Name}, a card every {best.pace} s");
            Assert.That(best.Item3, Is.LessThan(honest), $"leaving at {best.Name}, a card every {best.pace} s, against {honest:F1} honestly");
        });
    }

    // However a game is played (as fast as a script can, losing on purpose, or left and started again), it pays no more
    // than a coin a second of the game, and a player has one game at a time: never more than sixty coins a minute.
    [Test]
    public void SnowForts_NeverPaysMoreThanACoinASecond()
    {
        var most = 0.0;
        var mostLosing = 0.0;
        foreach (var outcome in Enum.GetValues<FortsOutcome>())
        {
            for (var tenths = 1; tenths <= 3000; tenths++)
            {
                var lasted = TimeSpan.FromSeconds(tenths / 10.0);
                for (var placed = 0; placed <= SnowForts.HandSize; placed++)
                {
                    var perSecond = FortsPay.Coins(outcome, lasted, placed) / lasted.TotalSeconds;
                    most = Math.Max(most, perSecond);
                    mostLosing = outcome == FortsOutcome.Lost ? Math.Max(mostLosing, perSecond) : mostLosing;
                }
            }
        }

        Assert.Multiple(() =>
        {
            Assert.That(most * 60, Is.LessThanOrEqualTo(60));
            Assert.That(mostLosing * 60, Is.LessThanOrEqualTo(14), "losing on purpose");
        });
    }
}
