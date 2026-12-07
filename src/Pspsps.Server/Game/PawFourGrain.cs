using Pspsps.Domain;
using Pspsps.Domain.PawFour;

namespace Pspsps.Server.Game;

internal sealed class PawFourGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, IPawFourGrain
{
    private readonly PawFourTable _table = new();

    public Task<PawFourMove> Sit(Guid playerId, string name) => Move(now => _table.Sit(playerId, name, now));

    public Task<PawFourMove> Drop(Guid playerId, int column) => Move(now => _table.Drop(playerId, column, now));

    public Task<PawFourMove> Stand(Guid playerId) => Move(now => _table.Stand(playerId, now));

    public Task<PawFourMove> Invite(Guid playerId) => Move(now => _table.Invite(playerId, now));

    private Task<PawFourMove> Move(Func<DateTimeOffset, IReadOnlyList<PawFourPay>> move)
    {
        var now = time.GetUtcNow();
        IReadOnlyList<PawFourPay> pays;
        try
        {
            pays = move(now);
        }
        catch (DomainException e)
        {
            throw new GameRuleException(e.Message);
        }

        var table = int.Parse(this.GetPrimaryKeyString().Split('#')[^1], System.Globalization.CultureInfo.InvariantCulture);
        return Task.FromResult(new PawFourMove(
            PawFourView.From(table, _table, now, pays), [.. pays.Select(p => new PawFourPayView(p.PlayerId, p.Coins))]));
    }
}
