using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Pspsps.Application.Abstractions;
using Pspsps.Domain.Friends;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Moderation;
using Pspsps.Domain.Players;

namespace Pspsps.Application.Moderation;

/// <summary>
/// The plan and the delete are made by one method, so what is shown is what goes. Most tables go with the player's row
/// (foreign keys that cascade). Reports about them are deleted here, and the club music forgets who put it on. Kept: their
/// reports about players who stay (and what they said in the chat of those), which are about someone still here; and
/// network bans, which outlive the cat. A banned or muted cat isn't deleted at all, so deleting is no way out of either.
/// </summary>
internal sealed class PlayerDeletion(
    IApplicationDbContext db, IAdmins admins, [FromKeyedServices(ModerationClock.Key)] TimeProvider time, IOpenTabs tabs)
    : IPlayerDeletion
{
    public Task<DeletionPlan> PlanAsync(Guid adminId, DeletionSelection selection, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(selection);
        var admin = Moderator.Of(adminId, admins.Current);
        return PlanForAsync(admin, selection, cancellationToken);
    }

    public async Task<DeletionResult> DeleteAsync(
        Guid adminId, DeletionSelection selection, string token, int careful, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(selection);
        var admin = Moderator.Of(adminId, admins.Current);
        DeletionResult? result = null;
        await db.InTransactionAsync(async ct =>
        {
            // Run again after a dropped connection: the delete may have been saved already, and must be told as done.
            if (result is { Outcome: DeletionOutcome.Deleted } done && await IsGoneAsync(done.Plan, ct))
            {
                return;
            }

            var plan = await PlanForAsync(admin, selection, ct);
            var ids = plan.Players.Select(p => p.PlayerId).ToList();
            // Holds their rows and their standing until this is done, so nothing is given to them meanwhile (a ban, say),
            // and looks again: at what was given just before.
            await db.LockPlayersAsync(ids, ct);
            plan = await PlanForAsync(admin, selection, ct);
            if (plan.Token != token)
            {
                result = new DeletionResult(DeletionOutcome.Changed, plan, [], []);
                return;
            }

            if (careful != plan.Careful)
            {
                result = new DeletionResult(DeletionOutcome.NotConfirmed, plan, [], []);
                return;
            }

            result = await RemoveAsync(plan, ct);
        }, cancellationToken);
        return result!;
    }

    private async Task<bool> IsGoneAsync(DeletionPlan plan, CancellationToken cancellationToken)
    {
        var ids = plan.Players.Select(p => p.PlayerId).ToList();
        return !await db.Players.AnyAsync(p => ids.Contains(p.Id), cancellationToken);
    }

    private async Task<DeletionResult> RemoveAsync(DeletionPlan plan, CancellationToken cancellationToken)
    {
        var ids = plan.Players.Select(p => p.PlayerId).ToList();
        var friends = (await Friendships(ids).AsNoTracking()
                .Select(f => new { f.FirstPlayerId, f.SecondPlayerId })
                .ToListAsync(cancellationToken))
            .SelectMany(f => new[] { f.FirstPlayerId, f.SecondPlayerId })
            .Except(ids)
            .ToList();
        var music = await Music(ids).AsNoTracking()
            .Select(m => new { m.TrackBy, m.BeatBy, m.BassBy, m.MelodyBy })
            .ToListAsync(cancellationToken);
        var musicians = music.SelectMany(m => new[] { m.TrackBy, m.BeatBy, m.BassBy, m.MelodyBy })
            .OfType<Guid>().Intersect(ids).ToList();

        await Music(ids).ExecuteUpdateAsync(
            s => s.SetProperty(m => m.TrackBy, m => m.TrackBy != null && ids.Contains(m.TrackBy.Value) ? null : m.TrackBy)
                .SetProperty(m => m.BeatBy, m => m.BeatBy != null && ids.Contains(m.BeatBy.Value) ? null : m.BeatBy)
                .SetProperty(m => m.BassBy, m => m.BassBy != null && ids.Contains(m.BassBy.Value) ? null : m.BassBy)
                .SetProperty(m => m.MelodyBy, m => m.MelodyBy != null && ids.Contains(m.MelodyBy.Value) ? null : m.MelodyBy),
            cancellationToken);
        await db.Reports.Where(r => ids.Contains(r.ReportedId)).ExecuteDeleteAsync(cancellationToken);
        await db.Players.Where(p => ids.Contains(p.Id)).ExecuteDeleteAsync(cancellationToken);
        return new DeletionResult(DeletionOutcome.Deleted, plan, friends, musicians);
    }

    private IQueryable<Friendship> Friendships(List<Guid> ids) =>
        db.Friendships.Where(f => ids.Contains(f.FirstPlayerId) || ids.Contains(f.SecondPlayerId));

    private IQueryable<Domain.Rooms.ClubMusic> Music(List<Guid> ids) => db.ClubMusic.Where(m =>
        (m.TrackBy != null && ids.Contains(m.TrackBy.Value)) || (m.BeatBy != null && ids.Contains(m.BeatBy.Value))
        || (m.BassBy != null && ids.Contains(m.BassBy.Value)) || (m.MelodyBy != null && ids.Contains(m.MelodyBy.Value)));

    private async Task<DeletionPlan> PlanForAsync(Moderator admin, DeletionSelection selection, CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        var chosen = selection.Ids is { } ticked
            ? db.Players.AsNoTracking().Where(p => ticked.Contains(p.Id))
            : await PlayerQueries.FoundAsync(db, selection.Search, now, cancellationToken);
        var matched = await chosen.CountAsync(cancellationToken);
        var rows = await PlayerQueries.Sorted(db, chosen, PlayerSort.Made, ascending: true)
            .Take(DeletionSelection.MostAtOnce)
            .Select(p => new { p.Id, p.DisplayName })
            .ToListAsync(cancellationToken);
        var found = rows.Select(r => r.Id).ToList();
        var sanctioned = await db.Moderation.AsNoTracking()
            .Where(m => found.Contains(m.PlayerId)
                && ((m.BanReason != null && (m.BannedUntil == null || m.BannedUntil > now))
                    || (m.MuteReason != null && m.MutedUntil > now)))
            .Select(m => m.PlayerId)
            .ToListAsync(cancellationToken);
        var online = selection.Search.Online;
        var open = await tabs.AmongAsync(found, cancellationToken);

        string? Why(Guid id)
        {
            if (id == admin.PlayerId)
            {
                return "This is you.";
            }

            if (admin.IsAdmin(id))
            {
                return "An admin.";
            }

            if (online.Contains(id))
            {
                return "Playing now.";
            }

            if (open.Contains(id))
            {
                return "Has the game open.";
            }

            return sanctioned.Contains(id) ? "Banned or muted now: lift it first, if you mean to." : null;
        }

        var spared = rows.Select(r => (r.Id, r.DisplayName, Why: Why(r.Id)))
            .Where(r => r.Why is not null)
            .Select(r => new SparedPlayer(r.Id, r.DisplayName, r.Why!))
            .ToList();
        var ids = found.Except(spared.Select(s => s.PlayerId)).ToList();
        var players = await DoomedAsync(ids, cancellationToken);
        var counts = await CountAsync(ids, cancellationToken);
        var said = JsonSerializer.SerializeToUtf8Bytes(new { players, spared, counts });
        return new DeletionPlan(matched, players, spared, counts, Convert.ToHexString(SHA256.HashData(said)));
    }

    private async Task<IReadOnlyList<DoomedPlayer>> DoomedAsync(List<Guid> ids, CancellationToken cancellationToken)
    {
        var bornWith = PlayerQueries.BornWith;
        var doomed = db.Players.AsNoTracking().Where(p => ids.Contains(p.Id));
        var logins = (await doomed.SelectMany(p => p.Logins, (p, l) => new { p.Id, l.Provider, l.Name, l.Email })
                .ToListAsync(cancellationToken))
            .OrderBy(l => l.Provider)
            .ToLookup(l => l.Id, l => $"{l.Provider} ({l.Email ?? l.Name ?? "name not known"})");
        var friends = await DoomedFriendsAsync(ids, cancellationToken);
        var repainted = await PlayerQueries.RepaintedAsync(db, cancellationToken);
        var rows = await PlayerQueries.Sorted(db, doomed, PlayerSort.Made, ascending: true)
            .Select(p => new
            {
                p.Id, p.DisplayName, p.CreatedAt, p.LastSeen, p.IsGuest, p.Coins,
                Items = p.Items.Count(i => !bornWith.Contains(i.ItemId) || i.Count > 1),
                Pets = p.Pets.Count,
                Supplies = p.PetSupplies.Count,
                Won = p.DuelWins + p.FireWins + p.WaterWins + p.SnowWins + p.FireSuitXp + p.WaterSuitXp + p.SnowXp > 0 || p.IsNinja,
                Furniture = db.Homes.Where(h => h.OwnerId == p.Id).SelectMany(h => h.Furniture).Count(),
                Switched = db.Homes.Any(h => h.OwnerId == p.Id && (h.LightsOff || h.Visitors != HomeVisitors.Anyone)),
                Plot = db.LanePlots.Any(l => l.OwnerId == p.Id),
                SavedGames = db.KeptGames.Count(g => g.PlayerId == p.Id),
                Picks = db.MushroomPicks.Count(m => m.PlayerId == p.Id),
                Muted = db.Mutes.Count(m => m.MuterId == p.Id),
                MutedBy = db.Mutes.Count(m => m.MutedId == p.Id),
                Filed = db.Reports.Count(r => r.ReporterId == p.Id),
                History = db.Moderation.Any(m => m.PlayerId == p.Id) || db.Reports.Any(r => r.ReportedId == p.Id),
            })
            .ToListAsync(cancellationToken);
        return
        [
            .. rows.Select(p =>
            {
                (bool Is, string Why)[] reasons =
                [
                    (!p.IsGuest, "signed in"),
                    (p.Coins > 0, "has coins"),
                    (p.Items > 0 || p.Supplies > 0, "owns things"),
                    (p.Pets > 0, "has a frog"),
                    (friends.Contains(p.Id), "has friends or requests"),
                    (p.Furniture > 0 || p.Switched || repainted.Contains(p.Id), "made a home"),
                    (p.Won, "has won at games"),
                    (p.History, "has reports or moderation history"),
                    (p.SavedGames > 0, "has a saved game"),
                    (p.Picks > 0, "has picked mushrooms"),
                    (p.Muted > 0, "muted someone"),
                    (p.MutedBy > 0, "was muted by someone"),
                    (p.Filed > 0, "filed reports"),
                ];
                return new DoomedPlayer(
                    p.Id, p.DisplayName, p.CreatedAt, p.LastSeen, [.. logins[p.Id]], p.Coins, p.Items, p.Furniture, p.Pets, [.. friends[p.Id]],
                    p.Plot, p.SavedGames, p.Picks, p.Muted + p.MutedBy, p.Filed, [.. reasons.Where(r => r.Is).Select(r => r.Why)]);
            }),
        ];
    }

    // Each doomed player's friends and requests, by name: friends first, the ones who stay before the ones going.
    private async Task<ILookup<Guid, DoomedFriend>> DoomedFriendsAsync(List<Guid> ids, CancellationToken cancellationToken)
    {
        var pairs = (await Friendships(ids).AsNoTracking()
                .Select(f => new { f.FirstPlayerId, f.SecondPlayerId, f.Status })
                .ToListAsync(cancellationToken))
            .SelectMany(f => new[]
            {
                (Of: f.FirstPlayerId, Friend: f.SecondPlayerId, f.Status),
                (Of: f.SecondPlayerId, Friend: f.FirstPlayerId, f.Status),
            })
            .Where(f => ids.Contains(f.Of))
            .ToList();
        var others = pairs.Select(f => f.Friend).Distinct().ToList();
        var names = await db.Players.AsNoTracking()
            .Where(p => others.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, p => p.DisplayName, cancellationToken);
        return pairs
            .Select(f => (f.Of, Friend: new DoomedFriend(
                f.Friend, names[f.Friend], f.Status != FriendshipStatus.Accepted, ids.Contains(f.Friend))))
            .OrderBy(f => f.Friend.Pending).ThenBy(f => f.Friend.Going)
            .ThenBy(f => f.Friend.DisplayName, StringComparer.Ordinal).ThenBy(f => f.Friend.PlayerId)
            .ToLookup(f => f.Of, f => f.Friend);
    }

    private async Task<DeletionCounts> CountAsync(List<Guid> ids, CancellationToken cancellationToken)
    {
        var doomed = db.Players.AsNoTracking().Where(p => ids.Contains(p.Id));
        var homes = db.Homes.AsNoTracking().Where(h => ids.Contains(h.OwnerId));
        var about = db.Reports.AsNoTracking().Where(r => ids.Contains(r.ReportedId));
        return new DeletionCounts(
            await doomed.CountAsync(cancellationToken),
            await doomed.SelectMany(p => p.Logins).CountAsync(cancellationToken),
            await doomed.SelectMany(p => p.Items).CountAsync(cancellationToken),
            await doomed.SelectMany(p => p.Pets).CountAsync(cancellationToken),
            await doomed.SelectMany(p => p.PetSupplies).CountAsync(cancellationToken),
            await homes.CountAsync(cancellationToken),
            await homes.SelectMany(h => h.Furniture).CountAsync(cancellationToken),
            await db.LanePlots.CountAsync(l => ids.Contains(l.OwnerId), cancellationToken),
            await Friendships(ids).CountAsync(cancellationToken),
            await db.Mutes.CountAsync(m => ids.Contains(m.MuterId) || ids.Contains(m.MutedId), cancellationToken),
            await db.PlayerAddresses.CountAsync(a => ids.Contains(a.PlayerId), cancellationToken),
            await db.Moderation.CountAsync(m => ids.Contains(m.PlayerId), cancellationToken),
            await db.ModerationEntries.CountAsync(e => ids.Contains(e.PlayerId), cancellationToken),
            await db.MushroomPicks.CountAsync(m => ids.Contains(m.PlayerId), cancellationToken),
            await db.KeptGames.CountAsync(g => ids.Contains(g.PlayerId), cancellationToken),
            await about.CountAsync(cancellationToken),
            await about.SelectMany(r => r.Context).CountAsync(cancellationToken),
            await Music(ids).CountAsync(cancellationToken),
            await db.Reports.CountAsync(r => ids.Contains(r.ReporterId) && !ids.Contains(r.ReportedId), cancellationToken));
    }
}
