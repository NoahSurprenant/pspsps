using Pspsps.Domain.Moderation;

namespace Pspsps.Domain.Weather;

/// <summary>
/// The admins' word on the season, one for the whole game (<see cref="Key"/>): the calendar's (automatic), or held at
/// winter or not winter. Only an admin changes it, and who did and when is kept.
/// </summary>
public sealed class SeasonSetting
{
    /// <summary>The one row's key.</summary>
    public const int Key = 1;

    private SeasonSetting()
    {
    }

    public int Id { get; private set; }

    public SeasonOverride Override { get; private set; }

    public Guid? ChangedBy { get; private set; }

    public DateTimeOffset? ChangedAt { get; private set; }

    /// <summary>The setting before any admin changed it: the calendar's season.</summary>
    public static SeasonSetting CreateDefault() => new() { Id = Key, Override = SeasonOverride.Automatic };

    /// <summary>Holds the season at <paramref name="holding"/> (or gives it back to the calendar), as <paramref name="by"/> says.</summary>
    public void Change(Moderator by, SeasonOverride holding, DateTimeOffset at)
    {
        ArgumentNullException.ThrowIfNull(by);
        if (!Enum.IsDefined(holding))
        {
            throw new DomainException("That isn't a season setting.");
        }

        Override = holding;
        ChangedBy = by.PlayerId;
        ChangedAt = at;
    }
}
