using Pspsps.Domain.Tube;

namespace Pspsps.Domain.Test;

public sealed class TubePayTests
{
    [TestCase(500, 60, 50)]
    [TestCase(509, 60, 50)]
    [TestCase(9, 60, 0)]
    [TestCase(3000, 250, 300)]
    public void ARide_PaysACoinForEveryTenPoints(int score, int seconds, int coins) =>
        Assert.That(TubePay.Coins(score, TimeSpan.FromSeconds(seconds)), Is.EqualTo(coins));

    [Test]
    public void AClaimBiggerThanTheTimeAllows_IsPaidOnlyWhatTheTimeAllows() =>
        Assert.That(TubePay.Coins(100_000, TimeSpan.FromSeconds(10)), Is.EqualTo(15));

    [Test]
    public void NoRideIsPaidMoreThanTheMost_HoweverLong() =>
        Assert.That(TubePay.Coins(int.MaxValue, TimeSpan.FromMinutes(20)), Is.EqualTo(300));

    [TestCase(0, 45)]
    [TestCase(-50, 45)]
    [TestCase(500, 0)]
    [TestCase(500, 1801)]
    public void NothingIsPaid_ForNoScore_NoTime_OrARideFarTooOld(int score, int seconds) =>
        Assert.That(TubePay.Coins(score, TimeSpan.FromSeconds(seconds)), Is.Zero);
}
