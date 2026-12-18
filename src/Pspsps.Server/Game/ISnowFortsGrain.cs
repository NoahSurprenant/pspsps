using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// A player's game of Snow Forts against the computer, keyed "solo:{playerId}" (<see cref="SnowFortsTable"/>). The hands
/// and this round's cards stay here: each player is told only their own, and a game's win and coins are handed out once,
/// until settled.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(1)]
public interface ISnowFortsGrain : IGrainWithStringKey
{
    /// <summary>
    /// Sits down from tab <paramref name="seat"/> to the game going, or a new one with the computer at the level
    /// <paramref name="wins"/> earn; refused unless <paramref name="ninja"/>, a moment after the last start, and while the
    /// fort is rebuilt after a game left.
    /// </summary>
    Task<FortsAnswer> Sit(Guid playerId, string name, int wins, bool ninja, string seat);

    /// <summary>The game as <paramref name="playerId"/> may see it, the clock placing for anyone out of time.</summary>
    Task<FortsAnswer> Look(Guid playerId);

    Task<FortsAnswer> Place(Guid playerId, int cardId, int lane);

    /// <summary>Leaving a game going from the tab playing it is a forfeit, paid nothing; from another tab, nothing.</summary>
    Task<FortsAnswer> Leave(Guid playerId, string seat);

    /// <summary>The payment handed out for game <paramref name="game"/> was saved, or (not <paramref name="paid"/>) failed and is owed again.</summary>
    Task Settle(Guid playerId, int game, bool paid);
}
