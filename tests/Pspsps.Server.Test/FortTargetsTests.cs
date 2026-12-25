using System.Text.Json;
using System.Text.Json.Nodes;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The Fort has balloon targets to throw at: a round board, ringed in the forts' red and blue, on a spring post that
/// rocks when a throw hits it (the browser draws that). One stands in the open in front of the red fort, one at the
/// back by the blue fort. Nothing else in the Fort changed.
/// </summary>
public sealed class FortTargetsTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Fort = "fort";

    private static RoomLayout Layout => Content.RoomList.Single(room => room.Id == Fort).Layout;

    private static RoomDefinition Room => Layout.ToDefinition(Fort);

    private static JsonNode RoomInTheFile()
    {
        using var stream = typeof(ContentFile).Assembly.GetManifestResourceStream("ContentDrafts.json")
            ?? throw new InvalidOperationException("no ContentDrafts.json in the build");
        var file = JsonNode.Parse(stream) ?? throw new InvalidOperationException("an empty content file");
        return file["rooms"]?.AsArray().Single(room => room?["id"]?.GetValue<string>() == Fort)?.DeepClone()
            ?? throw new InvalidOperationException("no fort in the file");
    }

    private static JsonNode Before() =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "fort-before.json")))
            ?? throw new InvalidOperationException("no fort before");

    [Test]
    public void TheFort_HasTwoBalloonTargets_ADrawnKindWithADesign()
    {
        var targets = Room.Props.Where(prop => prop.Kind == PropKinds.FortBalloonTarget).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(targets, Has.Count.EqualTo(2));
            Assert.That(PropKinds.All, Does.Contain(PropKinds.FortBalloonTarget));
            Assert.That(Content.PropDesignList.Select(design => design.Kind), Does.Contain(PropKinds.FortBalloonTarget));
            Assert.That(targets.Select(target => target.Radius), Is.All.InRange(0.5, 1.0), "about a cat's size, to hit");
        });
    }

    [Test]
    public void TheTargets_KeepThePlacementRules_AndCatsStillWalkEverywhere() =>
        Assert.Multiple(() =>
        {
            Assert.That(PropPlacement.Problems(Room), Is.Empty);
            Assert.That(RoomFloor.Problems(Room), Is.Empty);
        });

    [Test]
    public void TheTargets_StandWellInsideTheFortsFloor_OffItsPaths()
    {
        var room = Room;
        foreach (var target in room.Props.Where(prop => prop.Kind == PropKinds.FortBalloonTarget))
        {
            Assert.Multiple(() =>
            {
                // Its own block keeps cats off its middle: the ground just in front of it, where a cat throws from, is open.
                var inFront = new Position(target.Spot.X, target.Spot.Z - target.Radius - 0.5);
                Assert.That(RoomFloor.Walks(room, inFront), Is.True, $"{inFront}, in front of it, is ground");
                Assert.That(Math.Abs(target.Spot.X) + target.Radius, Is.LessThan(room.Width / 2 - 0.5), "not at the edge");
                Assert.That(Math.Abs(target.Spot.Z) + target.Radius, Is.LessThan(room.Depth / 2 - 0.5), "not at the edge");
                Assert.That(target.Spot.DistanceTo(room.Spawn), Is.GreaterThan(3), "clear of where cats arrive");
            });
        }
    }

    /// <summary>The Fort is as it was: its room in the file is the one the targets were added to (fort-before.json), its props in the same order.</summary>
    [Test]
    public void TheFort_IsAsItWas_ButForItsTargets()
    {
        var now = RoomInTheFile();
        var before = Before();
        var propsNow = new JsonArray([.. (now["layout"]?["props"]?.AsArray() ?? throw new InvalidOperationException("no props now"))
            .Where(prop => prop?["kind"]?.GetValue<string>() != PropKinds.FortBalloonTarget).Select(prop => prop?.DeepClone())]);
        var propsBefore = before["layout"]?["props"]?.DeepClone() ?? throw new InvalidOperationException("no props before");
        now["layout"]?.AsObject().Remove("props");
        before["layout"]?.AsObject().Remove("props");

        Assert.Multiple(() =>
        {
            Assert.That(JsonNode.DeepEquals(now, before), Is.True, "its look, size, paths and outlines");
            Assert.That(JsonNode.DeepEquals(propsNow, propsBefore), Is.True, "every prop it had, each as it was");
            Assert.That(propsBefore.Deserialize<List<Prop>>(ContentFile.Json)?.Any(prop => prop.Kind == PropKinds.FortBalloonTarget), Is.False);
        });
    }
}
