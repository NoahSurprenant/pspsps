using Pspsps.Domain.CartRun;
using Pspsps.Domain.Catnip;
using Pspsps.Domain.Flight;
using Pspsps.Domain.Herding;
using Pspsps.Domain.Mixing;
using Pspsps.Domain.Pizza;
using Pspsps.Domain.Surf;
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
            Assert.That(DjMix.PointsPerCoin, Is.EqualTo(10), "DJ mixer");
            Assert.That(SurfPay.PointsPerCoin, Is.EqualTo(10), "Surfing");
            Assert.That(HerdPay.PointsPerCoin, Is.EqualTo(10), "Frog herding");
            Assert.That(FlightPay.PointsPerCoin, Is.EqualTo(2), "Island Flight");
        });
    }
}
