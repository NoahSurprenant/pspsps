using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Abstractions;
using Pspsps.Domain.Friends;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Moderation;

namespace Pspsps.Application.Homes;

internal sealed class LaneService(IApplicationDbContext db, TimeProvider time) : ILaneService
{
    /// <summary>How many times a plot is looked for again when another took it meanwhile, before giving up.</summary>
    internal const int Attempts = 5;

    public async Task<IReadOnlyList<LaneHouse>> ListAsync(CancellationToken cancellationToken)
    {
        var bans = Bans();
        var houses = await (
            from plot in db.LanePlots.AsNoTracking()
            join owner in db.Players.AsNoTracking() on plot.OwnerId equals owner.Id
            join home in db.Homes.AsNoTracking() on plot.OwnerId equals home.OwnerId into kept
            from home in kept.DefaultIfEmpty()
            join ban in bans on plot.OwnerId equals ban.PlayerId into banned
            from ban in banned.DefaultIfEmpty()
            orderby plot.PlotId
            select new
            {
                plot.PlotId, plot.OwnerId, owner.DisplayName, owner.IsGuest, plot.LastSeen,
                Look = home == null ? null : home.OwnLook,
                LightsOff = home != null && home.LightsOff,
                IsOpen = home != null && home.Visitors == HomeVisitors.Anyone && ban == null,
            }).ToListAsync(cancellationToken);
        return
        [
            .. houses.Select(house => new LaneHouse(
                house.PlotId, house.OwnerId, house.DisplayName, house.IsGuest, house.LastSeen,
                house.Look ?? HouseLook.DefaultFor(house.OwnerId), house.LightsOff, house.IsOpen)),
        ];
    }

    // The bans in force.
    private IQueryable<PlayerModeration> Bans()
    {
        var now = time.GetUtcNow();
        return db.Moderation.AsNoTracking().Where(m => m.BanReason != null && (m.BannedUntil == null || m.BannedUntil > now));
    }

    public async Task<IReadOnlyDictionary<Guid, bool>> OpenAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(playerIds);
        if (playerIds.Count == 0)
        {
            return new Dictionary<Guid, bool>();
        }

        var banned = Bans().Select(ban => ban.PlayerId);
        return await db.Homes.AsNoTracking()
            .Where(home => playerIds.Contains(home.OwnerId) && home.Visitors == HomeVisitors.Anyone && !banned.Contains(home.OwnerId))
            .ToDictionaryAsync(home => home.OwnerId, home => home.LightsOff, cancellationToken);
    }

    public async Task<bool> GiveAsync(
        IReadOnlyList<Guid> newcomers, IReadOnlyList<string> plots, IReadOnlySet<Guid>? online, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(newcomers);
        ArgumentNullException.ThrowIfNull(plots);
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                var given = false;
                await db.InTransactionAsync(async ct => { given = await TryGiveAsync(newcomers, plots, online, ct); }, cancellationToken);
                return given;
            }
            catch (DbUpdateException taken) when (db.IsUniqueViolation(taken) && attempt < Attempts)
            {
                // Another pod's lane took a plot at the same moment (one is stopping, one starting): looked for again.
            }
        }
    }

    // Loads what it decides on itself: the transaction may run again.
    private async Task<bool> TryGiveAsync(
        IReadOnlyList<Guid> newcomers, IReadOnlyList<string> plots, IReadOnlySet<Guid>? online, CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        var held = await (
            from plot in db.LanePlots.AsNoTracking()
            join owner in db.Players.AsNoTracking() on plot.OwnerId equals owner.Id
            join home in db.Homes.AsNoTracking() on plot.OwnerId equals home.OwnerId into kept
            from home in kept.DefaultIfEmpty()
            select new
            {
                plot.PlotId, plot.OwnerId, owner.IsGuest, plot.LastSeen,
                IsDark = home != null && home.LightsOff,
            }).ToListAsync(cancellationToken);
        var neighbours = held
            .Select(plot => new Neighbour(
                plot.PlotId, plot.OwnerId, plot.IsGuest, plot.LastSeen, online?.Contains(plot.OwnerId) != false, plot.IsDark))
            .ToList();
        var friendsOf = await FriendsOfAsync(newcomers, cancellationToken);
        var leavers = new List<Guid>();
        var given = new List<LanePlot>();
        foreach (var newcomer in newcomers)
        {
            if (neighbours.Exists(plot => plot.OwnerId == newcomer && plots.Contains(plot.PlotId)))
            {
                continue;
            }

            if (LaneRoom.Find(plots, neighbours, now, friendsOf[newcomer].ToHashSet()) is not { } found)
            {
                break;
            }

            // On a plot the lane, drawn anew, no longer has: that one goes too.
            leavers.AddRange(neighbours.Where(plot => plot.OwnerId == newcomer || plot.OwnerId == found.MakesRoom).Select(plot => plot.OwnerId));
            neighbours.RemoveAll(plot => plot.OwnerId == newcomer || plot.OwnerId == found.MakesRoom);
            neighbours.Add(new Neighbour(found.PlotId, newcomer, IsGuest: false, now, IsOnline: true));
            given.Add(LanePlot.Give(found.PlotId, newcomer, now));
        }

        if (given.Count == 0)
        {
            return false;
        }

        if (leavers.Count > 0)
        {
            await db.LanePlots.Where(plot => leavers.Contains(plot.OwnerId)).ExecuteDeleteAsync(cancellationToken);
        }

        db.LanePlots.AddRange(given);
        await db.SaveChangesAsync(cancellationToken);
        return true;
    }

    private async Task<ILookup<Guid, Guid>> FriendsOfAsync(IReadOnlyList<Guid> players, CancellationToken cancellationToken)
    {
        var friendships = await db.Friendships.AsNoTracking()
            .Where(f => f.Status == FriendshipStatus.Accepted && (players.Contains(f.FirstPlayerId) || players.Contains(f.SecondPlayerId)))
            .Select(f => new { f.FirstPlayerId, f.SecondPlayerId })
            .ToListAsync(cancellationToken);
        return friendships
            .SelectMany(f => new[] { (Of: f.FirstPlayerId, Friend: f.SecondPlayerId), (Of: f.SecondPlayerId, Friend: f.FirstPlayerId) })
            .ToLookup(f => f.Of, f => f.Friend);
    }

    public Task ClearClosedAsync(CancellationToken cancellationToken)
    {
        var banned = Bans().Select(ban => ban.PlayerId);
        return db.LanePlots
            .Where(plot => banned.Contains(plot.OwnerId) || !db.Homes.Any(home => home.OwnerId == plot.OwnerId && home.Visitors == HomeVisitors.Anyone))
            .ExecuteDeleteAsync(cancellationToken);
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
