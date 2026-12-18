using Pspsps.Domain;
using Pspsps.Domain.Dojo;

namespace Pspsps.Server.Game;

internal sealed class SummitSiegeGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, ISummitSiegeGrain
{
    private SummitTable? _table;

    private SummitTable Table => _table ??= new SummitTable(
        SummitTable.NumberOf(this.GetPrimaryKeyString()), time, () => new SummitSiege(System.Security.Cryptography.RandomNumberGenerator.GetInt32));

    public Task<SnowAnswer> Sit(Guid playerId, string name, string role) => Answer(() => Table.Sit(playerId, name, role));

    public Task<SnowAnswer> Look(Guid playerId) => Answer(() => Table.Look(playerId));

    public Task<SnowAnswer> Plan(Guid playerId, int x, int y, string action, int targetX, int targetY, bool ready, int turn) =>
        Answer(() => Table.Plan(playerId, x, y, action, targetX, targetY, ready, turn));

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
