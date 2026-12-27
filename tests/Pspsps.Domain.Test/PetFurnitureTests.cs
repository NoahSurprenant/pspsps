using Pspsps.Domain.Homes;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Test;

/// <summary>
/// Furniture for frogs: beds, houses, toys and dishes sold at the Pet Shop's machine, put out at home like any furniture,
/// where the frogs use them.
/// </summary>
public sealed class PetFurnitureTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 27, 12, 0, 0, TimeSpan.Zero);

    private static readonly RoomDefinition PetShop = new("pet-shop", "Pet Shop", 14, 10, new Position(0, 0.6), 40)
    {
        Props = [new Prop(PropKinds.PetShopFoodMachine, new Position(5.5, 2.28), 0.7)],
    };

    private static readonly RoomDefinition CatShop = RoomCatalog.Find(RoomCatalog.ShopId)!;

    private static Player CatWith(int coins)
    {
        var player = Player.CreateGuest("Whiskers", FurColor.Grey, Now);
        player.EarnCoins(coins);
        return player;
    }

    private static IEnumerable<ShopItem> PetFurniture => ShopCatalog.All.Where(item => item.ForPets);

    [Test]
    public void ThePetFurniture_IsSixteenPieces_ForRestPlayFoodAndCleaning_AtTheirPrices() =>
        Assert.Multiple(() =>
        {
            Assert.That(
                PetFurniture.ToDictionary(item => item.Id, item => item.Price),
                Is.EqualTo(new Dictionary<string, int>
                {
                    [PropKinds.FrogBed] = 250, [PropKinds.FrogHouse] = 500, [PropKinds.FrogDome] = 400, [PropKinds.FrogTent] = 460,
                    [PropKinds.FrogPost] = 150, [PropKinds.FrogTallPost] = 250, [PropKinds.FrogClimbingTower] = 350, [PropKinds.FrogWheel] = 150,
                    [PropKinds.FrogBall] = 150, [PropKinds.FrogTree] = 220, [PropKinds.FrogCondo] = 280, [PropKinds.FrogWaterDish] = 50,
                    [PropKinds.FrogWaterBottle] = 50, [PropKinds.FrogDoubleDish] = 80, [PropKinds.FrogWasher] = 450, [PropKinds.FrogGroomingChair] = 400,
                }));
            Assert.That(PetFurniture, Has.All.Property(nameof(ShopItem.Kind)).EqualTo(ItemKind.Furniture));
            Assert.That(PetFurniture, Has.All.Property(nameof(ShopItem.Radius)).GreaterThan(0));
            Assert.That(PetFurniture.Select(item => item.Id), Has.All.Matches<string>(PropKinds.All.Contains), "each drawn as a prop");
        });

    [Test]
    public void NoCatalogue_SellsPetFurniture_AndBuyingItThereSaysWhereItIsSold()
    {
        var player = CatWith(1000);

        var refused = Assert.Throws<DomainException>(() => player.Buy(PropKinds.FrogBed, CatShop, Now));

        Assert.Multiple(() =>
        {
            Assert.That(refused?.Message, Is.EqualTo("Frog furniture comes from the machine in the Pet Shop."));
            Assert.That(PetFurniture.Where(item => ShopCatalog.SoldIn(item, RoomCatalog.ShopId, mallOpen: false) || ShopCatalog.SoldIn(item, RoomCatalog.MallId, mallOpen: true)), Is.Empty);
            Assert.That(player.Coins, Is.EqualTo(1000));
        });
    }

    [Test]
    public void PetFurniture_IsBoughtAtThePetShopsMachine_UpToFiveOfEach_EachTimePaidFor()
    {
        var player = CatWith(2000);

        for (var n = 0; n < ShopCatalog.MaxOfEachFurniture; n++)
        {
            player.BuyPetFurniture(PropKinds.FrogWaterDish, PetShop, Now);
        }

        var sixth = Assert.Throws<DomainException>(() => player.BuyPetFurniture(PropKinds.FrogWaterDish, PetShop, Now));
        var elsewhere = Assert.Throws<DomainException>(() => player.BuyPetFurniture(PropKinds.FrogBed, CatShop, Now));
        var notForPets = Assert.Throws<DomainException>(() => player.BuyPetFurniture(PropKinds.Sofa, PetShop, Now));

        Assert.Multiple(() =>
        {
            Assert.That(player.CountOf(PropKinds.FrogWaterDish), Is.EqualTo(5));
            Assert.That(player.Coins, Is.EqualTo(2000 - (5 * 50)));
            Assert.That(sixth?.Message, Is.EqualTo("You have 5 of the Water dish already: that's as many as a cat can keep."));
            Assert.That(elsewhere?.Message, Is.EqualTo("Frog furniture comes from the machine in the Pet Shop."));
            Assert.That(notForPets?.Message, Is.EqualTo("That isn't frog furniture."));
        });
    }

    [Test]
    public void PetFurniture_TheCatCantAfford_IsRefused()
    {
        var player = CatWith(100);

        var refused = Assert.Throws<DomainException>(() => player.BuyPetFurniture(PropKinds.FrogHouse, PetShop, Now));

        Assert.Multiple(() =>
        {
            Assert.That(refused?.Message, Is.EqualTo("The Frog house costs 500 coins. You have 100."));
            Assert.That(player.CountOf(PropKinds.FrogHouse), Is.Zero);
        });
    }

    [Test]
    public void PetFurniture_GoesOutInAHome_AsAnyFurnitureDoes()
    {
        var player = CatWith(500);
        player.BuyPetFurniture(PropKinds.FrogBed, PetShop, Now);
        var home = Home.Create(player.Id);

        var piece = home.PlaceAnywhere(PropKinds.FrogBed, player.CountOf(PropKinds.FrogBed), 0, Now);

        Assert.That(home.Furniture.Single().AsProp().Kind, Is.EqualTo(PropKinds.FrogBed));
        Assert.That(piece.ItemId, Is.EqualTo(PropKinds.FrogBed));
    }
}
