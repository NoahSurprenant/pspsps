using Pspsps.Domain.Fishing;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Test;

public sealed class ShopTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 17, 12, 0, 0, TimeSpan.Zero);

    /// <summary>The shop, where its catalogue stands: the one place things are bought.</summary>
    private static readonly RoomDefinition InTheShop = RoomCatalog.Find(RoomCatalog.ShopId)!;

    /// <summary>A Mall: another room with a catalogue, under the Mall's ID.</summary>
    private static readonly RoomDefinition InTheMall = InTheShop with { Id = RoomCatalog.MallId };

    [Test]
    public void Catalogue_HasHatsCollarsAndEveryFur_WithUniqueIdsAndPositivePrices()
    {
        Assert.Multiple(() =>
        {
            Assert.That(ShopCatalog.All.Select(i => i.Id), Is.Unique);
            Assert.That(ShopCatalog.All.Select(i => i.Name), Is.Unique);
            Assert.That(ShopCatalog.All, Has.All.Property(nameof(ShopItem.Price)).GreaterThan(0));
            Assert.That(ShopCatalog.All.Count(i => i.Kind == ItemKind.Hat), Is.GreaterThanOrEqualTo(4));
            Assert.That(ShopCatalog.All.Count(i => i.Kind == ItemKind.Collar), Is.GreaterThanOrEqualTo(3));
            Assert.That(
                ShopCatalog.All.Where(i => i.Kind == ItemKind.Fur).Select(i => i.Fur),
                Is.EquivalentTo(Enum.GetValues<FurColor>().Cast<FurColor?>()));
            Assert.That(ShopCatalog.All.Where(i => i.Kind != ItemKind.Fur), Has.All.Property(nameof(ShopItem.Fur)).Null);
            Assert.That(ShopCatalog.All.Select(i => i.Id), Has.All.Length.LessThanOrEqualTo(32), "the database keeps 32 characters");
        });
    }

    [Test]
    public void TheMall_SellsTheFurnitureForAHome_AndTheCatShopEverythingForTheCat()
    {
        Assert.Multiple(() =>
        {
            Assert.That(
                ShopCatalog.All.Where(i => i.AtTheMall).Select(i => i.Id),
                Is.EquivalentTo(new[] { PropKinds.Plant, PropKinds.FloorLamp, PropKinds.Rug, PropKinds.CafeTable, PropKinds.Armchair, PropKinds.Bookshelf, PropKinds.Sofa }));
            foreach (var item in ShopCatalog.All.Where(i => !i.ForPets))
            {
                Assert.That(ShopCatalog.SoldIn(item, RoomCatalog.MallId, mallOpen: true), Is.EqualTo(item.AtTheMall), $"{item.Id} at the Mall");
                Assert.That(ShopCatalog.SoldIn(item, RoomCatalog.ShopId, mallOpen: true), Is.Not.EqualTo(item.AtTheMall), $"{item.Id} at the Cat Shop");
                Assert.That(ShopCatalog.SoldIn(item, RoomCatalog.ShopId, mallOpen: false), Is.True, $"{item.Id} with no Mall: nothing is out of reach");
            }
        });
    }

    [Test]
    public void Buy_AtTheWrongShop_IsRefused_AndSaysWhereItIsSold()
    {
        var player = Player.CreateGuest("Whiskers", FurColor.Calico, Now);
        player.EarnCoins(1000);

        var sofa = Assert.Throws<DomainException>(() => player.Buy(PropKinds.Sofa, InTheShop, Now, mallOpen: true));
        var bed = Assert.Throws<DomainException>(() => player.Buy(PropKinds.CatTree, InTheMall, Now, mallOpen: true));
        player.Buy(PropKinds.Sofa, InTheMall, Now, mallOpen: true);

        Assert.Multiple(() =>
        {
            Assert.That(sofa!.Message, Is.EqualTo("You can buy the Sofa at the Mall."));
            Assert.That(bed!.Message, Is.EqualTo("You can buy the Cat tree at the Cat Shop, off Town Square."));
            Assert.That(player.CountOf(PropKinds.Sofa), Is.EqualTo(1));
            Assert.That(player.Coins, Is.EqualTo(650));
        });
    }

    [Test]
    public void Prices_AFirstHatAfterAFewCatches_TheCrownMuchLater()
    {
        var averageCatch = FishCatalog.All.Sum(f => (double)f.Coins * f.Weight) / FishCatalog.All.Sum(f => f.Weight);
        var hats = ShopCatalog.All.Where(i => i.Kind == ItemKind.Hat).ToList();

        // A catch is worth about seven coins, so the first hat is four or five catches away.
        Assert.That(hats.Min(h => h.Price) / averageCatch, Is.InRange(2.0, 8.0), "catches for the cheapest hat");
        Assert.That(ShopCatalog.Find("crown")!.Price / averageCatch, Is.GreaterThan(50), "catches for the crown");
        Assert.That(ShopCatalog.Find("crown")!.Price, Is.EqualTo(hats.Max(h => h.Price)));
    }

    [Test]
    public void ANewCat_OwnsTheCoatItWasBornWith_AndItsBed_AndWearsNothingElse()
    {
        var player = Player.CreateGuest("Whiskers", FurColor.Calico, Now);

        Assert.Multiple(() =>
        {
            Assert.That(player.Items.Select(i => i.ItemId), Is.EqualTo(new[] { "fur-calico", "cat-bed" }));
            Assert.That(player.Owns("fur-calico"), Is.True);
            Assert.That(player.Hat, Is.Null);
            Assert.That(player.Collar, Is.Null);
        });
    }

    [Test]
    public void Buy_PaysThePrice_AndThePlayerHasIt()
    {
        var player = WithCoins(100);

        var bought = player.Buy("party-hat", InTheShop, Now);

        Assert.Multiple(() =>
        {
            Assert.That(bought.Name, Is.EqualTo("Party hat"));
            Assert.That(player.Coins, Is.EqualTo(70));
            Assert.That(player.Owns("party-hat"), Is.True);
            Assert.That(player.Items.Single(i => i.ItemId == "party-hat").At, Is.EqualTo(Now));
            Assert.That(player.Hat, Is.Null, "buying doesn't put it on");
        });
    }

    [Test]
    public void Buy_WithExactlyThePrice_LeavesNoCoins()
    {
        var player = WithCoins(30);

        player.Buy("party-hat", InTheShop, Now);

        Assert.That(player.Coins, Is.Zero);
    }

    [Test]
    public void Buy_RefusesWhatThePlayerCantAfford_AndChangesNothing()
    {
        var player = WithCoins(29);

        var refused = Assert.Throws<DomainException>(() => player.Buy("party-hat", InTheShop, Now));

        Assert.That(refused?.Message, Is.EqualTo("The Party hat costs 30 coins. You have 29."));
        Assert.That(player.Coins, Is.EqualTo(29));
        Assert.That(player.Owns("party-hat"), Is.False);
    }

    [Test]
    public void Buy_RefusesWhatThePlayerHasAlready_AndChargesNothing()
    {
        var player = WithCoins(100);
        player.Buy("bow", InTheShop, Now);

        var twice = Assert.Throws<DomainException>(() => player.Buy("bow", InTheShop, Now));
        var bornWith = Assert.Throws<DomainException>(() => player.Buy("fur-grey", InTheShop, Now));

        Assert.That(twice?.Message, Is.EqualTo("You already have the Bow."));
        Assert.That(bornWith?.Message, Is.EqualTo("You already have the Grey fur."));
        Assert.That(player.Coins, Is.EqualTo(55));
        Assert.That(player.Items.Count(i => i.ItemId == "bow"), Is.EqualTo(1));
    }

    [TestCase("")]
    [TestCase("hat")]
    [TestCase("PARTY-HAT")]
    public void Buy_RefusesWhatIsntInTheShop(string itemId)
    {
        var player = WithCoins(100);

        var refused = Assert.Throws<DomainException>(() => player.Buy(itemId, InTheShop, Now));

        Assert.That(refused?.Message, Is.EqualTo("That isn't in the shop."));
        Assert.That(player.Coins, Is.EqualTo(100));
    }

    [Test]
    public void Wear_PutsOnOneHatAndOneCollar_ANewOneReplacingTheOld()
    {
        var player = WithCoins(200);
        player.Buy("party-hat", InTheShop, Now);
        player.Buy("beanie", InTheShop, Now);
        player.Buy("red-collar", InTheShop, Now);
        player.Buy("bell-collar", InTheShop, Now);

        player.Wear("party-hat");
        player.Wear("red-collar");
        player.Wear("beanie");
        player.Wear("bell-collar");

        Assert.That((player.Hat, player.Collar), Is.EqualTo(("beanie", "bell-collar")));
    }

    [Test]
    public void Wear_AFur_ChangesTheCoat_AndTheOldOneCanBeWornAgain()
    {
        var player = WithCoins(200);
        player.Buy("fur-tuxedo", InTheShop, Now);

        player.Wear("fur-tuxedo");
        Assert.That(player.FurColor, Is.EqualTo(FurColor.Tuxedo));

        player.Wear("fur-grey");
        Assert.That(player.FurColor, Is.EqualTo(FurColor.Grey));
    }

    [Test]
    public void Wear_RefusesWhatThePlayerHasntBought()
    {
        var player = WithCoins(1000);

        var hat = Assert.Throws<DomainException>(() => player.Wear("crown"));
        var fur = Assert.Throws<DomainException>(() => player.Wear("fur-calico"));
        var nothing = Assert.Throws<DomainException>(() => player.Wear("cape"));

        Assert.Multiple(() =>
        {
            Assert.That(hat?.Message, Is.EqualTo("Buy the Crown first."));
            Assert.That(fur?.Message, Is.EqualTo("Buy the Calico fur first."));
            Assert.That(nothing?.Message, Is.EqualTo("That isn't in the shop."));
            Assert.That(player.Hat, Is.Null);
            Assert.That(player.FurColor, Is.EqualTo(FurColor.Grey));
        });
    }

    [Test]
    public void TakeOff_TakesOffTheHatOrCollarWorn_AndKeepsIt()
    {
        var player = WithCoins(100);
        player.Buy("bow", InTheShop, Now);
        player.Buy("blue-collar", InTheShop, Now);
        player.Wear("bow");
        player.Wear("blue-collar");

        player.TakeOff("bow");
        Assert.That((player.Hat, player.Collar), Is.EqualTo(((string?)null, "blue-collar")));
        player.TakeOff("blue-collar");
        Assert.That((player.Hat, player.Collar), Is.EqualTo(((string?)null, (string?)null)));
        Assert.That(player.Owns("bow") && player.Owns("blue-collar"), Is.True);
    }

    [Test]
    public void EveryChangeOfOutfit_CountsUp_SoARoomCanTellANewerOneFromAnOlder()
    {
        var player = WithCoins(100);
        player.Buy("bow", InTheShop, Now);
        Assert.That(player.OutfitVersion, Is.Zero, "buying puts nothing on");

        player.Wear("bow");
        player.Wear("fur-grey");
        player.TakeOff("bow");

        Assert.That(player.OutfitVersion, Is.EqualTo(3));
        Assert.Throws<DomainException>(() => player.TakeOff("bow"));
        Assert.That(player.OutfitVersion, Is.EqualTo(3), "a refused change counts nothing");
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("   ")]
    public void TakeOff_NothingNamed_IsRefused_AndCountsNothing_EvenWithEverySlotEmpty(string? itemId)
    {
        // A cat wearing nothing: every slot is null, which a null item must never match.
        var player = Player.CreateGuest("Whiskers", FurColor.Grey, Now);

        var refused = Assert.Throws<DomainException>(() => player.TakeOff(itemId!));

        Assert.That(refused?.Message, Is.EqualTo("You aren't wearing that."));
        Assert.That(player.OutfitVersion, Is.Zero);
    }

    [Test]
    public void TakeOff_RefusesWhatIsntWorn_AndTheFur()
    {
        var player = WithCoins(100);
        player.Buy("bow", InTheShop, Now);

        var notWorn = Assert.Throws<DomainException>(() => player.TakeOff("bow"));
        var fur = Assert.Throws<DomainException>(() => player.TakeOff("fur-grey"));

        Assert.That(notWorn?.Message, Is.EqualTo("You aren't wearing that."));
        Assert.That(fur?.Message, Does.StartWith("A cat always has its fur."));
        Assert.That(player.FurColor, Is.EqualTo(FurColor.Grey));
    }

    [Test]
    public void FurOf_IsTheShopItemForEachColour_AndRefusesOneThatDoesntExist()
    {
        Assert.That(ShopCatalog.FurOf(FurColor.Cream).Id, Is.EqualTo("fur-cream"));
        Assert.Throws<DomainException>(() => ShopCatalog.FurOf((FurColor)99));
        Assert.Throws<DomainException>(() => Player.CreateGuest("Whiskers", (FurColor)99, Now));
    }

    [Test]
    public void Furniture_CanBeBoughtAgain_UpToAFew_EachTimePaidFor()
    {
        var player = WithCoins(1000);

        for (var i = 0; i < ShopCatalog.MaxOfEachFurniture; i++)
        {
            player.Buy("plant", InTheShop, Now);
        }

        var more = Assert.Throws<DomainException>(() => player.Buy("plant", InTheShop, Now));

        Assert.Multiple(() =>
        {
            Assert.That(player.CountOf("plant"), Is.EqualTo(ShopCatalog.MaxOfEachFurniture));
            Assert.That(player.Coins, Is.EqualTo(1000 - (ShopCatalog.MaxOfEachFurniture * 35)));
            Assert.That(player.Items.Count(i => i.ItemId == "plant"), Is.EqualTo(1), "one row, counted");
            Assert.That(more!.Message, Is.EqualTo("You have 5 of the Potted plant already: that's as many as a cat can keep."));
        });
    }

    [Test]
    public void ANewCat_HasOneOfWhatItWasBornWith_AndNoneOfTheRest()
    {
        var player = WithCoins(1);

        Assert.Multiple(() =>
        {
            Assert.That(player.CountOf("fur-grey"), Is.EqualTo(1));
            Assert.That(player.CountOf(ShopCatalog.StarterFurniture), Is.EqualTo(1));
            Assert.That(player.CountOf("sofa"), Is.Zero);
        });
    }

    [Test]
    public void Wear_Furniture_IsRefused()
    {
        var player = WithCoins(1);

        var refused = Assert.Throws<DomainException>(() => player.Wear(ShopCatalog.StarterFurniture));

        Assert.That(refused!.Message, Is.EqualTo("The Cat bed goes in your home, not on your cat."));
    }

    [Test]
    public void Furniture_IsPricedAgainstFishing_FromAFewCatchesToALongSit()
    {
        var averageCatch = FishCatalog.All.Sum(f => (double)f.Coins * f.Weight) / FishCatalog.All.Sum(f => f.Weight);
        var furniture = ShopCatalog.All.Where(i => i.IsFurniture).ToList();

        // A catch is worth about seven coins: the cheapest piece is about five catches, the dearest about fifty.
        Assert.That(furniture.Min(f => f.Price) / averageCatch, Is.InRange(2.0, 8.0), "catches for the cheapest piece");
        Assert.That(furniture.Max(f => f.Price) / averageCatch, Is.InRange(30.0, 80.0), "catches for the dearest piece");
    }

    [Test]
    public void TheShop_IsTheOneRoomWithTheCatalogue_ThroughADoorFromTownSquare_AndBack()
    {
        var square = RoomCatalog.Find("town-square")!;
        var toShop = square.GetDoor(RoomCatalog.ShopId);
        var back = InTheShop.GetDoor(toShop.ToDoor!);

        Assert.Multiple(() =>
        {
            Assert.That(RoomCatalog.All.Where(r => r.HasCatalogue).Select(r => r.Id), Is.EqualTo(new[] { RoomCatalog.ShopId }));
            Assert.That(InTheShop.Props.Count(p => p.Kind == PropKinds.CatalogueStand), Is.EqualTo(1), "one stand to buy at");
            Assert.That(toShop.ToRoom, Is.EqualTo(RoomCatalog.ShopId));
            Assert.That((back.ToRoom, back.ToDoor), Is.EqualTo(("town-square", (string?)RoomCatalog.ShopId)));
            Assert.That(Home.Layout.HasCatalogue, Is.False, "a home sells nothing");
        });
    }

    [TestCase("town-square")]
    [TestCase("cafe")]
    public void Buy_AnywhereButTheShop_IsRefused_AndNothingIsSpent(string roomId)
    {
        var player = WithCoins(100);

        var refused = Assert.Throws<DomainException>(() => player.Buy("party-hat", RoomCatalog.Find(roomId), Now));

        Assert.Multiple(() =>
        {
            Assert.That(refused!.Message, Is.EqualTo(Player.BuyInTheShop));
            Assert.That(player.Coins, Is.EqualTo(100));
            Assert.That(player.Owns("party-hat"), Is.False);
        });
    }

    [Test]
    public void Buy_FromAHome_OrFromNoRoom_IsRefused()
    {
        var player = WithCoins(100);

        Assert.Multiple(() =>
        {
            Assert.That(() => player.Buy("plant", Home.Layout, Now), Throws.TypeOf<DomainException>().With.Message.EqualTo(Player.BuyInTheShop));
            Assert.That(() => player.Buy("plant", null, Now), Throws.TypeOf<DomainException>().With.Message.EqualTo(Player.BuyInTheShop));
            Assert.That(player.Coins, Is.EqualTo(100));
        });
    }

    [Test]
    public void EveryCatHasThePlainFurs_AndChangesToOneWithoutBuyingIt()
    {
        // A new cat, with no coins at all.
        var player = Player.CreateGuest("Whiskers", FurColor.Grey, Now);

        player.Wear("fur-black");

        Assert.Multiple(() =>
        {
            Assert.That(player.FurColor, Is.EqualTo(FurColor.Black));
            Assert.That(new[] { "fur-orange", "fur-black", "fur-white", "fur-grey", "fur-cream", "fur-brown" }.Count(player.Owns), Is.EqualTo(6));
            Assert.That(player.Owns("fur-calico"), Is.False, "a patterned coat is still bought");
            Assert.That(player.Owns("fur-tuxedo"), Is.False);
            Assert.That(player.CountOf("fur-white"), Is.EqualTo(1));
            Assert.That(player.Coins, Is.Zero);
        });
    }

    [Test]
    public void ThePlainFurs_AreTheSixOneColourCoats_AndNoOther()
    {
        // Named, not worked out from a price: a coat added at the plain price would be every cat's without anyone deciding so.
        Assert.That(
            ShopCatalog.All.Where(item => ShopCatalog.IsPlainFur(item.Id)).Select(item => item.Id),
            Is.EquivalentTo(new[] { "fur-orange", "fur-black", "fur-white", "fur-grey", "fur-cream", "fur-brown" }));
    }

    [Test]
    public void Buy_RefusesAPlainFur_SinceEveryCatHasItAlready()
    {
        var player = WithCoins(500);

        var plain = Assert.Throws<DomainException>(() => player.Buy("fur-black", InTheShop, Now));

        Assert.Multiple(() =>
        {
            Assert.That(plain?.Message, Is.EqualTo("You already have the Black fur."));
            Assert.That(player.Coins, Is.EqualTo(500));
        });
    }

    private static Player WithCoins(int coins)
    {
        var player = Player.CreateGuest("Whiskers", FurColor.Grey, Now);
        player.EarnCoins(coins);
        return player;
    }
}
