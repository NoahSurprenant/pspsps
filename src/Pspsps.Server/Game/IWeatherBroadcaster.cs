namespace Pspsps.Server.Game;

/// <summary>Tells browsers a world's weather changed, on whichever pod each is connected to.</summary>
public interface IWeatherBroadcaster
{
    /// <summary>
    /// Every tab is told, with the world: weather changes a few times an hour per world, so one message to all is cheaper
    /// than keeping a group per world, and a tab draws it only for the world it is in.
    /// </summary>
    Task WeatherChanged(string worldId, WeatherView weather);
}
