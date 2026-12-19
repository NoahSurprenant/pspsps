using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// One table of Fire Stones in the fire dojo, keyed by its room's key and which of the room's tables it is
/// ("{room}#fire{n}"), or a player's own game against the Sensei ("fire-sensei:{player}"): the seats and the game, the same
/// for cats on any pod. The hands stay here, and each cat is told only its own. A table forgotten (its pod gone) is empty
/// again.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(3)] // 2: PickStone, ChooseElement and ChooseOpponent; 3: SitWithSensei.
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

    /// <summary>The cat whose turn it is picks inner stone <paramref name="stone"/> (0 to 5): all six numbers are turned up.</summary>
    Task<FireAnswer> PickStone(Guid playerId, int stone);

    /// <summary>The cat whose turn it is, on the all-elements stone, chooses the battle's <paramref name="element"/> ("fire", "water" or "snow").</summary>
    Task<FireAnswer> ChooseElement(Guid playerId, string element);

    /// <summary>The cat whose turn it is, on a card-duel stone, chooses the cat in <paramref name="seat"/> to duel.</summary>
    Task<FireAnswer> ChooseOpponent(Guid playerId, int seat);

    /// <summary>Gets up: a seat before the game is free again; a cat leaving a game going is out of it.</summary>
    Task<FireAnswer> Leave(Guid playerId);

    /// <summary>
    /// Sits down to a game against the Sensei, the player's own: a new one unless theirs is going. Rigged (he always holds
    /// the winning card) unless the player owns the whole fire suit, <paramref name="suitComplete"/>.
    /// </summary>
    Task<FireAnswer> SitWithSensei(Guid playerId, string name, bool suitComplete);
}
