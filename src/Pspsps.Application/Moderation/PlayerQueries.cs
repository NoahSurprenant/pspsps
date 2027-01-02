using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Abstractions;
using Pspsps.Domain.Friends;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Moderation;
using Pspsps.Domain.Players;
using Pspsps.Domain.Shop;

namespace Pspsps.Application.Moderation;

/// <summary>Which players a search means, and in what order: the same for the admins' list and for deleting from it.</summary>
internal static class PlayerQueries
{
    private const string Escape = "\\";

    /// <summary>How long after a cat was made a visit still counts as the one it was made in.</summary>
    public static readonly TimeSpan OneVisitWithin = TimeSpan.FromHours(1);

    /// <summary>What every cat has from birth, and so doesn't count as its own: the plain coats and the first bed.</summary>
    public static readonly IReadOnlyList<string> BornWith =
        [.. Enum.GetValues<FurColor>().Select(fur => ShopCatalog.FurOf(fur).Id), ShopCatalog.StarterFurniture];

    /// <summary>How old a cat must be before it is said never to have come back: one made today may yet.</summary>
    public static readonly TimeSpan CameBackWithin = TimeSpan.FromDays(1);

    public static bool CameOnce(DateTimeOffset createdAt, DateTimeOffset? lastSeen, DateTimeOffset now) =>
        createdAt < now - CameBackWithin && (lastSeen is null || lastSeen < createdAt + OneVisitWithin);

    public static async Task<IQueryable<Player>> FoundAsync(
        IApplicationDbContext db, PlayerSearch search, DateTimeOffset now, CancellationToken cancellationToken) =>
        Matching(db, Filtered(db, db.Players.AsNoTracking(), search, await RepaintedAsync(db, cancellationToken), now), search, now);

    /// <summary>
    /// The owners whose house looks other than it did by itself. A look saved as it already was is none, and the database
    /// can't tell: only those who saved one are read.
    /// </summary>
    public static async Task<IReadOnlyList<Guid>> RepaintedAsync(IApplicationDbContext db, CancellationToken cancellationToken)
    {
        var saved = await db.Homes.AsNoTracking()
            .Where(h => h.OwnLook != null)
            .Select(h => new { h.OwnerId, h.OwnLook })
            .ToListAsync(cancellationToken);
        return [.. saved.Where(h => !h.OwnLook!.IsDefaultFor(h.OwnerId)).Select(h => h.OwnerId)];
    }

    /// <summary>Every order ends with the ID, so pages never overlap; all but the friends' have an index (PlayerConfiguration).</summary>
    public static IQueryable<Player> Sorted(
        IApplicationDbContext db, IQueryable<Player> players, PlayerSort sort, bool ascending)
    {
        var ordered = sort switch
        {
            PlayerSort.Made => Order(players, p => p.CreatedAt, ascending),
            PlayerSort.Name => Order(players, p => p.DisplayName, ascending),
            PlayerSort.Coins => Order(players, p => p.Coins, ascending),
            // Counted for each player from the friendships' two indexes.
            PlayerSort.Friends => Order(players, p => db.Friendships.Count(f =>
                (f.FirstPlayerId == p.Id || f.SecondPlayerId == p.Id) && f.Status == FriendshipStatus.Accepted), ascending),
            _ => Order(players, p => EF.Property<DateTimeOffset>(p, PlayerColumns.LastKnown), ascending),
        };
        return ascending ? ordered.ThenBy(p => p.Id) : ordered.ThenByDescending(p => p.Id);
    }

    private static IOrderedQueryable<Player> Order<TKey>(IQueryable<Player> players, Expression<Func<Player, TKey>> by, bool ascending) =>
        ascending ? players.OrderBy(by) : players.OrderByDescending(by);

    /// <summary>
    /// A guest with nothing of their own: nothing they chose or paid for. What comes by itself (a home, the coat and bed a cat
    /// is born with, a house on the lane) doesn't count. Everything here is also a reason to take care before deleting a cat
    /// (<see cref="PlayerDeletion"/>). <paramref name="repainted"/>: <see cref="RepaintedAsync"/>.
    /// </summary>
    public static Expression<Func<Player, bool>> HasNothing(IApplicationDbContext db, IReadOnlyList<Guid> repainted)
    {
        var bornWith = BornWith;
        return p => p.IsGuest && p.Coins == 0
            && !p.Items.Any(i => !bornWith.Contains(i.ItemId) || i.Count > 1)
            && !p.Pets.Any() && !p.PetSupplies.Any()
            && p.DuelWins == 0 && !p.IsNinja && p.FireWins == 0 && p.WaterWins == 0 && p.SnowWins == 0
            && p.FireSuitXp == 0 && p.WaterSuitXp == 0 && p.SnowXp == 0
            && !db.Friendships.Any(f => f.FirstPlayerId == p.Id || f.SecondPlayerId == p.Id)
            && !repainted.Contains(p.Id)
            && !db.Homes.Any(h => h.OwnerId == p.Id && (h.LightsOff || h.Visitors != HomeVisitors.Anyone || h.Furniture.Any()))
            && !db.Moderation.Any(m => m.PlayerId == p.Id)
            && !db.Reports.Any(r => r.ReportedId == p.Id || r.ReporterId == p.Id)
            && !db.KeptGames.Any(g => g.PlayerId == p.Id)
            && !db.MushroomPicks.Any(m => m.PlayerId == p.Id)
            && !db.Mutes.Any(m => m.MuterId == p.Id || m.MutedId == p.Id);
    }

    private static IQueryable<Player> Filtered(
        IApplicationDbContext db, IQueryable<Player> players, PlayerSearch search, IReadOnlyList<Guid> repainted,
        DateTimeOffset now)
    {
        var online = search.Online;
        var oneVisit = OneVisitWithin;
        var madeBefore = now - CameBackWithin;
        return search.Filter switch
        {
            PlayerFilter.Online => players.Where(p => online.Contains(p.Id)),
            PlayerFilter.Guests => players.Where(p => p.IsGuest),
            PlayerFilter.SignedIn => players.Where(p => !p.IsGuest),
            PlayerFilter.Sanctioned => players.Where(p => db.Moderation
                .Where(m => (m.BanReason != null && (m.BannedUntil == null || m.BannedUntil > now))
                    || (m.MuteReason != null && m.MutedUntil > now))
                .Select(m => m.PlayerId).Contains(p.Id)),
            PlayerFilter.NothingYet => players.Where(HasNothing(db, repainted)),
            PlayerFilter.Throwaways => players.Where(HasNothing(db, repainted))
                .Where(p => p.CreatedAt < madeBefore && (p.LastSeen == null || p.LastSeen < p.CreatedAt + oneVisit)),
            PlayerFilter.WithFriends => players.Where(p => db.Friendships.Any(f => f.FirstPlayerId == p.Id || f.SecondPlayerId == p.Id)),
            _ => players,
        };
    }

    // Each place looked in is a list of player IDs the database makes once, not a look per player.
    private static IQueryable<Player> Matching(
        IApplicationDbContext db, IQueryable<Player> players, PlayerSearch search, DateTimeOffset now)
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
}
