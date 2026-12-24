using System.Text.Json;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// Peakside Village's Lodge: its drawn door is a real door now, into the Peakside Lodge (a log lodge with a fireplace, a
/// cuckoo clock, game tables, and a hole through the floor to the ice to fish in), whose stairs climb to the Lodge Loft
/// under the roof (more game tables among old sofas, trunks and boxes). Both are rooms of their own, off the island map,
/// as richly decorated as the rooms round them.
/// </summary>
public sealed class PeaksideLodgeTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Village = "peakside-village";
    private const string Lodge = "peakside-lodge";
    private const string Loft = "lodge-loft";

    private static readonly string[] Rooms = [Lodge, Loft];

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    private static RoomDefinition Room(string id) => Layout(id).ToDefinition(id);

    private static readonly string[] NewKinds =
    [
        PropKinds.LodgeSofaPurple, PropKinds.LodgeSofaOrange, PropKinds.LodgeWingChair, PropKinds.LodgeCocoaTable,
        PropKinds.LodgeFishingGear, PropKinds.LodgeIceChest, PropKinds.LodgeSkiRack, PropKinds.LodgeStairs,
        PropKinds.LoftStairwell, PropKinds.LoftSofaRed, PropKinds.LoftSofaBlue, PropKinds.LoftRockingHorse,
        PropKinds.LoftTrunks, PropKinds.LoftBoxes, PropKinds.LoftClothTable,
    ];

    [TestCase(Village, Lodge, Lodge, Village)]
    [TestCase(Lodge, Village, Village, Lodge)]
    [TestCase(Lodge, Loft, Loft, Lodge)]
    [TestCase(Loft, Lodge, Lodge, Loft)]
    public void EachDoor_LeadsToADoorThatLeadsBack(string room, string door, string toRoom, string toDoor)
    {
        var there = Layout(room).Doors.Single(d => d.Id == door);
        var back = Layout(toRoom).Doors.Single(d => d.Id == toDoor);

        Assert.Multiple(() =>
        {
            Assert.That((there.ToRoom, there.ToDoor), Is.EqualTo((toRoom, toDoor)));
            Assert.That((back.ToRoom, back.ToDoor), Is.EqualTo((room, door)));
        });
    }

    [TestCaseSource(nameof(Rooms))]
    public void TheRoom_IsARoomOfItsOwn_NotOnTheIslandMapOrInTheOpenWorld(string id) =>
        Assert.Multiple(() =>
        {
            Assert.That(Layout(id).Place, Is.Null);
            Assert.That(IslandMap.Places.Select(place => place.Room), Does.Not.Contain(id));
        });

    [TestCase(Lodge)]
    [TestCase(Loft)]
    [TestCase(Village)]
    public void ACat_CanWalkFromTheSpawnToEveryDoorAndBack(string id) =>
        Assert.That(RoomFloor.Problems(Room(id)), Is.Empty);

    [TestCase(Lodge)]
    [TestCase(Loft)]
    [TestCase(Village)]
    public void TheProps_KeepThePlacementRules(string id) =>
        Assert.That(PropPlacement.Problems(Room(id)), Is.Empty);

    [TestCase(Lodge)]
    [TestCase(Loft)]
    [TestCase(Village)]
    public void TheBackdrop_KeepsClearOfTheWalksAndTheProps(string id) =>
        Assert.Multiple(() =>
        {
            Assert.That(BackdropClearance.Problems(id, Layout(id), Look(id).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.InsideProps(id, Layout(id), Look(id).Backdrop.Parts), Is.Empty);
        });

    [TestCaseSource(nameof(Rooms))]
    public void TheRoom_HasNothingInItsBackWall(string id) =>
        Assert.That(BackdropClearance.InsideTheBackWall(id, Layout(id), Look(id).Backdrop.Parts), Is.Empty);

    [TestCaseSource(nameof(Rooms))]
    public void TheRoom_IsRichlyDecorated_Indoors_WithPaintersOfItsOwn(string id) =>
        Assert.Multiple(() =>
        {
            Assert.That(Look(id).Backdrop.Parts, Has.Count.GreaterThanOrEqualTo(100), "its scenery is thin");
            Assert.That(Layout(id).Props, Has.Count.GreaterThanOrEqualTo(18), "it has little in it");
            Assert.That(Look(id).OpenLandscape, Is.Not.True, "indoors, with its back wall");
            Assert.That(Content.PainterList.Any(p => p.Id == Look(id).Floor?.Painter && p.Surface == PaintSurfaces.Floor), Is.True, "its floor has a painter of its own in the file");
            Assert.That(Content.PainterList.Any(p => p.Id == Look(id).Wall?.Painter && p.Surface == PaintSurfaces.Wall), Is.True, "its wall has a painter of its own in the file");
        });

    /// <summary>Something to do in both rooms: Paw Four at the Lodge's three tables and the Loft's five.</summary>
    [TestCase(Lodge, 3)]
    [TestCase(Loft, 5)]
    public void TheRoom_HasPawFourTables(string id, int tables) =>
        Assert.That(Room(id).GameTables, Is.EqualTo(tables));

    /// <summary>The door is where the Lodge's own door is drawn: at the foot of its porch steps, which it stands in front of.</summary>
    [Test]
    public void TheVillagesLodge_HasARealDoorAtTheFootOfItsPorchSteps_InTheOpenWorld()
    {
        var village = Room(Village);
        var door = village.GetDoor(Lodge);
        var steps = village.Props.Single(prop => prop.Kind == PropKinds.Village2PorchSteps);

        Assert.Multiple(() =>
        {
            Assert.That(Layout(Village).Place, Is.Not.Null, "the village is a room of the open world");
            Assert.That((door.Hatch, door.Stairs), Is.EqualTo(((DoorHatch?)null, false)), "walked onto like any door, with its mat and its keyboard button");
            Assert.That(door.Edge, Is.EqualTo(RoomEdge.North));
            Assert.That(door.Spot.X, Is.EqualTo(steps.Spot.X).Within(1e-9), "straight in front of the steps up to the Lodge's door");
            Assert.That(steps.Spot.Z - door.Spot.Z, Is.InRange(0.6, 1.25), "just past the foot of the steps");
            Assert.That(PropPlacement.BuildingOf(village, door), Is.EqualTo(steps), "the porch steps are the way into the building");
            Assert.That(RoomFloor.Walks(village, door.Spot), Is.True);
            Assert.That(Layout(Village).Doors.Select(d => d.Id), Is.EqualTo(new[] { Lodge }), "the Phones building and the back door still lead nowhere");
        });
    }

    /// <summary>The village is drawn as it was: the door is all that changed (its look and its props).</summary>
    [Test]
    public void TheVillage_KeepsItsLook_AndItsProps()
    {
        var look = Look(Village);
        var layout = Layout(Village);

        Assert.Multiple(() =>
        {
            Assert.That(look.Floor?.Painter, Is.EqualTo("shore-village"));
            Assert.That(look.Backdrop.Parts.Count(part => part.Model == "ski-lodge"), Is.EqualTo(1));
            Assert.That(layout.Props, Has.Count.EqualTo(36));
        });
    }

    [Test]
    public void TheLodge_HasItsDoorOutOnTheLeftWall_ItsFireplaceOnTheRight_AndItsStairsUpAtTheBackRight()
    {
        var lodge = Room(Lodge);
        var outside = lodge.GetDoor(Village);
        var up = lodge.GetDoor(Loft);

        Assert.Multiple(() =>
        {
            Assert.That(outside.Edge, Is.EqualTo(RoomEdge.West), "the door out is in the left wall, as in the reference");
            Assert.That(outside.Spot.Z, Is.LessThan(0), "towards the front");
            Assert.That((outside.Hatch, outside.Stairs), Is.EqualTo(((DoorHatch?)null, false)));
            Assert.That(PropPlacement.BuildingOf(lodge, outside), Is.Null, "the door is drawn in the wall, no prop stands over it");
            Assert.That(up.Hatch?.Kind, Is.EqualTo(PropKinds.LodgeStairs));
            Assert.That(up.Stairs, Is.True, "its keyboard button takes the stairs");
            Assert.That(up.Spot.X, Is.GreaterThan(lodge.Width / 4), "in the back right");
            Assert.That(RoomFloor.Walks(lodge, up.Spot), Is.True, "a cat stands at the stairs' foot");
            Assert.That(RoomFloor.Walks(lodge, new Position(up.Spot.X, up.Spot.Z + 1.2)), Is.False, "the stairs themselves");
            // The fire flickers: flame colours that step in the right wall.
            Assert.That(Look(Lodge).Backdrop.Parts.Count(part => part.Cycle is { Count: > 1 } && part.At[0] > lodge.Width / 2), Is.GreaterThanOrEqualTo(5));
            // The cuckoo clock's time board shows the viewer's own time, on the left wall.
            Assert.That(Look(Lodge).Backdrop.Parts.Count(part => part.Show == "time" && part.At[0] < (-lodge.Width / 2) + 0.5), Is.EqualTo(1));
        });
    }

    /// <summary>The hole through the floor is the Lodge's pond: cats fish in it as at any pond, and take a rod from the rack behind it.</summary>
    [Test]
    public void TheLodgesFishingHole_IsAPondToFishIn_WithARodRackBesideIt()
    {
        var lodge = Room(Lodge);
        var pond = lodge.Pond;
        var kinds = lodge.Props.Select(prop => prop.Kind).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(pond, Is.Not.Null);
            Assert.That(pond?.Radius, Is.InRange(0.6, 1.0), "a hole cut in the ice, not a lake");
            Assert.That(lodge.Props.Count(prop => prop.Kind == PropKinds.RodRack && pond is not null && prop.Spot.DistanceTo(pond.Center) <= pond.Radius + Pond.Reach + 2.5), Is.EqualTo(1));
            Assert.That(kinds, Is.SupersetOf(new[] { PropKinds.LodgeFishingGear, PropKinds.LodgeIceChest }));
        });
    }

    [Test]
    public void TheLodge_HasItsSofasAlongTheBack_AndTheWingChairByTheFire()
    {
        var lodge = Room(Lodge);
        var kinds = lodge.Props.Select(prop => prop.Kind).ToList();
        var purple = lodge.Props.Single(prop => prop.Kind == PropKinds.LodgeSofaPurple);
        var orange = lodge.Props.Single(prop => prop.Kind == PropKinds.LodgeSofaOrange);
        var chair = lodge.Props.Single(prop => prop.Kind == PropKinds.LodgeWingChair);

        Assert.Multiple(() =>
        {
            Assert.That(kinds, Is.SupersetOf(new[] { PropKinds.LodgeCocoaTable, PropKinds.FireWoodPile, PropKinds.LodgeSkiRack, PropKinds.Bookshelf }));
            Assert.That(new[] { purple.Spot.Z, orange.Spot.Z }, Has.All.GreaterThan(lodge.Depth / 4), "along the back wall");
            Assert.That(purple.Spot.X, Is.LessThan(orange.Spot.X), "the purple one on the left");
            Assert.That((chair.Spot.X, chair.Spot.Z), Is.EqualTo((7.0, -4.3)), "at the front right, by the fire");
        });
    }

    [Test]
    public void TheLoft_HasItsStairsDownThroughTheFloor_OldSofasOnTheLeft_AndTheRockingHorseAtTheFrontRight()
    {
        var loft = Room(Loft);
        var down = loft.GetDoor(Lodge);
        var kinds = loft.Props.Select(prop => prop.Kind).ToList();
        var horse = loft.Props.Single(prop => prop.Kind == PropKinds.LoftRockingHorse);

        Assert.Multiple(() =>
        {
            Assert.That(down.Hatch?.Kind, Is.EqualTo(PropKinds.LoftStairwell));
            Assert.That(down.Stairs, Is.True);
            Assert.That(down.Spot.X, Is.GreaterThan(0), "right of the middle");
            Assert.That(RoomFloor.Walks(loft, down.Spot), Is.True);
            Assert.That(RoomFloor.Walks(loft, new Position(down.Spot.X, down.Spot.Z + 1.0)), Is.False, "cats don't walk down the opening");
            Assert.That(kinds, Is.SupersetOf(new[] { PropKinds.LoftSofaRed, PropKinds.LoftSofaBlue, PropKinds.LoftTrunks, PropKinds.LoftBoxes, PropKinds.LoftClothTable, PropKinds.LoungeFloorLamp }));
            Assert.That(loft.Props.Where(prop => prop.Kind is PropKinds.LoftSofaRed or PropKinds.LoftSofaBlue).Select(prop => prop.Spot.X), Has.All.LessThan(0), "on the left");
            Assert.That((horse.Spot.X > 0, horse.Spot.Z < 0), Is.EqualTo((true, true)), "at the front right");
        });
    }

    /// <summary>A kind goes in both files, drawn the same, and inside the circle placement keeps clear.</summary>
    [Test]
    public void TheNewDesigns_AreInBothFiles_AndDrawInsideTheirSize()
    {
        var starting = PropDesignSeeder.Starting().ToDictionary(d => d.Kind);
        static string Text<T>(T value) => JsonSerializer.Serialize(value, ContentFile.Json);

        Assert.Multiple(() =>
        {
            foreach (var kind in NewKinds)
            {
                var drafted = Content.PropDesignList.SingleOrDefault(d => d.Kind == kind);
                Assert.That(drafted, Is.Not.Null, kind);
                Assert.That(starting.ContainsKey(kind), Is.True, kind);
                Assert.That(PropKinds.All, Does.Contain(kind));
                if (drafted is null || !starting.ContainsKey(kind))
                {
                    continue;
                }

                Assert.That(drafted.Size, Is.EqualTo(starting[kind].Size), kind);
                Assert.That(Text(drafted.Parts), Is.EqualTo(Text(starting[kind].Parts)), kind);
                Assert.That(drafted.Parts.Select(ReachOf), Has.All.LessThanOrEqualTo(drafted.Size + 1e-6), kind);
            }
        });
    }

    private static double ReachOf(PropPart part)
    {
        var tilted = part.Turn is { Length: > 0 } turn && (turn[0] != 0 || (turn.Length > 2 && turn[2] != 0));
        var width = part.Width ?? 0;
        var height = part.Height ?? 0;
        var depth = part.Depth ?? 0;
        var diameter = part.Diameter ?? 0;
        var reach = part.Shape switch
        {
            "box" => tilted ? Math.Sqrt((width * width) + (height * height) + (depth * depth)) / 2 : Math.Sqrt((width * width) + (depth * depth)) / 2,
            "cylinder" => tilted ? Math.Sqrt((diameter * diameter) + (height * height)) / 2 : diameter / 2,
            _ => diameter / 2,
        };
        var outline = part.Outlined == false ? 0 : 0.05;
        return Math.Sqrt((part.At[0] * part.At[0]) + (part.At[2] * part.At[2])) + reach + outline;
    }
}
