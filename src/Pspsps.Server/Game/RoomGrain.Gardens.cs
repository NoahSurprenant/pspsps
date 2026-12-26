using Orleans.Runtime;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Game;

// The community gardens (Domain.Rooms.Gardens) of the rooms this grain holds: a room's own, or in the open world every
// outdoor room's. They live in memory, like everything else of a room, and start over with the grain. The throws that land
// in a tank fill it (ThrowAt, through the throw the room already tells everyone: no call of its own), and a timer moves the
// gardens on only while anything in them changes. A change is told to the cats that see the garden: everyone in a room
// alone; out in the open world, the cats in its room or within sight of it, as the pitch's ball is. A cat that walks up
// to a garden later is told how it looks as it comes into sight.
internal sealed partial class RoomGrain
{
    private Gardens? _gardens;
    private IGrainTimer? _gardenTimer;

    private void ActivateGardens(Gardens gardens)
    {
        if (gardens.Any)
        {
            _gardens = gardens;
        }
    }

    // The timer runs while a garden changes by itself (a tank draining, sprinklers spraying, a crop wilting or sown again).
    private void KeepGardensGoing()
    {
        if (_gardenTimer is not null || _gardens is not { Idle: false })
        {
            return;
        }

        _gardenTimer = this.RegisterGrainTimer(
            static (grain, _) => grain.StepGardens(),
            this,
            new GrainTimerCreationOptions { DueTime = Garden.Tick, Period = Garden.Tick });
    }

    private async Task StepGardens()
    {
        if (_gardens is not { } gardens)
        {
            return;
        }

        foreach (var (roomId, look) in gardens.Step(time.GetUtcNow()))
        {
            await TellGarden(roomId, look);
        }

        if (gardens.Idle)
        {
            _gardenTimer?.Dispose();
            _gardenTimer = null;
        }
    }

    // A throw landed at <landed>: in the room's own frame, or in world metres in the open world.
    private async Task WaterGardens(Position landed)
    {
        if (_gardens?.Landed(landed, time.GetUtcNow()) is { } changed)
        {
            KeepGardensGoing();
            await TellGarden(changed.RoomId, changed.Look);
        }
    }

    private async Task TellGarden(string roomId, GardenLook look)
    {
        var view = GardenView.From(roomId, look);
        if (_world is not { } world)
        {
            await broadcaster.GardenChanged(_key, view);
            return;
        }

        var sessions = SessionsOf(world.Cats.Where(cat => _gardens!.InSight(roomId, cat.Position)).Select(cat => cat.PlayerId));
        if (sessions.Count > 0)
        {
            await broadcaster.GardenChanged(sessions, view);
        }
    }

    // A cat in the open world went from <from> to <to>: the gardens that came into its sight, as they look now.
    private async Task ShowGardensComingIntoSight(Guid playerId, Position? from, Position to)
    {
        var seen = _gardens?.CameIntoSight(from, to) ?? [];
        if (seen.Count == 0)
        {
            return;
        }

        var sessions = SessionsOf([playerId]);
        foreach (var (roomId, look) in seen)
        {
            await broadcaster.GardenChanged(sessions, GardenView.From(roomId, look));
        }
    }

    // The gardens as they are, for a cat coming in; none where there are none.
    private List<GardenView>? GardenViews() =>
        _gardens is null ? null : [.. _gardens.Looks.Select(pair => GardenView.From(pair.RoomId, pair.Look))];
}
