using Pspsps.Domain.Pets;
using Pspsps.Domain.Players;

namespace Pspsps.Domain.Rooms;

/// <summary>
/// A cat in a room right now: where it stands, whether it's sitting or asleep there, and what it wears (its fur, and the
/// hat, collar and what is on its feet, body, face and front paws, as item IDs, as of the player's <see cref="Players.Player.OutfitVersion"/>;
/// and the gems in its amulet, <see cref="Players.Player.Gems"/>), and the pet out on a walk with it, if one is.
/// </summary>
public sealed record CatInRoom(
    Guid PlayerId,
    string DisplayName,
    FurColor FurColor,
    Position Position,
    CatPose Pose = CatPose.Standing,
    string? Hat = null,
    string? Collar = null,
    int OutfitVersion = 0,
    string? Feet = null,
    string? Body = null,
    string? Face = null,
    string? Gems = null,
    string? Hand = null,
    PetTag? Pet = null);
