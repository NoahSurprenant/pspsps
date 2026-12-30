using Microsoft.AspNetCore.SignalR;
using Pspsps.Domain.Worlds;
using Pspsps.Server.Game;

namespace Pspsps.Server.Hubs;

/// <summary>
/// The lane's changed plots to every tab outdoors, through the SignalR backplane to every pod: in the worlds everyone plays, not
/// in the admins' preview, whose neighbours are made up (<see cref="LaneExamples"/>). A tab indoors gets the lane as it comes out.
/// </summary>
internal sealed class HubLaneBroadcaster(IHubContext<GameHub, IGameClient> hub) : ILaneBroadcaster
{
    private static readonly IReadOnlyList<string> Outdoors = [.. WorldCatalog.All.Select(world => RoomKey.ForOverworld(world.Id))];

    public Task LaneChanged(IReadOnlyList<PlotView> plots) => hub.Clients.Groups(Outdoors).LaneChanged(plots);
}
