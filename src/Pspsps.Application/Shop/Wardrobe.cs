using Pspsps.Domain.Players;
using Pspsps.Domain.Shop;

namespace Pspsps.Application.Shop;

/// <summary>
/// A player's side of the shop: their coins, what they have (shop item IDs) and how many of each (furniture can be had
/// more than once), and what their cat wears (as of OutfitVersion).
/// </summary>
public sealed record Wardrobe(
    Guid PlayerId, int Coins, IReadOnlyDictionary<string, int> Counts, FurColor FurColor, string? Hat, string? Collar,
    int OutfitVersion = 0)
{
    /// <summary>The item IDs the player has.</summary>
    public IReadOnlyList<string> Owned => [.. Counts.Keys];

    public static Wardrobe Of(Player player)
    {
        ArgumentNullException.ThrowIfNull(player);
        return new Wardrobe(
            player.Id,
            player.Coins,
            // What the cat has of its own, and the plain coats every cat has.
            player.Items.Select(owned => owned.ItemId)
                .Union(ShopCatalog.All.Where(item => ShopCatalog.IsPlainFur(item.Id)).Select(item => item.Id))
                .ToDictionary(id => id, player.CountOf),
            player.FurColor,
            player.Hat,
            player.Collar,
            player.OutfitVersion);
    }
}
