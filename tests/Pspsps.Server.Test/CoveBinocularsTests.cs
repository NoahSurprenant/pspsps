using System.Text.Json;
using System.Text.Json.Nodes;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// Sunny Cove has a pair of binoculars on a stand at the water's edge, looking out to sea (the browser opens the view
/// through them; nothing about it is kept on the server). Nothing else in the Cove changed, but for the surf spot added
/// after it (CoveSurfSpotTests).
/// </summary>
public sealed class CoveBinocularsTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Cove = "cove";

    private static RoomLayout Layout => Content.RoomList.Single(room => room.Id == Cove).Layout;

    private static RoomDefinition Room => Layout.ToDefinition(Cove);

    private static Prop Stand => Room.Props.Single(prop => prop.Kind == PropKinds.CoveBinoculars);

    private static JsonNode RoomInTheFile()
    {
        using var stream = typeof(ContentFile).Assembly.GetManifestResourceStream("ContentDrafts.json")
            ?? throw new InvalidOperationException("no ContentDrafts.json in the build");
        var file = JsonNode.Parse(stream) ?? throw new InvalidOperationException("an empty content file");
        return file["rooms"]?.AsArray().Single(room => room?["id"]?.GetValue<string>() == Cove)?.DeepClone()
            ?? throw new InvalidOperationException("no cove in the file");
    }

    private static JsonNode Before() =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "cove-before.json")))
            ?? throw new InvalidOperationException("no cove before");

    [Test]
    public void TheCove_HasOneBinocularsStand_ADrawnKindWithADesign()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Room.Props.Count(prop => prop.Kind == PropKinds.CoveBinoculars), Is.EqualTo(1));
            Assert.That(PropKinds.All, Does.Contain(PropKinds.CoveBinoculars));
            Assert.That(Content.PropDesignList.Select(design => design.Kind), Does.Contain(PropKinds.CoveBinoculars));
            Assert.That(Stand.Block, Is.LessThanOrEqualTo(Stand.Radius));
        });
    }

    [Test]
    public void TheStand_KeepsThePlacementRules_AndCatsStillWalkEverywhere() =>
        Assert.Multiple(() =>
        {
            Assert.That(PropPlacement.Problems(Room), Is.Empty);
            Assert.That(RoomFloor.Problems(Room), Is.Empty);
        });

    /// <summary>It stands on the sand with the water in front of it: a cat can stand at its back, the sea (east) a step ahead, and it faces that way.</summary>
    [Test]
    public void TheStand_IsAtTheWatersEdge_FacingTheSea()
    {
        var room = Room;
        var stand = Stand;
        var ahead = new Position(stand.Spot.X + Math.Sin(stand.Facing), stand.Spot.Z + Math.Cos(stand.Facing));
        var behind = new Position(stand.Spot.X - (0.5 * Math.Sin(stand.Facing)), stand.Spot.Z - (0.5 * Math.Cos(stand.Facing)));
        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Walks(room, behind), Is.True, "a cat can stand behind it, at the eyepieces");
            Assert.That(RoomFloor.Walks(room, ahead), Is.False, "water a step ahead of it, where the ground ends");
            Assert.That(Math.Sin(stand.Facing), Is.GreaterThan(0.5), "turned to the east, where the sea is");
        });
    }

    /// <summary>The Cove is as it was: its room in the file is the one the stand was added to (cove-before.json), its props in the same order.</summary>
    [Test]
    public void TheCove_IsAsItWas_ButForTheStand()
    {
        var now = RoomInTheFile();
        var before = Before();
        var propsNow = new JsonArray([.. (now["layout"]?["props"]?.AsArray() ?? throw new InvalidOperationException("no props now"))
            .Where(prop => prop?["kind"]?.GetValue<string>() is not (PropKinds.CoveBinoculars or PropKinds.CoveSurfSpot)).Select(prop => prop?.DeepClone())]);
        var propsBefore = before["layout"]?["props"]?.DeepClone() ?? throw new InvalidOperationException("no props before");
        now["layout"]?.AsObject().Remove("props");
        before["layout"]?.AsObject().Remove("props");

        Assert.Multiple(() =>
        {
            Assert.That(JsonNode.DeepEquals(now, before), Is.True, "its look, size, paths and outlines");
            Assert.That(JsonNode.DeepEquals(propsNow, propsBefore), Is.True, "every prop it had, each as it was");
            Assert.That(propsBefore.Deserialize<List<Prop>>(ContentFile.Json)?.Any(prop => prop.Kind == PropKinds.CoveBinoculars), Is.False);
        });
    }
}
