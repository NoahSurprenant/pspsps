using Microsoft.AspNetCore.SignalR;
using Pspsps.Server.Game;

namespace Pspsps.Server.Hubs;

/// <summary>A world's weather to every tab, through the SignalR backplane to every pod.</summary>
internal sealed class HubWeatherBroadcaster(IHubContext<GameHub, IGameClient> hub) : IWeatherBroadcaster
{
    public Task WeatherChanged(string worldId, WeatherView weather) => hub.Clients.All.WeatherChanged(worldId, weather);
}
