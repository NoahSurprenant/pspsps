using Pspsps.Domain.Pets;
using Pspsps.Domain.Players;

namespace Pspsps.Application.Players;

/// <summary>
/// A player as the game shows them: who they are, their coins, and what their cat wears (shop item IDs, as of
/// OutfitVersion; the hat, collar, feet, body, face and front paws), and whether they are a ninja (they beat the Sensei), which the doors to the element dojos ask;
/// the gems in its amulet (<see cref="Player.Gems"/>), if any; and the pet out on a walk with it, if one is.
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
    string? Face = null,
    string? Gems = null,
    string? Hand = null,
    PetTag? Pet = null)
{
    /// <summary>Whether the snow gem is in its amulet (<see cref="Player.SnowGem"/> among <see cref="Gems"/>): the door to Tusk's cave asks it.</summary>
    public bool HasSnowGem => Gems?.Split(',').Contains(Player.SnowGem) == true;

    public static PlayerProfile From(Player player)
    {
        ArgumentNullException.ThrowIfNull(player);
        return new(
            player.Id, player.DisplayName, player.FurColor, player.Coins, player.IsGuest, player.Hat, player.Collar,
            player.OutfitVersion, player.IsNinja, player.Feet, player.Body, player.Face, player.Gems, player.Hand,
            PetTag.Of(player));
    }
}
