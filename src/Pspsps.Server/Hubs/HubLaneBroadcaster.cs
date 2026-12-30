using Microsoft.AspNetCore.SignalR;
using Pspsps.Server.Game;

namespace Pspsps.Server.Hubs;

/// <summary>The lane's changed plots to every tab, through the SignalR backplane to every pod.</summary>
internal sealed class HubLaneBroadcaster(IHubContext<GameHub, IGameClient> hub) : ILaneBroadcaster
{
    public Task LaneChanged(IReadOnlyList<PlotView> plots) => hub.Clients.All.LaneChanged(plots);
}
