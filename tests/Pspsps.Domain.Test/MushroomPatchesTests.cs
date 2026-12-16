using Pspsps.Domain.Foraging;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

public sealed class MushroomPatchesTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 16, 12, 0, 0, TimeSpan.Zero);

    private static readonly MushroomPatch West = new("forest", new Position(-4, 0));
    private static readonly MushroomPatch East = new("forest", new Position(4, 0));

    private static (MushroomPatch Patch, Position Spot, double Radius) Placed(MushroomPatch patch) => (patch, patch.Spot, 0.6);

    [Test]
    public void ThePatchesInReach_AreTheNearestFirst_EachWithItsRoomAndSpot()
    {
        var close = new MushroomPatch("forest", new Position(-4, 1));

        var near = MushroomPatches.InReach(new Position(-4, 1.8), [Placed(West), Placed(East), Placed(close)]);

        Assert.That(near, Is.EqualTo(new[] { close, West }));
    }

    [Test]
    public void AwayFromEveryPatch_OrWhereThereAreNone_PickingIsRefusedWithWhy()
    {
        var far = Assert.Throws<DomainException>(() => MushroomPatches.InReach(new Position(0, 0), [Placed(West), Placed(East)]));
        var none = Assert.Throws<DomainException>(() => MushroomPatches.InReach(new Position(0, 0), []));

        Assert.Multiple(() =>
        {
            Assert.That(far!.Message, Is.EqualTo("Walk up to the mushrooms to pick them."));
            Assert.That(none!.Message, Is.EqualTo("There are no mushrooms to pick here."));
        });
    }

    [Test]
    public void APatchNotGrowing_IsPicked_ForTheCoinsAPatchPays_AndGrowsBackAfterItsTime()
    {
        var pick = MushroomPatches.Pick([West], new Dictionary<MushroomPatch, DateTimeOffset>(), Now);

        Assert.That(pick, Is.EqualTo(new Forage(West, MushroomPatches.Coins, MushroomPatches.GrowBack)));
    }

    [Test]
    public void APatchStillGrowingBack_PaysNothing_AndSaysHowLongItHasLeft()
    {
        var growing = new Dictionary<MushroomPatch, DateTimeOffset> { [West] = Now.AddSeconds(30) };

        var pick = MushroomPatches.Pick([West], growing, Now);

        Assert.That(pick, Is.EqualTo(new Forage(West, 0, TimeSpan.FromSeconds(30))));
    }

    [Test]
    public void TwoPatchesInReach_ThePickTakesTheOneNotGrowing_AndAGrownPatchIsPickedAgain()
    {
        var growing = new Dictionary<MushroomPatch, DateTimeOffset> { [West] = Now.AddSeconds(30), [East] = Now };

        Assert.Multiple(() =>
        {
            Assert.That(MushroomPatches.Pick([West, East], growing, Now).Patch, Is.EqualTo(East));
            Assert.That(MushroomPatches.Pick([West], growing, Now.AddSeconds(30)).Coins, Is.EqualTo(MushroomPatches.Coins));
        });
    }

    [Test]
    public void ARefusalWithSeveralGrowing_SaysTheSoonestBack()
    {
        var growing = new Dictionary<MushroomPatch, DateTimeOffset> { [West] = Now.AddSeconds(50), [East] = Now.AddSeconds(20) };

        Assert.That(MushroomPatches.Pick([West, East], growing, Now), Is.EqualTo(new Forage(East, 0, TimeSpan.FromSeconds(20))));
    }

    [Test]
    public void APatch_IsTheSameInEveryWorld_ByItsRoomAndSpot()
    {
        Assert.Multiple(() =>
        {
            Assert.That(new MushroomPatch("forest", new Position(-4, 0)), Is.EqualTo(West));
            Assert.That(new MushroomPatch("beach", new Position(-4, 0)), Is.Not.EqualTo(West));
        });
    }
}
