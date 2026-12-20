using Pspsps.Domain.Dojo;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Test;

public sealed class WaterSuitTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 20, 12, 0, 0, TimeSpan.Zero);

    [Test]
    public void ThePieces_AreFeetBodyFaceThenHead_EarnedNotSold()
    {
        var pieces = WaterSuit.Pieces.Select(id => ShopCatalog.Find(id)!).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(pieces.Select(p => p.Kind), Is.EqualTo(new[] { ItemKind.Feet, ItemKind.Body, ItemKind.Face, ItemKind.Hat }));
            Assert.That(pieces.Select(p => p.Name), Is.EqualTo(new[] { "Water sandals", "Water coat", "Water mask", "Water helmet" }));
            Assert.That(pieces, Has.All.Property(nameof(ShopItem.Earned)).True);
            Assert.That(ShopCatalog.All.Select(i => i.Id).Intersect(WaterSuit.Pieces), Is.Empty, "the shop sells none of them");
            Assert.That(ShopCatalog.Everything.Select(i => i.Name), Is.Unique);
            Assert.That(WaterSuit.Thresholds, Is.EqualTo(new[] { 128, 512, 1536, 3584 }), "each piece takes more than the last");
            Assert.That(WaterSuit.Full, Is.EqualTo(3584));
        });
    }

    [TestCase(2, 1, false, 48)]
    [TestCase(2, 2, false, 16)]
    [TestCase(2, 3, false, 0)]
    [TestCase(3, 1, false, 56)]
    [TestCase(3, 2, false, 40)]
    [TestCase(3, 3, false, 16)]
    [TestCase(4, 1, false, 64)]
    [TestCase(4, 2, false, 48)]
    [TestCase(4, 3, false, 40)]
    [TestCase(4, 4, false, 0)]
    [TestCase(4, 5, false, 0)]
    [TestCase(2, 2, true, 10)]
    [TestCase(3, 2, true, 25)]
    [TestCase(3, 3, true, 10)]
    [TestCase(4, 2, true, 30)]
    [TestCase(4, 3, true, 25)]
    [TestCase(4, 4, true, 0)]
    public void APlace_AddsItsExperience_ByHowManyCatsTheRaceStartedWith_AndFiveEighthsOfItWhenSweptOff(int cats, int place, bool swept, int points) =>
        Assert.That(WaterSuit.PointsFor(cats, place, swept), Is.EqualTo(points));

    [Test]
    public void AWin_IsWorthAtLeastFirstPlaceInARaceOfTwo() => Assert.That(WaterSuit.PerWin, Is.EqualTo(48));

    [Test]
    public void Progress_FillsOnePieceAfterAnother_InOrder_EachBarFromItsThresholdToTheNext()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Progress(0), Is.EqualTo(("", "water-sandals", 0, false)));
            Assert.That(Progress(127), Is.EqualTo(("", "water-sandals", 99, false)));
            Assert.That(Progress(128), Is.EqualTo(("water-sandals", "water-coat", 0, false)));
            Assert.That(Progress(320), Is.EqualTo(("water-sandals", "water-coat", 50, false)), "192 of the coat's 384");
            Assert.That(Progress(511), Is.EqualTo(("water-sandals", "water-coat", 99, false)));
            Assert.That(Progress(512), Is.EqualTo(("water-sandals water-coat", "water-mask", 0, false)));
            Assert.That(Progress(1024), Is.EqualTo(("water-sandals water-coat", "water-mask", 50, false)));
            Assert.That(Progress(1536), Is.EqualTo(("water-sandals water-coat water-mask", "water-helmet", 0, false)));
            Assert.That(Progress(2560), Is.EqualTo(("water-sandals water-coat water-mask", "water-helmet", 50, false)));
            Assert.That(Progress(3583), Is.EqualTo(("water-sandals water-coat water-mask", "water-helmet", 99, false)));
            Assert.That(Progress(3584), Is.EqualTo(("water-sandals water-coat water-mask water-helmet", (string?)null, 100, true)));
            Assert.That(Progress(50000), Is.EqualTo(Progress(3584)));
            Assert.That(Progress(-3), Is.EqualTo(Progress(0)));
        });
    }

    [Test]
    public void APieceIsOwned_OnceTheExperienceReachesItsThreshold()
    {
        Assert.Multiple(() =>
        {
            Assert.That(WaterSuit.Owns(127, "water-sandals"), Is.False);
            Assert.That(WaterSuit.Owns(128, "water-sandals"), Is.True);
            Assert.That(WaterSuit.Owns(1535, "water-mask"), Is.False);
            Assert.That(WaterSuit.Owns(1536, "water-mask") && !WaterSuit.Owns(1536, "water-helmet"), Is.True);
            Assert.That(WaterSuit.Owns(3584, "water-helmet"), Is.True);
        });
    }

    [Test]
    public void WhatARacePutsPastAThreshold_GoesOnToTheNextPiece_AndNothingPastTheLast()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Progress(WaterSuit.Add(100, 48)), Is.EqualTo(("water-sandals", "water-coat", 5, false)), "148: 20 of the coat's 384");
            Assert.That(WaterSuit.Add(3560, 64), Is.EqualTo(3584));
            Assert.That(WaterSuit.Add(3584, 48), Is.EqualTo(3584), "once the suit is complete, races add nothing");
        });
    }

    [Test]
    public void ThreeWinsOfTwo_EarnTheSandals_AsDoFourSecondsOfThree_AndASweptThirdAddsFiveEighths()
    {
        var wins = Player.CreateGuest("Brook", FurColor.Grey, Now);
        var seconds = Player.CreateGuest("Rill", FurColor.Grey, Now);
        var swept = Player.CreateGuest("Eddy", FurColor.Grey, Now);
        for (var race = 0; race < 3; race++)
        {
            wins.PlaceAtCascadeRun(1, cats: 2);
        }

        for (var race = 0; race < 3; race++)
        {
            seconds.PlaceAtCascadeRun(2, cats: 3);
        }

        var almost = seconds.Owns("water-sandals");
        seconds.PlaceAtCascadeRun(2, cats: 3);
        swept.PlaceAtCascadeRun(3, cats: 3, swept: true);
        swept.PlaceAtCascadeRun(4, cats: 4);

        Assert.Multiple(() =>
        {
            Assert.That((wins.WaterWins, wins.WaterSuitPoints), Is.EqualTo((3, 144)));
            Assert.That(almost, Is.False, "120 of 128");
            Assert.That((seconds.WaterWins, seconds.WaterSuitPoints), Is.EqualTo((0, 160)), "only the winner's race is a win");
            Assert.That((swept.WaterWins, swept.WaterSuitPoints), Is.EqualTo((0, 10)), "five eighths of third's 16; fourth of four adds nothing");
            Assert.That(wins.Owns("water-sandals") && seconds.Owns("water-sandals"), Is.True);
            Assert.That(wins.Owns("water-coat"), Is.False);
            Assert.That(wins.FireSuitPoints, Is.Zero, "the fire suit is apart");
        });
    }

    [Test]
    public void AnEarnedPiece_IsWornInItsSlot_AndTakenOff_ButNeverBought()
    {
        var player = Player.CreateGuest("Brook", FurColor.Grey, Now);
        player.EarnCoins(1000);
        var shop = RoomCatalog.Find(RoomCatalog.ShopId)!;

        var notYet = Assert.Throws<DomainException>(() => player.Wear("water-sandals"));
        var bought = Assert.Throws<DomainException>(() => player.Buy("water-coat", shop, Now));
        for (var race = 0; race < 75; race++)
        {
            player.PlaceAtCascadeRun(1, cats: 2);
        }

        player.Wear("water-sandals");
        player.Wear("water-coat");
        player.Wear("water-mask");
        player.Wear("water-helmet");
        var dressed = (player.Feet, player.Body, player.Face, player.Hat);
        player.TakeOff("water-coat");

        Assert.Multiple(() =>
        {
            Assert.That(notYet?.Message, Is.EqualTo("Earn the Water sandals at Cascade Run first."));
            Assert.That(bought?.Message, Is.EqualTo("The Water coat isn't sold: it's earned at Cascade Run, in the water dojo."));
            Assert.That(player.Coins, Is.EqualTo(1000));
            Assert.That(dressed, Is.EqualTo(("water-sandals", "water-coat", "water-mask", "water-helmet")));
            Assert.That(player.Body, Is.Null);
            Assert.That(player.CountOf("water-mask"), Is.EqualTo(1));
            Assert.That(player.Owns("fire-sandals"), Is.False, "the water suit earns none of the fire suit");
            Assert.That(player.Items.Select(i => i.ItemId).Intersect(WaterSuit.Pieces), Is.Empty, "earned, not listed as bought");
        });
    }

    [Test]
    public void ACatWithThreePieces_CanWearTheMask_ButNotYetTheHelmet()
    {
        var player = Player.CreateGuest("Brook", FurColor.Grey, Now);
        for (var race = 0; race < 40; race++)
        {
            player.PlaceAtCascadeRun(1, cats: 2);
        }

        player.Wear("water-mask");
        var helmet = Assert.Throws<DomainException>(() => player.Wear("water-helmet"));

        Assert.Multiple(() =>
        {
            Assert.That(player.WaterSuitPoints, Is.EqualTo(1920), "40 wins of two: the mask is 1536, the helmet 3584");
            Assert.That(player.Face, Is.EqualTo("water-mask"));
            Assert.That(helmet?.Message, Is.EqualTo("Earn the Water helmet at Cascade Run first."));
            Assert.That(player.Hat, Is.Null);
        });
    }

    [TestCase(0, 0, 0)]
    [TestCase(12, 3, 144)]
    [TestCase(200, 3, 200)]
    [TestCase(0, 500, 3584)]
    public void Points_AreNeverLessThanTheWinsAreWorth_UpToTheWholeSuit(int points, int wins, int atLeast) =>
        Assert.That(WaterSuit.AtLeastForWins(points, wins), Is.EqualTo(atLeast));

    private static (string Earned, string? Working, int Percent, bool Complete) Progress(int points)
    {
        var progress = WaterSuit.Of(points);
        return (string.Join(' ', progress.Earned), progress.Working, progress.Percent, progress.Complete);
    }
}
