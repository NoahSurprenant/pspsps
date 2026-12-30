using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Abstractions;
using Pspsps.Domain.Friends;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Players;

namespace Pspsps.Application.Homes;

// The homes a player may go into, for the list of them on the map: a handful of queries however many homes there are, the long
// one read in the order of the index on when players were last about.
internal sealed partial class HomeService
{
    private const string LikeEscape = "\\";

    public async Task<IReadOnlyList<HomeFound>> FindToVisitAsync(
        Guid visitorId, string? name, IReadOnlyCollection<Guid> online, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(online);
        var players = PlayersToVisit(visitorId, name);
        var friends = await db.Friendships.AsNoTracking()
            .Where(f => f.Status == FriendshipStatus.Accepted && (f.FirstPlayerId == visitorId || f.SecondPlayerId == visitorId))
            .Select(f => f.FirstPlayerId == visitorId ? f.SecondPlayerId : f.FirstPlayerId)
            .ToListAsync(cancellationToken);
        var found = await FriendsHomesAsync(players.Where(p => friends.Contains(p.Id)), online, cancellationToken);

        var open =
            from player in players
            join home in db.Homes.AsNoTracking() on player.Id equals home.OwnerId
            where home.Visitors == HomeVisitors.Anyone && !friends.Contains(player.Id)
            select new { player.Id, player.DisplayName, home.LightsOff, LastKnown = EF.Property<DateTimeOffset>(player, PlayerColumns.LastKnown) };
        if (online.Count > 0)
        {
            var here = await open.Where(p => !p.LightsOff && online.Contains(p.Id))
                .OrderBy(p => p.DisplayName).ThenBy(p => p.Id)
                .Select(p => p.Id).Take(IHomeService.MostFound).ToListAsync(cancellationToken);
            found.AddRange(here.Select(id => new HomeFound(id, IsFriend: false, IsOnline: true)));
        }

        var away = open.Where(p => !p.LightsOff && !online.Contains(p.Id)).OrderByDescending(p => p.LastKnown).ThenByDescending(p => p.Id);
        found.AddRange(await AsManyAsFitAsync(away.Select(p => p.Id), found.Count, cancellationToken));
        // Dark houses, whose owners may be about all the same: neither marked nor among those lately seen.
        var dark = open.Where(p => p.LightsOff).OrderByDescending(p => p.Id);
        found.AddRange(await AsManyAsFitAsync(dark.Select(p => p.Id), found.Count, cancellationToken));
        return [.. found.Take(IHomeService.MostFound)];
    }

    public async Task<IReadOnlyList<HomeToVisit>> ReadToVisitAsync(IReadOnlyList<HomeFound> found, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(found);
        var ids = found.Select(home => home.OwnerId).ToList();
        var owners = await (
            from player in db.Players.AsNoTracking()
            where ids.Contains(player.Id)
            join home in db.Homes.AsNoTracking() on player.Id equals home.OwnerId into kept
            from home in kept.DefaultIfEmpty()
            select new { player.Id, player.DisplayName, player.FurColor, Visitors = home == null ? Home.DefaultVisitors : home.Visitors })
            .ToDictionaryAsync(owner => owner.Id, cancellationToken);
        return
        [
            .. from home in found
               let owner = owners.GetValueOrDefault(home.OwnerId)
               where owner is not null && (owner.Visitors == HomeVisitors.Anyone || (home.IsFriend && owner.Visitors == HomeVisitors.Friends))
               select new HomeToVisit(owner.Id, owner.DisplayName, owner.FurColor, home.IsFriend, home.IsOnline),
        ];
    }

    // Everyone whose home the player could go into if it is open to them, with <name> in their name if it is given.
    private IQueryable<Player> PlayersToVisit(Guid visitorId, string? name)
    {
        var now = time.GetUtcNow();
        var banned = db.Moderation.Where(m => m.BanReason != null && (m.BannedUntil == null || m.BannedUntil > now)).Select(m => m.PlayerId);
        // Muted by the player, or the player by them (who then doesn't let them in: Home.MayVisit).
        var muted = db.Mutes.Where(m => m.MuterId == visitorId).Select(m => m.MutedId)
            .Concat(db.Mutes.Where(m => m.MutedId == visitorId).Select(m => m.MuterId));
        var players = db.Players.AsNoTracking().Where(p => p.Id != visitorId && !banned.Contains(p.Id) && !muted.Contains(p.Id));
        // What no name has, the database can't be asked for: a NUL, half of a character.
        var text = string.Concat((name ?? "").Where(c => !char.IsControl(c) && !char.IsSurrogate(c))).Trim();
        if (text.Length == 0)
        {
            return players;
        }

        var like = "%" + text.ToLowerInvariant().Replace("\\", "\\\\", StringComparison.Ordinal)
            .Replace("%", "\\%", StringComparison.Ordinal).Replace("_", "\\_", StringComparison.Ordinal) + "%";
#pragma warning disable CA1304, CA1311, CA1862 // this runs in the database, as its lower(): there is no culture to pick
        return players.Where(p => EF.Functions.Like(p.DisplayName.ToLower(), like, LikeEscape));
#pragma warning restore CA1304, CA1311, CA1862
    }

    // The friends' homes that let their friend in: those about first, then by when they were, then those who keep it to themselves.
    private async Task<List<HomeFound>> FriendsHomesAsync(
        IQueryable<Player> friends, IReadOnlyCollection<Guid> online, CancellationToken cancellationToken)
    {
        var homes = await (
            from player in friends
            join home in db.Homes.AsNoTracking() on player.Id equals home.OwnerId into kept
            from home in kept.DefaultIfEmpty()
            where home == null || home.Visitors != HomeVisitors.Nobody
            select new
            {
                player.Id,
                LastKnown = EF.Property<DateTimeOffset>(player, PlayerColumns.LastKnown),
                IsOpen = home != null && home.Visitors == HomeVisitors.Anyone,
                IsDark = home != null && home.LightsOff,
            }).ToListAsync(cancellationToken);
        var about = online.ToHashSet();
        return
        [
            .. homes
                .Select(home => (home.Id, home.IsDark, IsOnline: home.IsOpen && !home.IsDark && about.Contains(home.Id), home.LastKnown))
                .OrderByDescending(home => home.IsOnline)
                .ThenBy(home => home.IsDark)
                .ThenByDescending(home => home.IsDark ? default : home.LastKnown)
                .ThenByDescending(home => home.Id)
                .Select(home => new HomeFound(home.Id, IsFriend: true, home.IsOnline)),
        ];
    }

    private static async Task<IEnumerable<HomeFound>> AsManyAsFitAsync(IQueryable<Guid> owners, int already, CancellationToken cancellationToken)
    {
        var room = IHomeService.MostFound - already;
        return room <= 0
            ? []
            : (await owners.Take(room).ToListAsync(cancellationToken)).Select(id => new HomeFound(id, IsFriend: false, IsOnline: false));
    }
}
