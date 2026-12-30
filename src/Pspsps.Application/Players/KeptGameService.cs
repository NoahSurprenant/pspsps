using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Abstractions;
using Pspsps.Domain.Runs;

namespace Pspsps.Application.Players;

/// <summary>Carries the games players play on their own screens over from a server that stops to the next (<see cref="KeptGame"/>).</summary>
public interface IKeptGameService
{
    /// <summary>
    /// Keeps <paramref name="game"/>, in place of any the player has of its kind; at <paramref name="now"/>, those nobody took up in
    /// time, whoever's they are, go.
    /// </summary>
    Task KeepAsync(KeptGame game, DateTimeOffset now, CancellationToken cancellationToken);

    /// <summary>Takes out the player's game of this kind, if one is kept: it is given once.</summary>
    Task<KeptGame?> TakeAsync(Guid playerId, string game, CancellationToken cancellationToken);
}

internal sealed class KeptGameService(IApplicationDbContext db) : IKeptGameService
{
    public async Task KeepAsync(KeptGame game, DateTimeOffset now, CancellationToken cancellationToken)
    {
        // On its own, not in the transaction: servers stopping together would wait on each other's rows.
        var over = now - KeptGame.Longest;
        await db.KeptGames.Where(g => g.StartedAt < over).ExecuteDeleteAsync(cancellationToken);
        var kind = KeptGame.KindOf(game.Kind[..game.Kind.IndexOf('#', StringComparison.Ordinal)]);
        await db.InTransactionAsync(async ct =>
        {
            await db.KeptGames.Where(g => g.PlayerId == game.PlayerId && EF.Functions.Like(g.Kind, kind + "%")).ExecuteDeleteAsync(ct);
            db.KeptGames.Add(game);
            await db.SaveChangesAsync(ct);
        }, cancellationToken);
    }

    public async Task<KeptGame?> TakeAsync(Guid playerId, string game, CancellationToken cancellationToken)
    {
        var kind = KeptGame.KindOf(game);
        var kept = db.KeptGames.Where(g => g.PlayerId == playerId && EF.Functions.Like(g.Kind, kind + "%"));
        // Given only when this is what took it out.
        return await kept.AsNoTracking().FirstOrDefaultAsync(cancellationToken) is { } found
            && await kept.ExecuteDeleteAsync(cancellationToken) > 0 ? found : null;
    }
}
