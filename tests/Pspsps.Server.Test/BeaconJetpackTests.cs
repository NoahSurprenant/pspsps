using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>The Beacon has a jetpack on its stand, where Island Flight starts ("Fly the jetpack"), out on a launch pad at the side of the deck.</summary>
public sealed class BeaconJetpackTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Beacon = "lighthouse-beacon";

    private static RoomDefinition Room => Content.RoomList.Single(room => room.Id == Beacon).Layout.ToDefinition(Beacon);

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

    /// <summary>It stands on the pad that sticks out at the right of the deck, and a cat sent to it (in front of it: props.ts, besideProp) can walk there.</summary>
    [Test]
    public void TheJetpack_StandsOnItsPad_WhereACatCanWalkUpToIt()
    {
        var jetpack = Room.Props.Single(prop => prop.Kind == PropKinds.BeaconJetpack);

        Assert.Multiple(() =>
        {
            Assert.That(jetpack.Spot.X, Is.GreaterThan(5.7), "past the edge of the round deck");
            Assert.That(ShapedFloor.OutOfReach(Room, [jetpack]), Is.Empty);
        });
    }
}
