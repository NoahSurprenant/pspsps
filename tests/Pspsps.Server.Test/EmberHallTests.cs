using System.Text.Json;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The fire dojo: the Ember Hall, an open terrace in a volcano's crater beside the Dojo, with three tables of Fire Stones
/// (for two, three and four cats) on their mats. Only ninjas get in: through the Dojo's fire door, or through the iron door
/// hidden behind the Boiler Room's boiler, both sealed to every other cat.
/// </summary>
public sealed class EmberHallTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Hall = "fire-dojo";
    private const string Dojo = "dojo";
    private const string Boiler = "boiler-room";

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    private static RoomDefinition Room(string id) => Layout(id).ToDefinition(id);

    private static readonly string[] NewKinds =
    [
        PropKinds.BoilerFireDoor, PropKinds.FireStonesTable2, PropKinds.FireStonesTable3, PropKinds.FireStonesTable4, PropKinds.FireBrazier,
        PropKinds.FireLavaRocks, PropKinds.FireBanner, PropKinds.FireGong, PropKinds.FireSenseiDais, PropKinds.FireKettle, PropKinds.FireCatStatue,
        PropKinds.FireScoreBoard, PropKinds.FireLantern, PropKinds.FireWoodPile,
    ];

    [TestCase(Dojo, Hall, Hall, Dojo)]
    [TestCase(Hall, Dojo, Dojo, Hall)]
    [TestCase(Boiler, Hall, Hall, Boiler)]
    [TestCase(Hall, Boiler, Boiler, Hall)]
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

    /// <summary>Both ways in are sealed to all but ninjas, so the hall is; both ways out are open to every cat.</summary>
    [Test]
    public void TheWaysIn_AreSealedToAllButNinjas_AndTheWaysOutAreOpen()
    {
        var rooms = Content.RoomList.Select(room => room.Layout.ToDefinition(room.Id)).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(Room(Dojo).GetDoor(Hall).Requires, Is.EqualTo(DoorRequirement.Ninja));
            Assert.That(Room(Boiler).GetDoor(Hall).Requires, Is.EqualTo(DoorRequirement.Ninja));
            Assert.That(Room(Hall).Doors.Select(door => door.Requires), Has.All.Null);
            Assert.That(DoorGates.ToEnter(rooms, Hall), Is.EqualTo(DoorRequirement.Ninja));
            Assert.That(DoorGates.ToEnter(rooms, Boiler), Is.Null);
            Assert.That(DoorGates.Problems(rooms), Is.Empty);
        });
    }

    [Test]
    public void TheHall_IsARoomOfItsOwn_OpenAir_NotOnTheIslandMap() =>
        Assert.Multiple(() =>
        {
            Assert.That(Layout(Hall).Name, Is.EqualTo("Ember Hall"));
            Assert.That(Layout(Hall).Place, Is.Null, "reached only by its doors: a sealed room can't be in the open world");
            Assert.That(IslandMap.Places.Select(place => place.Room), Does.Not.Contain(Hall));
            Assert.That(Look(Hall).OpenLandscape, Is.True, "an open terrace in the crater");
            Assert.That(Look(Hall).Ground, Is.Not.Null, "the crater's floor all round it");
        });

    [TestCase(Hall)]
    [TestCase(Dojo)]
    [TestCase(Boiler)]
    public void ACat_CanWalkFromTheSpawnToEveryDoorAndBack(string id) =>
        Assert.That(RoomFloor.Problems(Room(id)), Is.Empty);

    [TestCase(Hall)]
    [TestCase(Dojo)]
    [TestCase(Boiler)]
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
    public void TheHall_IsRichlyDecorated_LikeTheFrostPavilion() =>
        Assert.Multiple(() =>
        {
            Assert.That(Look(Hall).Backdrop.Parts, Has.Count.GreaterThanOrEqualTo(150), "its scenery is thin");
            Assert.That(Layout(Hall).Props, Has.Count.GreaterThanOrEqualTo(20), "it has little in it");
            Assert.That(Content.PainterList.Any(p => p.Id == Look(Hall).Floor?.Painter && p.Surface == PaintSurfaces.Floor), Is.True, "its floor has a painter of its own in the file");
        });

    /// <summary>
    /// A table each for two, three and four cats, in that order across the terrace (the server numbers them so: RoomDefinition.FireTables),
    /// each solid where its stone table stands so cats walk round it; the Sensei's dais at the back.
    /// </summary>
    [Test]
    public void TheHall_HasATableOfFireStonesForTwoThreeAndFour_AndTheSenseisDaisAtTheBack()
    {
        var hall = Room(Hall);
        var tables = hall.Props.Where(prop => RoomDefinition.FireTableSeats(prop.Kind) > 0).ToList();
        var dais = hall.Props.Single(prop => prop.Kind == PropKinds.FireSenseiDais);

        Assert.Multiple(() =>
        {
            Assert.That(hall.FireTables, Is.EqualTo(new[] { 2, 3, 4 }));
            Assert.That(tables.Select(table => table.Spot.X), Is.Ordered.Ascending, "left to right");
            Assert.That(tables.Select(table => table.Block), Has.All.GreaterThan(0.5));
            Assert.That(dais.Spot.Z, Is.GreaterThan(tables.Max(table => table.Spot.Z) + 3), "behind the tables");
            Assert.That(hall.Props.Select(prop => prop.Kind), Is.SupersetOf(new[]
            {
                PropKinds.FireBrazier, PropKinds.FireLavaRocks, PropKinds.FireBanner, PropKinds.FireGong, PropKinds.FireKettle,
                PropKinds.FireCatStatue, PropKinds.FireScoreBoard, PropKinds.FireLantern, PropKinds.FireWoodPile,
            }));
        });
    }

    [Test]
    public void OnlyTheEmberHall_HasTablesOfFireStones() =>
        Assert.That(Content.RoomList.Where(room => room.Layout.ToDefinition(room.Id).FireTables.Count > 0).Select(room => room.Id), Is.EqualTo(new[] { Hall }));

    /// <summary>The Dojo's fire panel (its left wall) is the door to the hall now, its mat in front of it as the ice door's is; its rope and bar are gone.</summary>
    [Test]
    public void TheDojosFireDoor_LeadsToTheHall_WhereItsShutDoorWas()
    {
        var door = Room(Dojo).GetDoor(Hall);

        Assert.Multiple(() =>
        {
            Assert.That(door.Edge, Is.EqualTo(RoomEdge.West));
            Assert.That(door.Hatch, Is.Null, "walked onto, its mat in front of the painted door");
            Assert.That(door.Spot.Z, Is.EqualTo(0.5).Within(0.3), "in front of the fire panel");
            Assert.That(Layout(Dojo).Props.Select(prop => prop.Kind), Has.None.EqualTo(PropKinds.DojoFireClosed));
            Assert.That(Room(Dojo).HasDuelGate, Is.True, "the duels are where they were");
        });
    }

    /// <summary>
    /// The Boiler Room's way in is an iron door in the back wall's corner behind the boiler, drawn as the door it is; the
    /// boiler stands a little forward and is walked round whole, and its room keeps the boiler, its crates, cabinets and board.
    /// </summary>
    [Test]
    public void TheBoilerRoomsIronDoor_IsInTheBackWall_BehindTheBoiler()
    {
        var boiler = Room(Boiler);
        var door = boiler.GetDoor(Hall);
        var tank = boiler.Props.Single(prop => prop.Kind == PropKinds.BoilerTank);

        Assert.Multiple(() =>
        {
            Assert.That(door.Edge, Is.EqualTo(RoomEdge.North), "in the back wall");
            Assert.That(door.Hatch?.Kind, Is.EqualTo(PropKinds.BoilerFireDoor));
            Assert.That(door.Spot.X, Is.GreaterThan(tank.Spot.X), "behind the boiler, to its right as the camera looks");
            Assert.That(door.Spot.DistanceTo(tank.Spot), Is.LessThan(tank.Radius + 1.6), "close behind it");
            Assert.That(tank.Block, Is.GreaterThan(1.2), "cats walk round the whole boiler");
            Assert.That(RoomFloor.Walks(boiler, RoomFloor.StandSpot(boiler, door)), Is.True);
            Assert.That(Layout(Boiler).Doors.Select(d => d.ToRoom), Is.EquivalentTo(new[] { "underground-pool", "night-club", Hall }));
        });
    }

    /// <summary>The live rooms placed these before the fire door opened: their kinds stay drawable until those rooms are published again.</summary>
    [Test]
    public void TheShutFireDoorAndTheBoilersPipes_StayDrawable_ForTheLiveRooms() =>
        Assert.Multiple(() =>
        {
            Assert.That(PropKinds.All, Does.Contain(PropKinds.DojoFireClosed));
            Assert.That(PropKinds.All, Does.Contain(PropKinds.BoilerPipes));
            Assert.That(Content.PropDesignList.Select(d => d.Kind), Is.SupersetOf(new[] { PropKinds.DojoFireClosed, PropKinds.BoilerPipes }));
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
