using Microsoft.AspNetCore.SignalR;
using NSubstitute;
using Pspsps.Domain.Worlds;
using Pspsps.Server.Game;
using Pspsps.Server.Hubs;

namespace Pspsps.Server.Test.Hubs;

public sealed class HubLaneBroadcasterTests
{
    [Test]
    public async Task AChange_IsToldOutdoorsInEveryWorld_ButNotInTheAdminsPreview_WhoseHousesAreMadeUp()
    {
        var hub = Substitute.For<IHubContext<GameHub, IGameClient>>();
        var outdoors = Substitute.For<IGameClient>();
        IReadOnlyList<string> told = [];
        hub.Clients.Groups(Arg.Do<IReadOnlyList<string>>(groups => told = groups)).Returns(outdoors);
        PlotView[] plots = [PlotView.Empty("lane-1", 1)];

        await new HubLaneBroadcaster(hub).LaneChanged(plots);

        await outdoors.Received(1).LaneChanged(plots);
        Assert.That(told, Is.EquivalentTo(WorldCatalog.All.Select(world => RoomKey.ForOverworld(world.Id))));
        Assert.That(told, Does.Not.Contain(RoomKey.ForOverworld(WorldCatalog.PreviewId)));
    }
}
