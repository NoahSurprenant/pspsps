using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// One table of Fire Stones in the fire dojo, keyed by its room's key and which of the room's tables it is
/// ("{room}#fire{n}"): the seats and the game, the same for cats on any pod. The hands stay here, and each cat is told only
/// its own. A table forgotten (its pod gone) is empty again.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(1)]
public interface IFireStonesGrain : IGrainWithStringKey
{
    /// <summary>
    /// Takes a seat at a table of <paramref name="seats"/>: a new game if the last is over or was left alone; at a table whose
    /// seats are all taken by others, only looks.
    /// </summary>
    Task<FireAnswer> Sit(Guid playerId, string name, int seats);

    /// <summary>The game as <paramref name="playerId"/> may see it, moving or choosing for anyone out of time.</summary>
    Task<FireAnswer> Look(Guid playerId);

    /// <summary>Moves the cat whose turn it is to <paramref name="stone"/>, one of the two its spin reaches.</summary>
    Task<FireAnswer> Move(Guid playerId, int stone);

    Task<FireAnswer> Play(Guid playerId, int cardId);

    /// <summary>Gets up: a seat before the game is free again; a cat leaving a game going is out of it.</summary>
    Task<FireAnswer> Leave(Guid playerId);
}
