using System.Text.Json;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The Beach's lighthouse: its drawn door is a real door now, into the Lighthouse, the hall at the foot of the tower (a
/// stage with instruments, chairs facing it, a salvage-and-sea collection round the walls), whose spiral stairs climb to the
/// Beacon, the open deck on the roof round the great lamp. Both are rooms of their own, off the island map, as richly
/// decorated as the rooms round them.
/// </summary>
public sealed class LighthouseTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Hall = "lighthouse-inside";
    private const string Deck = "lighthouse-beacon";

    private static readonly string[] Rooms = [Hall, Deck];

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    private static RoomDefinition Room(string id) => Layout(id).ToDefinition(id);

    private static readonly string[] NewKinds =
    [
        PropKinds.LighthouseStage, PropKinds.LighthouseChairs, PropKinds.LighthouseShipsWheel, PropKinds.LighthouseBottleCrate,
        PropKinds.LighthouseSaleCrate, PropKinds.HarbourBuoyGreen, PropKinds.HarbourBuoyRed, PropKinds.LighthouseChartTable,
        PropKinds.LighthouseRopeCoil, PropKinds.LighthouseCoatStand, PropKinds.LighthouseSpiralStairs,
        PropKinds.BeaconLanternRoom, PropKinds.BeaconTelescope, PropKinds.BeaconControlPanel, PropKinds.BeaconDeckHatch,
        PropKinds.BeaconSwitchPlate, PropKinds.BeaconFogHorn, PropKinds.BeaconBulbCrate, PropKinds.BeaconOilCans,
        PropKinds.BeaconAnemometer, PropKinds.BeaconStairwell, PropKinds.BeaconJetpack,
    ];

    [TestCase("beach", Hall, Hall, "beach")]
    [TestCase(Hall, "beach", "beach", Hall)]
    [TestCase(Hall, Deck, Deck, Hall)]
    [TestCase(Deck, Hall, Hall, Deck)]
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

    [TestCase(Hall)]
    [TestCase(Deck)]
    [TestCase("beach")]
    public void ACat_CanWalkFromTheSpawnToEveryDoorAndBack(string id) =>
        Assert.That(RoomFloor.Problems(Room(id)), Is.Empty);

    [TestCase(Hall)]
    [TestCase(Deck)]
    [TestCase("beach")]
    public void TheProps_KeepThePlacementRules(string id) =>
        Assert.That(PropPlacement.Problems(Room(id)), Is.Empty);

    [TestCase(Hall)]
    [TestCase(Deck)]
    [TestCase("beach")]
    public void TheBackdrop_KeepsClearOfTheWalksAndTheProps(string id) =>
        Assert.Multiple(() =>
        {
            Assert.That(BackdropClearance.Problems(id, Layout(id), Look(id).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.InsideProps(id, Layout(id), Look(id).Backdrop.Parts), Is.Empty);
        });

    [Test]
    public void TheHall_HasNothingInItsBackWall() =>
        Assert.That(BackdropClearance.InsideTheBackWall(Hall, Layout(Hall), Look(Hall).Backdrop.Parts), Is.Empty);

    [TestCaseSource(nameof(Rooms))]
    public void TheRoom_IsRichlyDecorated_LikeTheRoomsRoundIt(string id) =>
        Assert.Multiple(() =>
        {
            Assert.That(Look(id).Backdrop.Parts, Has.Count.GreaterThanOrEqualTo(100), "its scenery is thin");
            Assert.That(Layout(id).Props, Has.Count.GreaterThanOrEqualTo(20), "it has little in it");
            Assert.That(Content.PainterList.Any(p => p.Id == Look(id).Floor?.Painter && p.Surface == PaintSurfaces.Floor), Is.True, "its floor has a painter of its own in the file");
        });

    /// <summary>The door is where the lighthouse's own door is drawn: at the foot of its steps, in front of the tower, which cats now walk round.</summary>
    [Test]
    public void TheBeachsLighthouse_HasARealDoorAtTheFootOfItsDrawnDoor_InTheOpenWorld()
    {
        var beach = Room("beach");
        var door = beach.GetDoor(Hall);
        var lighthouse = beach.Props.Single(prop => prop.Kind == PropKinds.Beach2Lighthouse);

        Assert.Multiple(() =>
        {
            Assert.That(Layout("beach").Place, Is.Not.Null, "the beach is a room of the open world");
            Assert.That(door.Hatch, Is.Null, "walked onto like any door, with its mat and its keyboard button");
            Assert.That(door.Stairs, Is.False);
            Assert.That(door.Spot.X, Is.EqualTo(lighthouse.Spot.X).Within(1e-9), "straight in front of the lighthouse's door");
            // The design's steps reach 4.24 m in front of the tower's middle: the mat lies just past them.
            Assert.That(lighthouse.Spot.Z - door.Spot.Z, Is.InRange(4.3, 5.2));
            Assert.That(PropPlacement.BuildingOf(beach, door), Is.EqualTo(lighthouse), "the lighthouse is the building the door leads into");
            Assert.That(lighthouse.Block, Is.GreaterThan(3), "cats walk round the tower, not through it");
            Assert.That(RoomFloor.Walks(beach, door.Spot), Is.True);
            Assert.That(RoomFloor.Walks(beach, lighthouse.Spot), Is.False);
            Assert.That(Layout("beach").Doors.Select(d => d.Id), Is.EqualTo(new[] { Hall }), "no other door on the beach");
        });
    }

    [Test]
    public void TheHall_HasAStageWithInstruments_ChairsFacingIt_AndTheSalvageAndSeaCollection()
    {
        var props = Layout(Hall).Props;
        var kinds = props.Select(prop => prop.Kind).ToList();
        var stage = props.Single(prop => prop.Kind == PropKinds.LighthouseStage);

        Assert.Multiple(() =>
        {
            Assert.That(kinds, Is.SupersetOf(new[]
            {
                PropKinds.LighthouseStage, PropKinds.Piano, PropKinds.SpeakerStack, PropKinds.LighthouseChairs, PropKinds.LighthouseShipsWheel,
                PropKinds.LighthouseBottleCrate, PropKinds.LighthouseSaleCrate, PropKinds.HarbourBuoyGreen, PropKinds.HarbourBuoyRed,
                PropKinds.LighthouseChartTable, PropKinds.LighthouseRopeCoil, PropKinds.Dock2LifeRing, PropKinds.Mine2Lantern, PropKinds.Beach2Crate, PropKinds.FishBarrel,
            }));
            Assert.That(stage.Block, Is.GreaterThan(0), "cats walk round the stage");
            Assert.That(kinds.Count(kind => kind == PropKinds.SpeakerStack), Is.EqualTo(2), "a speaker either side of the stage");
            Assert.That(props.Where(prop => prop.Kind == PropKinds.LighthouseChairs).Select(chairs => Apart(chairs.Facing, Bearing(chairs.Spot, stage.Spot) + Math.PI)), Has.All.LessThan(0.8), "the chairs face the stage");
            Assert.That(Look(Hall).OpenLandscape, Is.Not.True, "indoors, with its back wall");
            Assert.That(Content.PainterList.Any(p => p.Id == Look(Hall).Wall?.Painter && p.Surface == PaintSurfaces.Wall), Is.True, "its wall has a painter of its own in the file");
        });
    }

    /// <summary>The spiral stairs are the hall's way up: a door at their foot, drawn as the stairs themselves, which cats walk round.</summary>
    [Test]
    public void TheHallsSpiralStairs_AreItsStairsUpToTheBeacon_AndCatsWalkRoundThem()
    {
        var hall = Room(Hall);
        var up = hall.GetDoor(Deck);
        var outside = hall.GetDoor("beach");

        Assert.Multiple(() =>
        {
            Assert.That(up.Hatch?.Kind, Is.EqualTo(PropKinds.LighthouseSpiralStairs));
            Assert.That(up.Stairs, Is.True, "its keyboard button takes the stairs");
            Assert.That(RoomFloor.Walks(hall, up.Spot), Is.True, "a cat stands at their foot");
            Assert.That(RoomFloor.Walks(hall, new Position(up.Spot.X + 0.45, up.Spot.Z + 1.55)), Is.False, "the stairs' column");
            Assert.That(outside.Edge, Is.EqualTo(RoomEdge.North), "a doorway in the back wall");
            Assert.That((outside.Hatch, outside.Stairs), Is.EqualTo(((DoorHatch?)null, false)));
        });
    }

    [Test]
    public void TheBeacon_IsAnOpenDeckRoundItsLamp_WithTheStairwellDown_AndGullsRoundIt()
    {
        var deck = Room(Deck);
        var down = deck.GetDoor(Hall);
        var lamp = deck.Props.Single(prop => prop.Kind == PropKinds.BeaconLanternRoom);
        var kinds = deck.Props.Select(prop => prop.Kind).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(down.Hatch?.Kind, Is.EqualTo(PropKinds.BeaconStairwell));
            Assert.That(down.Stairs, Is.True);
            Assert.That(RoomFloor.Walks(deck, down.Spot), Is.True);
            Assert.That(RoomFloor.Walks(deck, new Position(down.Spot.X, down.Spot.Z + 1.25)), Is.False, "cats don't walk down the opening");
            Assert.That(lamp.Block, Is.GreaterThan(2), "cats walk round the lantern room");
            Assert.That(lamp.Spot.DistanceTo(new Position(0, 0)), Is.LessThan(2), "in the middle of the deck");
            Assert.That(kinds, Is.SupersetOf(new[] { PropKinds.BeaconTelescope, PropKinds.BeaconControlPanel, PropKinds.BeaconDeckHatch, PropKinds.BeaconSwitchPlate, PropKinds.Beach2Crate }));
            Assert.That(Look(Deck).OpenLandscape, Is.True, "a rooftop: open sky, no back wall");
            Assert.That(Look(Deck).Wildlife, Is.EqualTo("gulls"));
            Assert.That(Content.WildlifeList.Select(w => w.Id), Does.Contain("gulls"));
            Assert.That(LookRecipes.WildlifeProblems("gulls", Content.WildlifeList.Single(w => w.Id == "gulls").Parts, Content.WildlifeList.Single(w => w.Id == "gulls").Motion), Is.Empty);
            Assert.That(Look(Deck).Backdrop.Parts.Count(part => part.Colour == "#fbfdff"), Is.GreaterThan(0), "snow lying about");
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

    /// <summary>The bearing from <paramref name="from"/> to <paramref name="to"/> as a prop's facing counts it (0 faces the front, -z).</summary>
    private static double Bearing(Position from, Position to) => Math.Atan2(to.X - from.X, to.Z - from.Z);

    /// <summary>How far apart two headings are, the short way round, in radians (0 to pi).</summary>
    private static double Apart(double a, double b)
    {
        var turn = Math.IEEERemainder(a - b, 2 * Math.PI);
        return Math.Abs(turn);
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
