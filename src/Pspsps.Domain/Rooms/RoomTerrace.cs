using System.Text.RegularExpressions;

namespace Pspsps.Domain.Rooms;

/// <summary>
/// A raised stretch of a room's ground, <see cref="Height"/> metres up: its middle (<see cref="X"/>, <see cref="Z"/>) in
/// metres from the room's middle and its size. Cats walk up onto it by the steps round its edge, so it changes how the
/// room looks (<see cref="Colour"/>, a #rrggbb, paints it instead of stone: a red carpet; <see cref="Round"/> makes it an oval, with the steps round it; <see cref="Edge"/>, a #rrggbb, lights the edge of each step and darkens its face, so the
/// climb shows at a glance; a browser from before it draws the steps plain) and what height a cat stands at, never where it may walk.
/// </summary>
public sealed partial record RoomTerrace(double X, double Z, double Width, double Depth, double Height, string? Colour = null, bool Round = false, string? Slope = null, double Base = 0, string? Surface = null, string? Edge = null)
{
    /// <summary>A surface a ramp may have: the browser shapes it into ridges and gullies with rock and earth tracks, and cats stand on that shape.</summary>
    public const string Mountain = "mountain";

    /// <summary>The other: the top of the island (client/src/summit.ts), a flat top with a rounded lip, cliffs, a bank, and the alpine slide's runs down its front. A browser from before it draws the even slope.</summary>
    public const string Summit = "summit";

    /// <summary>The sides a sloped terrace may rise toward: it climbs evenly from the ground at the far edge to <see cref="Height"/> at this one, with no steps.</summary>
    public static readonly IReadOnlyList<string> Slopes = ["west", "east", "north", "south"];

    public const double MaxHeight = 3;

    /// <summary>A ramp may climb higher than steps do: a mountainside, from <see cref="Base"/> up to <see cref="Height"/>.</summary>
    public const double MaxRampHeight = 12;

    public const double MinSize = 2;

    /// <summary>What is wrong with the terraces of <paramref name="room"/>: none for a room with none.</summary>
    public static IEnumerable<string> Problems(RoomDefinition room)
    {
        ArgumentNullException.ThrowIfNull(room);
        for (var index = 0; index < room.Terraces.Count; index++)
        {
            var terrace = room.Terraces[index];
            var name = $"{room.Id}/terrace {index + 1}";
            if (new[] { terrace.X, terrace.Z, terrace.Width, terrace.Depth, terrace.Height, terrace.Base }.Any(value => !double.IsFinite(value)))
            {
                yield return $"{name}: has no size.";
            }
            else if (terrace.Slope is not null && !Slopes.Contains(terrace.Slope))
            {
                yield return $"{name}: slopes toward {terrace.Slope}, which is not west, east, north or south.";
            }
            else if (terrace.Surface is not null and not (Mountain or Summit))
            {
                yield return $"{name}: has the surface {terrace.Surface}, which is not {Mountain} or {Summit}.";
            }
            else if (terrace.Surface is not null && terrace.Slope is null)
            {
                yield return $"{name}: has a surface but no slope to carry it.";
            }
            else if (terrace.Edge is not null && (terrace.Slope is not null || !HexColour().IsMatch(terrace.Edge)))
            {
                yield return $"{name}: its edge is a hex colour such as #5fd8f0, for steps and not a slope.";
            }
            else if (terrace.Width < MinSize || terrace.Depth < MinSize)
            {
                yield return $"{name}: is under {MinSize} m across.";
            }
            else if (terrace.Height <= 0 || terrace.Height > (terrace.Slope is null ? MaxHeight : MaxRampHeight))
            {
                yield return $"{name}: is not between 0 and {(terrace.Slope is null ? MaxHeight : MaxRampHeight)} m high.";
            }
            else if (terrace.Base < 0 || (terrace.Base > 0 && (terrace.Slope is null || terrace.Base >= terrace.Height)))
            {
                yield return $"{name}: starts at {terrace.Base} m, which is not a ramp climbing from below its height.";
            }
            else if (Math.Abs(terrace.X) + (terrace.Width / 2) > (room.Width / 2) + 1e-6 || Math.Abs(terrace.Z) + (terrace.Depth / 2) > (room.Depth / 2) + 1e-6)
            {
                yield return $"{name}: reaches past the room's floor.";
            }
        }
    }

    [GeneratedRegex("^#[0-9a-fA-F]{6}$")]
    private static partial Regex HexColour();
}
