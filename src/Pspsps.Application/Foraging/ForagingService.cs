using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Abstractions;
using Pspsps.Domain;
using Pspsps.Domain.Foraging;
using Pspsps.Domain.Players;

namespace Pspsps.Application.Foraging;

internal sealed class ForagingService(IApplicationDbContext db, TimeProvider time) : IForagingService
{
    public async Task<ForageOutcome> PickAsync(Guid playerId, IReadOnlyList<MushroomPatch> inReach, CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        Forage? attempted = null;
        ForageOutcome? outcome = null;
        try
        {
            await db.InTransactionAsync(async ct =>
            {
                // Spent records go first: a player keeps at most one per patch, and only while it grows back.
                await db.MushroomPicks.Where(p => p.PlayerId == playerId && p.GrowsBackAt <= now).ExecuteDeleteAsync(ct);
                var forage = MushroomPatches.Pick(inReach, await GrowingAtAsync(playerId, ct), now);
                attempted = forage;
                if (forage.Coins == 0)
                {
                    outcome = new ForageOutcome(forage, null);
                    return;
                }

                // The record's key is the player and the patch: a pick of it at the same moment elsewhere fails here.
                db.MushroomPicks.Add(MushroomPick.Of(playerId, forage, now));
                await db.SaveChangesAsync(ct);
                var earning = Player.Earning(forage.Coins);
                var paid = await db.Players
                    .Where(p => p.Id == playerId)
                    .ExecuteUpdateAsync(s => s.SetProperty(p => p.Coins, p => p.Coins + earning), ct);
                if (paid == 0)
                {
                    throw new DomainException("Your cat wasn't found. Sign in again.");
                }

                var total = await db.Players.Where(p => p.Id == playerId).Select(p => p.Coins).FirstAsync(ct);
                outcome = new ForageOutcome(forage, total);
            }, cancellationToken);
        }
        catch (DbUpdateException saving) when (db.IsUniqueViolation(saving) && attempted is { } lost)
        {
            // Another tab or world picked the same patch at the same moment, and was paid for it: this one wasn't.
            var growing = await GrowingAtAsync(playerId, cancellationToken);
            var left = growing.TryGetValue(lost.Patch, out var back) ? back - now : lost.GrowsBackIn;
            return new ForageOutcome(lost with { Coins = 0, GrowsBackIn = left }, null);
        }

        return outcome ?? throw new InvalidOperationException("The pick ended without an outcome.");
    }

    public async Task<IReadOnlyList<Forage>> GrowingAsync(Guid playerId, CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        var growing = await GrowingAtAsync(playerId, cancellationToken);
        return [.. growing.Where(g => g.Value > now).Select(g => new Forage(g.Key, 0, g.Value - now))];
    }

    // When each patch the player picked grows back, as saved (spent records included until pruned).
    private async Task<Dictionary<MushroomPatch, DateTimeOffset>> GrowingAtAsync(Guid playerId, CancellationToken cancellationToken)
    {
        var picks = await db.MushroomPicks.AsNoTracking().Where(p => p.PlayerId == playerId).ToListAsync(cancellationToken);
        return picks.ToDictionary(p => p.Patch, p => p.GrowsBackAt);
    }
}
