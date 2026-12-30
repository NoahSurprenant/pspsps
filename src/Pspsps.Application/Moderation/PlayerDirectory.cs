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
        var found = Matching(Filtered(db.Players.AsNoTracking(), search, now), search, now);
        var total = await found.CountAsync(cancellationToken);
        var page = Math.Clamp(search.Page, 0, Math.Max(0, (total - 1) / PlayerSearch.PageSize));
        var rows = await found
            .OrderByDescending(p => EF.Property<DateTimeOffset>(p, PlayerColumns.LastKnown))
            .ThenByDescending(p => p.Id)
            .Skip(page * PlayerSearch.PageSize)
            .Take(PlayerSearch.PageSize)
            .Select(AsRow)
            .ToListAsync(cancellationToken);
        return new PlayerPage(await LinesAsync(rows, now, cancellationToken), total, page);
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
            ]);
    }

    private static readonly Expression<Func<Player, Row>> AsRow =
        p => new Row(p.Id, p.DisplayName, p.FurColor, p.IsGuest, p.CreatedAt, p.LastSeen);

    private IQueryable<Player> Filtered(IQueryable<Player> players, PlayerSearch search, DateTimeOffset now)
    {
        var online = search.Online;
        return search.Filter switch
        {
            PlayerFilter.Online => players.Where(p => online.Contains(p.Id)),
            PlayerFilter.Guests => players.Where(p => p.IsGuest),
            PlayerFilter.SignedIn => players.Where(p => !p.IsGuest),
            PlayerFilter.Sanctioned => players.Where(p => db.Moderation
                .Where(m => (m.BanReason != null && (m.BannedUntil == null || m.BannedUntil > now))
                    || (m.MuteReason != null && m.MutedUntil > now))
                .Select(m => m.PlayerId).Contains(p.Id)),
            _ => players,
        };
    }

    // Each place looked in is a list of player IDs the database makes once, not a look per player.
    private IQueryable<Player> Matching(IQueryable<Player> players, PlayerSearch search, DateTimeOffset now)
    {
        var text = Cleaned(search.Text);
        if (text.Length == 0)
        {
            return players;
        }

        if (Guid.TryParse(text, out var id))
        {
            return players.Where(p => p.Id == id);
        }

        var since = PlayerAddress.RecentSince(now);
        var recent = db.PlayerAddresses.Where(a => a.LastSeen > since);
        if (search.NetworkHash is { } hash)
        {
            // A whole address: everyone on its network (an IPv6 household or phone has many addresses). An IPv6 one may be
            // only the start of what is looked for: "2001:db8::" is an address too, and every one under it is meant.
            var under = text.Contains(':', StringComparison.Ordinal) ? StartOfAddress(text) : null;
            return players.Where(p => recent
                .Where(a => a.AddressHash == hash || (under != null && EF.Functions.Like(a.Address!, under, Escape)))
                .Select(a => a.PlayerId).Contains(p.Id));
        }

        var like = "%" + Escaped(text) + "%";
        // The start of an address ("192.0.2.", "2001:db8:"), only for text that looks like one.
        var start = LooksLikeAnAddress(text) ? StartOfAddress(text) : null;
#pragma warning disable CA1304, CA1311, CA1862 // these run in the database, as its lower(): there is no culture to pick
        return players.Where(p =>
            EF.Functions.Like(p.DisplayName.ToLower(), like, Escape)
            || p.Logins.Any(l => EF.Functions.Like(l.Name!.ToLower(), like, Escape) || EF.Functions.Like(l.Email!.ToLower(), like, Escape))
            || db.ModerationEntries
                .Where(e => e.Kind == ModerationKind.Renamed && EF.Functions.Like(e.Reason!.ToLower(), like, Escape))
                .Select(e => e.PlayerId).Contains(p.Id)
            || db.Reports.Where(r => EF.Functions.Like(r.ReportedName.ToLower(), like, Escape)).Select(r => r.ReportedId).Contains(p.Id)
            || (start != null && recent.Where(a => EF.Functions.Like(a.Address!, start, Escape)).Select(a => a.PlayerId).Contains(p.Id)));
#pragma warning restore CA1304, CA1311, CA1862
    }

    private const string Escape = "\\";

    // Trimmed and no longer than is looked for, without what no name has and the database can't be asked for: control
    // characters (a NUL), and half of a character cut in two.
    private static string Cleaned(string? text)
    {
        var kept = string.Concat((text ?? "").Where(c => !char.IsControl(c))).Trim();
        if (kept.Length > PlayerSearch.MaxTextLength)
        {
            kept = kept[..(char.IsHighSurrogate(kept[PlayerSearch.MaxTextLength - 1]) ? PlayerSearch.MaxTextLength - 1 : PlayerSearch.MaxTextLength)];
        }

        return kept;
    }

    // Addresses starting with <text>. "2001:db8::" is looked for as "2001:db8:": few addresses under it have the "::" there.
    private static string StartOfAddress(string text) =>
        Escaped(text.EndsWith("::", StringComparison.Ordinal) ? text[..^1] : text) + "%";

    private static string Escaped(string text) => text.ToLowerInvariant()
        .Replace(Escape, Escape + Escape, StringComparison.Ordinal)
        .Replace("%", Escape + "%", StringComparison.Ordinal)
        .Replace("_", Escape + "_", StringComparison.Ordinal);

    private static bool LooksLikeAnAddress(string text) =>
        text.AsSpan().IndexOfAny('.', ':') > 0 && text.All(c => char.IsAsciiHexDigit(c) || c is '.' or ':');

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
        return
        [
            .. rows.Select(r =>
            {
                var last = addresses[r.Id].MaxBy(a => a.LastSeen);
                var standing = Standing.Of(moderation.GetValueOrDefault(r.Id), now);
                return new PlayerLine(
                    r.Id, r.DisplayName, r.FurColor, r.IsGuest, r.CreatedAt, r.LastSeen, [.. logins[r.Id].OrderBy(l => l.Provider)],
                    last?.Address, last?.IsLocal ?? false, standing.Ban is not null, standing.Mute is not null,
                    warnings.GetValueOrDefault(r.Id));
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
        Guid Id, string DisplayName, FurColor FurColor, bool IsGuest, DateTimeOffset CreatedAt, DateTimeOffset? LastSeen);

    private sealed record ReportRow(
        Guid Id, Guid ReporterId, Guid ReportedId, string ReportedName, ReportReason Reason, string? Note, string WorldId, string Room,
        DateTimeOffset FiledAt, ReportDecision? Decision);
}
