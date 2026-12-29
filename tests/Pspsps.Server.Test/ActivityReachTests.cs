using System.Globalization;
using System.Text.RegularExpressions;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Foraging;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// Every prop a cat can do something at (client/src/roomActivities.ts lists them), in every room of the content file, has
/// ground near it that a cat walks to from the spawn as the server walks it (<see cref="RoomFloor"/>): near enough for the
/// one rule the server has on how close a cat must stand (<see cref="MushroomPatches.Reach"/>). A tour booth stood where no
/// cat could go near it; client/src/approach.test.ts checks the browser finds that ground.
/// </summary>
public sealed partial class ActivityReachTests
{
    // How far apart the spots walked to are, in metres.
    private const double Step = 0.25;

    [GeneratedRegex("""^  "?([a-z0-9-]+)"?: "[A-Z]""", RegexOptions.Multiline)]
    private static partial Regex Action();

    [GeneratedRegex("""^  "field-mushrooms": ([0-9.]+),""", RegexOptions.Multiline)]
    private static partial Regex MushroomReach();

    private static string BrowsersList()
    {
        var root = new DirectoryInfo(TestContext.CurrentContext.TestDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName, "Pspsps.slnx")))
        {
            root = root.Parent;
        }

        return File.ReadAllText(Path.Combine(root!.FullName, "client", "src", "roomActivities.ts"));
    }

    private static HashSet<string> Kinds()
    {
        var source = BrowsersList();
        var list = source[source.IndexOf("const actions", StringComparison.Ordinal)..];
        list = list[..list.IndexOf("};", StringComparison.Ordinal)];
        return [.. Action().Matches(list).Select(match => match.Groups[1].Value), PropKinds.CatalogueStand];
    }

    // The spots a cat gets to from the spawn, a step at a time, each step walked whole.
    private static List<Position> Reached(RoomDefinition room)
    {
        bool Ground(Position spot) => RoomFloor.Walks(room, spot);
        Position At((int X, int Z) cell) => new(room.Spawn.X + (cell.X * Step), room.Spawn.Z + (cell.Z * Step));
        var seen = new HashSet<(int X, int Z)> { (0, 0) };
        var next = new Queue<(int X, int Z)>(seen);
        while (next.TryDequeue(out var cell))
        {
            foreach (var (dx, dz) in new[] { (1, 0), (-1, 0), (0, 1), (0, -1) })
            {
                var beside = (cell.X + dx, cell.Z + dz);
                if (!seen.Contains(beside) && RoomFloor.WalkToward(Ground, At(cell), At(beside)) == At(beside))
                {
                    seen.Add(beside);
                    next.Enqueue(beside);
                }
            }
        }

        return [.. seen.Select(At)];
    }

    [Test]
    public void TheBrowser_SendsACatNoFurtherFromMushroomsThanTheyArePickedFrom()
    {
        var reach = MushroomReach().Match(BrowsersList()).Groups[1].Value;

        Assert.That(double.Parse(reach, CultureInfo.InvariantCulture), Is.EqualTo(MushroomPatches.Reach));
    }

    [Test]
    public void EveryActivity_IsNearGroundACatWalksToFromTheSpawn()
    {
        var kinds = Kinds();
        var things = ContentFile.Embedded().RoomList
            .Select(room => room.Layout.ToDefinition(room.Id))
            .Select(room => (Room: room, Props: room.Props.Where(prop => kinds.Contains(prop.Kind)).ToList()))
            .Where(each => each.Props.Count > 0)
            .ToList();
        var missed = things.SelectMany(each =>
        {
            var reached = Reached(each.Room);
            return each.Props
                .Where(prop => !reached.Exists(spot => spot.DistanceTo(prop.Spot) <= prop.Radius + MushroomPatches.Reach))
                .Select(prop => $"{each.Room.Id}: {prop.Kind} at {prop.Spot}");
        }).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(kinds, Does.Contain(PropKinds.Village2TourBooth).And.Contain("piano").And.Contain(PropKinds.FieldMushrooms), "read from the browser's list");
            Assert.That(things.Sum(each => each.Props.Count), Is.GreaterThan(50));
            Assert.That(missed, Is.Empty);
        });
    }
}
