using Pspsps.Domain.Players;

namespace Pspsps.Domain.Shop;

/// <summary>
/// Something in the shop: a hat, a collar, a fur colour or a piece of furniture, and what it costs. A fur item
/// (<see cref="Fur"/>) changes the cat's coat when worn. A piece of furniture's ID is the kind of prop it is drawn as
/// (<see cref="Rooms.PropKinds"/>), and <see cref="Radius"/> is the circle it takes up on a home's floor. What is
/// <see cref="AtTheMall"/> is sold there; the rest, everything for the cat itself, at the Cat Shop. What is
/// <see cref="Earned"/> is never sold (it costs nothing, <see cref="ShopCatalog.Earned"/>): a cat earns it, as the fire
/// suit is earned at Fire Stones (<see cref="Dojo.FireSuit"/>), the water suit at Cascade Run (<see cref="Dojo.WaterSuit"/>) and the
/// snow suit at Summit Siege (<see cref="Dojo.SnowSuit"/>). Furniture <see cref="ForPets"/> is for a cat's frogs: no catalogue
/// sells it, the Pet Shop's machine does (<see cref="Players.Player.BuyPetFurniture"/>).
/// </summary>
public sealed record ShopItem(
    string Id, string Name, ItemKind Kind, int Price, FurColor? Fur = null, double Radius = 0, bool AtTheMall = false, bool Earned = false,
    bool ForPets = false)
{
    public bool IsFurniture => Kind == ItemKind.Furniture;

    /// <summary>Whether it is for the outside of a house (<see cref="Homes.HouseCatalog"/>): bought in the front yard, never from a catalogue.</summary>
    public bool IsForTheYard => Kind is ItemKind.HouseStyle or ItemKind.Fence or ItemKind.YardThing;
}
