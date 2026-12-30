namespace Pspsps.Domain.Players;

/// <summary>An external account (Discord, Google) a player signs in with. Part of the <see cref="Player"/> aggregate.</summary>
public sealed class PlayerLogin
{
    private PlayerLogin()
    {
        ProviderKey = null!;
    }

    /// <summary>The longest name or email kept of a login.</summary>
    public const int MaxNameLength = 254;

    internal PlayerLogin(LoginProvider provider, string providerKey, DateTimeOffset now)
    {
        if (string.IsNullOrWhiteSpace(providerKey))
        {
            throw new DomainException("A login needs the provider's user ID.");
        }

        Provider = provider;
        ProviderKey = providerKey;
        LinkedAt = now;
        LastUsed = now;
    }

    public LoginProvider Provider { get; private set; }

    /// <summary>The provider's stable user ID (Discord snowflake, Google subject).</summary>
    public string ProviderKey { get; private set; }

    /// <summary>The provider's own name for the account (a Discord user name, a Google profile's name), for the admins; null until known.</summary>
    public string? Name { get; private set; }

    /// <summary>The account's email, only when the provider gives one unasked (Google does); null otherwise.</summary>
    public string? Email { get; private set; }

    /// <summary>When it became this cat's; null for a login from before this was kept.</summary>
    public DateTimeOffset? LinkedAt { get; private set; }

    /// <summary>When the player last signed in with it; null until they do, for a login from before this was kept.</summary>
    public DateTimeOffset? LastUsed { get; private set; }

    /// <summary>Signed in with at <paramref name="now"/>, as the provider calls the account now (what it doesn't say stays as it was).</summary>
    internal void Used(string? name, string? email, DateTimeOffset now)
    {
        Name = Kept(name) ?? Name;
        Email = Kept(email) ?? Email;
        LastUsed = now;
    }

    private static string? Kept(string? value)
    {
        var text = value?.Trim();
        return string.IsNullOrEmpty(text) ? null : text[..Math.Min(text.Length, MaxNameLength)];
    }
}
