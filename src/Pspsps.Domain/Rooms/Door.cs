namespace Pspsps.Domain.Rooms;

/// <summary>
/// A doorway out of a room: the ground from its <see cref="Spot"/> back to the drawn door that a cat walks onto
/// to go through (<see cref="InReach"/>), to the door <see cref="ToDoor"/> of the room <see cref="ToRoom"/>, or, with no door there (a home's
/// door out, which isn't one of the room's), to that room's spawn point.
/// </summary>
public sealed record Door(string Id, Position Spot, double Radius, string ToRoom, string? ToDoor)
{
    /// <summary>How far past the door's edge, towards the room's middle, a cat coming in through it stands.</summary>
    public const double StepIn = 0.75;

    /// <summary>The floor edge this exit leads through, when the room is on the world map.</summary>
    public RoomEdge? Edge { get; init; }

    /// <summary>How wide the door is, and the ground it is entered from; null for the usual width, twice the radius.</summary>
    public double? Width { get; init; }

    /// <summary>
    /// How far behind its spot (out towards <see cref="Edge"/>) a cat is still on the door: as far as the ground goes there, up
    /// to the drawn door, so no cat walks past it and stands before the door (<see cref="RoomFloor.BehindDoor"/>). Null
    /// for a secret hatch, which is only the round spot, and is only gone down on purpose (<see cref="DoorHatch.IsSecret"/>).
    /// </summary>
    public double? Back { get; init; }

    /// <summary>What the door is drawn as when it is a hatch in the floor or a ladder (<see cref="DoorHatch"/>); null for a doorway or a path.</summary>
    public DoorHatch? Hatch { get; init; }

    /// <summary>
    /// Whether the door is a flight of stairs, which a cat takes rather than climbs: one the room draws itself (painted on
    /// its back wall, or going down past its edge), which the browser draws no door over; or, with a <see cref="Hatch"/>, stairs drawn as a prop of their own (the Mall's escalators).
    /// </summary>
    public bool Stairs { get; init; }

    /// <summary>What the door asks of a cat before it lets it through (<see cref="DoorGates"/>); null for a door anyone may take.</summary>
    public DoorRequirement? Requires { get; init; }

    /// <summary>
    /// Whether a cat standing at <paramref name="cat"/> is on the door, and can go through it: in the rectangle as wide as the
    /// door, from <see cref="Radius"/> before its spot to <see cref="Back"/> behind it; in the circle round it for a door with
    /// no such depth. The browser goes by the same shape (doors.ts, onDoor).
    /// </summary>
    public bool InReach(Position cat)
    {
        if (Back is not { } back)
        {
            return cat.DistanceTo(Spot) <= Radius;
        }

        var (dx, dz) = (cat.X - Spot.X, cat.Z - Spot.Z);
        var (outward, across) = Edge switch
        {
            RoomEdge.South => (-dz, dx),
            RoomEdge.East => (dx, dz),
            RoomEdge.West => (-dx, dz),
            _ => (dz, dx),
        };
        return outward >= -Radius - Tolerance && outward <= back + Tolerance && Math.Abs(across) <= HalfWidth + Tolerance;
    }

    private const double Tolerance = 1e-9;

    /// <summary>How far either side of its spot the door reaches.</summary>
    public double HalfWidth => (Width / 2) ?? Radius;

    /// <summary>
    /// Where a cat coming in through this door stands: just inside it, towards the room's middle (the floor is centred on
    /// the origin), off the door so it doesn't walk straight back out.
    /// </summary>
    public Position Arrival
    {
        get
        {
            var inward = Radius + StepIn;
            if (Edge is { } edge)
            {
                // Keep the cat on the same line as the passage across the world boundary.
                return edge switch
                {
                    RoomEdge.North => Spot with { Z = Spot.Z - inward },
                    RoomEdge.South => Spot with { Z = Spot.Z + inward },
                    RoomEdge.East => Spot with { X = Spot.X - inward },
                    RoomEdge.West => Spot with { X = Spot.X + inward },
                    _ => throw new InvalidOperationException("Unknown entrance edge."),
                };
            }

            var length = Spot.DistanceTo(new Position(0, 0));
            if (length == 0)
            {
                // A door in the middle of the floor has no "inwards": step towards the front.
                return Spot with { Z = Spot.Z - Radius - StepIn };
            }

            var step = inward / length;
            return new Position(Spot.X - (Spot.X * step), Spot.Z - (Spot.Z * step));
        }
    }
}

/// <summary>
/// A door drawn as a prop of its own instead of a doorway or a path: a hatch in the floor, a manhole cover, a ladder. Its
/// design's parts drawn only at stage 0 (growth until stage 1) are its lid, which swings open when the door is pointed at.
/// </summary>
public sealed record DoorHatch(string Kind, double Facing = 0)
{
    /// <summary>
    /// Whether it is a secret: a manhole out in the paving, a speaker over a ladder, a booth among the others. Walking onto one
    /// only walks; a cat goes down it only when sent, by a click on it or its keyboard button. Every other hatch (a lift, a
    /// staircase, a bridge, a ladder out) is walked into like any door.
    /// </summary>
    public bool IsSecret => Kind is PropKinds.PlazaManhole or PropKinds.ClubSpeakerHatch or PropKinds.PhonesBooth;

    /// <summary>
    /// Whether it is a chairlift's waiting chair, which hangs from its station: the station is the building it stands under
    /// (<see cref="PropPlacement.BuildingOf"/>).
    /// </summary>
    public bool IsLift => Kind == PropKinds.ChairliftChair;

    /// <summary>
    /// Whether it is no hatch at all but the front of a doorway of its own look (a shop's): entered like any
    /// doorway, and what stands round it is its building (<see cref="PropPlacement.BuildingOf"/>).
    /// </summary>
    public bool IsFront => Kind.StartsWith("doorway-", StringComparison.Ordinal);
}
