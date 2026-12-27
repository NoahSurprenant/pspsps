using Pspsps.Domain.Herding;

namespace Pspsps.Domain.Test;

/// <summary>
/// What a round of herding frogs into the pen pays: the half-seconds left on the clock times the frogs caught is the
/// round's score, and every ten points of it are a coin.
/// </summary>
public sealed class HerdPayTests
{
    [TestCase(10, 80, 20, 80)]
    [TestCase(7, 55, 33, 38)]
    [TestCase(10, 1, 60, 1)]
    [TestCase(1, 9, 56, 0)]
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
        Assert.That(HerdPay.Coins(10, 110, TimeSpan.FromSeconds(30)), Is.EqualTo(62), "120 half-seconds less the 58 of the time played but a second");

    [Test]
    public void ARoundClaimedFasterThanFrogsCanBeHerded_IsPaidOnlyWhatTheTimeAllows() =>
        Assert.That(HerdPay.Coins(10, 118, TimeSpan.FromSeconds(2)), Is.EqualTo(20));

    [TestCase(0, 80)]
    [TestCase(-1, 80)]
    [TestCase(11, 80)]
    [TestCase(10, -5)]
    public void NothingIsPaid_ForNoFrogs_MoreFrogsThanARoundHas_OrNoTime(int caught, int halfSecondsLeft) =>
        Assert.That(HerdPay.Coins(caught, halfSecondsLeft, TimeSpan.FromSeconds(20)), Is.Zero);
}
