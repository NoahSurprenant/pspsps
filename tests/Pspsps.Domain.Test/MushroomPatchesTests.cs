using Pspsps.Domain.Fishing;
using Pspsps.Domain.Foraging;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

public sealed class MushroomPatchesTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 16, 12, 0, 0, TimeSpan.Zero);
    private static readonly Guid Tom = Guid.NewGuid();
    private static readonly Guid Felix = Guid.NewGuid();

    private static readonly Prop West = new(PropKinds.FieldMushrooms, new Position(-4, 0), 0.6);
    private static readonly Prop East = new(PropKinds.FieldMushrooms, new Position(4, 0), 0.6);
    private static readonly IReadOnlyList<Prop> Both = [West, East];

    // Where a browser stands a cat to pick: just beside the patch.
    private static Position Beside(Prop patch) => new(patch.Spot.X, patch.Spot.Z - patch.Radius - 0.4);

    [Test]
    public void ACatBesideAPatch_PicksIt_ForTheCoinsAPatchPays_AndIsToldWhenItGrowsBack()
    {
        var patches = new MushroomPatches();

        var pick = patches.Pick(Tom, Beside(West), Both, Now);

        Assert.That(pick, Is.EqualTo(new Forage(MushroomPatches.Coins, MushroomPatches.GrowBack)));
    }

    [Test]
    public void APickedPatch_IsRefusedUntilItHasGrownBack_ThenPaysAgain()
    {
        var patches = new MushroomPatches();
        patches.Pick(Tom, Beside(West), Both, Now);

        var early = Assert.Throws<DomainException>(() => patches.Pick(Tom, Beside(West), Both, Now + MushroomPatches.GrowBack - TimeSpan.FromSeconds(30)));
        var again = patches.Pick(Tom, Beside(West), Both, Now + MushroomPatches.GrowBack);

        Assert.Multiple(() =>
        {
            Assert.That(early!.Message, Is.EqualTo("You picked these already. They grow back in 30 seconds."));
            Assert.That(again.Coins, Is.EqualTo(MushroomPatches.Coins));
        });
    }

    [Test]
    public void EachCat_PicksEachPatchForItself_AndAnotherPatchIsStillThere()
    {
        var patches = new MushroomPatches();
        patches.Pick(Tom, Beside(West), Both, Now);

        Assert.Multiple(() =>
        {
            Assert.That(patches.Pick(Felix, Beside(West), Both, Now).Coins, Is.EqualTo(MushroomPatches.Coins), "Tom's pick leaves Felix's patch");
            Assert.That(patches.Pick(Tom, Beside(East), Both, Now).Coins, Is.EqualTo(MushroomPatches.Coins), "the other patch");
        });
    }

    [Test]
    public void AwayFromEveryPatch_OrWhereThereAreNone_PickingIsRefusedWithWhy()
    {
        var patches = new MushroomPatches();

        var far = Assert.Throws<DomainException>(() => patches.Pick(Tom, new Position(0, 0), Both, Now));
        var none = Assert.Throws<DomainException>(() => patches.Pick(Tom, new Position(0, 0), [], Now));

        Assert.Multiple(() =>
        {
            Assert.That(far!.Message, Is.EqualTo("Walk up to the mushrooms to pick them."));
            Assert.That(none!.Message, Is.EqualTo("There are no mushrooms to pick here."));
        });
    }

    [Test]
    public void AWalkRoundTheForest_PaysFarLessThanFishing()
    {
        // Fishing pays some fifty coins a minute (FishCatalog); mini-games 40-60 for good play. Picking four patches
        // as soon as each grows back, with no walking at all, must stay well under a quarter of that.
        var bestPerMinute = 4 * MushroomPatches.Coins / MushroomPatches.GrowBack.TotalMinutes;
        var fishingPerMinute = FishCatalog.All.Sum(f => f.Coins * f.Weight) / (double)FishCatalog.All.Sum(f => f.Weight)
            * 60 / ((FishingLine.ShortestWait + FishingLine.LongestWait).TotalSeconds / 2);

        Assert.That(bestPerMinute, Is.LessThan(fishingPerMinute / 4));
    }

    [Test]
    public void TwoPatchesInReach_ThePickTakesTheOneNotPickedYet()
    {
        var close = new Prop(PropKinds.FieldMushrooms, new Position(-4, 0.9), 0.6);
        var patches = new MushroomPatches();
        IReadOnlyList<Prop> pair = [West, close];
        patches.Pick(Tom, Beside(West), pair, Now);

        Assert.That(patches.Pick(Tom, Beside(West), pair, Now).Coins, Is.EqualTo(MushroomPatches.Coins));
        Assert.That(() => patches.Pick(Tom, Beside(West), pair, Now), Throws.TypeOf<DomainException>());
    }
}
