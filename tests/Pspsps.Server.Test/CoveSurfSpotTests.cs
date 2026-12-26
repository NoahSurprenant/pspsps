using System.Text.Json;
using System.Text.Json.Nodes;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// Sunny Cove has a surf spot at the water's edge, boards stuck in the sand by a sign and a flag, where the surfing game
/// starts ("Go surfing"). Nothing else in the Cove changed.
/// </summary>
public sealed class CoveSurfSpotTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Cove = "cove";

    private static RoomDefinition Room => Content.RoomList.Single(room => room.Id == Cove).Layout.ToDefinition(Cove);

    private static Prop Spot => Room.Props.Single(prop => prop.Kind == PropKinds.CoveSurfSpot);

    private static JsonNode RoomInTheFile()
    {
        using var stream = typeof(ContentFile).Assembly.GetManifestResourceStream("ContentDrafts.json")
            ?? throw new InvalidOperationException("no ContentDrafts.json in the build");
        var file = JsonNode.Parse(stream) ?? throw new InvalidOperationException("an empty content file");
        return file["rooms"]?.AsArray().Single(room => room?["id"]?.GetValue<string>() == Cove)?.DeepClone()
            ?? throw new InvalidOperationException("no cove in the file");
    }

    private static JsonNode Before() =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "cove-before-surf-spot.json")))
            ?? throw new InvalidOperationException("no cove before");

    [Test]
    public void TheCove_HasOneSurfSpot_ADrawnKindWithADesign_WhereTheSurfingStarts()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Room.Props.Count(prop => prop.Kind == PropKinds.CoveSurfSpot), Is.EqualTo(1));
            Assert.That(PropKinds.All, Does.Contain(PropKinds.CoveSurfSpot));
            Assert.That(Content.PropDesignList.Select(design => design.Kind), Does.Contain(PropKinds.CoveSurfSpot));
            Assert.That(Spot.Block, Is.LessThanOrEqualTo(Spot.Radius));
            Assert.That(Room.HasSurfSpot, Is.True);
            Assert.That(Content.RoomList.Count(room => room.Layout.Props.Any(prop => prop.Kind == PropKinds.CoveSurfSpot)), Is.EqualTo(1), "only the Cove");
        });
    }

    /// <summary>It keeps clear of the pond and where cats fish from, the binoculars stand, the rod rack and every walk.</summary>
    [Test]
    public void TheSpot_KeepsThePlacementRules_AndCatsStillWalkEverywhere() =>
        Assert.Multiple(() =>
        {
            Assert.That(PropPlacement.Problems(Room), Is.Empty);
            Assert.That(RoomFloor.Problems(Room), Is.Empty);
        });

    /// <summary>It stands at the shore: on the edge of the ground, the sea a step to the east.</summary>
    [Test]
    public void TheSpot_IsAtTheShore()
    {
        var room = Room;
        var spot = Spot.Spot;
        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Walks(room, new Position(spot.X + 1, spot.Z)), Is.False, "the sea a step east of it");
            Assert.That(RoomFloor.Walks(room, new Position(spot.X - 1, spot.Z + 0.5)), Is.True, "ground a step back from it, for a cat to stand on");
        });
    }

    /// <summary>The Cove is as it was (cove-before-surf-spot.json, the room before the spot), its props in the same order.</summary>
    [Test]
    public void TheCove_IsAsItWas_ButForTheSurfSpot()
    {
        var now = RoomInTheFile();
        var before = Before();
        var propsNow = new JsonArray([.. (now["layout"]?["props"]?.AsArray() ?? throw new InvalidOperationException("no props now"))
            .Where(prop => prop?["kind"]?.GetValue<string>() != PropKinds.CoveSurfSpot).Select(prop => prop?.DeepClone())]);
        var propsBefore = before["layout"]?["props"]?.DeepClone() ?? throw new InvalidOperationException("no props before");
        now["layout"]?.AsObject().Remove("props");
        before["layout"]?.AsObject().Remove("props");

        Assert.Multiple(() =>
        {
            Assert.That(JsonNode.DeepEquals(now, before), Is.True, "its look, size, paths and outlines");
            Assert.That(JsonNode.DeepEquals(propsNow, propsBefore), Is.True, "every prop it had, each as it was");
            Assert.That(propsBefore.Deserialize<List<Prop>>(ContentFile.Json)?.Any(prop => prop.Kind == PropKinds.CoveSurfSpot), Is.False);
        });
    }
}
