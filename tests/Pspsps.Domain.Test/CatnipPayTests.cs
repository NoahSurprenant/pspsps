using Pspsps.Domain.Catnip;

namespace Pspsps.Domain.Test;

public sealed class CatnipPayTests
{
    [TestCase(500, 120, 100)]
    [TestCase(504, 120, 100)]
    [TestCase(4, 120, 0)]
    [TestCase(1300, 300, 260)]
    public void AGame_PaysACoinForEveryFivePoints(int score, int seconds, int coins) =>
        Assert.That(CatnipPay.Coins(score, TimeSpan.FromSeconds(seconds)), Is.EqualTo(coins));

    [Test]
    public void AClaimBiggerThanTheTimeAllows_IsPaidOnlyWhatTheTimeAllows() =>
        Assert.That(CatnipPay.Coins(100_000, TimeSpan.FromSeconds(10)), Is.EqualTo(16));

    [Test]
    public void NoGameIsPaidMoreThanTheMost_HoweverLong() =>
        Assert.That(CatnipPay.Coins(int.MaxValue, TimeSpan.FromMinutes(15)), Is.EqualTo(300));

    [TestCase(0, 45)]
    [TestCase(-50, 45)]
    [TestCase(500, 0)]
    [TestCase(500, 1201)]
    public void NothingIsPaid_ForNoScore_NoTime_OrAGameFarTooOld(int score, int seconds) =>
        Assert.That(CatnipPay.Coins(score, TimeSpan.FromSeconds(seconds)), Is.Zero);
}
