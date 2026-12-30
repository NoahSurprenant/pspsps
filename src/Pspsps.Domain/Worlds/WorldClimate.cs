namespace Pspsps.Domain.Worlds;

/// <summary>What the season, the daylight and the weather of a world go by.</summary>
public enum WorldClimate
{
    /// <summary>The calendar's seasons, each player's own clock, and weather that comes and goes.</summary>
    Calendar = 0,

    /// <summary>Always summer, always full day, always clear.</summary>
    Sunny = 1,

    /// <summary>Always summer, for rain in winter would be snow, and always raining; day and night come as they do elsewhere.</summary>
    Rainy = 2,
}
