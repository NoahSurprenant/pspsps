using Orleans.CodeGeneration;
using Pspsps.Domain.Weather;

namespace Pspsps.Server.Game;

/// <summary>
/// The weather over one world, keyed by the world's ID: the same for every cat in it, on any pod. It runs the world's
/// schedule (<see cref="Pspsps.Domain.Weather.WeatherSchedule"/>) on its own timer and tells every tab when it changes
/// (<see cref="IWeatherBroadcaster"/>); a cat coming into a room is given it with the room.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(1)]
public interface IWeatherGrain : IGrainWithStringKey
{
    /// <summary>The weather now, and whether it is winter.</summary>
    Task<WeatherView> Current();

    /// <summary>
    /// Starts weather of the kind named <paramref name="kind"/> now ("clear", "rain", "storm" or "snow"), as an admin asks,
    /// to see it; only weather of the season (a <see cref="GameRuleException"/> says why not).
    /// </summary>
    Task<WeatherView> Begin(string kind);

    /// <summary>
    /// Looks at the season again at once, held at <paramref name="holding"/> as an admin just saved it (this pod may have
    /// read the setting moments before), and tells the world if that changed its weather.
    /// </summary>
    Task<WeatherView> Recheck(SeasonOverride holding);
}
