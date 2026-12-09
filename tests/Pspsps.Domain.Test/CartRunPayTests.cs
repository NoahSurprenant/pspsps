using Pspsps.Domain.CartRun;

namespace Pspsps.Domain.Test;

public sealed class CartRunPayTests
{
    [TestCase(1000, 45, 40)]
    [TestCase(1024, 45, 40)]
    [TestCase(24, 45, 0)]
    [TestCase(2500, 45, 100)]
    public void ARide_PaysACoinForEveryTwentyFivePoints(int score, int seconds, int coins) =>
        Assert.That(CartRunPay.Coins(score, TimeSpan.FromSeconds(seconds)), Is.EqualTo(coins));

    [Test]
    public void AClaimBiggerThanTheTimeAllows_IsPaidOnlyWhatTheTimeAllows() =>
        Assert.That(CartRunPay.Coins(100_000, TimeSpan.FromSeconds(10)), Is.EqualTo(24));

    [Test]
    public void NoRideIsPaidMoreThanTheMost_HoweverLong() =>
        Assert.That(CartRunPay.Coins(int.MaxValue, TimeSpan.FromMinutes(4)), Is.EqualTo(100));

    [TestCase(0, 45)]
    [TestCase(-50, 45)]
    [TestCase(500, 0)]
    [TestCase(500, -3)]
    [TestCase(500, 301)]
    public void NothingIsPaid_ForNoScore_NoTime_OrARideFarTooOld(int score, int seconds) =>
        Assert.That(CartRunPay.Coins(score, TimeSpan.FromSeconds(seconds)), Is.Zero);
}
