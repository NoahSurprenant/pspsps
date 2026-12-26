namespace Pspsps.Domain.Weather;

/// <summary>
/// The game's seasons: winter from December 1 to the end of February by the calendar in New York (<see cref="TimeZone"/>),
/// the same for every world and every player, wherever they are; the rest of the year is not winter. An admin may hold it
/// at winter or not winter (<see cref="SeasonOverride"/>).
/// </summary>
public static class Seasons
{
    /// <summary>The zone whose calendar the season follows.</summary>
    public const string TimeZone = "America/New_York";

    /// <summary>
    /// New York's offset from UTC at both edges of winter (midnight on December 1 and March 1 are both in standard time,
    /// which starts in early November and ends in mid-March), so the rule needs no time zone data on the server.
    /// </summary>
    public static readonly TimeSpan WinterOffset = TimeSpan.FromHours(-5);

    /// <summary>Whether it is winter at <paramref name="now"/>, as the calendar says or as an admin holds it.</summary>
    public static bool IsWinter(DateTimeOffset now, SeasonOverride holding) => holding switch
    {
        SeasonOverride.Winter => true,
        SeasonOverride.NotWinter => false,
        _ => IsWinterOn(DateOnly.FromDateTime(now.ToOffset(WinterOffset).DateTime)),
    };

    /// <summary>Whether <paramref name="date"/> (in New York) is in winter: December, January or February, the leap day too.</summary>
    public static bool IsWinterOn(DateOnly date) => date.Month is 12 or 1 or 2;
}
