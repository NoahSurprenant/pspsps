using Pspsps.Domain.CartRun;
using Pspsps.Domain.Catnip;
using Pspsps.Domain.Mixing;
using Pspsps.Domain.Pizza;
using Pspsps.Domain.Runs;
using Pspsps.Domain.Tube;

namespace Pspsps.Domain.Test;

public sealed class KeptGameTests
{
    [Test]
    public void AGameIsKept_ForLongerThanAnyIsPaidFor()
    {
        TimeSpan[] paidFor = [CartRunPay.Longest, CatnipPay.Longest, PizzaPay.Longest, TubePay.Longest, DjMix.LongestSong];

        Assert.That(KeptGame.Longest, Is.GreaterThan(paidFor.Max()));
    }
}
