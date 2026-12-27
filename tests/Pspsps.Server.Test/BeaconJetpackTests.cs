using System.Text.Json.Nodes;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>The Beacon has a jetpack on its stand, where Island Flight starts ("Fly the jetpack"). Nothing else there changed.</summary>
public sealed class BeaconJetpackTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Beacon = "lighthouse-beacon";

    private static RoomDefinition Room => Content.RoomList.Single(room => room.Id == Beacon).Layout.ToDefinition(Beacon);

    private static JsonNode RoomInTheFile()
    {
        using var stream = typeof(ContentFile).Assembly.GetManifestResourceStream("ContentDrafts.json")
            ?? throw new InvalidOperationException("no ContentDrafts.json in the build");
        var file = JsonNode.Parse(stream) ?? throw new InvalidOperationException("an empty content file");
        return file["rooms"]?.AsArray().Single(room => room?["id"]?.GetValue<string>() == Beacon)?.DeepClone()
            ?? throw new InvalidOperationException("no Beacon in the file");
    }

    [Test]
    public void TheBeacon_HasOneJetpack_ADrawnKindWithADesign_AndNoOtherRoomHas()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Room.HasJetpack, Is.True);
            Assert.That(PropKinds.All, Does.Contain(PropKinds.BeaconJetpack));
            Assert.That(Content.PropDesignList.Select(design => design.Kind), Does.Contain(PropKinds.BeaconJetpack));
            Assert.That(Content.RoomList.SelectMany(room => room.Layout.Props).Count(prop => prop.Kind == PropKinds.BeaconJetpack), Is.EqualTo(1));
        });
    }

    [Test]
    public void TheJetpack_KeepsThePlacementRules_AndCatsStillWalkEverywhere() =>
        Assert.Multiple(() =>
        {
            Assert.That(PropPlacement.Problems(Room), Is.Empty);
            Assert.That(RoomFloor.Problems(Room), Is.Empty);
        });

    /// <summary>The Beacon is as it was (lighthouse-beacon-before.json), its props in the same order, the jetpack after them.</summary>
    [Test]
    public void TheBeacon_IsAsItWas_ButForTheJetpack()
    {
        var now = RoomInTheFile();
        var before = JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "lighthouse-beacon-before.json")));
        var props = now["layout"]?["props"]?.AsArray() ?? throw new InvalidOperationException("no props now");
        Assert.That(props[^1]?["kind"]?.GetValue<string>(), Is.EqualTo(PropKinds.BeaconJetpack));
        props.RemoveAt(props.Count - 1);

        Assert.That(JsonNode.DeepEquals(now, before), Is.True);
    }
}
