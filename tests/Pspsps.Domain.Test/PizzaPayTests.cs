using Pspsps.Domain.Pizza;

namespace Pspsps.Domain.Test;

public sealed class PizzaPayTests
{
    [TestCase(200, 120, 50)]
    [TestCase(203, 120, 50)]
    [TestCase(3, 120, 0)]
    [TestCase(1050, 200, 262)]
    public void AShift_PaysACoinForEveryFourPoints(int score, int seconds, int coins) =>
        Assert.That(PizzaPay.Coins(score, TimeSpan.FromSeconds(seconds)), Is.EqualTo(coins));

    [Test]
    public void AClaimBiggerThanTheTimeAllows_IsPaidOnlyWhatTheTimeAllows() =>
        Assert.That(PizzaPay.Coins(100_000, TimeSpan.FromSeconds(10)), Is.EqualTo(30));

    [Test]
    public void NoShiftIsPaidMoreThanTheMost_HoweverLong() =>
        Assert.That(PizzaPay.Coins(int.MaxValue, TimeSpan.FromMinutes(15)), Is.EqualTo(262));

    [TestCase(0, 45)]
    [TestCase(-50, 45)]
    [TestCase(500, 0)]
    [TestCase(500, 1201)]
    public void NothingIsPaid_ForNoScore_NoTime_OrAShiftFarTooOld(int score, int seconds) =>
        Assert.That(PizzaPay.Coins(score, TimeSpan.FromSeconds(seconds)), Is.Zero);
}
