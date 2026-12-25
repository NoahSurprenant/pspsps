using Pspsps.Domain.Dojo;
using Pspsps.Domain.Pets;
using Pspsps.Domain.Players;
using Pspsps.Domain.Shop;

namespace Pspsps.Application.Shop;

/// <summary>
/// A player's side of the shop: their coins, what they have (shop item IDs) and how many of each (furniture can be had
/// more than once), and what their cat wears (as of OutfitVersion): its fur, hat, collar, and what is on its feet, body, face and front paws;
/// and the gems in its amulet (<see cref="Player.Gems"/>), if any; and the pet out on a walk with it, if one is.
/// </summary>
public sealed record Wardrobe(
    Guid PlayerId, int Coins, IReadOnlyDictionary<string, int> Counts, FurColor FurColor, string? Hat, string? Collar,
    int OutfitVersion = 0, string? Feet = null, string? Body = null, string? Face = null, string? Gems = null, string? Hand = null,
    PetTag? Pet = null)
{
    /// <summary>The item IDs the player has.</summary>
    public IReadOnlyList<string> Owned => [.. Counts.Keys];

    public static Wardrobe Of(Player player)
    {
        ArgumentNullException.ThrowIfNull(player);
        return new Wardrobe(
            player.Id,
            player.Coins,
            // What the cat has of its own, the plain coats every cat has, and the suits' pieces (and the snow track's other things) it earned.
            player.Items.Select(owned => owned.ItemId)
                .Union(ShopCatalog.All.Where(item => ShopCatalog.IsPlainFur(item.Id)).Select(item => item.Id))
                .Union(FireSuit.Of(player.FireSuitXp).Earned)
                .Union(WaterSuit.Of(player.WaterSuitXp).Earned)
                .Union(SnowSuit.Of(player.SnowXp).Earned)
                .ToDictionary(id => id, player.CountOf),
            player.FurColor,
            player.Hat,
            player.Collar,
            player.OutfitVersion,
            player.Feet,
            player.Body,
            player.Face,
            player.Gems,
            player.Hand,
            PetTag.Of(player));
    }
}
