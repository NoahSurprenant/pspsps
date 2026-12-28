using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>What every room whose floor is drawn in its own outlines (<see cref="RoomLook.FloorShape"/>) is held to: no walk over the drop round it, and a way to what a cat walks up to.</summary>
internal static class ShapedFloor
{
    private const double Step = 0.25;

    /// <summary>The spots a cat can walk on that no floor is drawn under.</summary>
    public static IReadOnlyList<Position> WalksOnAir(RoomDefinition room, RoomLook look)
    {
        var drawn = Drawn(room, look);
        return [.. Grid(room).Where(spot => RoomFloor.Walks(room, spot) && !RoomFloor.Walks(drawn, spot))];
    }

    /// <summary>How many square metres of the room's rectangle have no floor drawn.</summary>
    public static double Cut(RoomDefinition room, RoomLook look)
    {
        var drawn = Drawn(room, look);
        return Grid(room).Count(spot => !RoomFloor.Walks(drawn, spot)) * Step * Step;
    }

    /// <summary>Those of <paramref name="places"/> a cat sent there from the spawn (in front of each, a little past its size: props.ts, besideProp) can't get to.</summary>
    public static IReadOnlyList<string> OutOfReach(RoomDefinition room, IEnumerable<Prop> places)
    {
        var reached = Reached(room);
        return [.. places.Select(place => (place, Front: new Position(place.Spot.X, place.Spot.Z - place.Radius - 0.4)))
            .Where(p => !RoomFloor.Walks(room, p.Front) || !reached.Any(spot => spot.DistanceTo(p.Front) < Step))
            .Select(p => $"the {p.place.Kind} at ({p.place.Spot.X}, {p.place.Spot.Z})")];
    }

    /// <summary>The spots of the room a cat can stand on, a quarter of a metre apart.</summary>
    public static IEnumerable<Position> Ground(RoomDefinition room) => Grid(room).Where(spot => RoomFloor.Walks(room, spot));

    /// <summary>Those of them no walk from the spawn gets to.</summary>
    public static IReadOnlyList<Position> CutOff(RoomDefinition room)
    {
        var reached = Reached(room);
        return [.. Ground(room).Where(spot => !reached.Contains(spot))];
    }

    private static HashSet<Position> Reached(RoomDefinition room)
    {
        var ground = Ground(room).ToHashSet();
        var reached = new HashSet<Position> { ground.MinBy(spot => spot.DistanceTo(room.Spawn)) };
        var queue = new Queue<Position>(reached);
        while (queue.TryDequeue(out var at))
        {
            foreach (var next in new[] { at with { X = at.X + Step }, at with { X = at.X - Step }, at with { Z = at.Z + Step }, at with { Z = at.Z - Step } })
            {
                if (ground.Contains(next) && reached.Add(next))
                {
                    queue.Enqueue(next);
                }
            }
        }

        return reached;
    }

    private static RoomDefinition Drawn(RoomDefinition room, RoomLook look) =>
        new(room.Id, "drawn", room.Width, room.Depth, room.Spawn, room.Capacity) { Walkable = look.FloorShape ?? [] };

    private static IEnumerable<Position> Grid(RoomDefinition room) =>
        from i in Enumerable.Range(0, (int)(room.Width / Step) + 1)
        from j in Enumerable.Range(0, (int)(room.Depth / Step) + 1)
        select new Position((-room.Width / 2) + (i * Step), (-room.Depth / 2) + (j * Step));
}
