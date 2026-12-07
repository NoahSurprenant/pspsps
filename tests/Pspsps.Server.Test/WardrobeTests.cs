using Pspsps.Application.Shop;
using Pspsps.Domain.Players;

namespace Pspsps.Server.Test;

public sealed class WardrobeTests
{
    [Test]
    public void ACatWithAPlainFurOfItsOwnAlready_HasItOnce_AndThePatternedOneItBought()
    {
        // Born grey (a row for that plain fur), and it has bought a calico coat.
        var player = Player.CreateGuest("Whiskers", FurColor.Grey, new DateTimeOffset(2026, 12, 7, 12, 0, 0, TimeSpan.Zero));
        player.EarnCoins(200);
        player.Buy("fur-calico", Pspsps.Domain.Rooms.RoomCatalog.Find(Pspsps.Domain.Rooms.RoomCatalog.ShopId), DateTimeOffset.UnixEpoch);

        var wardrobe = Wardrobe.Of(player);

        Assert.Multiple(() =>
        {
            Assert.That(wardrobe.Owned.Count(id => id == "fur-grey"), Is.EqualTo(1));
            Assert.That(wardrobe.Owned.Where(id => id.StartsWith("fur-", StringComparison.Ordinal)), Is.EquivalentTo(
                new[] { "fur-orange", "fur-black", "fur-white", "fur-grey", "fur-cream", "fur-brown", "fur-calico" }));
        });
    }

    [Test]
    public void ACatsWardrobe_HoldsEveryPlainFur_SoItsCardOffersThemToWear()
    {
        var player = Player.CreateGuest("Whiskers", FurColor.Grey, new DateTimeOffset(2026, 12, 7, 12, 0, 0, TimeSpan.Zero));

        var wardrobe = Wardrobe.Of(player);

        Assert.Multiple(() =>
        {
            Assert.That(wardrobe.Owned, Is.SupersetOf(new[] { "fur-orange", "fur-black", "fur-white", "fur-grey", "fur-cream", "fur-brown" }));
            Assert.That(wardrobe.Owned, Has.None.EqualTo("fur-calico"));
            Assert.That(wardrobe.Counts["fur-black"], Is.EqualTo(1));
            Assert.That(wardrobe.Counts["cat-bed"], Is.EqualTo(1), "what it has of its own is still there");
        });
    }
}
