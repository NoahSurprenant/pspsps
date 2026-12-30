namespace Pspsps.Domain.Moderation;

/// <summary>
/// A network a player played from lately: its keyed hash (<see cref="AddressHash"/>), which is all a network's ban goes by,
/// and the address itself (<see cref="Address"/>), for the admins to see. Kept for <see cref="KeepFor"/> after it was last
/// seen, so an admin can see where a player came from, and ban the networks of a player they ban; then forgotten, the address
/// with it. One per player and network.
/// </summary>
public sealed class PlayerAddress
{
    /// <summary>How long a network is remembered after the player was last seen on it.</summary>
    public static readonly TimeSpan KeepFor = TimeSpan.FromDays(7);

    /// <summary>An address seen again sooner than this after its last time isn't saved again: one write an hour at most.</summary>
    public static readonly TimeSpan SeenEvery = TimeSpan.FromHours(1);

    private PlayerAddress()
    {
        AddressHash = "";
    }

    private PlayerAddress(Guid playerId, AddressSighting seen, DateTimeOffset now)
    {
        PlayerId = playerId;
        AddressHash = seen.Hash;
        Address = seen.Address;
        IsLocal = seen.IsLocal;
        FirstSeen = now;
        LastSeen = now;
    }

    public Guid PlayerId { get; private set; }

    /// <summary>The network's keyed hash (<see cref="AddressHashes"/>).</summary>
    public string AddressHash { get; private set; }

    /// <summary>
    /// The address the player last came from on this network (an IPv6 network has many). Null on a row from before addresses
    /// were kept, until the player is seen on it again.
    /// </summary>
    public string? Address { get; private set; }

    /// <summary>
    /// Whether the address isn't on the internet (<see cref="AddressSighting.IsLocal"/>): shown to the admins, never banned.
    /// </summary>
    public bool IsLocal { get; private set; }

    /// <summary>When the player was first seen on it, since it was last forgotten; null on a row from before this was kept.</summary>
    public DateTimeOffset? FirstSeen { get; private set; }

    public DateTimeOffset LastSeen { get; private set; }

    /// <summary>The player, <paramref name="seen"/> on a network at <paramref name="now"/>.</summary>
    public static PlayerAddress Seen(Guid playerId, AddressSighting seen, DateTimeOffset now) =>
        playerId == Guid.Empty
            ? throw new DomainException("That cat doesn't exist.")
            : new PlayerAddress(playerId, seen ?? throw new ArgumentNullException(nameof(seen)), now);

    /// <summary>
    /// The player was <paramref name="seen"/> on it again at <paramref name="now"/>: whether that changed anything to save
    /// (once an hour, or at once when the address isn't the one kept: another of the network's, or none yet).
    /// </summary>
    public bool SeenAgain(AddressSighting seen, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(seen);
        if (seen.Hash != AddressHash)
        {
            throw new DomainException("That is another network.");
        }

        if (Address == seen.Address && now - LastSeen < SeenEvery)
        {
            return false;
        }

        Address = seen.Address;
        IsLocal = seen.IsLocal;
        LastSeen = now > LastSeen ? now : LastSeen;
        return true;
    }

    /// <summary>Whether it is still remembered at <paramref name="now"/> (older ones are pruned).</summary>
    public bool IsRecentAt(DateTimeOffset now) => now - LastSeen < KeepFor;

    /// <summary>The oldest last-seen time still remembered at <paramref name="now"/>.</summary>
    public static DateTimeOffset RecentSince(DateTimeOffset now) => now - KeepFor;
}

/// <summary>
/// Where a request came from, as the server read it: the network's keyed hash (<see cref="AddressHashes"/>), the address
/// itself, and whether that address isn't on the internet (<see cref="IsLocal"/>: a private or loopback one, a local
/// network's or a proxy's whose word the server doesn't take).
/// </summary>
public sealed record AddressSighting
{
    /// <summary>The longest address kept: an IPv6 address written out in full.</summary>
    public const int MaxAddressLength = 45;

    public AddressSighting(string hash, string address, bool isLocal = false)
    {
        Hash = AddressHashes.Valid(hash);
        Address = address is { Length: > 0 and <= MaxAddressLength }
            ? address
            : throw new DomainException("That isn't an address.");
        IsLocal = isLocal;
    }

    public string Hash { get; }

    public string Address { get; }

    public bool IsLocal { get; }

    /// <summary>Says nothing of the address: a sighting written to a log by mistake gives nobody's away.</summary>
    public override string ToString() => nameof(AddressSighting);
}

/// <summary>
/// A network as its ban goes by it: a keyed hash (HMAC-SHA256, made by the server from the address and its secret key),
/// 64 lowercase hex digits. A ban's label is its first 8 (<see cref="Label"/>).
/// </summary>
public static class AddressHashes
{
    public const int Length = 64;

    public const int LabelLength = 8;

    /// <summary>Whether <paramref name="hash"/> looks like one: 64 lowercase hex digits.</summary>
    public static bool IsValid(string? hash) =>
        hash is { Length: Length } && hash.All(c => char.IsAsciiDigit(c) || c is >= 'a' and <= 'f');

    /// <summary><paramref name="hash"/>, refused unless it is one.</summary>
    public static string Valid(string? hash) =>
        IsValid(hash) ? hash! : throw new DomainException("That isn't a network the server knows.");

    /// <summary>What a network is called where bans are listed: its hash's first 8 hex digits, never the address.</summary>
    public static string Label(string hash) => Valid(hash)[..LabelLength];
}
