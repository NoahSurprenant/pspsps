using Pspsps.Domain.Dojo;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Test;

public sealed class FireSuitTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 19, 12, 0, 0, TimeSpan.Zero);

    [Test]
    public void ThePieces_AreFeetBodyFaceThenHead_EarnedNotSold()
    {
        var pieces = FireSuit.Pieces.Select(id => ShopCatalog.Find(id)!).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(pieces.Select(p => p.Kind), Is.EqualTo(new[] { ItemKind.Feet, ItemKind.Body, ItemKind.Face, ItemKind.Hat }));
            Assert.That(pieces, Has.All.Property(nameof(ShopItem.Earned)).True);
            Assert.That(ShopCatalog.Earned.Select(i => i.Id), Is.EqualTo(FireSuit.Pieces.Append(ShopCatalog.AmuletId).Concat(WaterSuit.Pieces).Concat(SnowSuit.Items).Append(ShopCatalog.TuskCloakId).Append(ShopCatalog.TourGuideHatId)), "the fire suit, the amulet the Sensei gives, the water suit, the snow track's things (its suit first), Tusk's cloak and the tour guide hat");
            Assert.That(ShopCatalog.All.Select(i => i.Id).Intersect(FireSuit.Pieces), Is.Empty, "the shop sells none of them");
            Assert.That(ShopCatalog.Everything.Select(i => i.Name), Is.Unique);
            Assert.That(FireSuit.Thresholds, Is.EqualTo(new[] { 25, 75, 175, 325 }), "each piece takes more than the last");
            Assert.That(FireSuit.Full, Is.EqualTo(325));
        });
    }

    [TestCase(2, 1, 9)]
    [TestCase(2, 2, 3)]
    [TestCase(2, 3, 0)]
    [TestCase(3, 1, 12)]
    [TestCase(3, 2, 6)]
    [TestCase(3, 3, 3)]
    [TestCase(4, 1, 15)]
    [TestCase(4, 2, 9)]
    [TestCase(4, 3, 6)]
    [TestCase(4, 4, 3)]
    [TestCase(4, 5, 0)]
    [TestCase(4, 0, 0)]
    public void APlace_AddsItsExperience_ByHowManyCatsTheTableStartedWith(int cats, int place, int points) =>
        Assert.That(FireSuit.PointsFor(cats, place), Is.EqualTo(points));

    [TestCase(0, 1, 9)]
    [TestCase(1, 2, 3)]
    [TestCase(5, 1, 15)]
    public void ATableSizeOutsideTwoToFour_CountsAsTheNearest(int cats, int place, int points) =>
        Assert.That(FireSuit.PointsFor(cats, place), Is.EqualTo(points));

    [Test]
    public void Progress_FillsOnePieceAfterAnother_InOrder_EachBarFromItsThresholdToTheNext()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Progress(0), Is.EqualTo(("", "fire-sandals", 0, false)));
            Assert.That(Progress(24), Is.EqualTo(("", "fire-sandals", 96, false)));
            Assert.That(Progress(25), Is.EqualTo(("fire-sandals", "fire-robe", 0, false)));
            Assert.That(Progress(50), Is.EqualTo(("fire-sandals", "fire-robe", 50, false)), "25 of the robe's 50");
            Assert.That(Progress(74), Is.EqualTo(("fire-sandals", "fire-robe", 98, false)));
            Assert.That(Progress(75), Is.EqualTo(("fire-sandals fire-robe", "fire-mask", 0, false)));
            Assert.That(Progress(174), Is.EqualTo(("fire-sandals fire-robe", "fire-mask", 99, false)));
            Assert.That(Progress(250), Is.EqualTo(("fire-sandals fire-robe fire-mask", "fire-helmet", 50, false)), "75 of the helmet's 150");
            Assert.That(Progress(324), Is.EqualTo(("fire-sandals fire-robe fire-mask", "fire-helmet", 99, false)));
            Assert.That(Progress(325), Is.EqualTo(("fire-sandals fire-robe fire-mask fire-helmet", (string?)null, 100, true)));
            Assert.That(Progress(5000), Is.EqualTo(Progress(325)));
            Assert.That(Progress(-3), Is.EqualTo(Progress(0)));
        });
    }

    [Test]
    public void APieceIsOwned_OnceTheExperienceReachesItsThreshold()
    {
        Assert.Multiple(() =>
        {
            Assert.That(FireSuit.Owns(24, "fire-sandals"), Is.False);
            Assert.That(FireSuit.Owns(25, "fire-sandals"), Is.True);
            Assert.That(FireSuit.Owns(174, "fire-mask"), Is.False);
            Assert.That(FireSuit.Owns(175, "fire-mask") && !FireSuit.Owns(175, "fire-helmet"), Is.True);
            Assert.That(FireSuit.Owns(325, "fire-helmet"), Is.True);
            Assert.That(FireSuit.Owns(325, null), Is.False);
        });
    }

    [Test]
    public void WhatAGamePutsPastAThreshold_GoesOnToTheNextPiece_AndNothingPastTheLast()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Progress(FireSuit.Add(20, 9)), Is.EqualTo(("fire-sandals", "fire-robe", 8, false)), "29: 4 of the robe's 50");
            Assert.That(FireSuit.Add(320, 15), Is.EqualTo(325));
            Assert.That(FireSuit.Add(325, 15), Is.EqualTo(325), "once the suit is complete, games add nothing");
        });
    }

    [Test]
    public void ThreeWinsOfTwoCats_EarnTheSandals_AsDoThreeSecondsOfFour_AndThirdOrFourthAtFourAddTheirShare()
    {
        var wins = Player.CreateGuest("Ember", FurColor.Grey, Now);
        var seconds = Player.CreateGuest("Ash", FurColor.Grey, Now);
        wins.PlaceAtFireStones(1, cats: 2);
        wins.PlaceAtFireStones(1, cats: 2);
        var almost = wins.Owns("fire-sandals");
        wins.PlaceAtFireStones(1, cats: 2);
        for (var game = 0; game < 3; game++)
        {
            seconds.PlaceAtFireStones(2, cats: 4);
        }

        var afterSeconds = seconds.FireSuitXp;
        seconds.PlaceAtFireStones(3, cats: 4);
        seconds.PlaceAtFireStones(4, cats: 4);

        Assert.Multiple(() =>
        {
            Assert.That(almost, Is.False, "18 of 25");
            Assert.That((wins.FireWins, wins.FireSuitXp), Is.EqualTo((3, 27)));
            Assert.That(afterSeconds, Is.EqualTo(27));
            Assert.That((seconds.FireWins, seconds.FireSuitXp), Is.EqualTo((0, 36)), "only the winner's game is a win; third adds 6, fourth 3");
            Assert.That(wins.Owns("fire-sandals") && seconds.Owns("fire-sandals"), Is.True);
            Assert.That(wins.Owns("fire-robe"), Is.False);
        });
    }

    [Test]
    public void AnEarnedPiece_IsWornInItsSlot_AndTakenOff_ButNeverBought()
    {
        var player = Player.CreateGuest("Ember", FurColor.Grey, Now);
        player.EarnCoins(1000);
        var shop = RoomCatalog.Find(RoomCatalog.ShopId)!;

        var notYet = Assert.Throws<DomainException>(() => player.Wear("fire-sandals"));
        var bought = Assert.Throws<DomainException>(() => player.Buy("fire-sandals", shop, Now));
        for (var game = 0; game < 37; game++)
        {
            player.PlaceAtFireStones(1, cats: 2);
        }

        player.Wear("fire-sandals");
        player.Wear("fire-robe");
        player.Wear("fire-mask");
        player.Wear("fire-helmet");
        var dressed = (player.Feet, player.Body, player.Face, player.Hat);
        player.TakeOff("fire-robe");
        player.TakeOff("fire-sandals");
        player.TakeOff("fire-mask");

        Assert.Multiple(() =>
        {
            Assert.That(notYet?.Message, Is.EqualTo("Earn the Fire sandals at Fire Stones first."));
            Assert.That(bought?.Message, Does.Contain("isn't sold"));
            Assert.That(player.Coins, Is.EqualTo(1000));
            Assert.That(dressed, Is.EqualTo(("fire-sandals", "fire-robe", "fire-mask", "fire-helmet")));
            Assert.That((player.Feet, player.Body, player.Face, player.Hat), Is.EqualTo(((string?)null, (string?)null, (string?)null, "fire-helmet")));
            Assert.That(player.OutfitVersion, Is.EqualTo(7));
            Assert.That(player.CountOf("fire-mask"), Is.EqualTo(1));
            Assert.That(player.Items.Select(i => i.ItemId).Intersect(FireSuit.Pieces), Is.Empty, "earned, not listed as bought");
        });
    }

    private static (string Earned, string? Working, int Percent, bool Complete) Progress(int points)
    {
        var progress = FireSuit.Of(points);
        return (string.Join(' ', progress.Earned), progress.Working, progress.Percent, progress.Complete);
    }
}
