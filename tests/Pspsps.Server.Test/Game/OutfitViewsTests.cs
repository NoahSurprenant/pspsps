using Pspsps.Application.Shop;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Server.Game;

namespace Pspsps.Server.Test.Game;

/// <summary>What a cat wears, as pods and browsers are told it: the front paws' thing too.</summary>
public sealed class OutfitViewsTests
{
    private static readonly Guid Tom = Guid.NewGuid();

    [Test]
    public void WhatIsInTheFrontPaws_GoesWithTheOutfit_TheCard_AndTheCatInTheRoom()
    {
        var wardrobe = new Wardrobe(Tom, 0, new Dictionary<string, int>(), FurColor.Grey, null, null, 3, Body: "blizzard-gi", Hand: "tide-hammer");
        var cat = new CatInRoom(Tom, "Tom", FurColor.Grey, new Position(0, 0), Hand: "flame-nunchaku");
        var card = new PlayerCard(Tom, "Tom", "Grey", Hand: "ice-shuriken");

        Assert.Multiple(() =>
        {
            Assert.That(OutfitView.From(wardrobe).Hand, Is.EqualTo("tide-hammer"));
            Assert.That(OutfitView.From(wardrobe).Clothes.Hand, Is.EqualTo("tide-hammer"));
            Assert.That(OutfitView.From(cat).Hand, Is.EqualTo("flame-nunchaku"));
            Assert.That(CatView.From(cat).Hand, Is.EqualTo("flame-nunchaku"));
            Assert.That(card.Clothes.Hand, Is.EqualTo("ice-shuriken"));
            Assert.That(ShopView.From(wardrobe, _ => true).Hand, Is.EqualTo("tide-hammer"));
        });
    }
}
