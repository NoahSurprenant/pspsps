using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// One table of Cascade Run in the water dojo, keyed by its room's key and which of the room's tables it is
/// ("{room}#water{n}"): the seats and the race, the same for cats on any pod. The streams of cards stay here, and each cat is
/// told only its own. A table forgotten (its pod gone) is empty again.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(1)]
public interface ICascadeRunGrain : IGrainWithStringKey
{
    /// <summary>
    /// Takes a seat at a table of <paramref name="seats"/>: a new race if the last is over; at a table whose seats are all
    /// taken by others, only looks.
    /// </summary>
    Task<WaterAnswer> Sit(Guid playerId, string name, int seats);

    /// <summary>The race as <paramref name="playerId"/> may see it, once the waterfall has taken every row whose time came.</summary>
    Task<WaterAnswer> Look(Guid playerId);

    /// <summary>Moves the player's cat onto the clear stone at <paramref name="row"/>, <paramref name="column"/> next to it.</summary>
    Task<WaterAnswer> Move(Guid playerId, int row, int column);

    /// <summary>Throws a card of the player's stream at the stone at <paramref name="row"/>, <paramref name="column"/> next to its cat.</summary>
    Task<WaterAnswer> Throw(Guid playerId, int cardId, int row, int column);

    /// <summary>Gets up: a seat before the race is free again; a cat leaving a race going is out of it.</summary>
    Task<WaterAnswer> Leave(Guid playerId);
}
