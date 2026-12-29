using System.Globalization;
using System.Text.RegularExpressions;

namespace Pspsps.Domain.Rooms;

/// <summary>A painter the browser runs by name on a floor or a back wall, with the colours it paints in (the painter's own where left out).</summary>
public sealed record LookPaint(string Painter, string? Colour = null, string? Accent = null);

/// <summary>
/// The ground round a room (a town's street): its colour, a painter that repeats over it (by name) if it has one, and, for a
/// room off the map up on a roof, how many metres below its floor the ground lies (<paramref name="Drop"/>; see <see cref="RoomLook.PlaceProblems"/>). A room with
/// ground is drawn outdoors: lit by the hour, under the weather, in winter's snow.
/// </summary>
public sealed record LookGround(string Colour, string? Painter = null, double? Drop = null)
{
    /// <summary>How far down the ground may lie, in metres: about as far as anything drawn on it can still be made out.</summary>
    public const double MaxDrop = 40;
}

/// <summary>One of a backdrop's parts, named by its shape and where its middle is.</summary>
public sealed record LookPartAt(string Shape, double[] At)
{
    public bool Names(PropPart part)
    {
        ArgumentNullException.ThrowIfNull(part);
        return part.At is not null && part.Shape == Shape && part.At.AsSpan().SequenceEqual(At);
    }
}

/// <summary>
/// What is other behind a room while a seasonal overlay has it wear the look named <paramref name="Look"/>: the backdrop's parts
/// taken away, and those added (a hockey sign for a soccer one), as an overlay does with its props. It is the room's own, and goes
/// live with the room; a browser from before it draws the backdrop as it is without.
/// </summary>
public sealed record LookSeason(string Look, IReadOnlyList<LookPartAt> Removes, IReadOnlyList<PropPart> Adds);

/// <summary>
/// What stands behind a room's back wall and round it: parts in the room's own space (metres, standing on the floor at the origin),
/// optionally a named generator the browser runs besides, and what is other while the room wears a seasonal look.
/// </summary>
public sealed record LookBackdrop(IReadOnlyList<PropPart> Parts, string? Generator = null, IReadOnlyList<LookSeason>? Seasons = null)
{
    /// <summary>What is wrong with its seasons, one line each. A look that is not among <paramref name="variants"/> is refused, where they are known.</summary>
    internal IEnumerable<string> SeasonProblems(IReadOnlyList<string>? variants)
    {
        foreach (var again in (Seasons ?? []).Where(season => season?.Look is not null).GroupBy(season => season.Look).Where(group => group.Count() > 1))
        {
            yield return $"has more than one season for the look '{again.Key}'.";
        }

        foreach (var season in Seasons ?? [])
        {
            if (season is null || string.IsNullOrWhiteSpace(season.Look) || season.Removes is null || season.Adds is null)
            {
                yield return "a season of its backdrop names a look, and lists what it removes and adds.";
                continue;
            }

            foreach (var problem in ProblemsOf(season, variants))
            {
                yield return $"its season '{season.Look}'{problem}";
            }
        }
    }

    private IEnumerable<string> ProblemsOf(LookSeason season, IReadOnlyList<string>? variants)
    {
        if (variants?.Contains(season.Look) == false)
        {
            yield return $" is for a look that is not one of ({string.Join(", ", variants)}).";
        }

        foreach (var gone in season.Removes)
        {
            if (gone?.Shape is null || gone.At is null)
            {
                yield return " removes parts by their shape and where their middle is.";
            }
            else if (Parts?.Any(part => part is not null && gone.Names(part)) != true)
            {
                yield return $" removes a {gone.Shape} at {string.Join(", ", gone.At)}, which its backdrop does not have.";
            }
        }

        for (var i = 0; i < season.Adds.Count; i++)
        {
            foreach (var problem in PropDesign.PartProblems(season.Adds[i]))
            {
                yield return $", part {i + 1}: {problem}";
            }
        }
    }
}

/// <summary>
/// How a room is painted and what is round it, as data the browser draws from. The painters, generators and wildlife are
/// named here and run by the browser (<see cref="Floors"/> and the rest list the names it knows); a new room picks among
/// them and gives its own colours and backdrop parts, so it needs no new client. A floor that is not the room's whole
/// rectangle (a round arena over a drop) gives the outlines it is drawn in (<paramref name="FloorShape"/>: polygons in
/// metres from the room's middle); a browser from before it draws the whole rectangle. Where a cat may walk is the
/// layout's (<see cref="RoomLayout.Walkable"/>).
/// </summary>
public sealed partial record RoomLook(
    string Sky,
    string FloorColour,
    string WallColour,
    LookBackdrop Backdrop,
    LookGround? Ground = null,
    LookPaint? Floor = null,
    LookPaint? Wall = null,
    bool? OpenLandscape = null,
    string? Wildlife = null,
    bool? Cave = null,
    IReadOnlyList<IReadOnlyList<Position>>? FloorShape = null)
{
    /// <summary>The most outlines a floor is drawn in, and the fewest and most corners of one.</summary>
    public const int MostFloorOutlines = 8;

    public const int FewestFloorCorners = 3;

    public const int MostFloorCorners = 64;

    /// <summary>The least ground an outline of a floor encloses, in square metres.</summary>
    private const double LeastFloor = 0.01;

    public static readonly IReadOnlyList<string> Floors =
        ["town-square", "cafe", "shop", "garden", "pear-orchard", "riverside", "home", "planks", "tiles", "checker"];

    public static readonly IReadOnlyList<string> Walls = ["town-square", "cafe", "shop", "garden", "riverside", "home", "panelled", "bricks"];

    public static readonly IReadOnlyList<string> Grounds = ["street"];

    public static readonly IReadOnlyList<string> Generators = ["town"];

    public static readonly IReadOnlyList<string> WildlifeKinds = ["fish", "butterfly"];

    /// <summary>What is wrong with a look, one line each; empty when the browser can draw it.</summary>
    public IReadOnlyList<string> Problems(string id, LookNames? names = null)
    {
        names ??= LookNames.BuiltIn;
        var problems = new List<string>();
        void Colour(string what, string? value)
        {
            if (!HexColour().IsMatch(value ?? string.Empty))
            {
                problems.Add($"{id}: its {what} is a hex colour such as #c98f5a.");
            }
        }

        Colour("sky", Sky);
        Colour("floor colour", FloorColour);
        Colour("wall colour", WallColour);
        if (Ground is not null)
        {
            Colour("ground colour", Ground.Colour);
            if (Ground.Painter is not null && !Grounds.Contains(Ground.Painter))
            {
                problems.Add($"{id}: '{Ground.Painter}' is not a ground painter ({string.Join(", ", Grounds)}).");
            }

            if (Ground.Drop is { } drop && !(drop >= 0 && drop <= LookGround.MaxDrop))
            {
                problems.Add($"{id}: its ground lies 0 to {LookGround.MaxDrop} metres below its floor.");
            }
        }

        foreach (var (what, paint, known) in new[] { ("floor", Floor, names.Floors), ("wall", Wall, names.Walls) })
        {
            if (paint is null)
            {
                continue;
            }

            if (!known.Contains(paint.Painter))
            {
                problems.Add($"{id}: '{paint.Painter}' is not a {what} painter ({string.Join(", ", known)}).");
            }

            if (paint.Colour is not null && !HexColour().IsMatch(paint.Colour) || paint.Accent is not null && !HexColour().IsMatch(paint.Accent))
            {
                problems.Add($"{id}: the {what} painter's colours are hex colours such as #c98f5a.");
            }
        }

        if (Backdrop is null)
        {
            problems.Add($"{id}: has no backdrop (it may be empty).");
        }
        else
        {
            if (Backdrop.Generator is not null && !Generators.Contains(Backdrop.Generator))
            {
                problems.Add($"{id}: '{Backdrop.Generator}' is not a backdrop generator ({string.Join(", ", Generators)}).");
            }

            for (var i = 0; i < (Backdrop.Parts?.Count ?? 0); i++)
            {
                problems.AddRange(PropDesign.PartProblems(Backdrop.Parts![i]).Select(problem => $"{id}, backdrop part {i + 1}: {problem}"));
            }

            problems.AddRange(Backdrop.SeasonProblems(names.Variants).Select(problem => $"{id}: {problem}"));
        }

        problems.AddRange(FloorShapeProblems().Select(problem => $"{id}: {problem}"));
        if (Cave == true && OpenLandscape == true)
        {
            problems.Add($"{id}: a cave is indoors: it cannot be open landscape.");
        }

        if (Wildlife is not null && !names.Wildlife.Contains(Wildlife))
        {
            problems.Add($"{id}: '{Wildlife}' is not wildlife ({string.Join(", ", names.Wildlife)}).");
        }

        return problems;
    }

    private IEnumerable<string> FloorShapeProblems()
    {
        if (FloorShape is null)
        {
            yield break;
        }

        if (FloorShape.Count is 0 or > MostFloorOutlines)
        {
            yield return $"its floor is drawn in 1 to {MostFloorOutlines} outlines, or as the whole rectangle (no floor shape).";
        }

        if (FloorShape.Any(outline => outline is not { Count: >= FewestFloorCorners and <= MostFloorCorners }
            || outline.Any(corner => !double.IsFinite(corner.X) || !double.IsFinite(corner.Z))))
        {
            yield return $"an outline of its floor has {FewestFloorCorners} to {MostFloorCorners} corners, each an x and a z in metres.";
            yield break;
        }

        for (var i = 0; i < FloorShape.Count; i++)
        {
            if (Math.Abs(RoomFloor.Area(FloorShape[i])) < LeastFloor)
            {
                yield return $"outline {i + 1} of its floor encloses nothing.";
            }
            else if (RoomFloor.CrossesItself(FloorShape[i]))
            {
                yield return $"outline {i + 1} of its floor crosses itself.";
            }
        }
    }

    /// <summary>
    /// What is wrong with the floor drawn in its own outlines (<see cref="FloorShape"/>) for a room laid out as <paramref name="layout"/>:
    /// it keeps to the room, and lies under every spot a cat may walk on. Held to as either is saved, even in a draft.
    /// </summary>
    public IReadOnlyList<string> FloorProblems(string id, RoomLayout layout)
    {
        ArgumentNullException.ThrowIfNull(layout);
        return [.. FloorPlaceProblems(layout).Select(problem => $"{id}: {problem}")];
    }

    private IEnumerable<string> FloorPlaceProblems(RoomLayout layout)
    {
        // One that isn't sound is refused for that (Problems).
        if (FloorShape is null || FloorShapeProblems().Any())
        {
            yield break;
        }

        const double tolerance = 1e-6;
        if (FloorShape.Any(outline => outline.Any(corner => Math.Abs(corner.X) > (layout.Width / 2) + tolerance || Math.Abs(corner.Z) > (layout.Depth / 2) + tolerance)))
        {
            yield return "its floor is drawn past the room.";
        }

        foreach (var bare in WalkedOver(layout).Where(spot => !FloorShape.Any(outline => RoomFloor.Holds(outline, spot))).Take(1))
        {
            yield return string.Create(CultureInfo.InvariantCulture, $"a cat may walk at ({bare.X:0.##}, {bare.Z:0.##}), where no floor is drawn.");
        }
    }

    // Spots a cat may walk on, close enough together to find any gap wider than a paw: along each outline's sides, and over the
    // ground inside it; all of the room's rectangle where it has no outlines.
    private static IEnumerable<Position> WalkedOver(RoomLayout layout)
    {
        const double along = 0.1;
        const double apart = 0.25;
        var (x, z) = (layout.Width / 2, layout.Depth / 2);
        IReadOnlyList<IReadOnlyList<Position>> outlines = layout.Walkable.Count > 0 ? layout.Walkable : [[new(-x, -z), new(x, -z), new(x, z), new(-x, z)]];
        foreach (var outline in outlines.Where(outline => outline.Count >= FewestFloorCorners))
        {
            for (var i = 0; i < outline.Count; i++)
            {
                var (from, to) = (outline[i], outline[(i + 1) % outline.Count]);
                var steps = Math.Clamp((int)Math.Ceiling(from.DistanceTo(to) / along), 1, 10_000);
                for (var step = 0; step < steps; step++)
                {
                    yield return new Position(from.X + ((to.X - from.X) * step / steps), from.Z + ((to.Z - from.Z) * step / steps));
                }
            }

            for (var gridX = outline.Min(corner => corner.X); gridX <= outline.Max(corner => corner.X); gridX += apart)
            {
                for (var gridZ = outline.Min(corner => corner.Z); gridZ <= outline.Max(corner => corner.Z); gridZ += apart)
                {
                    if (RoomFloor.Holds(outline, new Position(gridX, gridZ)))
                    {
                        yield return new Position(gridX, gridZ);
                    }
                }
            }
        }
    }

    /// <summary>
    /// What is wrong with the look for a room laid out as <paramref name="layout"/>: a placed room's ground is the open world's, level with
    /// its neighbours', so only a room off the map may have ground far below it (<see cref="LookGround.Drop"/>); and a floor drawn
    /// in its own outlines (<see cref="FloorShape"/>) keeps to the room and lies under all a cat may walk on.
    /// </summary>
    public IReadOnlyList<string> PlaceProblems(string id, RoomLayout layout)
    {
        ArgumentNullException.ThrowIfNull(layout);
        return
        [
            .. layout.Place is not null && Ground?.Drop is > 0
                ? new[] { $"{id}: is on the map, so its ground lies level with its neighbours': only a room off the map has ground far below its floor." }
                : [],
            .. FloorProblems(id, layout),
        ];
    }

    [GeneratedRegex("^#[0-9a-fA-F]{6}$")]
    private static partial Regex HexColour();
}

/// <summary>What an overlay's named look changes of any room: its sky and back wall's colours, and, when it has one, a floor of its own (a frozen rink) in place of the room's.</summary>
public sealed record LookVariant(string Sky, string WallColour, LookPaint? Floor = null)
{
    public IReadOnlyList<string> Problems(string name, LookNames? names = null)
    {
        names ??= LookNames.BuiltIn;
        var problems = new List<string>();
        if (string.IsNullOrWhiteSpace(name) || !Regex.IsMatch(name, "^[a-z0-9]+(-[a-z0-9]+)*$", RegexOptions.None, TimeSpan.FromSeconds(1)))
        {
            problems.Add($"{name}: a look's name is lower-case letters, digits and hyphens.");
        }

        if (!Regex.IsMatch(Sky ?? string.Empty, "^#[0-9a-fA-F]{6}$", RegexOptions.None, TimeSpan.FromSeconds(1))
            || !Regex.IsMatch(WallColour ?? string.Empty, "^#[0-9a-fA-F]{6}$", RegexOptions.None, TimeSpan.FromSeconds(1)))
        {
            problems.Add($"{name}: its sky and wall colours are hex colours such as #c98f5a.");
        }

        if (Floor is not null
            && (string.IsNullOrWhiteSpace(Floor.Painter)
                || (Floor.Colour is not null && !Regex.IsMatch(Floor.Colour, "^#[0-9a-fA-F]{6}$", RegexOptions.None, TimeSpan.FromSeconds(1)))
                || (Floor.Accent is not null && !Regex.IsMatch(Floor.Accent, "^#[0-9a-fA-F]{6}$", RegexOptions.None, TimeSpan.FromSeconds(1)))))
        {
            problems.Add($"{name}: its floor names a painter, and its colours are hex colours.");
        }
        else if (Floor is not null && !names.Floors.Contains(Floor.Painter))
        {
            problems.Add($"{name}: '{Floor.Painter}' is not a floor painter ({string.Join(", ", names.Floors)}).");
        }

        return problems;
    }
}

/// <summary>A room's <see cref="RoomLook"/> as it is kept (by the room's ID; "home" is every player's home).</summary>
public sealed class RoomLookEntry
{
    private RoomLookEntry()
    {
        Id = string.Empty;
        Look = null!;
    }

    public string Id { get; private set; }

    public RoomLook Look { get; private set; }

    public DateTimeOffset UpdatedAt { get; private set; }

    public static RoomLookEntry Of(string id, RoomLook look, DateTimeOffset now, LookNames? names = null)
    {
        var entry = new RoomLookEntry { Id = id };
        entry.Replace(look, now, names);
        return entry;
    }

    public void Replace(RoomLook look, DateTimeOffset now, LookNames? names = null)
    {
        ArgumentNullException.ThrowIfNull(look);
        var problems = look.Problems(Id, names);
        if (problems.Count > 0)
        {
            throw new DomainException(string.Join(" ", problems));
        }

        Look = look;
        UpdatedAt = now;
    }
}

/// <summary>A named <see cref="LookVariant"/> as it is kept.</summary>
public sealed class LookVariantEntry
{
    private LookVariantEntry()
    {
        Id = string.Empty;
        Sky = string.Empty;
        WallColour = string.Empty;
    }

    public string Id { get; private set; }

    public string Sky { get; private set; }

    public string WallColour { get; private set; }

    /// <summary>The painter of the variant's own floor, if it has one, and its colours.</summary>
    public string? FloorPainter { get; private set; }

    public string? FloorColour { get; private set; }

    public string? FloorAccent { get; private set; }

    public DateTimeOffset UpdatedAt { get; private set; }

    public static LookVariantEntry Of(string name, LookVariant variant, DateTimeOffset now, LookNames? names = null)
    {
        var entry = new LookVariantEntry { Id = name };
        entry.Replace(variant, now, names);
        return entry;
    }

    public void Replace(LookVariant variant, DateTimeOffset now, LookNames? names = null)
    {
        ArgumentNullException.ThrowIfNull(variant);
        var problems = variant.Problems(Id, names);
        if (problems.Count > 0)
        {
            throw new DomainException(string.Join(" ", problems));
        }

        Sky = variant.Sky;
        WallColour = variant.WallColour;
        FloorPainter = variant.Floor?.Painter;
        FloorColour = variant.Floor?.Colour;
        FloorAccent = variant.Floor?.Accent;
        UpdatedAt = now;
    }

    public LookPaint? Floor => FloorPainter is null ? null : new LookPaint(FloorPainter, FloorColour, FloorAccent);

    public LookVariant ToVariant() => new(Sky, WallColour, Floor);
}
