using System.Text.Json;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The fire dojo: the Ember Hall, a round grate over the lava on a volcano's rim, with three tables of Fire Stones
/// (for two, three and four cats) on their mats and the Sensei up his steps at the back. Only ninjas get in, and only through the Dojo's fire door, sealed to every
/// other cat. The Boiler Room has no way to it.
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
        PropKinds.FireStonesTable2, PropKinds.FireStonesTable3, PropKinds.FireStonesTable4, PropKinds.FireStonesBoard2, PropKinds.FireStonesBoard3,
        PropKinds.FireStonesBoard4, PropKinds.FireBrazier,
        PropKinds.FireLavaRocks, PropKinds.FireBanner, PropKinds.FireGong, PropKinds.FireSenseiDais, PropKinds.FireKettle, PropKinds.FireCatStatue,
        PropKinds.FireScoreBoard, PropKinds.FireLantern, PropKinds.FireWoodPile,
    ];

    [Test]
    public void TheSensei_SitsOnHisDais_InTheHall() =>
        Assert.That((Room(Hall).HasFireSensei, Room(Dojo).HasFireSensei), Is.EqualTo((true, false)));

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

    /// <summary>The one way in, the Dojo's fire door, is sealed to all but ninjas, so the hall is; its way back is open to every cat.</summary>
    [Test]
    public void TheOnlyWayIn_IsTheDojosFireDoor_SealedToAllButNinjas_AndTheWayOutIsOpen()
    {
        var rooms = Content.RoomList.Select(room => room.Layout.ToDefinition(room.Id)).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(rooms.Where(room => room.Doors.Any(door => door.ToRoom == Hall)).Select(room => room.Id), Is.EqualTo(new[] { Dojo }));
            Assert.That(Layout(Hall).Doors.Select(door => door.ToRoom), Is.EqualTo(new[] { Dojo }));
            Assert.That(Room(Dojo).GetDoor(Hall).Requires, Is.EqualTo(DoorRequirement.Ninja));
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
            Assert.That(Look(Hall).OpenLandscape, Is.True, "open to the sky");
            Assert.That(Look(Hall).Ground, Is.Null, "high on the rim, with no ground round it: so no winter's snow lies on the lava");
        });

    /// <summary>The floor is the round grate, the stage and the start of the bridge; all round them the rock falls away.</summary>
    [Test]
    public void NoWalk_CrossesTheDrop_EveryWalkableSpotHasFloorUnderIt()
    {
        var hall = Room(Hall);
        var drawn = new RoomDefinition(Hall, "drawn", hall.Width, hall.Depth, hall.Spawn, hall.Capacity) { Walkable = Look(Hall).FloorShape! };
        var ground = Grid(hall).Where(spot => RoomFloor.Walks(hall, spot)).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(ground, Has.Count.GreaterThan(1000));
            Assert.That(ground.Where(spot => !RoomFloor.Walks(drawn, spot)), Is.Empty, "cats walk on air here");
            Assert.That(Grid(hall).Count(spot => !RoomFloor.Walks(drawn, spot)), Is.GreaterThan(500), "the floor is not the whole rectangle");
        });
    }

    /// <summary>What a cat walks up to (each table, the Sensei) has ground beside it, joined to the spawn.</summary>
    [Test]
    public void ACat_CanWalkFromTheSpawnToEveryTable_AndUpToTheSensei()
    {
        var hall = Room(Hall);
        var ground = Grid(hall).Where(spot => RoomFloor.Walks(hall, spot)).ToHashSet();
        var reached = new HashSet<Position> { ground.MinBy(spot => spot.DistanceTo(hall.Spawn)) };
        var queue = new Queue<Position>(reached);
        while (queue.TryDequeue(out var at))
        {
            foreach (var next in new[] { at with { X = at.X + Step }, at with { X = at.X - Step }, at with { Z = at.Z + Step }, at with { Z = at.Z - Step } })
            {
                if (ground.Contains(next) && reached.Add(next))
                {
                    queue.Enqueue(next);
                }
            }
        }

        var places = hall.Props.Where(prop => RoomDefinition.FireTableSeats(prop.Kind) > 0 || prop.Kind == PropKinds.FireSenseiDais).ToList();
        Assert.Multiple(() =>
        {
            Assert.That(places, Has.Count.EqualTo(4));
            foreach (var place in places)
            {
                // Where a tap in its middle sends a cat: in front of it, a little past its size (props.ts, besideProp).
                var front = new Position(place.Spot.X, place.Spot.Z - place.Radius - 0.4);
                Assert.That(RoomFloor.Walks(hall, front), Is.True, $"{place.Kind}: no ground in front of it");
                Assert.That(reached.Any(spot => spot.DistanceTo(front) < Step), Is.True, $"{place.Kind}: no way to it");
            }
        });
    }

    private const double Step = 0.25;

    private static IEnumerable<Position> Grid(RoomDefinition room) =>
        from i in Enumerable.Range(0, (int)(room.Width / Step) + 1)
        from j in Enumerable.Range(0, (int)(room.Depth / Step) + 1)
        select new Position((-room.Width / 2) + (i * Step), (-room.Depth / 2) + (j * Step));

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
    /// A table each for two, three and four cats, in that order across the grate (the server numbers them so: RoomDefinition.FireTables),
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

    /// <summary>
    /// The hall's tables are the boards whose outer ring is the game's (FireStones.KindOf), clockwise from the back: each stone in its
    /// element's colour, the all-elements and card-duel stones basalt with their marks. The older tables, which the live hall
    /// placed, still seat their cats and stay drawable until it is published again.
    /// </summary>
    [Test]
    public void TheHallsTables_ShowTheGamesOuterRing_AndTheOlderTablesStillSeatTheirCats()
    {
        var colours = new Dictionary<char, string> { ['f'] = "#f08c32", ['w'] = "#4f9fe0", ['s'] = "#eaf5fc", ['a'] = "#6f6670", ['d'] = "#6f6670" };
        var kinds = Room(Hall).Props.Select(prop => prop.Kind).Where(kind => RoomDefinition.FireTableSeats(kind) > 0).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(kinds, Is.EqualTo(new[] { PropKinds.FireStonesBoard2, PropKinds.FireStonesBoard3, PropKinds.FireStonesBoard4 }));
            foreach (var kind in kinds)
            {
                var ring = Content.PropDesignList.Single(d => d.Kind == kind).Parts
                    .Where(part => part is { Shape: "cylinder", Height: 0.03 } && part.At[1] > 0.5).ToList();
                Assert.That(ring.Select(part => part.Colour), Is.EqualTo(Pspsps.Server.Game.FireView.Ring.Select(letter => colours[letter])), kind);
                var first = ring[0].At;
                Assert.That((first[0], first[2] > 0), Is.EqualTo((0.0, true)), $"{kind}: the first stone at the back");
                Assert.That(ring[1].At[0], Is.GreaterThan(0), $"{kind}: then clockwise as seen from above");
            }

            foreach (var kind in kinds)
            {
                var parts = Content.PropDesignList.Single(d => d.Kind == kind).Parts;
                var outer = parts.Where(part => part is { Shape: "cylinder", Height: 0.03 } && part.At[1] > 0.5).ToList();
                var inner = parts.Where(part => part is { Shape: "cylinder", Sides: 7 }).ToList();
                var ringRadius = Math.Abs(outer[0].At[2]);
                Assert.That(inner, Has.Count.EqualTo(6), $"{kind}: six inner stones");
                Assert.That(inner.Select(part => Math.Sqrt((part.At[0] * part.At[0]) + (part.At[2] * part.At[2]))), Has.All.LessThan(ringRadius - 0.15), $"{kind}: inside the outer ring");
                Assert.That((inner[0].At[0], inner[0].At[2] > 0, inner[1].At[0] > 0), Is.EqualTo((0.0, true, true)), $"{kind}: the first at the back, then clockwise");
            }

            Assert.That(new[] { PropKinds.FireStonesTable2, PropKinds.FireStonesTable3, PropKinds.FireStonesTable4 }.Select(RoomDefinition.FireTableSeats), Is.EqualTo(new[] { 2, 3, 4 }));
            Assert.That(PropKinds.All, Is.SupersetOf(new[] { PropKinds.FireStonesTable2, PropKinds.FireStonesTable3, PropKinds.FireStonesTable4 }));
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

    /// <summary>The Boiler Room is as it was before the fire dojo opened: no door to it, the boiler, its pipes and gauges where they stood.</summary>
    [Test]
    public void TheBoilerRoom_HasNoDoorToTheHall_AndItsBoilerAndPipesStandWhereTheyWere()
    {
        var boiler = Room(Boiler);
        var tank = boiler.Props.Single(prop => prop.Kind == PropKinds.BoilerTank);
        var pipes = boiler.Props.Single(prop => prop.Kind == PropKinds.BoilerPipes);
        var gauges = Look(Boiler).Backdrop.Parts.Count(part => part is { Shape: "cylinder", Colour: "#d9a521" } && part.At[2] > 4.8);

        Assert.Multiple(() =>
        {
            Assert.That(Layout(Boiler).Doors.Select(d => d.ToRoom), Is.EquivalentTo(new[] { "underground-pool", "night-club" }));
            Assert.That((tank.Spot, tank.Block), Is.EqualTo((new Position(3.7, 2.85), 1.0)));
            Assert.That(pipes.Spot, Is.EqualTo(new Position(6.2, 4.15)));
            Assert.That(gauges, Is.EqualTo(2), "the two gauges on the back wall");
        });
    }

    /// <summary>The live Dojo placed this before the fire door opened: its kind stays drawable until that room is published again.</summary>
    [Test]
    public void TheShutFireDoor_StaysDrawable_ForTheLiveDojo() =>
        Assert.Multiple(() =>
        {
            Assert.That(PropKinds.All, Does.Contain(PropKinds.DojoFireClosed));
            Assert.That(Content.PropDesignList.Select(d => d.Kind), Does.Contain(PropKinds.DojoFireClosed));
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
