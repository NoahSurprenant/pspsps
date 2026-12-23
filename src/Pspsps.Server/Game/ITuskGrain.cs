using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// One place to fight Tusk in his ice cave, keyed by its room's key and which of the room's places it is ("{room}#tusk{n}"):
/// the roles and the fight, the same for cats on any pod; a fight forgotten (its pod gone) is empty again. Its calls are
/// Summit Siege's (<see cref="ISummitSiegeGrain"/>, the same grain class) and <see cref="Begin"/>; an interface of its own,
/// so no call of it ever reaches a pod from before the fight.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(1)]
public interface ITuskGrain : IGrainWithStringKey
{
    /// <summary>Takes the role <paramref name="role"/> ("fire", "water" or "snow"): a new fight if the last is over or was left alone. No role, or one taken, only looks.</summary>
    Task<SnowAnswer> Sit(Guid playerId, string name, string role);

    /// <summary>The fight as <paramref name="playerId"/> may see it, playing the turn out once its time is up.</summary>
    Task<SnowAnswer> Look(Guid playerId);

    /// <summary>Plans the player's turn <paramref name="turn"/>, as <see cref="ISummitSiegeGrain.Plan"/> does.</summary>
    Task<SnowAnswer> Plan(Guid playerId, int x, int y, string action, int targetX, int targetY, bool ready, int turn);

    /// <summary>Starts the fight waiting with the ninjas seated, fewer than three, at the ask of one of them.</summary>
    Task<SnowAnswer> Begin(Guid playerId);

    /// <summary>Gets up: a role before the fight is free again; a ninja leaving a fight going leaves it.</summary>
    Task<SnowAnswer> Leave(Guid playerId);
}

/// <summary>A table of Summit Siege or a place to fight Tusk, as the hub calls either (<see cref="SnowTableCalls.Of"/>).</summary>
internal interface ISnowTableCalls
{
    Task<SnowAnswer> Sit(Guid playerId, string name, string role);

    Task<SnowAnswer> Look(Guid playerId);

    Task<SnowAnswer> Plan(Guid playerId, int x, int y, string action, int targetX, int targetY, bool ready, int turn);

    Task<SnowAnswer> Begin(Guid playerId);

    Task<SnowAnswer> Leave(Guid playerId);
}

internal static class SnowTableCalls
{
    /// <summary>The grain a table's key names, through the interface it is called by: Tusk's for "#tusk" keys, Summit Siege's for the rest.</summary>
    public static ISnowTableCalls Of(IGrainFactory grains, string key) =>
        SummitTable.IsTusk(key) ? new Tusk(grains.GetGrain<ITuskGrain>(key)) : new Summit(grains.GetGrain<ISummitSiegeGrain>(key));

    private sealed class Summit(ISummitSiegeGrain grain) : ISnowTableCalls
    {
        public Task<SnowAnswer> Sit(Guid playerId, string name, string role) => grain.Sit(playerId, name, role);

        public Task<SnowAnswer> Look(Guid playerId) => grain.Look(playerId);

        public Task<SnowAnswer> Plan(Guid playerId, int x, int y, string action, int targetX, int targetY, bool ready, int turn) =>
            grain.Plan(playerId, x, y, action, targetX, targetY, ready, turn);

        public Task<SnowAnswer> Begin(Guid playerId) => throw new GameRuleException("Summit Siege starts when all three ninjas are here.");

        public Task<SnowAnswer> Leave(Guid playerId) => grain.Leave(playerId);
    }

    private sealed class Tusk(ITuskGrain grain) : ISnowTableCalls
    {
        public Task<SnowAnswer> Sit(Guid playerId, string name, string role) => grain.Sit(playerId, name, role);

        public Task<SnowAnswer> Look(Guid playerId) => grain.Look(playerId);

        public Task<SnowAnswer> Plan(Guid playerId, int x, int y, string action, int targetX, int targetY, bool ready, int turn) =>
            grain.Plan(playerId, x, y, action, targetX, targetY, ready, turn);

        public Task<SnowAnswer> Begin(Guid playerId) => grain.Begin(playerId);

        public Task<SnowAnswer> Leave(Guid playerId) => grain.Leave(playerId);
    }
}
