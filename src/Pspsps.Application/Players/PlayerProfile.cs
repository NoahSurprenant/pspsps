using Pspsps.Domain.Players;

namespace Pspsps.Application.Players;

/// <summary>
/// A player as the game shows them: who they are, their coins, and what their cat wears (shop item IDs, as of
/// OutfitVersion; the hat, collar, feet, body and face), and whether they are a ninja (they beat the Sensei), which the doors to the element dojos ask.
/// </summary>
public sealed record PlayerProfile(
    Guid Id,
    string DisplayName,
    FurColor FurColor,
    int Coins,
    bool IsGuest,
    string? Hat = null,
    string? Collar = null,
    int OutfitVersion = 0,
    bool IsNinja = false,
    string? Feet = null,
    string? Body = null,
    string? Face = null)
{
    public static PlayerProfile From(Player player)
    {
        ArgumentNullException.ThrowIfNull(player);
        return new(
            player.Id, player.DisplayName, player.FurColor, player.Coins, player.IsGuest, player.Hat, player.Collar,
            player.OutfitVersion, player.IsNinja, player.Feet, player.Body, player.Face);
    }
}
