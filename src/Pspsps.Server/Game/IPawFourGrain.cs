using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// One table of Paw Four, keyed by its room's key and which of the room's game tables it is: the seats and the game,
/// the same for cats on any pod. A table forgotten (its pod gone) is empty again.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(2)]
public interface IPawFourGrain : IGrainWithStringKey
{
    /// <summary>Sits, asks for another game, claims an idle one, or just looks, as the table's rules have it.</summary>
    Task<PawFourMove> Sit(Guid playerId, string name);

    Task<PawFourMove> Drop(Guid playerId, int column);

    Task<PawFourMove> Stand(Guid playerId);

    /// <summary>A cat sitting alone asks the table's own cat to play (version 2).</summary>
    Task<PawFourMove> Invite(Guid playerId);
}
