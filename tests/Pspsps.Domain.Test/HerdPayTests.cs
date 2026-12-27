using Pspsps.Domain.Herding;

namespace Pspsps.Domain.Test;

/// <summary>
/// What a round of herding frogs into the pen pays: the half-seconds left on the clock times the frogs caught is the
/// round's score, and every ten points of it are a coin; but never more than the other games pay for the time played.
/// </summary>
public sealed class HerdPayTests
{
    [TestCase(7, 55, 33, 38)]
    [TestCase(10, 1, 60, 1)]
    [TestCase(1, 9, 56, 0)]
    [TestCase(6, 30, 45, 18)]
    public void ARound_PaysTheHalfSecondsLeftTimesTheFrogsCaught_ByTen(int caught, int halfSecondsLeft, int seconds, int coins) =>
        Assert.That(HerdPay.Coins(caught, halfSecondsLeft, TimeSpan.FromSeconds(seconds)), Is.EqualTo(coins));

    [Test]
    public void TheScore_IsTheHalfSecondsLeftTimesTheFrogsCaught() =>
        Assert.That(HerdPay.Score(7, 55), Is.EqualTo(385));

    [Test]
    public void ARoundRunOutOfTime_PaysNothing() =>
        Assert.That(HerdPay.Coins(9, 0, TimeSpan.FromSeconds(60)), Is.Zero);

    [Test]
    public void MoreTimeLeftThanTheRoundCouldHave_IsCountedAsTheTimeItHad() =>
        Assert.That(HerdPay.Coins(5, 110, TimeSpan.FromSeconds(30)), Is.EqualTo(31), "120 half-seconds less the 58 of the time played but a second");

    [Test]
    public void ARoundClaimedAllCaughtAfterTenSeconds_IsPaidOnlyWhatTheOtherGamesPayForTenSeconds()
    {
        var coins = HerdPay.Coins(10, 120, TimeSpan.FromSeconds(10));

        Assert.Multiple(() =>
        {
            Assert.That(coins, Is.EqualTo(20));
            Assert.That(HerdPay.CoinsPerMinute, Is.LessThanOrEqualTo(180), "no more than Pizza Rush pays a second at most");
        });
    }

    [Test]
    public void AFastHonestRound_IsCappedByTheTimeItTook() =>
        Assert.That(HerdPay.Coins(10, 80, TimeSpan.FromSeconds(20)), Is.EqualTo(40), "80 earned, 40 for 20 seconds");

    [TestCase(0, 80)]
    [TestCase(-1, 80)]
    [TestCase(11, 80)]
    [TestCase(10, -5)]
    public void NothingIsPaid_ForNoFrogs_MoreFrogsThanARoundHas_OrNoTime(int caught, int halfSecondsLeft) =>
        Assert.That(HerdPay.Coins(caught, halfSecondsLeft, TimeSpan.FromSeconds(20)), Is.Zero);
}
