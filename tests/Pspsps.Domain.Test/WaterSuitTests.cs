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
            Assert.That(WaterSuit.Full, Is.EqualTo(400));
        });
    }

    [TestCase(1, 5)]
    [TestCase(2, 2)]
    [TestCase(3, 1)]
    [TestCase(4, 0)]
    [TestCase(5, 0)]
    public void APlace_AddsItsPercentOfAPiece(int place, int points) =>
        Assert.That(WaterSuit.PointsFor(place), Is.EqualTo(points));

    [Test]
    public void Progress_FillsOnePieceAfterAnother_InOrder()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Progress(0), Is.EqualTo(("", "water-sandals", 0, false)));
            Assert.That(Progress(99), Is.EqualTo(("", "water-sandals", 99, false)));
            Assert.That(Progress(100), Is.EqualTo(("water-sandals", "water-coat", 0, false)));
            Assert.That(Progress(257), Is.EqualTo(("water-sandals water-coat", "water-mask", 57, false)));
            Assert.That(Progress(399), Is.EqualTo(("water-sandals water-coat water-mask", "water-helmet", 99, false)));
            Assert.That(Progress(400), Is.EqualTo(("water-sandals water-coat water-mask water-helmet", (string?)null, 100, true)));
            Assert.That(Progress(5000), Is.EqualTo(Progress(400)));
            Assert.That(Progress(-3), Is.EqualTo(Progress(0)));
        });
    }

    [Test]
    public void WhatARacePutsPastAFullBar_GoesOnToTheNextPiece_AndNothingPastTheLast()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Progress(WaterSuit.Add(98, WaterSuit.FirstPlace)), Is.EqualTo(("water-sandals", "water-coat", 3, false)));
            Assert.That(Progress(WaterSuit.Add(199, WaterSuit.SecondPlace)), Is.EqualTo(("water-sandals water-coat", "water-mask", 1, false)));
            Assert.That(Progress(WaterSuit.Add(99, WaterSuit.ThirdPlace)), Is.EqualTo(("water-sandals", "water-coat", 0, false)));
            Assert.That(WaterSuit.Add(398, WaterSuit.FirstPlace), Is.EqualTo(400));
            Assert.That(WaterSuit.Add(400, WaterSuit.FirstPlace), Is.EqualTo(400));
        });
    }

    [Test]
    public void TwentyWins_EarnThePiece_AsDoFiftySeconds_AndAHundredThirds()
    {
        var wins = Player.CreateGuest("Brook", FurColor.Grey, Now);
        var seconds = Player.CreateGuest("Rill", FurColor.Grey, Now);
        var thirds = Player.CreateGuest("Eddy", FurColor.Grey, Now);
        for (var race = 0; race < 20; race++)
        {
            wins.PlaceAtCascadeRun(1);
        }

        for (var race = 0; race < 50; race++)
        {
            seconds.PlaceAtCascadeRun(2);
        }

        for (var race = 0; race < 99; race++)
        {
            thirds.PlaceAtCascadeRun(3);
        }

        var almost = thirds.Owns("water-sandals");
        thirds.PlaceAtCascadeRun(3);
        thirds.PlaceAtCascadeRun(4);

        Assert.Multiple(() =>
        {
            Assert.That((wins.WaterWins, wins.WaterSuitPoints), Is.EqualTo((20, 100)));
            Assert.That((seconds.WaterWins, seconds.WaterSuitPoints), Is.EqualTo((0, 100)), "only the winner's race is a win");
            Assert.That((thirds.WaterWins, thirds.WaterSuitPoints), Is.EqualTo((0, 100)), "fourth adds nothing");
            Assert.That(almost, Is.False);
            Assert.That(wins.Owns("water-sandals") && seconds.Owns("water-sandals") && thirds.Owns("water-sandals"), Is.True);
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
        for (var race = 0; race < 80; race++)
        {
            player.PlaceAtCascadeRun(1);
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
        for (var race = 0; race < 60; race++)
        {
            player.PlaceAtCascadeRun(1);
        }

        player.Wear("water-mask");
        var helmet = Assert.Throws<DomainException>(() => player.Wear("water-helmet"));

        Assert.Multiple(() =>
        {
            Assert.That(player.WaterSuitPoints, Is.EqualTo(300));
            Assert.That(player.Face, Is.EqualTo("water-mask"));
            Assert.That(helmet?.Message, Is.EqualTo("Earn the Water helmet at Cascade Run first."));
            Assert.That(player.Hat, Is.Null);
        });
    }

    [TestCase(0, 0, 0)]
    [TestCase(12, 3, 15)]
    [TestCase(40, 3, 40)]
    [TestCase(0, 500, 400)]
    public void Points_AreNeverLessThanTheWinsAreWorth_UpToTheWholeSuit(int points, int wins, int atLeast) =>
        Assert.That(WaterSuit.AtLeastForWins(points, wins), Is.EqualTo(atLeast));

    private static (string Earned, string? Working, int Percent, bool Complete) Progress(int points)
    {
        var progress = WaterSuit.Of(points);
        return (string.Join(' ', progress.Earned), progress.Working, progress.Percent, progress.Complete);
    }
}
