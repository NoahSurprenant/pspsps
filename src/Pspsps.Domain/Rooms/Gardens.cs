namespace Pspsps.Domain.Rooms;

/// <summary>
/// The gardens of the rooms one room grain holds: a room's own, or, out in the open world, every outdoor room's (each in
/// its own frame, so a throw's landing in world metres is found in its room first). A room without a tank and a bed has none.
/// </summary>
public sealed class Gardens
{
    private readonly Dictionary<string, Garden> _gardens;
    private readonly WorldSpace? _space;
    private readonly string? _roomId;

    private Gardens(IEnumerable<RoomDefinition> rooms, DateTimeOffset now, WorldSpace? space, string? roomId)
    {
        _gardens = rooms.Select(room => (room.Id, Garden: Garden.Of(room, now)))
            .Where(pair => pair.Garden is not null)
            .ToDictionary(pair => pair.Id, pair => pair.Garden!);
        _space = space;
        _roomId = roomId;
    }

    /// <summary>The garden of <paramref name="room"/> (a room alone: throws land in its own frame), if it has one.</summary>
    public static Gardens InRoom(RoomDefinition room, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(room);
        return new Gardens([room], now, null, room.Id);
    }

    /// <summary>The gardens of every room of the open world <paramref name="space"/> (throws land in world metres).</summary>
    public static Gardens InWorld(WorldSpace space, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(space);
        return new Gardens(space.Rooms, now, space, null);
    }

    /// <summary>Whether there is any garden here at all.</summary>
    public bool Any => _gardens.Count > 0;

    /// <summary>Whether no garden here changes until something lands in a tank.</summary>
    public bool Idle => _gardens.Values.All(garden => garden.Idle);

    /// <summary>
    /// Whether a cat at <paramref name="cat"/> (world metres) sees the garden of <paramref name="roomId"/>: it is in that
    /// room or within <see cref="WorldSpace.ViewDistance"/> of its floor. A room alone is seen by every cat in it.
    /// </summary>
    public bool InSight(string roomId, Position cat)
    {
        if (_space is null)
        {
            return true;
        }

        var room = _space.Rooms.First(r => r.Id == roomId);
        var local = _space.ToLocal(roomId, cat);
        var dx = Math.Max(0, Math.Abs(local.X) - (room.Width / 2));
        var dz = Math.Max(0, Math.Abs(local.Z) - (room.Depth / 2));
        return Math.Sqrt((dx * dx) + (dz * dz)) <= WorldSpace.ViewDistance;
    }

    /// <summary>
    /// The gardens a cat that went from <paramref name="from"/> (nowhere, as it came in) to <paramref name="to"/> sees now
    /// and did not before, as they look: what it is told as it walks up to them.
    /// </summary>
    public IReadOnlyList<(string RoomId, GardenLook Look)> CameIntoSight(Position? from, Position to) =>
        [.. _gardens.Where(pair => InSight(pair.Key, to) && !(from is { } was && InSight(pair.Key, was))).Select(pair => (pair.Key, pair.Value.Look))];

    /// <summary>Each garden as cats see it now, by its room.</summary>
    public IReadOnlyList<(string RoomId, GardenLook Look)> Looks => [.. _gardens.Select(pair => (pair.Key, pair.Value.Look))];

    /// <summary>Moves every garden on to <paramref name="now"/>: those whose look changed, by their room.</summary>
    public IReadOnlyList<(string RoomId, GardenLook Look)> Step(DateTimeOffset now) =>
        [.. _gardens.Where(pair => pair.Value.Step(now)).Select(pair => (pair.Key, pair.Value.Look))];

    /// <summary>
    /// A throw landed at <paramref name="landed"/> (the room's frame, or world metres in the open world) at
    /// <paramref name="now"/>: the garden of the room it landed in, by its room, when its look changed; else null.
    /// </summary>
    public (string RoomId, GardenLook Look)? Landed(Position landed, DateTimeOffset now)
    {
        var roomId = _roomId;
        var spot = landed;
        if (_space is not null)
        {
            roomId = _space.RoomAt(landed)?.Id;
            if (roomId is not null)
            {
                spot = _space.ToLocal(roomId, landed);
            }
        }

        return roomId is not null && _gardens.TryGetValue(roomId, out var garden) && garden.Landed(spot, now)
            ? (roomId, garden.Look)
            : null;
    }
}
