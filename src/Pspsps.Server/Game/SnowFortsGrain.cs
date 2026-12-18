namespace Pspsps.Server.Game;

/// <summary>A player's Snow Forts table (<see cref="SnowFortsTable"/>), on the grains' clock.</summary>
internal sealed class SnowFortsGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, ISnowFortsGrain
{
    private readonly SnowFortsTable _table = new(System.Security.Cryptography.RandomNumberGenerator.GetInt32);

    public Task<FortsAnswer> Sit(Guid playerId, string name, int wins, bool ninja, string seat) =>
        Act(now => _table.Sit(playerId, name, wins, ninja, seat, now));

    public Task<FortsAnswer> Look(Guid playerId) => Act(now => _table.Look(playerId, now));

    public Task<FortsAnswer> Place(Guid playerId, int cardId, int lane) => Act(now => _table.Place(playerId, cardId, lane, now));

    public Task<FortsAnswer> Leave(Guid playerId, string seat) => Act(now => _table.Leave(playerId, seat, now));

    public Task Settle(Guid playerId, int game, bool paid)
    {
        _table.Settle(game, paid);
        return Task.CompletedTask;
    }

    private Task<FortsAnswer> Act(Func<DateTimeOffset, FortsAnswer> act)
    {
        try
        {
            return Task.FromResult(act(time.GetUtcNow()));
        }
        catch (Domain.DomainException e)
        {
            throw new GameRuleException(e.Message);
        }
    }
}
