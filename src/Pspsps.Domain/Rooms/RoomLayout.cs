namespace Pspsps.Domain.Rooms;

/// <summary>
/// A door as it is kept: on a floor edge, an offset across it from the edge's midpoint (<see cref="RoomDefinition.WithDoors"/>).
/// A hatch in the floor stands further in (<see cref="Inset"/>) and is drawn as a prop design of its own (<see cref="Hatch"/>).
/// </summary>
public sealed record DoorLayout(string Id, RoomEdge Edge, double Offset, string ToRoom, string ToDoor)
{
    /// <summary>How far in from its edge the door's spot is, in metres; null for the usual one metre.</summary>
    public double? Inset { get; init; }

    /// <summary>How wide the door and its mat are, in metres (a gate); null for the usual 1.6.</summary>
    public double? Width { get; init; }

    /// <summary>What the door is drawn as when it is a hatch or a ladder rather than a doorway or a path; null for those.</summary>
    public DoorHatch? Hatch { get; init; }

    /// <summary>True when the door is a flight of stairs, drawn by the room or as its hatch (<see cref="Door.Stairs"/>); null for any other door.</summary>
    public bool? Stairs { get; init; }

    /// <summary>What the door asks of a cat before it lets it through (<see cref="DoorGates"/>); null for a door anyone may take.</summary>
    public DoorRequirement? Requires { get; init; }
}

/// <summary>
/// A room as it is kept in the database and edited: everything of a <see cref="RoomDefinition"/> that is not worked out
/// (its ID is its key).
/// </summary>
public sealed record RoomLayout(string Name, double Width, double Depth, Position Spawn, int Capacity)
{
    public Pond? Pond { get; init; }

    /// <summary>The ID of the look the browser paints the room in; null for the room's own (by its ID).</summary>
    public string? Look { get; init; }

    public IReadOnlyList<Prop> Props { get; init; } = [];

    public IReadOnlyList<DoorLayout> Doors { get; init; } = [];

    /// <summary>Where the room sits on the world grid, for an outdoor room that cats can walk out of into its neighbours; null for an indoor room.</summary>
    public WorldPlace? Place { get; init; }

    /// <summary>The narrow paths out of the room's edges, to rooms that don't touch it (only for a placed room).</summary>
    public IReadOnlyList<RoomPath> Paths { get => _paths; init => _paths = value ?? []; }

    private readonly IReadOnlyList<RoomPath> _paths = [];

    /// <summary>The raised stretches of ground, for a placed room.</summary>
    public IReadOnlyList<RoomTerrace> Terraces { get => _terraces; init => _terraces = value ?? []; }

    private readonly IReadOnlyList<RoomTerrace> _terraces = [];

    /// <summary>The plots players' houses stand on, for a placed room.</summary>
    public IReadOnlyList<HomePlot> Plots { get => _plots; init => _plots = value ?? []; }

    private readonly IReadOnlyList<HomePlot> _plots = [];

    /// <summary>The outlines of the ground cats may walk on, as polygons in metres from the room's middle; none for the whole rectangle.</summary>
    public IReadOnlyList<IReadOnlyList<Position>> Walkable { get => _walkable; init => _walkable = value ?? []; }
    private readonly IReadOnlyList<IReadOnlyList<Position>> _walkable = [];

    /// <summary>The outlines of what stands in a cat's way on that ground, as polygons.</summary>
    public IReadOnlyList<IReadOnlyList<Position>> Blocked { get => _blocked; init => _blocked = value ?? []; }
    private readonly IReadOnlyList<IReadOnlyList<Position>> _blocked = [];

    public static RoomLayout Of(RoomDefinition room)
    {
        ArgumentNullException.ThrowIfNull(room);
        return new RoomLayout(room.Name, room.Width, room.Depth, room.Spawn, room.Capacity)
        {
            Pond = room.Pond,
            Look = room.Look,
            Props = room.Props,
            Place = room.Place,
            Paths = room.Paths,
            Terraces = room.Terraces,
            Plots = room.Plots,
            Walkable = room.Walkable,
            Blocked = room.Blocked,
            Doors = [.. room.Doors.Select(door => DoorOf(room, door))],
        };
    }

    /// <summary>The room. Throws <see cref="ArgumentException"/> for a door that does not fit.</summary>
    public RoomDefinition ToDefinition(string id)
    {
        var room = new RoomDefinition(id, Name, Width, Depth, Spawn, Capacity, Pond)
        {
            Props = Props,
            Look = Look,
            Place = Place,
            Paths = Paths,
            Terraces = Terraces,
            Plots = Plots,
            Walkable = Walkable,
            Blocked = Blocked,
        };
        return room.WithDoorLayouts(Doors);
    }

    private static DoorLayout DoorOf(RoomDefinition room, Door door)
    {
        var edge = door.Edge ?? throw new ArgumentException($"The door {room.Id}/{door.Id} is on no floor edge.", nameof(room));
        var offset = edge is RoomEdge.North or RoomEdge.South ? door.Spot.X : door.Spot.Z;
        var toDoor = door.ToDoor ?? throw new ArgumentException($"The door {room.Id}/{door.Id} has no door to arrive by.", nameof(room));
        var inset = edge switch
        {
            RoomEdge.North => (room.Depth / 2) - door.Spot.Z,
            RoomEdge.South => door.Spot.Z + (room.Depth / 2),
            RoomEdge.East => (room.Width / 2) - door.Spot.X,
            _ => door.Spot.X + (room.Width / 2),
        };
        return new DoorLayout(door.Id, edge, offset, door.ToRoom, toDoor)
        {
            Inset = Math.Abs(inset - RoomDefinition.DoorInset) < 1e-9 ? null : inset,
            Width = door.Width,
            Hatch = door.Hatch,
            Stairs = door.Stairs ? true : null,
            Requires = door.Requires,
        };
    }
}
