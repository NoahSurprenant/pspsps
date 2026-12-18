using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// A player's game of Snow Forts against the computer, keyed "solo:{playerId}". The hands and this round's cards stay
/// here: each player is told only their own, and the coins and win a game earns are handed out once.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(1)]
public interface ISnowFortsGrain : IGrainWithStringKey
{
    /// <summary>
    /// Sits down to a new game (or back to the one going), the computer at the level <paramref name="wins"/> earn;
    /// refused unless <paramref name="ninja"/>, and when a game was started a moment ago.
    /// </summary>
    Task<FortsAnswer> Sit(Guid playerId, string name, int wins, bool ninja);

    /// <summary>The game as <paramref name="playerId"/> may see it, the clock placing for anyone out of time.</summary>
    Task<FortsAnswer> Look(Guid playerId);

    Task<FortsAnswer> Place(Guid playerId, int cardId, int lane);

    /// <summary>Leaving a game going is a forfeit: the computer wins, and it pays nothing.</summary>
    Task<FortsAnswer> Leave(Guid playerId);
}
