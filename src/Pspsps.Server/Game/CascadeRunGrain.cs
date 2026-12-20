using Pspsps.Domain;
using Pspsps.Domain.Dojo;

namespace Pspsps.Server.Game;

internal sealed class CascadeRunGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, ICascadeRunGrain
{
    private CascadeTable? _table;

    /// <summary>
    /// The key of a player's own race against the Sensei, from one tab (<paramref name="session"/>, its connection), beside
    /// the tables' "{room}#water{n}": another tab of the player's, closing or sitting elsewhere, never ends it.
    /// </summary>
    internal static string SenseiKeyOf(Guid playerId, string session) => $"water-sensei:{playerId}/{session}";

    private CascadeTable Table => _table ??= new CascadeTable(
        CascadeTable.NumberOf(this.GetPrimaryKeyString()), time,
        seats => new CascadeRun(seats, System.Security.Cryptography.RandomNumberGenerator.GetInt32),
        rigged => new CascadeRun(2, System.Security.Cryptography.RandomNumberGenerator.GetInt32, rigged: rigged));

    public Task<WaterAnswer> Sit(Guid playerId, string name, int seats) => Answer(() => Table.Sit(playerId, name, seats));

    // Wins against him count for nothing but his gem (the hub's), and his for nothing at all.
    public Task<WaterAnswer> SitWithSensei(Guid playerId, string name, bool suitComplete) => Answer(() => Table.SitWithSensei(playerId, name, suitComplete));

    public Task<WaterAnswer> Look(Guid playerId) => Answer(() => Table.Look(playerId));

    public Task<WaterAnswer> Move(Guid playerId, int row, int column) => Answer(() => Table.Move(playerId, row, column));

    public Task<WaterAnswer> Play(Guid playerId, int cardId, int row, int column) => Answer(() => Table.Throw(playerId, cardId, row, column));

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
