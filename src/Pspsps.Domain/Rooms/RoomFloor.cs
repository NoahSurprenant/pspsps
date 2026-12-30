using System.Runtime.CompilerServices;

namespace Pspsps.Domain.Rooms;

/// <summary>
/// Where in a room a cat may stand. A room's floor is its rectangle; a room with <see cref="RoomDefinition.Walkable"/>
/// outlines keeps only the ground inside one of them (a beach's sand and not its sea), and
/// <see cref="RoomDefinition.Blocked"/> outlines take ground away again (a wall, a rock, a pond), as does the circle
/// round each prop that has a <see cref="Prop.Block"/>. Outlines are polygons in metres from the room's middle; a spot
/// on an outline's edge counts as inside it, and a cat may stand right against a blocked outline or prop (but not on the
/// seam where two blocked outlines meet).
/// </summary>
public static class RoomFloor
{
    public const int MaxOutlines = 32;
    public const int MaxCorners = 64;

    private const double Tolerance = 1e-9;
    private const double WalkStep = 0.1;
    private const double Grid = 0.5;
    private const double Ring = 0.25;
    private const double Seam = 1e-3;

    /// <summary>The largest floor whose ground is checked, in square metres: a room of 500 m by 500 m.</summary>
    public const double MaxArea = 250_000;

    /// <summary>Whether the room narrows its rectangle at all.</summary>
    public static bool IsShaped(RoomDefinition room)
    {
        ArgumentNullException.ThrowIfNull(room);
        return room.Walkable.Count > 0 || room.Blocked.Count > 0 || room.Props.Any(prop => prop.Block > 0);
    }

    /// <summary>Whether a cat may stand at <paramref name="local"/>, a spot in metres from the room's middle.</summary>
    public static bool Walks(RoomDefinition room, Position local)
    {
        ArgumentNullException.ThrowIfNull(room);
        if (Math.Abs(local.X) > (room.Width / 2) + Tolerance || Math.Abs(local.Z) > (room.Depth / 2) + Tolerance)
        {
            return false;
        }

        // Asked for every tenth of a metre of every walk, of every room: plain loops, nothing allocated.
        if (room.Walkable.Count > 0 && !InAny(room.Walkable, local))
        {
            return false;
        }

        if (room.Blocked.Count > 0 && IsBlocked(room, local))
        {
            return false;
        }

        for (var i = 0; i < room.Props.Count; i++)
        {
            var prop = room.Props[i];
            if (prop.Block > 0 && local.DistanceTo(prop.Spot) < prop.Block - Tolerance)
            {
                return false;
            }
        }

        return true;
    }

    /// <summary>Whether <paramref name="local"/> is on one of the paths out of the room.</summary>
    public static bool OnPath(RoomDefinition room, Position local)
    {
        ArgumentNullException.ThrowIfNull(room);
        return room.Paths.Any(path =>
        {
            var (x, z, width, depth) = path.Floor(0, 0, room.Width, room.Depth);
            return Math.Abs(local.X - x) <= (width / 2) + Tolerance && Math.Abs(local.Z - z) <= (depth / 2) + Tolerance;
        });
    }

    /// <summary>Whether a cat may stand at <paramref name="local"/> in the room or on a path out of it.</summary>
    public static bool Stands(RoomDefinition room, Position local) => Walks(room, local) || OnPath(room, local);

    /// <summary>The furthest behind its spot a door reaches: a room with more open ground than this behind a drawn door has a fault to mend.</summary>
    public const double MaxBehindDoor = 2.5;

    /// <summary>
    /// How far the ground goes behind <paramref name="door"/>'s spot, out towards its edge: up to the drawn door, where
    /// something stands or the floor ends. The furthest of three lines, at its middle and halfway to either side, and a hand's
    /// breadth more, so a cat right up against the door is on it.
    /// </summary>
    public static double BehindDoor(RoomDefinition room, Door door)
    {
        ArgumentNullException.ThrowIfNull(room);
        ArgumentNullException.ThrowIfNull(door);
        const double handsBreadth = 0.05;
        var (outX, outZ) = door.Edge switch
        {
            RoomEdge.South => (0.0, -1.0),
            RoomEdge.East => (1.0, 0.0),
            RoomEdge.West => (-1.0, 0.0),
            _ => (0.0, 1.0),
        };
        var furthest = 0.0;
        foreach (var side in new[] { -door.HalfWidth / 2, 0, door.HalfWidth / 2 })
        {
            var from = new Position(door.Spot.X + (outZ * side), door.Spot.Z + (outX * side));
            var to = new Position(from.X + (outX * MaxBehindDoor), from.Z + (outZ * MaxBehindDoor));
            furthest = Math.Max(furthest, from.DistanceTo(WalkToward(spot => Stands(room, spot), from, to)));
        }

        return Math.Round(furthest + handsBreadth, 3);
    }

    private static bool InAny(IReadOnlyList<IReadOnlyList<Position>> outlines, Position spot)
    {
        for (var i = 0; i < outlines.Count; i++)
        {
            if (Inside(outlines[i], spot))
            {
                return true;
            }
        }

        return false;
    }

    // Inside a blocked outline; or on the edge of one with no ground beside it: the seam where two blocked outlines meet,
    // or where one lies against the room's edge or the end of its walkable ground (a cat must not slip along such a line).
    private static bool IsBlocked(RoomDefinition room, Position spot)
    {
        var onEdge = false;
        for (var i = 0; i < room.Blocked.Count; i++)
        {
            var outline = room.Blocked[i];
            if (outline.Count < 3)
            {
                continue;
            }

            if (OnEdge(outline, spot))
            {
                onEdge = true;
            }
            else if (Within(outline, spot))
            {
                return true;
            }
        }

        return onEdge
            && !IsOpen(room, new Position(spot.X - Seam, spot.Z)) && !IsOpen(room, new Position(spot.X + Seam, spot.Z))
            && !IsOpen(room, new Position(spot.X, spot.Z - Seam)) && !IsOpen(room, new Position(spot.X, spot.Z + Seam));
    }

    // Ground beside a blocked edge: on the room's rectangle, on its walkable ground, and in or on no blocked outline.
    private static bool IsOpen(RoomDefinition room, Position spot) =>
        Math.Abs(spot.X) <= room.Width / 2 && Math.Abs(spot.Z) <= room.Depth / 2
        && (room.Walkable.Count == 0 || InAny(room.Walkable, spot))
        && !InAny(room.Blocked, spot);

    /// <summary>Whether <paramref name="spot"/> is in the polygon <paramref name="outline"/>, its edge included.</summary>
    public static bool Inside(IReadOnlyList<Position> outline, Position spot)
    {
        ArgumentNullException.ThrowIfNull(outline);
        return outline.Count >= 3 && (OnEdge(outline, spot) || Within(outline, spot));
    }

    /// <summary>
    /// Where a cat that sets out from <paramref name="from"/> straight towards <paramref name="target"/> ends up, when
    /// <paramref name="walks"/> says which spots it may stand on: at the target when the whole line is walkable, else
    /// at the last walkable spot on that line. A cat that starts off the floor doesn't move.
    /// </summary>
    public static Position WalkToward(Func<Position, bool> walks, Position from, Position target)
    {
        ArgumentNullException.ThrowIfNull(walks);
        if (!walks(from))
        {
            return from;
        }

        var length = from.DistanceTo(target);
        var steps = (int)Math.Ceiling(length / WalkStep);
        var good = 0.0;
        for (var step = 1; step <= steps; step++)
        {
            var t = Math.Min(1.0, step * WalkStep / length);
            if (!walks(Along(from, target, t)))
            {
                var bad = t;
                for (var i = 0; i < 20; i++)
                {
                    var middle = (good + bad) / 2;
                    if (walks(Along(from, target, middle)))
                    {
                        good = middle;
                    }
                    else
                    {
                        bad = middle;
                    }
                }

                return Along(from, target, good);
            }

            good = t;
        }

        return target;
    }

    /// <summary>
    /// The spot a cat may stand on nearest <paramref name="local"/>: itself when it walks there, else the closest
    /// walkable spot found looking outward from it in rings (to within a quarter metre), else the room's spawn.
    /// </summary>
    public static Position Nearest(RoomDefinition room, Position local)
    {
        ArgumentNullException.ThrowIfNull(room);
        var clamped = room.Clamp(local);
        if (Walks(room, clamped))
        {
            return clamped;
        }

        var furthest = Math.Sqrt((room.Width * room.Width) + (room.Depth * room.Depth));
        for (var radius = Ring; radius <= furthest; radius += Ring)
        {
            if (BestOnRing(room, local, clamped, radius) is { } found)
            {
                return found;
            }
        }

        return room.Spawn;
    }

    // The walkable spot nearest <local> on the lines from <centre> to the walkable spots <radius> from it, if any is.
    private static Position? BestOnRing(RoomDefinition room, Position local, Position centre, double radius)
    {
        var around = Math.Max(8, (int)Math.Ceiling(2 * Math.PI * radius / Ring));
        return Enumerable.Range(0, around)
            .Select(n => 2 * Math.PI * n / around)
            .Select(turn => room.Clamp(new Position(centre.X + (Math.Cos(turn) * radius), centre.Z + (Math.Sin(turn) * radius))))
            .Where(candidate => Walks(room, candidate))
            .Select(candidate => (Position?)Closest(room, centre, candidate))
            .MinBy(candidate => candidate!.Value.DistanceTo(local));
    }

    // The walkable spot nearest <off> (which is not walkable) on the line from it to <on> (which is).
    private static Position Closest(RoomDefinition room, Position off, Position on)
    {
        var (bad, good) = (0.0, 1.0);
        for (var i = 0; i < 20; i++)
        {
            var middle = (bad + good) / 2;
            if (Walks(room, Along(off, on, middle)))
            {
                good = middle;
            }
            else
            {
                bad = middle;
            }
        }

        return Along(off, on, good);
    }

    /// <summary>
    /// What is wrong with the room's outlines: none for a room with none. Each is a polygon of 3 to
    /// <see cref="MaxCorners"/> corners on the room's rectangle; the spawn, each door (its spot and where a cat arrives by
    /// it) and the mouth of each path are walkable, and a cat can walk from the spawn to every one of them.
    /// </summary>
    public static IReadOnlyList<string> Problems(RoomDefinition room)
    {
        ArgumentNullException.ThrowIfNull(room);
        if (!IsShaped(room))
        {
            return [];
        }

        if (!(room.Width * room.Depth <= MaxArea))
        {
            return [$"{room.Id}: is too large to check where a cat can walk."];
        }

        List<string> unsound = [.. OutlineProblems(room, room.Walkable, "walkable outline"), .. OutlineProblems(room, room.Blocked, "blocked outline")];
        if (unsound.Count > 0)
        {
            return unsound;
        }

        var musts = Musts(room);
        List<string> off = [.. musts.Where(must => !Stands(room, must.Spot)).Select(must => $"{room.Id}: {must.Name} is not on ground a cat can walk on.")];
        return off.Count > 0 ? off : [.. Unreached(room, musts)];
    }

    private static IEnumerable<string> OutlineProblems(RoomDefinition room, IReadOnlyList<IReadOnlyList<Position>> outlines, string what)
    {
        if (outlines.Count > MaxOutlines)
        {
            yield return $"{room.Id}: has more than {MaxOutlines} {what}s.";
        }

        for (var index = 0; index < outlines.Count; index++)
        {
            if (OutlineProblem(room, outlines[index]) is { } problem)
            {
                yield return $"{room.Id}/{what} {index + 1}: {problem}";
            }
        }
    }

    // What a cat must be able to stand on and walk to: the spawn first, then each door, the way in by it, and each path's mouth.
    private static List<(string Name, Position Spot)> Musts(RoomDefinition room)
    {
        var musts = new List<(string Name, Position Spot)> { ("the spawn", room.Spawn) };
        foreach (var door in room.Doors)
        {
            musts.Add(($"the door {door.Id}", StandSpot(room, door)));
            musts.Add(($"the way in by the door {door.Id}", door.Arrival));
        }

        musts.AddRange(room.Paths.Select((path, index) => ($"the mouth of path {index + 1}", Mouth(room, path))));
        return musts;
    }

    private static IEnumerable<string> Unreached(RoomDefinition room, List<(string Name, Position Spot)> musts)
    {
        List<Position> reached = [.. Reached(room).Select(cell => SpotOf(room, cell))];
        foreach (var (name, spot) in musts.Skip(1))
        {
            // One out on a path is reached by the path, whose mouth is one of these.
            var outOnPath = !Walks(room, spot) && OnPath(room, spot);
            if (!outOnPath && !reached.Exists(ground => ground.DistanceTo(spot) <= Grid && Joined(room, ground, spot)))
            {
                yield return $"{room.Id}: a cat can't walk from the spawn to {name}.";
            }
        }

        if (room.Pond is { } pond && !reached.Exists(pond.InReach))
        {
            yield return $"{room.Id}: a cat can't walk to within reach of the pond.";
        }
    }

    /// <summary>
    /// Where a cat stands to go through <paramref name="door"/>: on it, or, for a hatch under something cats can't walk
    /// into (a speaker over a ladder down), the first ground round it still within reach of it. A door that is no hatch
    /// is always stood on: a doorway with no ground on it is a fault in the room.
    /// </summary>
    public static Position StandSpot(RoomDefinition room, Door door)
    {
        ArgumentNullException.ThrowIfNull(room);
        ArgumentNullException.ThrowIfNull(door);
        if (door.Hatch is null || Stands(room, door.Spot))
        {
            return door.Spot;
        }

        var reach = door.Radius * StandReach;
        for (var i = 0; i < StandBearings; i++)
        {
            var angle = 2 * Math.PI * i / StandBearings;
            var spot = new Position(door.Spot.X + (reach * Math.Sin(angle)), door.Spot.Z - (reach * Math.Cos(angle)));
            if (Walks(room, spot))
            {
                return spot;
            }
        }

        return door.Spot;
    }

    /// <summary>How far from a blocked hatch's middle a cat stands beside it, as a share of the door's reach (the browser's doorStand).</summary>
    public const double StandReach = 0.8;

    private const int StandBearings = 16;

    /// <summary>The spot just inside the room's edge where a path leaves it.</summary>
    public static Position Mouth(RoomDefinition room, RoomPath path)
    {
        ArgumentNullException.ThrowIfNull(room);
        ArgumentNullException.ThrowIfNull(path);
        const double inset = 0.25;
        return path.Edge switch
        {
            RoomEdge.North => new Position(path.Offset, (room.Depth / 2) - inset),
            RoomEdge.South => new Position(path.Offset, (-room.Depth / 2) + inset),
            RoomEdge.East => new Position((room.Width / 2) - inset, path.Offset),
            _ => new Position((-room.Width / 2) + inset, path.Offset),
        };
    }

    private static string? OutlineProblem(RoomDefinition room, IReadOnlyList<Position> outline)
    {
        if (outline.Count < 3)
        {
            return "has fewer than 3 corners.";
        }

        if (outline.Count > MaxCorners)
        {
            return $"has more than {MaxCorners} corners.";
        }

        if (outline.Any(corner => !double.IsFinite(corner.X) || !double.IsFinite(corner.Z)))
        {
            return "has a corner that is not a spot.";
        }

        if (outline.Any(corner => Math.Abs(corner.X) > (room.Width / 2) + 1e-6 || Math.Abs(corner.Z) > (room.Depth / 2) + 1e-6))
        {
            return "reaches past the room's floor.";
        }

        return Math.Abs(Area(outline)) < 1e-6 ? "encloses no ground." : null;
    }

    /// <summary>Whether <paramref name="spot"/> is in an outline, its edge included.</summary>
    internal static bool Holds(IReadOnlyList<Position> outline, Position spot) => Within(outline, spot) || OnEdge(outline, spot);

    /// <summary>Whether two sides of an outline that aren't neighbours meet: it crosses, or touches, itself.</summary>
    internal static bool CrossesItself(IReadOnlyList<Position> outline)
    {
        for (var i = 0; i < outline.Count; i++)
        {
            for (var j = i + 2; j < outline.Count; j++)
            {
                // The first side and the last are neighbours too.
                if ((i > 0 || j < outline.Count - 1) && Meet(outline[i], outline[i + 1], outline[j], outline[(j + 1) % outline.Count]))
                {
                    return true;
                }
            }
        }

        return false;
    }

    private static bool Meet(Position a, Position b, Position c, Position d)
    {
        static double Side(Position from, Position to, Position spot) => ((to.X - from.X) * (spot.Z - from.Z)) - ((to.Z - from.Z) * (spot.X - from.X));
        static bool Between(Position from, Position to, Position spot) =>
            spot.X >= Math.Min(from.X, to.X) && spot.X <= Math.Max(from.X, to.X) && spot.Z >= Math.Min(from.Z, to.Z) && spot.Z <= Math.Max(from.Z, to.Z);

        var (c1, d1, a1, b1) = (Side(a, b, c), Side(a, b, d), Side(c, d, a), Side(c, d, b));
        return (Math.Sign(c1) * Math.Sign(d1) < 0 && Math.Sign(a1) * Math.Sign(b1) < 0)
            || (c1 == 0 && Between(a, b, c)) || (d1 == 0 && Between(a, b, d)) || (a1 == 0 && Between(c, d, a)) || (b1 == 0 && Between(c, d, b));
    }

    internal static double Area(IReadOnlyList<Position> outline)
    {
        var twice = 0.0;
        for (var i = 0; i < outline.Count; i++)
        {
            var a = outline[i];
            var b = outline[(i + 1) % outline.Count];
            twice += (a.X * b.Z) - (b.X * a.Z);
        }

        return twice / 2;
    }

    // Even-odd ray casting: a ray east from the spot crosses the outline an odd number of times when it is inside.
    private static bool Within(IReadOnlyList<Position> outline, Position spot)
    {
        var inside = false;
        for (int i = 0, j = outline.Count - 1; i < outline.Count; j = i++)
        {
            var a = outline[i];
            var b = outline[j];
            if ((a.Z > spot.Z) != (b.Z > spot.Z) && spot.X < (((b.X - a.X) * (spot.Z - a.Z)) / (b.Z - a.Z)) + a.X)
            {
                inside = !inside;
            }
        }

        return inside;
    }

    private static bool OnEdge(IReadOnlyList<Position> outline, Position spot)
    {
        const double near = 1e-7;
        for (int i = 0, j = outline.Count - 1; i < outline.Count; j = i++)
        {
            var a = outline[i];
            var b = outline[j];
            var dx = b.X - a.X;
            var dz = b.Z - a.Z;
            var lengthSquared = (dx * dx) + (dz * dz);
            var t = lengthSquared <= 0 ? 0 : Math.Clamp((((spot.X - a.X) * dx) + ((spot.Z - a.Z) * dz)) / lengthSquared, 0, 1);
            if (spot.DistanceTo(new Position(a.X + (dx * t), a.Z + (dz * t))) <= near)
            {
                return true;
            }
        }

        return false;
    }

    // The cells of a half-metre grid a cat can walk to from the spawn: each is ground, and so is the whole way to it from
    // the cell before (checked every tenth of a metre, as a walk is), so a wall thinner than the grid still parts them.
    private static HashSet<(int X, int Z)> Reached(RoomDefinition room)
    {
        var columns = (int)Math.Round(room.Width / Grid);
        var rows = (int)Math.Round(room.Depth / Grid);
        var reached = new HashSet<(int X, int Z)>();
        var queue = new Queue<(int X, int Z)>();
        void Reach(Position from, (int X, int Z) cell)
        {
            var inRoom = cell.X >= 0 && cell.Z >= 0 && cell.X <= columns && cell.Z <= rows;
            if (inRoom && !reached.Contains(cell) && Walks(room, SpotOf(room, cell)) && Joined(room, from, SpotOf(room, cell)))
            {
                reached.Add(cell);
                queue.Enqueue(cell);
            }
        }

        var (startX, startZ) = CellOf(room, room.Spawn);
        foreach (var (dx, dz) in Around)
        {
            Reach(room.Spawn, (startX + dx, startZ + dz));
        }

        while (queue.Count > 0)
        {
            var cell = queue.Dequeue();
            foreach (var (dx, dz) in Beside)
            {
                Reach(SpotOf(room, cell), (cell.X + dx, cell.Z + dz));
            }
        }

        return reached;
    }

    // What Reached found of each room as it was asked, kept as long as the room itself is: a crowd coming back at once asks once.
    private static readonly ConditionalWeakTable<RoomDefinition, HashSet<(int X, int Z)>> ReachedOf = new();

    /// <summary>
    /// Whether a cat may stand at <paramref name="local"/> and could have walked there from the room's spawn: on its ground, in
    /// nothing blocked, and not on a piece of ground cut off from the rest.
    /// </summary>
    public static bool CanWalkTo(RoomDefinition room, Position local)
    {
        ArgumentNullException.ThrowIfNull(room);
        if (!double.IsFinite(local.X) || !double.IsFinite(local.Z) || !Walks(room, local))
        {
            return false;
        }

        if (!IsShaped(room))
        {
            return true;
        }

        var reached = ReachedOf.GetValue(room, Reached);
        var (x, z) = CellOf(room, local);
        return Around.Any(step => reached.Contains((x + step.X, z + step.Z))
            && Joined(room, SpotOf(room, (x + step.X, z + step.Z)), local));
    }

    private static readonly (int X, int Z)[] Beside = [(1, 0), (-1, 0), (0, 1), (0, -1)];
    private static readonly (int X, int Z)[] Around = [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)];

    // Whether the straight way between two spots is ground all along, checked every tenth of a metre.
    private static bool Joined(RoomDefinition room, Position from, Position to)
    {
        var steps = (int)Math.Ceiling(from.DistanceTo(to) / WalkStep);
        for (var step = 1; step < steps; step++)
        {
            if (!Walks(room, Along(from, to, (double)step / steps)))
            {
                return false;
            }
        }

        return true;
    }

    /// <summary>
    /// What is wrong where paths end: a path out of one room must end on ground of the room it reaches, or a cat would
    /// walk its length to a dead end (water, a wall, a cliff). One line per such path.
    /// </summary>
    public static IReadOnlyList<string> PathEndProblems(IReadOnlyCollection<RoomDefinition> rooms)
    {
        ArgumentNullException.ThrowIfNull(rooms);
        const double inside = 0.25;
        var problems = new List<string>();
        foreach (var room in rooms.Where(room => room.Place is not null).OrderBy(room => room.Id, StringComparer.Ordinal))
        {
            for (var index = 0; index < room.Paths.Count; index++)
            {
                var path = room.Paths[index];
                var other = rooms.FirstOrDefault(candidate => RoomPaths.Reaches(room, path, candidate));
                if (other is null)
                {
                    continue;
                }

                var strip = RoomPaths.BoxOf(room, path);
                var end = path.Edge switch
                {
                    RoomEdge.North => new Position(strip.X, strip.MaxZ + inside),
                    RoomEdge.South => new Position(strip.X, strip.MinZ - inside),
                    RoomEdge.East => new Position(strip.MaxX + inside, strip.Z),
                    _ => new Position(strip.MinX - inside, strip.Z),
                };
                var there = RoomPaths.BoxOf(other);
                if (!Walks(other, new Position(end.X - there.X, end.Z - there.Z)))
                {
                    problems.Add($"{room.Id}/path {index + 1}: ends in {other.Id} where no cat can walk.");
                }
            }
        }

        return problems;
    }

    private static (int X, int Z) CellOf(RoomDefinition room, Position spot) =>
        ((int)Math.Round((spot.X + (room.Width / 2)) / Grid), (int)Math.Round((spot.Z + (room.Depth / 2)) / Grid));

    private static Position SpotOf(RoomDefinition room, (int X, int Z) cell) =>
        new((cell.X * Grid) - (room.Width / 2), (cell.Z * Grid) - (room.Depth / 2));

    private static Position Along(Position from, Position to, double t) =>
        new(from.X + ((to.X - from.X) * t), from.Z + ((to.Z - from.Z) * t));
}
