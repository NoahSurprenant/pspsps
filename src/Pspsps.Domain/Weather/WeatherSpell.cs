namespace Pspsps.Domain.Weather;

/// <summary>
/// A stretch of one weather over a world, from <paramref name="Since"/> until <paramref name="Until"/>. <paramref name="Seed"/>
/// is the browsers' to draw it alike (when a storm's lightning strikes), so every cat in the world sees the same.
/// </summary>
public sealed record WeatherSpell(WeatherKind Kind, DateTimeOffset Since, DateTimeOffset Until, int Seed)
{
    /// <summary>Whether this spell is over at <paramref name="now"/>.</summary>
    public bool IsOver(DateTimeOffset now) => now >= Until;
}
