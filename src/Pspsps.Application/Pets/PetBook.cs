using Pspsps.Application.Shop;
using Pspsps.Domain.Pets;
using Pspsps.Domain.Players;

namespace Pspsps.Application.Pets;

/// <summary>
/// A player's side of their pets: each pet and its needs (as of now), the one out on a walk, the food and toys they have,
/// and their coins and outfit (<see cref="Wardrobe"/>, which shows the walked pet in the room). <see cref="Celebrating"/>:
/// the care just given left every need of its pet met. <see cref="Dug"/>: what the walked frog just dug up.
/// <see cref="WalkEnded"/>: the frog just let go was out on a walk, so the room the cat is in is to be shown it without.
/// </summary>
public sealed record PetBook(
    Wardrobe Wardrobe, IReadOnlyList<PetState> Pets, Guid? Walking, IReadOnlyDictionary<string, int> Supplies, bool Celebrating = false,
    PetDig? Dug = null, bool WalkEnded = false)
{
    /// <summary>How many of each piece of frog furniture the player has (<see cref="Domain.Shop.ShopItem.ForPets"/>).</summary>
    public IReadOnlyDictionary<string, int> Furniture { get; init; } = new Dictionary<string, int>();

    public static PetBook Of(Player player, bool celebrating = false)
    {
        ArgumentNullException.ThrowIfNull(player);
        return new(
            Wardrobe.Of(player),
            [.. player.Pets.OrderBy(p => p.AdoptedAt).ThenBy(p => p.Id).Select(PetState.Of)],
            player.WalkingPetId,
            player.PetSupplies.ToDictionary(s => s.ItemId, s => s.Count),
            celebrating)
        {
            Furniture = Domain.Shop.ShopCatalog.All.Where(item => item.ForPets && player.CountOf(item.Id) > 0)
                .ToDictionary(item => item.Id, item => player.CountOf(item.Id)),
        };
    }
}

/// <summary>One pet as its owner sees it: its colour, name, needs, when it was adopted, and whether it lives in the backyard, and the hat it wears.</summary>
public sealed record PetState(Guid Id, FrogColour Colour, string Name, PetNeeds Needs, DateTimeOffset AdoptedAt, bool InBackyard = false, string? Hat = null)
{
    public static PetState Of(Pet pet)
    {
        ArgumentNullException.ThrowIfNull(pet);
        return new(pet.Id, pet.Colour, pet.Name, pet.Needs, pet.AdoptedAt, pet.InBackyard, pet.Hat);
    }
}
