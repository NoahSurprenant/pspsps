using Pspsps.Domain;
using Pspsps.Domain.Dojo;

namespace Pspsps.Server.Game;

internal sealed class CascadeRunGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, ICascadeRunGrain
{
    private CascadeTable? _table;

    private CascadeTable Table => _table ??= new CascadeTable(
        CascadeTable.NumberOf(this.GetPrimaryKeyString()), time, seats => new CascadeRun(seats, System.Security.Cryptography.RandomNumberGenerator.GetInt32));

    public Task<WaterAnswer> Sit(Guid playerId, string name, int seats) => Answer(() => Table.Sit(playerId, name, seats));

    public Task<WaterAnswer> Look(Guid playerId) => Answer(() => Table.Look(playerId));

    public Task<WaterAnswer> Move(Guid playerId, int row, int column) => Answer(() => Table.Move(playerId, row, column));

    public Task<WaterAnswer> Throw(Guid playerId, int cardId, int row, int column) => Answer(() => Table.Throw(playerId, cardId, row, column));

    public Task<WaterAnswer> Leave(Guid playerId) => Answer(() => Table.Leave(playerId));

    private static Task<WaterAnswer> Answer(Func<WaterAnswer> act)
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
