using Pspsps.Domain.Moderation;
using Pspsps.Domain.Players;
using Pspsps.Domain.Safety;

namespace Pspsps.Application.Moderation;

/// <summary>Every player the game has, for its admins alone: the list, searched and filtered, and all it knows of one.</summary>
public interface IPlayerDirectory
{
    /// <summary>A page of the players <paramref name="search"/> finds, the newest seen first; refused to anyone but an admin.</summary>
    Task<PlayerPage> ListAsync(Guid adminId, PlayerSearch search, CancellationToken cancellationToken);

    /// <summary>All the game knows of a player, or null when there's no such cat; refused to anyone but an admin.</summary>
    Task<PlayerRecord?> FindAsync(Guid adminId, Guid playerId, CancellationToken cancellationToken);
}

/// <summary>Which players the admins' list shows.</summary>
public enum PlayerFilter
{
    Everyone,

    /// <summary>In a world now (<see cref="PlayerSearch.Online"/>).</summary>
    Online,

    /// <summary>With no login: the cat lasts as long as the browser's cookie.</summary>
    Guests,

    /// <summary>With a Discord or Google login.</summary>
    SignedIn,

    /// <summary>Banned or muted now.</summary>
    Sanctioned,
}

/// <summary>
/// What an admin asked the list for: words to look for (a cat's name or an earlier one, a login's name or email, a player
/// ID, an address or the start of one), a filter, and the page (0 the first).
/// </summary>
public sealed record PlayerSearch(string? Text = null, PlayerFilter Filter = PlayerFilter.Everyone, int Page = 0)
{
    /// <summary>The longest text looked for; the rest is left out.</summary>
    public const int MaxTextLength = 100;

    /// <summary>How many players a page has.</summary>
    public const int PageSize = 25;

    /// <summary>The players in a world now, as the worlds say, for <see cref="PlayerFilter.Online"/>.</summary>
    public IReadOnlyCollection<Guid> Online { get; init; } = [];

    /// <summary>The keyed hash of the network <see cref="Text"/> is an address of, when it is one: finds everyone on it.</summary>
    public string? NetworkHash { get; init; }
}

/// <summary>A page of players, and how many there are in all.</summary>
public sealed record PlayerPage(IReadOnlyList<PlayerLine> Players, int Total, int Page);

/// <summary>
/// A player on the list: when last seen and last signed in (null: not known), the address they last came from (null: none
/// kept; <see cref="AddressIsLocal"/> when it isn't on the internet), and how they stand.
/// </summary>
public sealed record PlayerLine(
    Guid PlayerId, string DisplayName, FurColor FurColor, bool IsGuest, DateTimeOffset CreatedAt, DateTimeOffset? LastSeen,
    IReadOnlyList<PlayerLoginLine> Logins, string? Address, bool AddressIsLocal, bool Banned, bool Muted, int Warnings);

/// <summary>A login of a player's, as its provider calls the account (null: not known), when linked and last used (null: not known).</summary>
public sealed record PlayerLoginLine(
    LoginProvider Provider, string? Name, string? Email, string ProviderKey, DateTimeOffset? LinkedAt, DateTimeOffset? LastUsed);

/// <summary>
/// An address a player came from in the last 7 days (null: seen before addresses were kept, and not since), by its network's
/// label, when first (null: not known) and last seen on it, how many other players came from the same network, and the
/// latest of them.
/// </summary>
public sealed record PlayerAddressLine(
    string? Address, string Label, bool IsLocal, DateTimeOffset? FirstSeen, DateTimeOffset LastSeen, int OtherPlayers,
    IReadOnlyList<PlayerName> Others);

/// <summary>A player, to name and link to.</summary>
public sealed record PlayerName(Guid PlayerId, string DisplayName);

/// <summary>A report by or about a player: the other one in it, why, where and when, and what was decided (null: open still).</summary>
public sealed record PlayerReport(
    Guid Id, PlayerName Other, ReportReason Reason, string? Note, string WorldId, string Room, DateTimeOffset FiledAt,
    ReportDecision? Decision);

/// <summary>What a cat has and has done, as stored: names, to read.</summary>
public sealed record PlayerBelongings(
    int Coins, IReadOnlyList<string> Wearing, IReadOnlyList<string> Owns, IReadOnlyList<string> Pets, int Friends, string? Belt,
    int DuelWins, int FireWins, int WaterWins, int SnowWins, int SnowLevel, IReadOnlyList<string> Gems);

/// <summary>
/// All the game knows of a player. <see cref="ReportsAbout"/>, <see cref="ReportsBy"/> and <see cref="History"/> are the
/// latest lines of each, newest first; the counts say how many reports there are in all.
/// </summary>
public sealed record PlayerRecord(
    PlayerLine Player, bool IsAdmin, DateTimeOffset? RenamedAt, IReadOnlyList<string> EarlierNames,
    IReadOnlyList<PlayerAddressLine> Addresses, PlayerBelongings Has, SanctionedPlayer Standing, int ReportsAboutCount,
    IReadOnlyList<PlayerReport> ReportsAbout, int ReportsByCount, IReadOnlyList<PlayerReport> ReportsBy,
    IReadOnlyList<ModerationLogLine> History);
