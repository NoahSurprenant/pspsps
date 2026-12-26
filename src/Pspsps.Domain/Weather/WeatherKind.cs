namespace Pspsps.Domain.Weather;

/// <summary>What the sky over a world is doing.</summary>
public enum WeatherKind
{
    Clear = 0,

    /// <summary>A rain shower.</summary>
    Rain = 1,

    /// <summary>A thunderstorm: rain, a darker sky, lightning and thunder.</summary>
    Storm = 2,

    /// <summary>Snowfall: winter only.</summary>
    Snow = 3,
}
