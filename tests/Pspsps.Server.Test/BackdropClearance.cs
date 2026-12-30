using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The server's prop checks (<see cref="PropPlacement"/>) don't look at a room's backdrop parts, so this does for the standing
/// decoration inside a room's floor what they do for props: it must not stand where cats walk, on a prop, or in the pond, and
/// flat parts must not fight each other or lie under a rug or bed. Parts outside the floor are scenery and are left alone:
/// in a room off the map whose ground is its walkable outlines (a round arena over a drop), what lies outside those.
/// </summary>
internal static class BackdropClearance
{
    /// <summary>A part taller than this (its top, in metres) is something a cat bumps into; lower ones (paths, sand, mats) it walks over.</summary>
    private const double StandingAbove = 0.3;

    /// <summary>A part whose underside is higher than this (about a cat's height) is overhead: cats walk under it.</summary>
    private const double OverheadFrom = 1;

    /// <summary>How deep a standing part may stand into the floor from its edge (about the depth of furniture against a wall): further in it is on the walkable floor, where only props belong.</summary>
    private const double WallBand = 1;

    /// <summary>How far a standing part may reach into a prop's circle, as a share of the radius (capped at one metre of it): trim may touch a prop's rim, not its middle.</summary>
    private const double PropCoreShare = 0.5;

    /// <summary>How near a standing part may come to a straight walk between the spawn and the doors: half a cat's width.</summary>
    private const double WalkClearance = 0.3;

    /// <summary>The top of a floor covering (tatami, seams, sand, paths): rugs and beds are laid on these, so only flat parts proud of them are checked against flat props.</summary>
    private const double FloorCoveringTop = 0.08;

    /// <summary>Two flat parts whose tops are this close, over the same ground, are drawn on top of each other and flicker.</summary>
    private const double SameDepth = 0.005;

    /// <summary>How far past a pond's edge a part must keep (a little more than the water, for the bank).</summary>
    private const double PondBank = 0.1;

    /// <summary>The parts cats are likely to run into or flicker, in words, one problem per entry.</summary>
    public static IEnumerable<string> Problems(string id, RoomLayout layout, IReadOnlyList<PropPart> parts)
    {
        var room = layout.ToDefinition(id);
        var stops = new List<Position> { room.Spawn };
        stops.AddRange(room.Doors.SelectMany(door => new[] { door.Spot, door.Arrival }));
        var solids = parts.Select(Solid.Of).ToList();
        var problems = new List<string>();
        for (var i = 0; i < solids.Count; i++)
        {
            var solid = solids[i];
            var label = $"{id}: backdrop part {i + 1} ({parts[i].Shape} at {parts[i].At[0]}, {parts[i].At[2]})";
            if (!solid.Reaches(-layout.Width / 2, layout.Width / 2, -layout.Depth / 2, layout.Depth / 2))
            {
                continue;
            }

            if (solid.Top > StandingAbove && solid.Bottom < OverheadFrom)
            {
                if (HasOwnOutline(layout) ? solid.OverAny(layout.Walkable) : solid.Reaches((-layout.Width / 2) + WallBand, (layout.Width / 2) - WallBand, (-layout.Depth / 2) + WallBand, (layout.Depth / 2) - WallBand))
                {
                    problems.Add($"{label} stands on the walkable floor, further than {WallBand} m from the walls");
                }

                problems.AddRange(layout.Props
                    .Where(prop => solid.DistanceTo(prop.Spot) < Math.Min(prop.Radius, 1) * PropCoreShare)
                    .Select(prop => $"{label} stands on the {prop.Kind} at ({prop.Spot.X}, {prop.Spot.Z})"));
                problems.AddRange(Walks(stops).Where(walk => !LedRoundToAPath(room, walk)).Where(walk => solid.DistanceToWalk(walk.From, walk.To) < WalkClearance)
                    .Select(walk => $"{label} stands on the walk from ({walk.From.X}, {walk.From.Z}) to ({walk.To.X}, {walk.To.Z})"));
            }

            if (layout.Pond is { } pond && solid.Bottom < 0.5 && solid.DistanceTo(pond.Center) < pond.Radius + PondBank)
            {
                problems.Add($"{label} is in the pond");
            }
        }

        problems.AddRange(FlatPartsThatFlicker(id, layout, parts));
        return problems;
    }

    /// <summary>
    /// The flat parts on a room's floor (nothing above <see cref="StandingAbove"/>) that flicker: two whose tops are drawn at one depth over the
    /// same ground, or one proud of the floor covering under a rug or a cat bed, which are laid at the covering's height.
    /// </summary>
    public static IEnumerable<string> FlatPartsThatFlicker(string id, RoomLayout layout, IReadOnlyList<PropPart> parts)
    {
        var solids = parts.Select(Solid.Of).ToList();
        for (var i = 0; i < solids.Count; i++)
        {
            var solid = solids[i];
            if (solid.Top > StandingAbove || !solid.Reaches(-layout.Width / 2, layout.Width / 2, -layout.Depth / 2, layout.Depth / 2))
            {
                continue;
            }

            var label = $"{id}: backdrop part {i + 1} ({parts[i].Shape} at {parts[i].At[0]}, {parts[i].At[2]})";
            if (solid.Top > FloorCoveringTop)
            {
                foreach (var prop in layout.Props.Where(prop => prop.Kind is PropKinds.Rug or PropKinds.CatBed && solid.DistanceTo(prop.Spot) < prop.Radius))
                {
                    yield return $"{label} lies under the {prop.Kind} at ({prop.Spot.X}, {prop.Spot.Z})";
                }
            }

            for (var j = i + 1; j < solids.Count; j++)
            {
                if (solids[j].Top <= StandingAbove && Math.Abs(solid.Top - solids[j].Top) < SameDepth && solid.Overlaps(solids[j]))
                {
                    yield return $"{label} and part {j + 1} lie flat at the same height over the same ground and would flicker";
                }
            }
        }
    }

    /// <summary>Where the browser draws the back wall, and about how high: the wall is a slab this thick, on the floor's far edge.</summary>
    private const double WallThickness = 0.3;

    private const double WallHeight = 4;

    /// <summary>
    /// The browser's own rule for a room's backdrop (looks.test.ts): a part that stands over the floor's rectangle is overhead (its underside above
    /// 2 m, higher than the cats' heads); lower than that it stands where cats walk. Flat decoration (paths, mats, sand: nothing above 0.3 m) is
    /// not a part cats bump into, and what lies outside the floor is scenery; so is what stands where the room lets no cat (reeds in a pond).
    /// </summary>
    public static IEnumerable<string> LowPartsOverTheFloor(string id, RoomLayout layout, IReadOnlyList<PropPart> parts) =>
        Describe(id, parts, solid => solid.Top > StandingAbove && solid.Bottom <= 2 && solid.OverTheBox(layout.Width / 2, layout.Depth / 2)
            && (!HasOwnOutline(layout) || solid.OverAny(layout.Walkable)) && !solid.IsWithinAny(layout.Blocked), "stands over the floor lower than 2 m");

    /// <summary>Parts that lie wholly inside the back wall's slab: drawn behind its face they are hidden, and where they meet it they flicker.</summary>
    public static IEnumerable<string> InsideTheBackWall(string id, RoomLayout layout, IReadOnlyList<PropPart> parts) =>
        Describe(id, parts, solid => solid.Top > StandingAbove && solid.Bottom < WallHeight && solid.OverTheBox(layout.Width / 2, layout.Depth / 2 + WallThickness)
            && solid.Z0 >= (layout.Depth / 2) - 0.1 && solid.Z1 <= (layout.Depth / 2) + WallThickness + 0.02, "lies inside the back wall");

    /// <summary>Standing parts (nothing above a cat's height under them, more than flat decoration) that reach into the middle of a prop.</summary>
    public static IEnumerable<string> InsideProps(string id, RoomLayout layout, IReadOnlyList<PropPart> parts) =>
        parts.Select(Solid.Of).Select((solid, i) => (solid, i)).Where(p => p.solid.Top > StandingAbove && p.solid.Bottom < OverheadFrom)
            .SelectMany(p => layout.Props.Where(prop => p.solid.DistanceToBox(prop.Spot) < Math.Min(prop.Radius, 1) * PropCoreShare)
                .Select(prop => $"{id}: backdrop part {p.i + 1} ({parts[p.i].Shape} at {parts[p.i].At[0]}, {parts[p.i].At[2]}) sits inside the {prop.Kind} at ({prop.Spot.X}, {prop.Spot.Z})"));

    /// <summary>The box that holds a part once turned, in the space it is drawn in: (x0, x1, y0, y1, z0, z1).</summary>
    public static (double X0, double X1, double Y0, double Y1, double Z0, double Z1) Box(PropPart part)
    {
        var solid = Solid.Of(part);
        return (solid.X0, solid.X1, solid.Y0, solid.Y1, solid.Z0, solid.Z1);
    }

    /// <summary>Whether the room's ground is its walkable outlines and nothing round them is floor: a room of its own (a placed one is part of the world's ground).</summary>
    private static bool HasOwnOutline(RoomLayout layout) => layout.Place is null && layout.Walkable.Count > 0;

    private static IEnumerable<string> Describe(string id, IReadOnlyList<PropPart> parts, Func<Solid, bool> test, string what) =>
        parts.Select(Solid.Of).Select((solid, i) => (solid, i)).Where(p => test(p.solid))
            .Select(p => $"{id}: backdrop part {p.i + 1} ({parts[p.i].Shape} at {parts[p.i].At[0]}, {parts[p.i].At[1]}, {parts[p.i].At[2]}) {what}");

    /// <summary>A walk to or from a door out on a path, with no ground straight between: the browser leads the cat round by the path.</summary>
    private static bool LedRoundToAPath(RoomDefinition room, (Position From, Position To) walk) =>
        (IsOut(room, walk.From) || IsOut(room, walk.To)) && RoomFloor.WalkToward(spot => RoomFloor.Stands(room, spot), walk.From, walk.To) != walk.To;

    private static bool IsOut(RoomDefinition room, Position spot) => RoomFloor.OnPath(room, spot) && !RoomFloor.Walks(room, spot);

    private static IEnumerable<(Position From, Position To)> Walks(IReadOnlyList<Position> stops) =>
        stops.SelectMany((start, a) => stops.Skip(a + 1).Select(end => (From: start, To: end)));

    /// <summary>A part's bounding box in the room (after turning it), or its round footprint when it stands upright and is round.</summary>
    private sealed record Solid(double X0, double X1, double Y0, double Y1, double Z0, double Z1, bool Round, Position Middle, double Radius)
    {
        /// <summary>Its half sizes along its own axes, and how it is turned.</summary>
        public double[] Half { get; init; } = [0, 0, 0];

        public double[][] Rotation { get; init; } = [];

        public double Top => Y1;

        public double Bottom => Y0;

        public static Solid Of(PropPart part)
        {
            var (x, y, z) = (part.At[0], part.At[1], part.At[2]);
            // A cylinder that widens upwards (or a cone the other way) takes up its wider end's footprint.
            var across = Math.Max(part.Diameter.GetValueOrDefault(), part.Top.GetValueOrDefault());
            var width = part.Shape == "box" ? part.Width.GetValueOrDefault() : across;
            var depth = part.Shape == "box" ? part.Depth.GetValueOrDefault() : across;
            var height = part.Height ?? part.Diameter ?? 0;
            var half = new[] { width / 2, height / 2, depth / 2 };
            var turn = part.Turn is { Length: 3 } ? part.Turn : [0, 0, 0];

            // The browser turns a part about Y, then X, then Z (yaw, pitch, roll); the box that holds it has half-sizes of |R| * half.
            var rotation = Multiply(Multiply(AboutY(turn[1]), AboutX(turn[0])), AboutZ(turn[2]));
            var reach = Enumerable.Range(0, 3).Select(row => Enumerable.Range(0, 3).Sum(col => Math.Abs(rotation[row][col]) * half[col])).ToArray();
            // Turning about Y leaves a round part round; leaning it (about X or Z) does not.
            var round = part.Shape != "box" && turn[0] == 0 && turn[2] == 0;
            return new Solid(x - reach[0], x + reach[0], y - reach[1], y + reach[1], z - reach[2], z + reach[2], round, new Position(x, z), width / 2) { Half = half, Rotation = rotation };
        }

        /// <summary>Whether any of it stands over the rectangle (x0..x1, z0..z1) of the floor; a round part is measured by its circle, not its box.</summary>
        public bool Reaches(double x0, double x1, double z0, double z1) => Round
            ? Math.Sqrt(Math.Pow(Math.Max(Math.Max(x0 - Middle.X, Middle.X - x1), 0), 2) + Math.Pow(Math.Max(Math.Max(z0 - Middle.Z, Middle.Z - z1), 0), 2)) < Radius
            : X1 > x0 && X0 < x1 && Z1 > z0 && Z0 < z1;

        /// <summary>Whether its bounding box stands over the rectangle of half-sizes (<paramref name="halfX"/>, <paramref name="halfZ"/>) round the room's middle (the browser's test, which does not round the corners).</summary>
        public bool OverTheBox(double halfX, double halfZ) => X1 > -halfX && X0 < halfX && Z1 > -halfZ && Z0 < halfZ;

        /// <summary>
        /// Whether any of it stands over one of the outlines, turned as it is drawn (a scroll hung slantwise on a round wall comes less far
        /// into the room than the box that holds it), by looking about every 20 cm through it.
        /// </summary>
        public bool OverAny(IReadOnlyList<IReadOnlyList<Position>> outlines) =>
            Spots().Any(spot => outlines.Any(outline => Holds(outline, spot)));

        /// <summary>Whether all of it stands over one of the outlines, seen from above.</summary>
        public bool IsWithinAny(IReadOnlyList<IReadOnlyList<Position>> outlines) =>
            outlines.Any(outline => Spots().All(spot => Holds(outline, spot)));

        private IEnumerable<Position> Spots() =>
            from across in Along(0)
            from up in Along(1)
            from along in Along(2)
            where !Round || (across * across) + (along * along) <= 1 + 1e-9
            select new Position(
                Middle.X + (Rotation[0][0] * across * Half[0]) + (Rotation[0][1] * up * Half[1]) + (Rotation[0][2] * along * Half[2]),
                Middle.Z + (Rotation[2][0] * across * Half[0]) + (Rotation[2][1] * up * Half[1]) + (Rotation[2][2] * along * Half[2]));

        /// <summary>Shares of the way along one of its own axes, from one end (-1) to the other (1).</summary>
        private IEnumerable<double> Along(int axis)
        {
            var steps = Math.Clamp((int)Math.Ceiling(Half[axis] * 2 / 0.2), 2, 40);
            return Enumerable.Range(0, steps + 1).Select(step => (step * 2.0 / steps) - 1);
        }

        /// <summary>Whether a spot is inside an outline: a line from it crosses the outline's sides an odd number of times.</summary>
        private static bool Holds(IReadOnlyList<Position> outline, Position spot) =>
            outline.Zip(outline.Skip(1).Append(outline[0])).Count(side =>
                (side.First.Z > spot.Z) != (side.Second.Z > spot.Z)
                && spot.X < side.First.X + ((spot.Z - side.First.Z) * (side.Second.X - side.First.X) / (side.Second.Z - side.First.Z))) % 2 == 1;

        public double DistanceToBox(Position spot) =>
            Math.Sqrt(Math.Pow(Math.Max(Math.Max(X0 - spot.X, spot.X - X1), 0), 2) + Math.Pow(Math.Max(Math.Max(Z0 - spot.Z, spot.Z - Z1), 0), 2));

        public double DistanceTo(Position spot) => Round
            ? Math.Max(0, spot.DistanceTo(Middle) - Radius)
            : Math.Sqrt(Math.Pow(Math.Max(Math.Max(X0 - spot.X, spot.X - X1), 0), 2) + Math.Pow(Math.Max(Math.Max(Z0 - spot.Z, spot.Z - Z1), 0), 2));

        /// <summary>How near it comes to the straight walk from <paramref name="from"/> to <paramref name="to"/>, found by stepping along the walk every 5 cm.</summary>
        public double DistanceToWalk(Position from, Position to)
        {
            var steps = Math.Max(1, (int)Math.Ceiling(from.DistanceTo(to) / 0.05));
            return Enumerable.Range(0, steps + 1).Min(step =>
            {
                var along = (double)step / steps;
                return DistanceTo(new Position(from.X + ((to.X - from.X) * along), from.Z + ((to.Z - from.Z) * along)));
            });
        }

        public bool Overlaps(Solid other) =>
            Math.Min(X1, other.X1) - Math.Max(X0, other.X0) > 0.01 && Math.Min(Z1, other.Z1) - Math.Max(Z0, other.Z0) > 0.01;

        private static double[][] AboutX(double a) => [[1, 0, 0], [0, Math.Cos(a), -Math.Sin(a)], [0, Math.Sin(a), Math.Cos(a)]];

        private static double[][] AboutY(double a) => [[Math.Cos(a), 0, Math.Sin(a)], [0, 1, 0], [-Math.Sin(a), 0, Math.Cos(a)]];

        private static double[][] AboutZ(double a) => [[Math.Cos(a), -Math.Sin(a), 0], [Math.Sin(a), Math.Cos(a), 0], [0, 0, 1]];

        private static double[][] Multiply(double[][] a, double[][] b) =>
            [.. a.Select(row => Enumerable.Range(0, 3).Select(col => Enumerable.Range(0, 3).Sum(k => row[k] * b[k][col])).ToArray())];
    }
}
