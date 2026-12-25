using Pspsps.Domain.Pets;

namespace Pspsps.Domain.Rooms;

/// <summary>
/// What a cat wears on its feet, body, face and front paws (item IDs), beside its hat and collar, and the gems in its amulet
/// (<see cref="Players.Player.Gems"/>), and the pet out on a walk with it: none of each when not given, or from an older pod that knew of none.
/// </summary>
public sealed record Clothes(string? Feet = null, string? Body = null, string? Face = null, string? Gems = null, string? Hand = null, PetTag? Pet = null);
