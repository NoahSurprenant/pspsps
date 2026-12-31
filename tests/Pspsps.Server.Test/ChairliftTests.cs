using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The chairlift joins Peakside Village and the summit of Scratching Peaks, both ways: a chair waits at each station, a
/// door of its own that a cat walks onto, and the server moves the cat from the one to the other.
/// </summary>
public sealed class ChairliftTests
{
    private const string Village = "peakside-village";

    private const string Peaks = "scratching-peaks";

    private static readonly ContentFile Content = ContentFile.Embedded();

    private static RoomDefinition Room(string id) => Content.RoomList.Single(room => room.Id == id).Layout.ToDefinition(id);

    private static Door ChairOf(string room, string to) => Room(room).Doors.Single(door => door.ToRoom == to);

    [TestCase(Village, Peaks, PropKinds.Village2LiftBase)]
    [TestCase(Peaks, Village, PropKinds.Peaks3LiftWheel)]
    public void EachStation_HasAChairWaiting_ThatLeadsToTheOther(string here, string there, string station)
    {
        var room = Room(here);
        var door = ChairOf(here, there);
        var prop = room.Props.Single(prop => prop.Kind == station);

        Assert.Multiple(() =>
        {
            Assert.That(door.Hatch?.Kind, Is.EqualTo(PropKinds.ChairliftChair));
            Assert.That(door.Hatch?.IsSecret, Is.False, "walking onto it rides it");
            Assert.That(door.ToDoor, Is.EqualTo(ChairOf(there, here).Id));
            Assert.That(PropPlacement.BuildingOf(room, door), Is.EqualTo(prop), "the chair hangs from the station's wheel");
            Assert.That(RoomFloor.Walks(room, door.Spot), Is.True, "a cat walks to the chair");
            Assert.That(RoomFloor.Walks(room, door.Arrival), Is.True, "and steps off on to the ground");
            Assert.That(door.InReach(door.Arrival), Is.False, "off the chair, or it would ride straight back");
            Assert.That(PropPlacement.Problems(room), Is.Empty);
            Assert.That(RoomFloor.Problems(room), Is.Empty);
        });
    }

    [Test]
    public void TheChair_HasADesign() =>
        Assert.Multiple(() =>
        {
            Assert.That(PropKinds.All, Does.Contain(PropKinds.ChairliftChair));
            Assert.That(Content.PropDesignList.Select(design => design.Kind), Does.Contain(PropKinds.ChairliftChair));
        });
}
