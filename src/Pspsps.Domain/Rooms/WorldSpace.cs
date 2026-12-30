namespace Pspsps.Domain.Rooms;

/// <summary>
/// The outdoor world as one floor: every room with a <see cref="WorldPlace"/>, laid on the grid, so a spot is in world
/// metres (east, then south, from the grid's origin) and the floor is the union of the rooms' floors (each its rectangle,
/// or the ground its outlines keep: <see cref="RoomFloor"/>). A room's own
/// positions are metres from its centre; <see cref="ToWorld"/> and <see cref="ToLocal"/> convert.
/// </summary>
public sealed class WorldSpace
{
    /// <summary>How far a cat sees, and hears: wider than the screen at the furthest zoom.</summary>
    public const double ViewDistance = 40;

    /// <summary>How many other cats a player is shown at most: the nearest ones within <see cref="ViewDistance"/>.</summary>
    public const int MaxVisibleCats = 60;


    private readonly List<RoomDefinition> _rooms;

    public WorldSpace(IEnumerable<RoomDefinition> rooms)
    {
        ArgumentNullException.ThrowIfNull(rooms);
        _rooms = [.. rooms.Where(room => room.Place is not null).OrderBy(room => room.Id, StringComparer.Ordinal)];
    }

    public IReadOnlyList<RoomDefinition> Rooms => _rooms;

    public bool IsEmpty => _rooms.Count == 0;

    /// <summary>Whether this room is part of the world (it has a place on the grid).</summary>
    public bool Has(string roomId) => _rooms.Any(room => room.Id == roomId);

    /// <summary>The world spot of <paramref name="local"/>, a position in the room <paramref name="roomId"/>.</summary>
    public Position ToWorld(string roomId, Position local)
    {
        var room = Find(roomId);
        var (cx, cz) = CentreOf(room);
        return new Position(cx + local.X, cz + local.Z);
    }

    /// <summary>The position of <paramref name="world"/> in the room <paramref name="roomId"/>, in metres from its centre.</summary>
    public Position ToLocal(string roomId, Position world)
    {
        var room = Find(roomId);
        var (cx, cz) = CentreOf(room);
        return new Position(world.X - cx, world.Z - cz);
    }

    /// <summary>Whether <paramref name="world"/> is on the floor of some room, or on a path between rooms.</summary>
    public bool Contains(Position world) => RoomAt(world) is not null;

    /// <summary>The room whose floor <paramref name="world"/> is on; where rooms touch, the first by ID. On a path, the room it leaves.</summary>
    public RoomDefinition? RoomAt(Position world) =>
        _rooms.FirstOrDefault(room => OnFloor(room, world))
        ?? _rooms.FirstOrDefault(room => room.Paths.Any(path => ClampTo(RoomPaths.BoxOf(room, path), world) == world));

    /// <summary>
    /// Whether <paramref name="world"/> is a spot of the room <paramref name="roomId"/> a cat could have walked to: on its floor
    /// (<see cref="RoomFloor.CanWalkTo"/>), or on a path out of it.
    /// </summary>
    public bool CanWalkTo(string roomId, Position world)
    {
        var room = Find(roomId);
        return RoomFloor.CanWalkTo(room, ToLocal(roomId, world))
            || room.Paths.Any(path => ClampTo(RoomPaths.BoxOf(room, path), world) == world);
    }

    /// <summary>
    /// The spot on the world's floor nearest <paramref name="target"/>: itself when it is on the floor, else the closest
    /// point of the closest room (the first by ID when two are as close). Throws when no room is placed.
    /// </summary>
    public Position Clamp(Position target)
    {
        if (_rooms.Count == 0)
        {
            throw new InvalidOperationException("No room is on the world map.");
        }

        var best = Nearest(_rooms[0], target);
        var bestDistance = best.DistanceTo(target);
        var others = _rooms.Skip(1).Select(room => Nearest(room, target))
            .Concat(_rooms.SelectMany(room => room.Paths.Select(path => ClampTo(RoomPaths.BoxOf(room, path), target))));
        foreach (var candidate in others)
        {
            var distance = candidate.DistanceTo(target);
            if (distance < bestDistance)
            {
                best = candidate;
                bestDistance = distance;
            }
        }

        return best;
    }

    /// <summary>
    /// Where a cat that sets out from <paramref name="from"/> straight towards <paramref name="target"/> ends up: at the
    /// target when the whole line is on the world's floor, else at the last spot of the floor on that line (the cat
    /// walks up to the edge and stops, never across the grass or buildings between rooms, nor over water or through
    /// a wall inside one: <see cref="RoomFloor"/>). A cat that stands off the floor sets out from the spot of the floor
    /// nearest it, never one nearer its target.
    /// </summary>
    public Position WalkToward(Position from, Position target)
    {
        var start = Footing(from);
        return Contains(start) ? RoomFloor.WalkToward(Contains, start, target) : start;
    }

    /// <summary>
    /// Where a cat at <paramref name="world"/> sets out from: there when it is on the floor, else the floor's spot nearest it
    /// (<see cref="Clamp"/>; for a room with no ground at all, its spawn).
    /// </summary>
    public Position Footing(Position world) => Contains(world) ? world : Clamp(world);

    /// <summary>The door <paramref name="doorId"/> of the room <paramref name="roomId"/>, where it is in the world.</summary>
    public Position DoorSpot(string roomId, string doorId) => ToWorld(roomId, Find(roomId).GetDoor(doorId).Spot);

    private RoomDefinition Find(string roomId) =>
        _rooms.FirstOrDefault(room => room.Id == roomId)
        ?? throw new DomainException($"{roomId} isn't on the world map.");

    private static (double X, double Z) CentreOf(RoomDefinition room)
    {
        var place = room.Place ?? throw new InvalidOperationException($"{room.Id} has no place on the world map.");
        return ((place.X * WorldPlace.Cell) + (room.Width / 2), (place.Z * WorldPlace.Cell) + (room.Depth / 2));
    }

    // A room's own floor: on its rectangle, and on ground its outlines let a cat stand on.
    private static bool OnFloor(RoomDefinition room, Position world)
    {
        var (cx, cz) = CentreOf(room);
        return RoomFloor.Walks(room, new Position(world.X - cx, world.Z - cz));
    }

    // The walkable spot of a room nearest a world spot.
    private static Position Nearest(RoomDefinition room, Position world)
    {
        var (cx, cz) = CentreOf(room);
        var local = RoomFloor.Nearest(room, new Position(world.X - cx, world.Z - cz));
        return new Position(cx + local.X, cz + local.Z);
    }

    private static Position ClampTo(RoomPaths.Box box, Position world) =>
        new(Math.Clamp(world.X, box.MinX, box.MaxX), Math.Clamp(world.Z, box.MinZ, box.MaxZ));
}
