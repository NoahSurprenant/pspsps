using Orleans.Runtime;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Game;

// The community gardens (Domain.Rooms.Gardens) of the rooms this grain holds: a room's own, or in the open world every
// outdoor room's. They live in memory, like everything else of a room, and start over with the grain. The throws that land
// in a tank fill it (ThrowAt, through the throw the room already tells everyone: no call of its own), and a timer moves the
// gardens on while anything in them changes. Every change goes to the grain's whole group, so a cat walking up from the next
// room sees the garden as it is.
internal sealed partial class RoomGrain
{
    private Gardens? _gardens;

    private void ActivateGardens(Gardens gardens)
    {
        if (!gardens.Any)
        {
            return;
        }

        _gardens = gardens;
        this.RegisterGrainTimer(
            static (grain, _) => grain.StepGardens(),
            this,
            new GrainTimerCreationOptions { DueTime = Garden.Tick, Period = Garden.Tick });
    }

    private async Task StepGardens()
    {
        foreach (var (roomId, look) in _gardens?.Step(time.GetUtcNow()) ?? [])
        {
            await broadcaster.GardenChanged(_key, GardenView.From(roomId, look));
        }
    }

    // A throw landed at <landed>: in the room's own frame, or in world metres in the open world.
    private async Task WaterGardens(Position landed)
    {
        if (_gardens?.Landed(landed, time.GetUtcNow()) is { } changed)
        {
            await broadcaster.GardenChanged(_key, GardenView.From(changed.RoomId, changed.Look));
        }
    }

    // The gardens as they are, for a cat coming in; none where there are none.
    private List<GardenView>? GardenViews() =>
        _gardens is null ? null : [.. _gardens.Looks.Select(pair => GardenView.From(pair.RoomId, pair.Look))];
}
