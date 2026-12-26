namespace Pspsps.Domain.Pets;

/// <summary>A pet as other cats see it, out on a walk or at home: which pet, its colour, its name and the hat it wears.</summary>
public sealed record PetTag(Guid Id, FrogColour Colour, string Name, string? Hat = null)
{
    /// <summary>The pet out with <paramref name="player"/>'s cat, if one is.</summary>
    public static PetTag? Of(Players.Player player)
    {
        ArgumentNullException.ThrowIfNull(player);
        return player.WalkedPet is { } pet ? new(pet.Id, pet.Colour, pet.Name, pet.Hat) : null;
    }
}
