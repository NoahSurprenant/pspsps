using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Slide;

namespace Pspsps.Server.Test;

/// <summary>
/// Scratching Peaks is the top of the island: a flat summit with a rounded lip, the ground falling away at the front and on
/// the left. The four runs of the Alpine Slide start at the lip, each its sleds between two low bars, and the two walking
/// tracks come up between them from the Beach. The starts moved and are drawn anew; the race is as it was (SlideRideTests).
/// </summary>
public sealed class ScratchingPeaksSlideTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Peaks = "scratching-peaks";

    private static readonly string[] Starts = [PropKinds.Peaks3Start1, PropKinds.Peaks3Start2, PropKinds.Peaks3Start3, PropKinds.Peaks3Start4];

    private static RoomDefinition Room => Content.RoomList.Single(room => room.Id == Peaks).Layout.ToDefinition(Peaks);

    [Test]
    public void ThePeaks_HaveTheFourRuns_EachOnce_SeatingTwoTwoThreeAndFour() =>
        Assert.Multiple(() =>
        {
            Assert.That(Room.SlideRuns, Is.EqualTo(new[] { 1, 2, 3, 4 }));
            Assert.That(Room.SlideRuns.Select(run => SlideTrack.Seats[run - 1]), Is.EqualTo(new[] { 2, 2, 3, 4 }));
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
    public void TheStarts_StandAlongTheLipFromLeftToRight_WhereCatsWalk() =>
        Assert.Multiple(() =>
        {
            var spots = Starts.Select(kind => Room.Props.Single(prop => prop.Kind == kind).Spot).ToList();
            Assert.That(spots.Select(spot => spot.X), Is.Ordered);
            Assert.That(spots.Select(spot => RoomFloor.Walks(Room, spot)), Has.All.True, "on the summit");
            // A step or two further is over the lip, down the run.
            Assert.That(spots.Select(spot => RoomFloor.Walks(Room, spot with { Z = spot.Z - 1.5 })), Has.All.False, "down the run");
            Assert.That(PropPlacement.Problems(Room), Is.Empty);
            Assert.That(RoomFloor.Problems(Room), Is.Empty);
        });

    // The gates the room had before, still in a world whose peaks are not published anew, and the starts it has now.
    [TestCase(PropKinds.PeaksSlideStart1, 1)]
    [TestCase(PropKinds.PeaksSlideStart2, 2)]
    [TestCase(PropKinds.PeaksSlideStart3, 3)]
    [TestCase(PropKinds.PeaksSlideStart4, 4)]
    [TestCase(PropKinds.Peaks3Start1, 1)]
    [TestCase(PropKinds.Peaks3Start2, 2)]
    [TestCase(PropKinds.Peaks3Start3, 3)]
    [TestCase(PropKinds.Peaks3Start4, 4)]
    [TestCase(PropKinds.PeaksRunGate, 0)]
    public void AStartsKind_NamesItsRun(string kind, int run) => Assert.That(RoomDefinition.SlideRunOf(kind), Is.EqualTo(run));

    [Test]
    public void EverySpotOfGround_IsWalkedTo_AndBothTracksComeUpFromTheBeach() =>
        Assert.Multiple(() =>
        {
            Assert.That(ShapedFloor.CutOff(Room), Is.Empty);
            foreach (var x in new[] { -5, 5 })
            {
                Assert.That(RoomFloor.Walks(Room, new Position(x, (-Room.Depth / 2) + 0.05)), Is.True, $"the track at {x} reaches the Beach");
            }
        });

    /// <summary>Over the lip, down a run, on a cliff, up on the bank and behind the hut, where it would be out of sight.</summary>
    [TestCase(-15.5, 3)]
    [TestCase(-13.5, -4)]
    [TestCase(-9, -6)]
    [TestCase(0, -5)]
    [TestCase(9.2, -5)]
    [TestCase(14.5, -3)]
    [TestCase(0, 12)]
    [TestCase(-10.5, 9.5)]
    [TestCase(9.6, 12.8)]
    public void NoCat_StandsOverTheDropOrOutOfSight(double x, double z) => Assert.That(RoomFloor.Walks(Room, new Position(x, z)), Is.False);

    [Test]
    public void TheMiddle_IsWideOpen()
    {
        var middle = new Position(0, 3.5);

        Assert.That(Room.Props.Where(prop => prop.Block > 0 && prop.Spot.DistanceTo(middle) - prop.Block < 7).Select(prop => prop.Kind), Is.Empty);
    }
}
