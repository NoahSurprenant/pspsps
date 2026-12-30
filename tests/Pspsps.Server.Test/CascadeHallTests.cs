using System.Text.Json;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The water dojo: the Cascade Hall, a round platform of shallow water in a cavern of falls, north of the Dojo, entered over a rope bridge, with three tables
/// of Cascade Run (for two, three and four cats) on stone slabs round a water emblem, and the Sensei's dais up steps at the back. Only ninjas get in, and only through the Dojo's water door, the
/// painted panel on its back wall, sealed to every other cat.
/// </summary>
public sealed class CascadeHallTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Hall = "water-dojo";
    private const string Dojo = "dojo";

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    private static RoomDefinition Room(string id) => Layout(id).ToDefinition(id);

    private static readonly string[] NewKinds =
    [
        PropKinds.CascadeTable2, PropKinds.CascadeTable3, PropKinds.CascadeTable4, PropKinds.WaterSenseiDais, PropKinds.WaterGong,
        PropKinds.WaterLantern, PropKinds.WaterReeds, PropKinds.WaterFountain, PropKinds.WaterRocks, PropKinds.WaterBanner,
        PropKinds.WaterCatStatue, PropKinds.WaterScoreBoard, PropKinds.WaterUmbrella, PropKinds.DojoWaterBasin,
        PropKinds.WaterCaveDais, PropKinds.WaterDiverStatue, PropKinds.WaterNinjaStatue, PropKinds.WaterCaveLantern,
        PropKinds.WaterLegendTablet, PropKinds.WaterRulesTablet, PropKinds.WaterCrystals, PropKinds.WaterNetCat, PropKinds.WaterKoiCat,
    ];

    [Test]
    public void TheSensei_SitsOnTheDaisUnderTheTorii_InTheHall() =>
        Assert.That((Room(Hall).HasWaterSensei, Room(Dojo).HasWaterSensei, Room(Hall).HasFireSensei), Is.EqualTo((true, false, false)));

    [TestCase(Dojo, Hall, Hall, Dojo)]
    [TestCase(Hall, Dojo, Dojo, Hall)]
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

    /// <summary>The one way in, the Dojo's water door, is sealed to all but ninjas, so the hall is; its way back is open to every cat.</summary>
    [Test]
    public void TheOnlyWayIn_IsTheDojosWaterDoor_SealedToAllButNinjas_AndTheWayOutIsOpen()
    {
        var rooms = Content.RoomList.Select(room => room.Layout.ToDefinition(room.Id)).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(rooms.Where(room => room.Doors.Any(door => door.ToRoom == Hall)).Select(room => room.Id), Is.EqualTo(new[] { Dojo }));
            Assert.That(Layout(Dojo).Doors.Count(door => door.ToRoom == Hall), Is.EqualTo(1));
            Assert.That(Layout(Hall).Doors.Select(door => door.ToRoom), Is.EqualTo(new[] { Dojo }));
            Assert.That(Room(Dojo).GetDoor(Hall).Requires, Is.EqualTo(DoorRequirement.Ninja));
            Assert.That(Room(Hall).Doors.Select(door => door.Requires), Has.All.Null);
            Assert.That(DoorGates.ToEnter(rooms, Hall), Is.EqualTo(DoorRequirement.Ninja));
            Assert.That(DoorGates.Problems(rooms), Is.Empty);
        });
    }

    [Test]
    public void TheHall_IsACavernOfItsOwn_NotOnTheIslandMap() =>
        Assert.Multiple(() =>
        {
            Assert.That(Layout(Hall).Name, Is.EqualTo("Cascade Hall"));
            Assert.That(Layout(Hall).Place, Is.Null, "reached only by its door: a sealed room can't be in the open world");
            Assert.That(IslandMap.Places.Select(place => place.Room), Does.Not.Contain(Hall));
            Assert.That(Look(Hall).Cave, Is.True, "a cavern behind the falls");
            Assert.That(Look(Hall).OpenLandscape, Is.Not.True);
        });

    /// <summary>
    /// A live room's painter that keeps its id is replaced at import, while the room's look changes only when it is published:
    /// the cavern's floor has a painter of its own, which no other look uses, and the terrace's floor painter stays as it was for
    /// the live room until then.
    /// </summary>
    [Test]
    public void TheCavernsFloor_HasANewPainterOfItsOwn_AndTheTerracesStays()
    {
        var painter = Look(Hall).Floor?.Painter;

        Assert.Multiple(() =>
        {
            Assert.That(painter, Is.EqualTo("cascade-pool-floor"));
            Assert.That(Content.AllLooks.Where(look => look.Look.Floor?.Painter == painter || look.Look.Wall?.Painter == painter).Select(look => look.Id), Is.EqualTo(new[] { Hall }));
            Assert.That(Content.PainterList.Select(p => p.Id), Does.Contain("cascade-floor"), "the live terrace's floor");
        });
    }

    /// <summary>The floor is the round platform and the start of the bridge; the water spills over its front into the dark.</summary>
    [Test]
    public void NoWalk_CrossesTheDrop_AndACatCanGetToEveryTableAndToTheSensei()
    {
        var room = Room(Hall);
        var places = room.Props.Where(prop => RoomDefinition.WaterTableSeats(prop.Kind) > 0 || prop.Kind == PropKinds.WaterCaveDais).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(ShapedFloor.WalksOnAir(room, Look(Hall)), Is.Empty, "cats walk on air here");
            Assert.That(ShapedFloor.Cut(room, Look(Hall)), Is.GreaterThan(60), "the floor is not the whole rectangle");
            Assert.That(ShapedFloor.OutOfReach(room, places), Is.Empty);
        });
    }

    [TestCase(Hall)]
    [TestCase(Dojo)]
    public void ACat_CanWalkFromTheSpawnToEveryDoorAndBack(string id) =>
        Assert.That(RoomFloor.Problems(Room(id)), Is.Empty);

    [TestCase(Hall)]
    [TestCase(Dojo)]
    public void TheProps_KeepThePlacementRules(string id) =>
        Assert.That(PropPlacement.Problems(Room(id)), Is.Empty);

    [Test]
    public void TheHallsBackdrop_KeepsClearOfTheWalksAndTheProps_AndOffTheFloorBelowCatsHeads() =>
        Assert.Multiple(() =>
        {
            Assert.That(BackdropClearance.Problems(Hall, Layout(Hall), Look(Hall).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.InsideProps(Hall, Layout(Hall), Look(Hall).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.LowPartsOverTheFloor(Hall, Layout(Hall), Look(Hall).Backdrop.Parts), Is.Empty);
        });

    [Test]
    public void TheHall_IsRichlyDecorated_LikeTheEmberHall() =>
        Assert.Multiple(() =>
        {
            Assert.That(Look(Hall).Backdrop.Parts, Has.Count.GreaterThanOrEqualTo(150), "its scenery is thin");
            Assert.That(Layout(Hall).Props, Has.Count.GreaterThanOrEqualTo(20), "it has little in it");
            Assert.That(Content.PainterList.Any(p => p.Id == Look(Hall).Floor?.Painter && p.Surface == PaintSurfaces.Floor), Is.True, "its floor has a painter of its own in the file");
        });

    /// <summary>
    /// A table each for two, three and four cats, left, front and right of the emblem in that order (the server numbers them so:
    /// RoomDefinition.WaterTables), each solid where its table stands so cats walk round it; the Sensei's dais at the back under its
    /// gate, nobody on it yet, a bronze statue either side of it (a cat with a landing net left, one riding a koi right), a glowing lantern each side of
    /// its steps, and a tablet on each side wall.
    /// </summary>
    [Test]
    public void TheHall_HasATableOfCascadeRunForTwoThreeAndFour_AndTheSenseisDaisAtTheBack()
    {
        var hall = Room(Hall);
        var tables = hall.Props.Where(prop => RoomDefinition.WaterTableSeats(prop.Kind) > 0).ToList();
        var dais = hall.Props.Single(prop => prop.Kind == PropKinds.WaterCaveDais);
        var fisher = hall.Props.Single(prop => prop.Kind == PropKinds.WaterNetCat);
        var rider = hall.Props.Single(prop => prop.Kind == PropKinds.WaterKoiCat);
        var lanterns = hall.Props.Where(prop => prop.Kind == PropKinds.WaterCaveLantern).ToList();
        var legend = hall.Props.Single(prop => prop.Kind == PropKinds.WaterLegendTablet);
        var rules = hall.Props.Single(prop => prop.Kind == PropKinds.WaterRulesTablet);

        Assert.Multiple(() =>
        {
            Assert.That(hall.WaterTables, Is.EqualTo(new[] { 2, 3, 4 }));
            Assert.That(hall.FireTables, Is.Empty);
            Assert.That(tables.Select(table => table.Spot.X), Is.Ordered.Ascending, "left to right");
            Assert.That(tables.Select(table => table.Block), Has.All.GreaterThan(0.5));
            Assert.That(dais.Spot.Z, Is.GreaterThan(tables.Max(table => table.Spot.Z) + 3), "behind the tables");
            Assert.That(dais.Block, Is.GreaterThan(1), "cats walk round the dais");
            Assert.That((fisher.Spot.X < 0, rider.Spot.X > 0), Is.EqualTo((true, true)), "the cat with the net left, the one on the koi right");
            Assert.That(new[] { fisher, rider }.Select(statue => Math.Abs(statue.Spot.Z - dais.Spot.Z)), Has.All.LessThan(1.5), "beside the dais");
            Assert.That(lanterns.Select(lantern => Math.Sign(lantern.Spot.X)), Is.EquivalentTo(new[] { -1, 1 }));
            Assert.That(lanterns.Select(lantern => lantern.Spot.Z), Has.All.LessThan(dais.Spot.Z), "on its steps, in front of it");
            Assert.That((legend.Spot.X < -7.5, rules.Spot.X > 7.5), Is.EqualTo((true, true)), "a tablet on each side wall");
            Assert.That(hall.Props.Select(prop => prop.Kind), Has.None.EqualTo(PropKinds.WaterSenseiDais), "the terrace's dais is gone");
        });
    }

    /// <summary>
    /// The way out is the rope bridge in the middle of the cavern's front, over the falling water, as in the old water dojo: the
    /// one door, back to the Dojo's water door. The walk in from it runs between the tables, none of them in front of it.
    /// </summary>
    [Test]
    public void TheDoorToTheDojo_IsTheRopeBridgeInTheMiddleOfTheFront()
    {
        var door = Room(Hall).GetDoor(Dojo);
        var tables = Room(Hall).Props.Where(prop => RoomDefinition.WaterTableSeats(prop.Kind) > 0).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(door.Edge, Is.EqualTo(RoomEdge.South));
            Assert.That(door.Spot.X, Is.EqualTo(0).Within(0.01));
            Assert.That((door.ToRoom, door.ToDoor), Is.EqualTo((Dojo, Hall)));
            Assert.That(tables.Select(table => Math.Abs(table.Spot.X)), Has.All.GreaterThan(2.5), "no table in the middle, in the way in");
        });
    }

    [Test]
    public void OnlyTheCascadeHall_HasTablesOfCascadeRun() =>
        Assert.That(Content.RoomList.Where(room => room.Layout.ToDefinition(room.Id).WaterTables.Count > 0).Select(room => room.Id), Is.EqualTo(new[] { Hall }));

    /// <summary>
    /// The Dojo's water panel (its back wall) is the door to the hall now, ajar on the falling water;
    /// its rope and bar are gone. The duel gate stands a little further forward to leave the way in clear, with a little basin of
    /// water between it and the door that cats walk round.
    /// </summary>
    [Test]
    public void TheDojosWaterDoor_LeadsToTheHall_WhereItsShutDoorWas()
    {
        var door = Room(Dojo).GetDoor(Hall);
        var basin = Room(Dojo).Props.Single(prop => prop.Kind == PropKinds.DojoWaterBasin);
        var gate = Room(Dojo).Props.Single(prop => prop.Kind == PropKinds.DojoNewGate);

        Assert.Multiple(() =>
        {
            Assert.That(door.Edge, Is.EqualTo(RoomEdge.North));
            Assert.That(door.Hatch?.Kind, Is.EqualTo(PropKinds.DoorwaySlidingWater), "its own two leaves, ajar on the falls");
            Assert.That(door.Spot.X, Is.EqualTo(0).Within(0.01), "in front of the water panel");
            Assert.That(Layout(Dojo).Props.Select(prop => prop.Kind), Has.None.EqualTo(PropKinds.DojoWaterClosed));
            Assert.That(Room(Dojo).HasDuelGate, Is.True, "the duels are still there");
            Assert.That(basin.Block, Is.GreaterThan(0), "cats walk round it");
            Assert.That(basin.Spot.Z, Is.InRange(gate.Spot.Z, door.Spot.Z), "between the gate and the door");
        });
    }

    /// <summary>The live terrace placed these: their kinds stay drawable until the cavern is published.</summary>
    [Test]
    public void TheTerracesKinds_StayDrawable_ForTheLiveHall() =>
        Assert.Multiple(() =>
        {
            foreach (var kind in new[] { PropKinds.WaterSenseiDais, PropKinds.WaterGong, PropKinds.WaterBanner, PropKinds.WaterUmbrella, PropKinds.WaterScoreBoard, PropKinds.WaterCatStatue, PropKinds.WaterFountain, PropKinds.WaterDiverStatue, PropKinds.WaterNinjaStatue })
            {
                Assert.That(PropKinds.All, Does.Contain(kind), kind);
                Assert.That(Content.PropDesignList.Select(d => d.Kind), Does.Contain(kind), kind);
            }
        });

    /// <summary>The live Dojo placed this before the water door opened: its kind stays drawable until that room is published again.</summary>
    [Test]
    public void TheShutWaterDoor_StaysDrawable_ForTheLiveDojo() =>
        Assert.Multiple(() =>
        {
            Assert.That(PropKinds.All, Does.Contain(PropKinds.DojoWaterClosed));
            Assert.That(Content.PropDesignList.Select(d => d.Kind), Does.Contain(PropKinds.DojoWaterClosed));
        });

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
                var all = drafted.Parts.Concat(drafted.Growth?.SelectMany(step => step.Parts) ?? []);
                Assert.That(all.Select(ReachOf), Has.All.LessThanOrEqualTo(drafted.Size + 1e-6), kind);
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
