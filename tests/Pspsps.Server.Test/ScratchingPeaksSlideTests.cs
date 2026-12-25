using System.Text.Json.Nodes;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Slide;

namespace Pspsps.Server.Test;

/// <summary>
/// Scratching Peaks has the four starts of the Alpine Slide on its summit, in place of its two run gates: a gate and its
/// sleds each, two for runs 1 and 2, three for run 3 and four for run 4. Nothing else in the room changed.
/// </summary>
public sealed class ScratchingPeaksSlideTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Peaks = "scratching-peaks";

    private static readonly string[] Starts = [PropKinds.PeaksSlideStart1, PropKinds.PeaksSlideStart2, PropKinds.PeaksSlideStart3, PropKinds.PeaksSlideStart4];

    private static RoomDefinition Room => Content.RoomList.Single(room => room.Id == Peaks).Layout.ToDefinition(Peaks);

    private static JsonNode RoomInTheFile()
    {
        using var stream = typeof(ContentFile).Assembly.GetManifestResourceStream("ContentDrafts.json")
            ?? throw new InvalidOperationException("no ContentDrafts.json in the build");
        var file = JsonNode.Parse(stream) ?? throw new InvalidOperationException("an empty content file");
        return file["rooms"]?.AsArray().Single(room => room?["id"]?.GetValue<string>() == Peaks)?.DeepClone()
            ?? throw new InvalidOperationException("no scratching-peaks in the file");
    }

    private static JsonNode Before() =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "scratching-peaks-before.json")))
            ?? throw new InvalidOperationException("no scratching-peaks before");

    [Test]
    public void ThePeaks_HaveTheFourRuns_EachOnce_SeatingTwoTwoThreeAndFour() =>
        Assert.Multiple(() =>
        {
            Assert.That(Room.SlideRuns.Order(), Is.EqualTo(new[] { 1, 2, 3, 4 }));
            Assert.That(Room.SlideRuns.Select(run => SlideTrack.Seats[run - 1]).Order(), Is.EqualTo(new[] { 2, 2, 3, 4 }));
        });

    [Test]
    public void EachStart_IsADrawnKindWithADesign_AndCatsWalkThroughIt() =>
        Assert.Multiple(() =>
        {
            foreach (var kind in Starts)
            {
                Assert.That(PropKinds.All, Does.Contain(kind));
                Assert.That(Content.PropDesignList.Select(design => design.Kind), Does.Contain(kind));
                Assert.That(Room.Props.Single(prop => prop.Kind == kind).Block, Is.Zero, $"{kind}: cats walk up to the sleds");
            }
        });

    [Test]
    public void TheStarts_KeepThePlacementRules_AndCatsStillWalkEverywhere() =>
        Assert.Multiple(() =>
        {
            Assert.That(PropPlacement.Problems(Room), Is.Empty);
            Assert.That(RoomFloor.Problems(Room), Is.Empty);
            Assert.That(Room.Props.Where(prop => Starts.Contains(prop.Kind)).Select(prop => RoomFloor.Walks(Room, prop.Spot)), Has.All.True, "on the summit");
        });

    [TestCase(PropKinds.PeaksSlideStart1, 1)]
    [TestCase(PropKinds.PeaksSlideStart2, 2)]
    [TestCase(PropKinds.PeaksSlideStart3, 3)]
    [TestCase(PropKinds.PeaksSlideStart4, 4)]
    [TestCase(PropKinds.PeaksRunGate, 0)]
    public void AStartsKind_NamesItsRun(string kind, int run) => Assert.That(RoomDefinition.SlideRunOf(kind), Is.EqualTo(run));

    /// <summary>The peaks are as they were: the room in the file is the one the starts were added to (scratching-peaks-before.json), less its two run gates.</summary>
    [Test]
    public void ThePeaks_AreAsTheyWere_ButForTheStartsInPlaceOfTheRunGates()
    {
        var now = RoomInTheFile();
        var before = Before();
        var propsNow = new JsonArray([.. (now["layout"]?["props"]?.AsArray() ?? throw new InvalidOperationException("no props now"))
            .Where(prop => !Starts.Contains(prop?["kind"]?.GetValue<string>())).Select(prop => prop?.DeepClone())]);
        var propsBefore = new JsonArray([.. (before["layout"]?["props"]?.AsArray() ?? throw new InvalidOperationException("no props before"))
            .Where(prop => prop?["kind"]?.GetValue<string>() != PropKinds.PeaksRunGate).Select(prop => prop?.DeepClone())]);
        now["layout"]?.AsObject().Remove("props");
        before["layout"]?.AsObject().Remove("props");

        Assert.Multiple(() =>
        {
            Assert.That(JsonNode.DeepEquals(now, before), Is.True, "its look, size, terraces and outlines");
            Assert.That(JsonNode.DeepEquals(propsNow, propsBefore), Is.True, "every other prop it had, each as it was");
            Assert.That(before.ToJsonString(), Does.Not.Contain("peaks-slide-start"));
            Assert.That(Room.Props.Select(prop => prop.Kind), Does.Not.Contain(PropKinds.PeaksRunGate), "the run gates became starts");
        });
    }
}
