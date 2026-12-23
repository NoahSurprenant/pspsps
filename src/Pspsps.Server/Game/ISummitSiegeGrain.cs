using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// One table of Summit Siege in the snow dojo, keyed by its room's key and which of the room's tables it is
/// ("{room}#snow{n}"), or of the fight against Tusk in his cave ("{room}#tusk{n}"): the roles and the game, the same for cats
/// on any pod. A table forgotten (its pod gone) is empty again.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(2)]
public interface ISummitSiegeGrain : IGrainWithStringKey
{
    /// <summary>
    /// Takes the role <paramref name="role"/> ("fire", "water" or "snow"): a new game if the last is over or was left alone.
    /// No role, or one taken, only looks.
    /// </summary>
    Task<SnowAnswer> Sit(Guid playerId, string name, string role);

    /// <summary>The game as <paramref name="playerId"/> may see it, playing the turn out once its time is up.</summary>
    Task<SnowAnswer> Look(Guid playerId);

    /// <summary>
    /// Plans the player's turn <paramref name="turn"/> (the turns played before it, as the view said): the tile it moves to (its
    /// own to stay), its action ("none", "target", "card" or "revive") and the tile aimed at, and whether the plan is ready. A plan
    /// for a turn already played is refused.
    /// </summary>
    Task<SnowAnswer> Plan(Guid playerId, int x, int y, string action, int targetX, int targetY, bool ready, int turn);

    /// <summary>Starts the fight against Tusk waiting with the ninjas seated, fewer than three, at the ask of one of them.</summary>
    Task<SnowAnswer> Begin(Guid playerId);

    /// <summary>Gets up: a role before the game is free again; a ninja leaving a game going leaves the mountain.</summary>
    Task<SnowAnswer> Leave(Guid playerId);
}
