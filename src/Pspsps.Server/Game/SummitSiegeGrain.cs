using Pspsps.Domain;
using Pspsps.Domain.Dojo;

namespace Pspsps.Server.Game;

internal sealed class SummitSiegeGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, ISummitSiegeGrain, ITuskGrain
{
    private SummitTable? _table;

    private SummitTable Table => _table ??= NewTable(this.GetPrimaryKeyString(), time);

    /// <summary>The table a grain key names: Summit Siege's, or the fight against Tusk's ("#tusk").</summary>
    internal static SummitTable NewTable(string key, TimeProvider time)
    {
        Func<int, int> random = System.Security.Cryptography.RandomNumberGenerator.GetInt32;
        return new SummitTable(
            SummitTable.NumberOf(key), time, SummitTable.IsTusk(key) ? () => SummitSiege.AgainstTusk(random) : () => new SummitSiege(random));
    }

    public Task<SnowAnswer> Sit(Guid playerId, string name, string role) => Answer(() => Table.Sit(playerId, name, role));

    public Task<SnowAnswer> Look(Guid playerId) => Answer(() => Table.Look(playerId));

    public Task<SnowAnswer> Plan(Guid playerId, int x, int y, string action, int targetX, int targetY, bool ready, int turn) =>
        Answer(() => Table.Plan(playerId, x, y, action, targetX, targetY, ready, turn));

    public Task<SnowAnswer> Begin(Guid playerId) => Answer(() => Table.Begin(playerId));

    public Task<SnowAnswer> Leave(Guid playerId) => Answer(() => Table.Leave(playerId));

    private static Task<SnowAnswer> Answer(Func<SnowAnswer> act)
    {
        try
        {
            return Task.FromResult(act());
        }
        catch (DomainException e)
        {
            throw new GameRuleException(e.Message);
        }
    }
}
