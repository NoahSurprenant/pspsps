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

    // A good player's game of Snow Forts lasts about fifty seconds (six rounds: a card chosen, then the reveal): at every
    // level, what a player who plays sensibly earns a minute stays in the band of the other games.
    [TestCase(1)]
    [TestCase(2)]
    [TestCase(3)]
    public void SnowForts_PaysAGoodPlayerInsideTheBand(int level)
    {
        var (won, drawn) = SnowFortsTests.Results(level, sensible: true, games: 2000);
        var perGame = (won * FortsPay.Win) + (drawn * FortsPay.Draw) + ((1 - won - drawn) * FortsPay.Loss);
        var perMinute = perGame * 60 / 50;

        Assert.That(perMinute, Is.InRange(30, 50), $"{perGame:F1} coins a game");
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
