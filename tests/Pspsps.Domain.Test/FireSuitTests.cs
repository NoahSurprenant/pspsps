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
            Assert.That(ShopCatalog.Earned.Select(i => i.Id), Is.EqualTo(FireSuit.Pieces.Append(ShopCatalog.AmuletId).Concat(WaterSuit.Pieces).Concat(SnowSuit.Pieces)), "the fire suit, the amulet the Sensei gives, the water suit and the snow suit");
            Assert.That(ShopCatalog.All.Select(i => i.Id).Intersect(FireSuit.Pieces), Is.Empty, "the shop sells none of them");
            Assert.That(ShopCatalog.Everything.Select(i => i.Name), Is.Unique);
            Assert.That(FireSuit.Full, Is.EqualTo(400));
        });
    }

    [TestCase(1, 5)]
    [TestCase(2, 2)]
    [TestCase(3, 0)]
    [TestCase(4, 0)]
    public void APlace_AddsItsPercentOfAPiece(int place, int points) =>
        Assert.That(FireSuit.PointsFor(place), Is.EqualTo(points));

    [Test]
    public void Progress_FillsOnePieceAfterAnother_InOrder()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Progress(0), Is.EqualTo(("", "fire-sandals", 0, false)));
            Assert.That(Progress(99), Is.EqualTo(("", "fire-sandals", 99, false)));
            Assert.That(Progress(100), Is.EqualTo(("fire-sandals", "fire-robe", 0, false)));
            Assert.That(Progress(257), Is.EqualTo(("fire-sandals fire-robe", "fire-mask", 57, false)));
            Assert.That(Progress(399), Is.EqualTo(("fire-sandals fire-robe fire-mask", "fire-helmet", 99, false)));
            Assert.That(Progress(400), Is.EqualTo(("fire-sandals fire-robe fire-mask fire-helmet", (string?)null, 100, true)));
            Assert.That(Progress(5000), Is.EqualTo(Progress(400)));
            Assert.That(Progress(-3), Is.EqualTo(Progress(0)));
        });
    }

    [Test]
    public void WhatAGamePutsPastAFullBar_GoesOnToTheNextPiece_AndNothingPastTheLast()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Progress(FireSuit.Add(98, FireSuit.FirstPlace)), Is.EqualTo(("fire-sandals", "fire-robe", 3, false)));
            Assert.That(Progress(FireSuit.Add(299, FireSuit.SecondPlace)), Is.EqualTo(("fire-sandals fire-robe fire-mask", "fire-helmet", 1, false)));
            Assert.That(FireSuit.Add(398, FireSuit.FirstPlace), Is.EqualTo(400));
            Assert.That(FireSuit.Add(400, FireSuit.FirstPlace), Is.EqualTo(400));
        });
    }

    [Test]
    public void TwentyWins_EarnThePiece_AndFiftySeconds()
    {
        var wins = Player.CreateGuest("Ember", FurColor.Grey, Now);
        var seconds = Player.CreateGuest("Ash", FurColor.Grey, Now);
        for (var game = 0; game < 20; game++)
        {
            wins.PlaceAtFireStones(1);
        }

        for (var game = 0; game < 49; game++)
        {
            seconds.PlaceAtFireStones(2);
        }

        var almost = seconds.Owns("fire-sandals");
        seconds.PlaceAtFireStones(2);
        seconds.PlaceAtFireStones(3);
        seconds.PlaceAtFireStones(4);

        Assert.Multiple(() =>
        {
            Assert.That((wins.FireWins, wins.FireSuitPoints), Is.EqualTo((20, 100)));
            Assert.That((seconds.FireWins, seconds.FireSuitPoints), Is.EqualTo((0, 100)), "only the winner's game is a win; third and fourth add nothing");
            Assert.That(almost, Is.False);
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
        for (var game = 0; game < 80; game++)
        {
            player.PlaceAtFireStones(1);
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
