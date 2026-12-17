using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// One duel of cards: a mat of a Dojo (keyed by its room's key), or a player's own with the practice student or the
/// Sensei. The hands and choices stay here, and each player is told only their own.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(1)]
public interface IDojoDuelGrain : IGrainWithStringKey
{
    /// <summary>
    /// Takes a place, starting a new duel if the last is over; <paramref name="kind"/> "mat", "practice" or "sensei", the
    /// last refused unless <paramref name="blackBelt"/>: whether the Sensei will duel the player (named when only black belts
    /// could face him).
    /// </summary>
    Task<DuelAnswer> Sit(Guid playerId, string name, string kind, bool blackBelt);

    /// <summary>The duel as <paramref name="playerId"/> may see it, choosing for anyone out of time.</summary>
    Task<DuelAnswer> Look(Guid playerId);

    Task<DuelAnswer> Play(Guid playerId, int cardId);

    Task<DuelAnswer> Leave(Guid playerId);
}
