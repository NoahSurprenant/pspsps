using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Pspsps.Application.Abstractions;
using Pspsps.Domain.Dojo;
using Pspsps.Domain.Friends;
using Pspsps.Domain.Moderation;
using Pspsps.Domain.Players;
using Pspsps.Domain.Safety;
using Pspsps.Domain.Shop;

namespace Pspsps.Application.Moderation;

/// <summary>
/// Reads the players for the admins. The list is one query for a page of players, read in order from an index, one for the
/// count, and one each for that page's logins, addresses, sanctions and warnings: never one per player.
/// </summary>
internal sealed class PlayerDirectory(
    IApplicationDbContext db, IAdmins admins, [FromKeyedServices(ModerationClock.Key)] TimeProvider time) : IPlayerDirectory
{
    /// <summary>How many reports of each kind, and lines of history, a player's page shows (the latest).</summary>
    internal const int LinesShown = 50;

    /// <summary>How many of the other players on an address are named (the latest seen on it).</summary>
    internal const int OthersNamed = 10;

    // How an admin's rename is kept in the audit trail (PlayerModeration.RecordRename): "from → to".
    private const string RenamedTo = " → ";

    private const string Gone = "A cat that's gone";

    public async Task<PlayerPage> ListAsync(Guid adminId, PlayerSearch search, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(search);
        _ = Moderator.Of(adminId, admins.Current);
        var now = time.GetUtcNow();
        var found = await PlayerQueries.FoundAsync(db, search, now, cancellationToken);
        var total = await found.CountAsync(cancellationToken);
        var page = Math.Clamp(search.Page, 0, Math.Max(0, (total - 1) / PlayerSearch.PageSize));
        var rows = await PlayerQueries.Sorted(db, found, search.Sort, search.Ascending)
            .Skip(page * PlayerSearch.PageSize)
            .Take(PlayerSearch.PageSize)
            .Select(AsRow)
            .ToListAsync(cancellationToken);
        var ids = rows.Select(r => r.Id).ToList();
        var nothing = await db.Players.AsNoTracking()
            .Where(p => ids.Contains(p.Id))
            .Where(PlayerQueries.HasNothing(db, await PlayerQueries.RepaintedAsync(db, cancellationToken)))
            .Select(p => p.Id)
            .ToListAsync(cancellationToken);
        var lines = await LinesAsync(rows, now, cancellationToken);
        return new PlayerPage([.. lines.Select(l => l with { HasNothing = nothing.Contains(l.PlayerId) })], total, page);
    }

    public async Task<PlayerRecord?> FindAsync(Guid adminId, Guid playerId, CancellationToken cancellationToken)
    {
        _ = Moderator.Of(adminId, admins.Current);
        var now = time.GetUtcNow();
        var found = db.Players.AsNoTracking().Where(p => p.Id == playerId);
        var row = await found.Select(AsRow).FirstOrDefaultAsync(cancellationToken);
        if (row is null)
        {
            return null;
        }

        var line = (await LinesAsync([row], now, cancellationToken))[0];
        var renamedAt = await found.Select(p => p.RenamedAt).FirstOrDefaultAsync(cancellationToken);
        var history = await db.ModerationEntries.AsNoTracking()
            .Where(e => e.PlayerId == playerId)
            .OrderByDescending(e => e.At)
            .Take(LinesShown)
            .ToListAsync(cancellationToken);
        var about = db.Reports.AsNoTracking().Where(r => r.ReportedId == playerId);
        var by = db.Reports.AsNoTracking().Where(r => r.ReporterId == playerId);
        var reportsAbout = await LatestAsync(about, cancellationToken);
        var reportsBy = await LatestAsync(by, cancellationToken);
        var moderation = await db.Moderation.AsNoTracking().FirstOrDefaultAsync(m => m.PlayerId == playerId, cancellationToken);
        var standing = Standing.Of(moderation, now);

        var names = await NamesAsync(
            reportsAbout.Select(r => r.ReporterId)
                .Concat(reportsBy.Select(r => r.ReportedId))
                .Concat(history.Select(e => e.ByPlayerId))
                .Concat(new[] { standing.Ban?.By, standing.Mute?.By }.OfType<Guid>()),
            cancellationToken);
        string NameOf(Guid id) => names.GetValueOrDefault(id, Gone);

        return new PlayerRecord(
            line,
            admins.Current.Contains(playerId),
            renamedAt,
            await EarlierNamesAsync(playerId, line.DisplayName, cancellationToken),
            await AddressesAsync(playerId, now, cancellationToken),
            await BelongingsAsync(found, playerId, cancellationToken),
            new SanctionedPlayer(
                playerId, line.DisplayName, standing.Ban, standing.Ban is { } ban ? NameOf(ban.By) : null,
                standing.Mute, standing.Mute is { } mute ? NameOf(mute.By) : null,
                await db.AddressBans.CountAsync(
                    b => b.PlayerId == playerId && b.LiftedAt == null && b.BannedUntil > now, cancellationToken)),
            await about.CountAsync(cancellationToken),
            [.. reportsAbout.Select(r => ReportOf(r, new PlayerName(r.ReporterId, NameOf(r.ReporterId))))],
            await by.CountAsync(cancellationToken),
            // By the name they had then, when they're gone.
            [.. reportsBy.Select(r => ReportOf(r, new PlayerName(r.ReportedId, names.GetValueOrDefault(r.ReportedId, r.ReportedName))))],
            [
                .. history.Select(e => new ModerationLogLine(
                    playerId, line.DisplayName, e.Kind, e.ByPlayerId, NameOf(e.ByPlayerId), e.At, e.Reason, e.Until, e.Address)),
            ])
        {
            Friends = await FriendsAsync(playerId, cancellationToken),
        };
    }

    private async Task<IReadOnlyList<PlayerFriend>> FriendsAsync(Guid playerId, CancellationToken cancellationToken)
    {
        var friendships = await db.Friendships.AsNoTracking()
            .Where(f => f.FirstPlayerId == playerId || f.SecondPlayerId == playerId)
            .ToListAsync(cancellationToken);
        Guid Other(Friendship f) => f.FirstPlayerId == playerId ? f.SecondPlayerId : f.FirstPlayerId;
        var names = await NamesAsync(friendships.Select(Other), cancellationToken);
        FriendState State(Friendship f)
        {
            if (f.Status == FriendshipStatus.Accepted)
            {
                return FriendState.Friends;
            }

            return f.RequesterId == playerId ? FriendState.RequestSent : FriendState.RequestReceived;
        }

        return
        [
            .. friendships.Select(f => new PlayerFriend(Other(f), names.GetValueOrDefault(Other(f), Gone), State(f)))
                .OrderByDescending(f => f.State == FriendState.Friends)
                .ThenBy(f => f.DisplayName, StringComparer.OrdinalIgnoreCase),
        ];
    }

    private static readonly Expression<Func<Player, Row>> AsRow =
        p => new Row(p.Id, p.DisplayName, p.FurColor, p.IsGuest, p.CreatedAt, p.LastSeen, p.Coins);

    private async Task<IReadOnlyList<PlayerLine>> LinesAsync(List<Row> rows, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var ids = rows.Select(r => r.Id).ToList();
        var logins = (await db.Players.AsNoTracking()
                .Where(p => ids.Contains(p.Id))
                .SelectMany(p => p.Logins, (p, l) => new { p.Id, l.Provider, l.Name, l.Email, l.ProviderKey, l.LinkedAt, l.LastUsed })
                .ToListAsync(cancellationToken))
            .ToLookup(l => l.Id, l => new PlayerLoginLine(l.Provider, l.Name, l.Email, l.ProviderKey, l.LinkedAt, l.LastUsed));
        var since = PlayerAddress.RecentSince(now);
        var addresses = (await db.PlayerAddresses.AsNoTracking()
                .Where(a => ids.Contains(a.PlayerId) && a.LastSeen > since && a.Address != null)
                .Select(a => new { a.PlayerId, a.Address, a.IsLocal, a.LastSeen })
                .ToListAsync(cancellationToken))
            .ToLookup(a => a.PlayerId);
        var moderation = await db.Moderation.AsNoTracking()
            .Where(m => ids.Contains(m.PlayerId))
            .ToDictionaryAsync(m => m.PlayerId, cancellationToken);
        var warnings = await db.ModerationEntries.AsNoTracking()
            .Where(e => ids.Contains(e.PlayerId) && e.Kind == ModerationKind.Warned)
            .GroupBy(e => e.PlayerId)
            .Select(g => new { PlayerId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.PlayerId, g => g.Count, cancellationToken);
        var friendships = await db.Friendships.AsNoTracking()
            .Where(f => ids.Contains(f.FirstPlayerId) || ids.Contains(f.SecondPlayerId))
            .Select(f => new { f.FirstPlayerId, f.SecondPlayerId, f.Status })
            .ToListAsync(cancellationToken);
        var friends = friendships
            .SelectMany(f => new[] { (Of: f.FirstPlayerId, f.Status), (Of: f.SecondPlayerId, f.Status) })
            .ToLookup(f => f.Of, f => f.Status);
        return
        [
            .. rows.Select(r =>
            {
                var last = addresses[r.Id].MaxBy(a => a.LastSeen);
                var standing = Standing.Of(moderation.GetValueOrDefault(r.Id), now);
                return new PlayerLine(
                    r.Id, r.DisplayName, r.FurColor, r.IsGuest, r.CreatedAt, r.LastSeen, [.. logins[r.Id].OrderBy(l => l.Provider)],
                    last?.Address, last?.IsLocal ?? false, standing.Ban is not null, standing.Mute is not null,
                    warnings.GetValueOrDefault(r.Id))
                {
                    Coins = r.Coins,
                    OneVisit = PlayerQueries.CameOnce(r.CreatedAt, r.LastSeen, now),
                    Friends = friends[r.Id].Count(s => s == FriendshipStatus.Accepted),
                    Requests = friends[r.Id].Count(s => s != FriendshipStatus.Accepted),
                };
            }),
        ];
    }

    private async Task<IReadOnlyList<PlayerAddressLine>> AddressesAsync(Guid playerId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var since = PlayerAddress.RecentSince(now);
        var mine = await db.PlayerAddresses.AsNoTracking()
            .Where(a => a.PlayerId == playerId && a.LastSeen > since)
            .OrderByDescending(a => a.LastSeen)
            .Take(LinesShown)
            .ToListAsync(cancellationToken);
        var hashes = mine.Select(a => a.AddressHash).ToList();
        var players = await AddressBanService.PlayersOnAsync(db, hashes, now, cancellationToken);
        // The latest few on each address, chosen by the database: a phone network can have thousands.
        var others = (await db.PlayerAddresses.AsNoTracking()
                .Where(a => a.PlayerId == playerId && a.LastSeen > since)
                .SelectMany(on => db.PlayerAddresses
                    .Where(a => a.AddressHash == on.AddressHash && a.PlayerId != playerId && a.LastSeen > since)
                    .OrderByDescending(a => a.LastSeen)
                    .Take(OthersNamed))
                .Select(a => new { a.AddressHash, a.PlayerId, a.LastSeen })
                .ToListAsync(cancellationToken))
            .ToLookup(a => a.AddressHash);
        var names = await NamesAsync(others.SelectMany(network => network).Select(a => a.PlayerId), cancellationToken);
        return
        [
            .. mine.Select(a => new PlayerAddressLine(
                a.Address, AddressHashes.Label(a.AddressHash), a.IsLocal, a.FirstSeen, a.LastSeen,
                Math.Max(0, players.GetValueOrDefault(a.AddressHash) - 1),
                [
                    .. others[a.AddressHash].OrderByDescending(o => o.LastSeen)
                        .Select(o => new PlayerName(o.PlayerId, names.GetValueOrDefault(o.PlayerId, Gone))),
                ])),
        ];
    }

    private async Task<PlayerBelongings> BelongingsAsync(IQueryable<Player> found, Guid playerId, CancellationToken cancellationToken)
    {
        var cat = await found
            .Select(p => new
            {
                p.Coins, p.Hat, p.Collar, p.Feet, p.Body, p.Face, p.Hand, p.DuelWins, p.IsNinja, p.FireWins, p.WaterWins, p.SnowWins,
                p.SnowRank, p.FireSuitXp, p.WaterSuitXp, p.SnowXp, p.HasFireGem, p.HasWaterGem, p.HasSnowGem,
            })
            .FirstAsync(cancellationToken);
        var items = await found.SelectMany(p => p.Items).OrderBy(i => i.At).Select(i => new { i.ItemId, i.Count }).ToListAsync(cancellationToken);
        var pets = await found.SelectMany(p => p.Pets).OrderBy(x => x.AdoptedAt).Select(x => x.Name).ToListAsync(cancellationToken);
        var friends = await db.Friendships.CountAsync(
            f => (f.FirstPlayerId == playerId || f.SecondPlayerId == playerId) && f.Status == FriendshipStatus.Accepted, cancellationToken);
        // The suits' pieces are the cat's by its experience, not listed with what it bought (Player.Owns).
        var earned = ShopCatalog.Earned.Where(item => FireSuit.Owns(cat.FireSuitXp, item.Id) || WaterSuit.Owns(cat.WaterSuitXp, item.Id)
            || SnowSuit.Owns(cat.SnowXp, item.Id));
        return new PlayerBelongings(
            cat.Coins,
            [.. new[] { cat.Hat, cat.Face, cat.Collar, cat.Body, cat.Hand, cat.Feet }.OfType<string>().Select(ItemName)],
            [.. items.Select(i => i.Count > 1 ? $"{ItemName(i.ItemId)} ×{i.Count}" : ItemName(i.ItemId)), .. earned.Select(item => item.Name)],
            pets,
            friends,
            Belt.Of(cat.DuelWins, cat.IsNinja),
            cat.DuelWins, cat.FireWins, cat.WaterWins, cat.SnowWins, cat.SnowRank,
            Player.GemsOf(cat.HasFireGem, cat.HasWaterGem, cat.HasSnowGem)?.Split(',') ?? []);
    }

    private static string ItemName(string id) => ShopCatalog.Find(id)?.Name ?? id;

    // The names the game still has written down somewhere: an admin's renames, and the name each report about the cat kept.
    // A player's own renames keep only their time.
    private async Task<IReadOnlyList<string>> EarlierNamesAsync(Guid playerId, string current, CancellationToken cancellationToken)
    {
        var renames = await db.ModerationEntries.AsNoTracking()
            .Where(e => e.PlayerId == playerId && e.Kind == ModerationKind.Renamed && e.Reason != null)
            .Select(e => e.Reason!)
            .ToListAsync(cancellationToken);
        var reported = await db.Reports.AsNoTracking()
            .Where(r => r.ReportedId == playerId)
            .Select(r => r.ReportedName)
            .Distinct()
            .ToListAsync(cancellationToken);
        return
        [
            .. renames.SelectMany(rename => rename.Split(RenamedTo))
                .Concat(reported)
                .Where(name => name != current)
                .Distinct()
                .Order(StringComparer.Ordinal),
        ];
    }

    private async Task<Dictionary<Guid, string>> NamesAsync(IEnumerable<Guid> playerIds, CancellationToken cancellationToken)
    {
        var ids = playerIds.Distinct().ToList();
        return await db.Players.AsNoTracking()
            .Where(p => ids.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, p => p.DisplayName, cancellationToken);
    }

    private static Task<List<ReportRow>> LatestAsync(IQueryable<Report> reports, CancellationToken cancellationToken) =>
        reports.OrderByDescending(r => r.FiledAt)
            .Take(LinesShown)
            .Select(r => new ReportRow(
                r.Id, r.ReporterId, r.ReportedId, r.ReportedName, r.Reason, r.Note, r.WorldId, r.Room, r.FiledAt, r.Decision))
            .ToListAsync(cancellationToken);

    private static PlayerReport ReportOf(ReportRow report, PlayerName other) => new(
        report.Id, other, report.Reason, report.Note, report.WorldId, report.Room, report.FiledAt, report.Decision);

    private sealed record Row(
        Guid Id, string DisplayName, FurColor FurColor, bool IsGuest, DateTimeOffset CreatedAt, DateTimeOffset? LastSeen, int Coins);

    private sealed record ReportRow(
        Guid Id, Guid ReporterId, Guid ReportedId, string ReportedName, ReportReason Reason, string? Note, string WorldId, string Room,
        DateTimeOffset FiledAt, ReportDecision? Decision);
}
