using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// Tusk's ice cave: its way in is a cave mouth at the Frost Pavilion's left, sealed to every cat without the snow gem; inside
/// is an icy cavern with the ice dais where the fight against Tusk starts. Both go live in one publish (draft content).
/// </summary>
public sealed class TuskCaveTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Cave = "tusk-cave";
    private const string Pavilion = "snow-dojo";

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    private static RoomDefinition Room(string id) => Layout(id).ToDefinition(id);

    [Test]
    public void TheCaveMouth_AtThePavilionsLeft_LeadsToTheCave_AndBack()
    {
        var mouth = Room(Pavilion).GetDoor(Cave);
        var back = Room(Cave).GetDoor(Pavilion);

        Assert.Multiple(() =>
        {
            Assert.That((mouth.ToRoom, mouth.ToDoor, back.ToRoom, back.ToDoor), Is.EqualTo((Cave, Pavilion, Pavilion, Cave)));
            Assert.That(mouth.Edge, Is.EqualTo(RoomEdge.West), "on the left");
            Assert.That(mouth.Hatch?.Kind, Is.EqualTo(PropKinds.SnowCaveMouth), "drawn as an icy rock cave mouth");
            Assert.That(PropKinds.All, Does.Contain(PropKinds.SnowCaveMouth));
        });
    }

    [Test]
    public void OnlyCatsHoldingTheSnowGem_GetIn_AndTheWayBackAsksWhatThePavilionAsks()
    {
        var rooms = Content.RoomList.Select(room => room.Layout.ToDefinition(room.Id)).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(Room(Pavilion).GetDoor(Cave).Requires, Is.EqualTo(DoorRequirement.SnowGem));
            Assert.That(Room(Cave).Doors.Select(door => door.Requires), Has.All.EqualTo(DoorRequirement.Ninja), "the Pavilion is sealed to all but ninjas at every door into it; every cat holding the gem is one");
            Assert.That(DoorGates.ToEnter(rooms, Cave), Is.EqualTo(DoorRequirement.SnowGem));
            Assert.That(DoorGates.Problems(rooms), Is.Empty);
            Assert.That(Layout(Cave).Place, Is.Null, "reached only by its door");
        });
    }

    [Test]
    public void TheCave_IsACaveOfIce_WithOnePlaceToStartTheFight()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Look(Cave).Cave, Is.True);
            Assert.That(Room(Cave).TuskTables, Is.EqualTo(1));
            Assert.That(Content.RoomList.Where(room => room.Layout.ToDefinition(room.Id).TuskTables > 0).Select(room => room.Id), Is.EqualTo(new[] { Cave }));
            Assert.That(Room(Cave).SnowTables, Is.Zero);
        });
    }

    [Test]
    public void TheCave_IsRichlyDecorated() =>
        Assert.Multiple(() =>
        {
            Assert.That(Look(Cave).Backdrop.Parts, Has.Count.GreaterThanOrEqualTo(100), "its scenery is thin");
            Assert.That(Layout(Cave).Props, Has.Count.GreaterThanOrEqualTo(20), "it has little in it");
            Assert.That(Content.PainterList.Any(p => p.Id == Look(Cave).Floor?.Painter && p.Surface == PaintSurfaces.Floor), Is.True, "its floor has a painter of its own");
            Assert.That(Content.PropDesignList.Select(d => d.Kind), Is.SupersetOf(new[] { PropKinds.TuskTable, PropKinds.TuskIcePillar, PropKinds.TuskArch, PropKinds.SnowCaveMouth }));
        });

    [TestCase(Cave)]
    [TestCase(Pavilion)]
    public void ACat_CanWalkFromTheSpawnToEveryDoorAndBack(string id) =>
        Assert.That(RoomFloor.Problems(Room(id)), Is.Empty);

    [TestCase(Cave)]
    [TestCase(Pavilion)]
    public void TheProps_KeepThePlacementRules(string id) =>
        Assert.That(PropPlacement.Problems(Room(id)), Is.Empty);

    [Test]
    public void TheCavesBackdrop_KeepsClearOfTheWalksAndTheProps_AndOffTheFloorBelowCatsHeads() =>
        Assert.Multiple(() =>
        {
            Assert.That(BackdropClearance.Problems(Cave, Layout(Cave), Look(Cave).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.InsideProps(Cave, Layout(Cave), Look(Cave).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.LowPartsOverTheFloor(Cave, Layout(Cave), Look(Cave).Backdrop.Parts), Is.Empty);
        });
}
