namespace Pspsps.Domain.Weather;

/// <summary>What an admin says of the season: the calendar's (<see cref="Seasons.IsWinter"/>), or winter, or not winter, whatever the date.</summary>
public enum SeasonOverride
{
    Automatic = 0,
    Winter = 1,
    NotWinter = 2,
}
