using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Abstractions;
using Pspsps.Domain;
using Pspsps.Domain.Friends;
using Pspsps.Domain.Homes;

namespace Pspsps.Application.Homes;

internal sealed class LaneService(IApplicationDbContext db, TimeProvider time) : ILaneService
{
    /// <summary>How many times a plot is looked for again when another took it meanwhile, before giving up.</summary>
    internal const int Attempts = 5;

    public async Task<IReadOnlyList<LaneHouse>> ListAsync(CancellationToken cancellationToken)
    {
        var houses = await (
            from plot in db.LanePlots.AsNoTracking()
            join owner in db.Players.AsNoTracking() on plot.OwnerId equals owner.Id
            join home in db.Homes.AsNoTracking() on plot.OwnerId equals home.OwnerId into kept
            from home in kept.DefaultIfEmpty()
            orderby plot.PlotId
            select new
            {
                plot.PlotId, plot.OwnerId, owner.DisplayName, owner.IsGuest, plot.LastSeen,
                Look = home == null ? null : home.OwnLook,
                LightsOff = home != null && home.LightsOff,
            }).ToListAsync(cancellationToken);
        return
        [
            .. houses.Select(house => new LaneHouse(
                house.PlotId, house.OwnerId, house.DisplayName, house.IsGuest, house.LastSeen,
                house.Look ?? HouseLook.DefaultFor(house.OwnerId), house.LightsOff)),
        ];
    }

    public async Task<string?> GiveAsync(
        Guid ownerId, IReadOnlyList<string> plots, string? wanted, IReadOnlySet<Guid> online, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(plots);
        ArgumentNullException.ThrowIfNull(online);
        if (!await db.Players.AnyAsync(player => player.Id == ownerId, cancellationToken))
        {
            throw new DomainException("That cat doesn't exist.");
        }

        for (var attempt = 1; ; attempt++)
        {
            try
            {
                string? given = null;
                await db.InTransactionAsync(async ct => { given = await TryGiveAsync(ownerId, plots, wanted, online, ct); }, cancellationToken);
                return given;
            }
            catch (DbUpdateException taken) when (db.IsUniqueViolation(taken) && attempt < Attempts)
            {
                // Another pod's lane took the plot at the same moment (one is stopping, one starting): looked for again.
            }
        }
    }

    // Loads what it decides on itself: the transaction may run again.
    private async Task<string?> TryGiveAsync(
        Guid ownerId, IReadOnlyList<string> plots, string? wanted, IReadOnlySet<Guid> online, CancellationToken cancellationToken)
    {
        var held = await (
            from plot in db.LanePlots.AsNoTracking()
            join owner in db.Players.AsNoTracking() on plot.OwnerId equals owner.Id
            select new { plot.PlotId, plot.OwnerId, owner.IsGuest, plot.LastSeen }).ToListAsync(cancellationToken);
        if (held.Find(plot => plot.OwnerId == ownerId) is { } own)
        {
            if (plots.Contains(own.PlotId))
            {
                return own.PlotId;
            }

            // The lane was drawn anew without that plot: another one.
            await db.LanePlots.Where(plot => plot.OwnerId == ownerId).ExecuteDeleteAsync(cancellationToken);
            held.Remove(own);
        }

        var now = time.GetUtcNow();
        var neighbours = held
            .Select(plot => new Neighbour(plot.PlotId, plot.OwnerId, plot.IsGuest, plot.LastSeen, online.Contains(plot.OwnerId)))
            .ToList();
        var friends = await db.Friendships.AsNoTracking()
            .Where(f => f.Status == FriendshipStatus.Accepted && (f.FirstPlayerId == ownerId || f.SecondPlayerId == ownerId))
            .Select(f => f.FirstPlayerId == ownerId ? f.SecondPlayerId : f.FirstPlayerId)
            .ToListAsync(cancellationToken);
        if (LaneRoom.Find(plots, neighbours, wanted, now, friends.ToHashSet()) is not { } found)
        {
            return null;
        }

        if (found.MakesRoom is { } leaver)
        {
            await db.LanePlots.Where(plot => plot.OwnerId == leaver).ExecuteDeleteAsync(cancellationToken);
        }

        db.LanePlots.Add(LanePlot.Give(found.PlotId, ownerId, now));
        await db.SaveChangesAsync(cancellationToken);
        return found.PlotId;
    }

    public async Task SeenAsync(IReadOnlyCollection<Guid> ownerIds, TimeSpan ago, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(ownerIds);
        if (ownerIds.Count == 0)
        {
            return;
        }

        var then = time.GetUtcNow() - ago;
        await db.LanePlots.Where(plot => ownerIds.Contains(plot.OwnerId) && plot.LastSeen < then)
            .ExecuteUpdateAsync(plot => plot.SetProperty(p => p.LastSeen, then), cancellationToken);
    }

    public Task FreeAsync(Guid ownerId, CancellationToken cancellationToken) =>
        db.LanePlots.Where(plot => plot.OwnerId == ownerId).ExecuteDeleteAsync(cancellationToken);
}
