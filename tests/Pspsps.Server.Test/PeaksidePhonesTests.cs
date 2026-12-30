using System.Text.Json;
using System.Text.Json.Nodes;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// Peakside Village's Phones building: a real door now, into the Peakside Phones (an everyday phone office: a round
/// reception desk under a big window, two pods of cluttered desks, a waiting corner, a giant telephone handset either side), whose phone booth at the back is the secret way
/// down to the Agents' Command Room (a briefing table up its blue steps under a wall of screens, a cell, a lab), and a tube back up. Both
/// are rooms of their own, off the island map, as richly decorated as the rooms round them.
/// </summary>
public sealed class PeaksidePhonesTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Village = "peakside-village";
    private const string Phones = "peakside-phones";
    private const string Command = "agents-command";

    private static readonly string[] Rooms = [Phones, Command];

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    private static RoomDefinition Room(string id) => Layout(id).ToDefinition(id);

    private static readonly string[] NewKinds =
    [
        PropKinds.PhonesBooth, PropKinds.PhonesReception, PropKinds.PhonesDeskBlock, PropKinds.PhonesCoffeeMachine,
        PropKinds.PhonesWaterCooler, PropKinds.PhonesArmchair, PropKinds.PhonesSideDesk, PropKinds.PhonesPotPlant,
        PropKinds.PhonesSofa, PropKinds.PhonesWaitingChairs,
        PropKinds.AgentsBriefingTable, PropKinds.AgentsTube, PropKinds.AgentsCell, PropKinds.AgentsOldDesk,
        PropKinds.AgentsLabBench, PropKinds.AgentsMissionTerminal, PropKinds.AgentsConsole, PropKinds.AgentsShelf,
        PropKinds.PhonesLanding, PropKinds.PhonesCoffeeTable, PropKinds.AgentsSpeakerTower, PropKinds.AgentsFilesDesk, PropKinds.AgentsGearRack,
        PropKinds.AgentsGridTable, PropKinds.AgentsGreatLift,
    ];

    /// <summary>The stretch of ground added to the village on the way to the Phones door: x from 12 to the right edge, z from 3.4 on, up to the log pile.</summary>
    private static bool InTheAddedGround(Position spot) => spot.X is >= 12 - 1e-9 and <= 14 + 1e-9 && spot.Z is >= 3.4 - 1e-9 and <= 4.9 + 1e-9;

    /// <summary>How wide a prop is drawn across x (its design's parts' extent, at its size).</summary>
    private static double DrawnWidth(Prop prop)
    {
        var (size, parts) = DesignOf(prop.Kind);
        var boxes = parts.Select(BackdropClearance.Box).ToList();
        return (boxes.Max(box => box.X1) - boxes.Min(box => box.X0)) * prop.Radius / size;
    }

    /// <summary>How high both rooms' walls go at least (with a band of their own over the browser's 4 m); that nothing rises out of them is RebuiltRoomsTests'.</summary>
    private const double WallHeight = 4.9;

    private static (double Size, IReadOnlyList<PropPart> Parts) DesignOf(string kind)
    {
        var design = Content.PropDesignList.Single(d => d.Kind == kind);
        return (design.Size, design.Parts);
    }

    private static Prop Single(RoomDefinition room, string kind) => room.Props.Single(prop => prop.Kind == kind);

    [TestCase(Village, Phones, Phones, Village)]
    [TestCase(Phones, Village, Village, Phones)]
    [TestCase(Phones, Command, Command, Phones)]
    [TestCase(Command, Phones, Phones, Command)]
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

    [TestCase(Phones)]
    [TestCase(Command)]
    [TestCase(Village)]
    public void ACat_CanWalkFromTheSpawnToEveryDoorAndBack(string id) =>
        Assert.That(RoomFloor.Problems(Room(id)), Is.Empty);

    [TestCase(Phones)]
    [TestCase(Command)]
    [TestCase(Village)]
    public void TheProps_KeepThePlacementRules(string id) =>
        Assert.That(PropPlacement.Problems(Room(id)), Is.Empty);

    [TestCase(Phones)]
    [TestCase(Command)]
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

    /// <summary>Richly decorated as the reference is: a few big, characteristic pieces round an open floor, not scattered fillers.</summary>
    [TestCase(Phones, 13, 28, 3.0)]
    [TestCase(Command, 8, 20, 3.3)]
    public void TheRoom_IsRichlyDecorated_Indoors_WithPaintersOfItsOwn(string id, int fewest, int most, double biggest)
    {
        string[] fillers = [PropKinds.YarnBasket, PropKinds.Globe, PropKinds.BookStack, PropKinds.CatBed, PropKinds.Bookshelf, PropKinds.BoutiqueChest, PropKinds.FishBarrel, PropKinds.Mine2Lantern, PropKinds.Plant];

        Assert.Multiple(() =>
        {
            Assert.That(Look(id).Backdrop.Parts, Has.Count.GreaterThanOrEqualTo(150), "its scenery is thin");
            Assert.That(Layout(id).Props, Has.Count.InRange(fewest, most), "as full as the reference");
            Assert.That(Layout(id).Props.Select(prop => prop.Kind).Intersect(fillers), Is.Empty, "no scattered fillers");
            Assert.That(Layout(id).Props.Count(prop => prop.Radius >= 1.4), Is.GreaterThanOrEqualTo(3), "big pieces at the reference's scale");
            Assert.That(Layout(id).Props.Max(prop => prop.Radius), Is.EqualTo(biggest), "and one bigger than all the rest");
            Assert.That(Look(id).OpenLandscape, Is.Not.True, "indoors, with its back wall");
            Assert.That(Content.PainterList.Any(p => p.Id == Look(id).Floor?.Painter && p.Surface == PaintSurfaces.Floor), Is.True, "its floor has a painter of its own in the file");
            Assert.That(Content.PainterList.Any(p => p.Id == Look(id).Wall?.Painter && p.Surface == PaintSurfaces.Wall), Is.True, "its wall has a painter of its own in the file");
        });
    }

    /// <summary>Something to do in both rooms: Paw Four at the office's two waiting tables, and at the Command Room's briefing table.</summary>
    [TestCase(Phones, 2)]
    [TestCase(Command, 1)]
    public void TheRoom_HasPawFourTables(string id, int tables) =>
        Assert.That(Room(id).GameTables, Is.EqualTo(tables));

    [Test]
    public void TheBriefingTable_IsATableOfPawFour() =>
        Assert.Multiple(() =>
        {
            Assert.That(Single(Room(Command), PropKinds.AgentsGridTable), Is.Not.Null);
            Assert.That(Room(Command).Props.Count(prop => prop.Kind == PropKinds.Books2GameTable), Is.Zero, "the briefing table is the room's only table");
        });

    /// <summary>Nothing stands out in the dark round a room: the backdrop keeps to its walls, and at the front to the bed of bushes along the Phones' glass.</summary>
    [TestCase(Phones, 0.7)]
    [TestCase(Command, 0.3)]
    public void NothingStandsOutsideTheWalls(string id, double pastTheFront)
    {
        var layout = Layout(id);
        var past = Look(id).Backdrop.Parts.Select((part, i) => (i, Box: BackdropClearance.Box(part)))
            .Where(p => p.Box.X0 < (-layout.Width / 2) - 1.0 || p.Box.X1 > (layout.Width / 2) + 1.0 || p.Box.Z1 > (layout.Depth / 2) + 0.6 || p.Box.Z0 < (-layout.Depth / 2) - pastTheFront);

        Assert.That(past.Select(p => p.i), Is.Empty, "beyond the walls");
    }

    /// <summary>The tables are numbered as a player reads the room: back to front, then left to right.</summary>
    [Test]
    public void TheGameTables_AreNumberedBackToFront_ThenLeftToRight()
    {
        var tables = Room(Phones).Props.Where(prop => prop.Kind == PropKinds.Books2GameTable).Select(prop => prop.Spot).ToList();

        Assert.That(tables, Is.EqualTo(tables.OrderByDescending(spot => spot.Z).ThenBy(spot => spot.X).ToList()));
    }

    /// <summary>
    /// The village's Phones building has a real door: its mat on the building's apron at the right end of the village (its
    /// drawn doors are past the edge of the village's floor, and an exit's mat keeps inside its edge), beside the log pile
    /// stacked by the building's corner, which stands over the mat's edge as the Lodge's steps stand over its door.
    /// </summary>
    [Test]
    public void TheVillagesPhonesBuilding_HasARealDoor_AtTheEndOfAPathToIt()
    {
        var village = Room(Village);
        var door = village.GetDoor(Phones);
        var lodge = village.GetDoor("peakside-lodge");

        Assert.Multiple(() =>
        {
            Assert.That((door.Hatch?.Kind, door.Stairs, door.Requires), Is.EqualTo((PropKinds.DoorwayPhones, false, (DoorRequirement?)null)), "its glass doors ajar, entered like any door");
            Assert.That(door.Edge, Is.EqualTo(RoomEdge.North));
            Assert.That(door.Spot.X, Is.EqualTo(Look(Village).Backdrop.Parts.Single(part => part.Model == "ski-phones").At[0]).Within(0.01), "straight before the building's own doors");
            Assert.That((village.Depth / 2) - door.Spot.Z, Is.InRange(0.56, 0.7), "right at the foot of the steps up to the doors");
            Assert.That(door.Spot.X - lodge.Spot.X, Is.GreaterThan(2.5), "right of the Lodge's");
            Assert.That((village.Depth / 2) - door.Spot.Z, Is.LessThan(2.5), "on the building's apron, not out on the lawn");
            Assert.That(PropPlacement.BuildingOf(village, door), Is.Null, "nothing stands over it, the log pile neither");
            Assert.That(RoomFloor.OnPath(village, door.Spot), Is.True, "on the path along the back to it");
            Assert.That(RoomFloor.OnPath(village, door.Arrival), Is.True);
        });
    }

    /// <summary>The ground cats walk on in the village only grew, by the path to the Phones door: everywhere walked before is walked still.</summary>
    [Test]
    public void TheVillagesGround_OnlyGrew_ByThePathToThePhones()
    {
        var before = JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "peakside-village-before.json")))?["layout"]?["walkable"]
            ?? throw new InvalidOperationException("no walkable ground before");
        var walkable = before.Deserialize<List<List<Position>>>(ContentFile.Json) ?? throw new InvalidOperationException("unreadable walkable ground");
        var then = (Layout(Village) with { Walkable = walkable.Select(points => (IReadOnlyList<Position>)points).ToList() }).ToDefinition(Village);
        var now = Room(Village);
        var lost = new List<Position>();
        var gained = new List<Position>();
        for (var x = -now.Width / 2; x <= now.Width / 2; x += 0.25)
        {
            for (var z = -now.Depth / 2; z <= now.Depth / 2; z += 0.25)
            {
                var spot = new Position(x, z);
                if (RoomFloor.Walks(then, spot) && !RoomFloor.Walks(now, spot))
                {
                    lost.Add(spot);
                }

                if (!RoomFloor.Walks(then, spot) && RoomFloor.Walks(now, spot) && !InTheAddedGround(spot))
                {
                    gained.Add(spot);
                }
            }
        }

        Assert.Multiple(() =>
        {
            Assert.That(lost, Is.Empty);
            Assert.That(gained, Is.Empty, "ground added only where the path to the door is");
            Assert.That(RoomFloor.Walks(then, now.GetDoor(Phones).Spot), Is.False, "the door's spot was off the ground before");
        });
    }

    /// <summary>
    /// As the reference's office: the door in from the village at the back of the left wall, the round reception desk in the
    /// middle of the back under the big window, the phone booth at the back right, the desks turned every way at the front.
    /// </summary>
    [Test]
    public void ThePhones_IsLaidOutAsTheReference()
    {
        var phones = Room(Phones);
        var outside = phones.GetDoor(Village);
        var reception = Single(phones, PropKinds.PhonesReception);
        var landing = Single(phones, PropKinds.PhonesLanding);
        var sofa = Single(phones, PropKinds.PhonesSofa);
        var coffeeTable = Single(phones, PropKinds.PhonesCoffeeTable);
        var parts = Look(Phones).Backdrop.Parts;
        var front = parts.Select(BackdropClearance.Box).Where(box => box.Z0 < -phones.Depth / 2).ToList();
        var desks = parts.Where(part => part is { Shape: "box", Colour: "#9a6a44", Depth: 0.95 }).ToList();
        var chairs = parts.Where(part => part is { Shape: "box", Colour: "#f0a848", Height: 0.12 }).ToList();
        var ends = parts.Where(part => part is { Shape: "cylinder", Diameter: 1.42 }).ToList();
        var grips = parts.Where(part => part is { Shape: "box", Width: 0.62, Height: 0.56 }).ToList();
        static double Yaw(PropPart part) => part.Turn is { Length: 3 } turn ? Math.Round(turn[1], 1) : 0;
        var coffee = Single(phones, PropKinds.PhonesCoffeeMachine);
        var armchair = Single(phones, PropKinds.PhonesArmchair);
        var cooler = Single(phones, PropKinds.PhonesWaterCooler);

        Assert.Multiple(() =>
        {
            Assert.That(outside.Edge, Is.EqualTo(RoomEdge.West), "the door in is in the left wall");
            Assert.That(outside.Spot.Z, Is.GreaterThan(0), "towards the back");
            Assert.That((outside.Hatch?.Kind, outside.Stairs), Is.EqualTo((PropKinds.DoorwaySlidingPhones, false)));
            Assert.That(PropPlacement.BuildingOf(phones, outside), Is.EqualTo(landing), "the mat at the foot of the landing's steps down from the doors");
            Assert.That(Math.Abs(reception.Spot.X), Is.LessThan(2), "the reception in the middle");
            Assert.That(reception.Spot.Z, Is.GreaterThan(phones.Depth / 8), "towards the back, under the window");
            Assert.That(reception.Radius, Is.GreaterThanOrEqualTo(2.4), "a big round desk");
            Assert.That(reception.Block, Is.GreaterThan(1.5), "cats walk round it");
            Assert.That(desks, Has.Count.EqualTo(5), "five desks in two pods");
            Assert.That(desks.Select(Yaw).Distinct().Count(), Is.EqualTo(5), "no two in a row");
            Assert.That(chairs.Select(Yaw).Distinct().Count(), Is.EqualTo(5), "each chair turned its own way");
            Assert.That(desks.Select(desk => desk.At[2]), Has.All.LessThan(-phones.Depth / 4), "the desks at the front");
            Assert.That(desks.Max(desk => desk.At[0]) - desks.Min(desk => desk.At[0]), Is.InRange(7, 10), "across more than half of the room");
            Assert.That(coffeeTable.Spot.DistanceTo(sofa.Spot), Is.LessThan(3.2), "the low table by the sofa");
            Assert.That(front, Has.Count.GreaterThanOrEqualTo(50), "the glass screen with its planters along the front");
            Assert.That(front.Min(box => box.X0), Is.LessThan((-phones.Width / 2) + 0.5), "from the left wall");
            Assert.That(front.Max(box => box.X1), Is.GreaterThan((phones.Width / 2) - 0.5), "to the right wall");
            Assert.That(ends.GroupBy(end => Math.Sign(end.At[0])).Select(side => side.Count()), Is.EqualTo(new[] { 2, 2 }), "a giant handset either side of the window: two round ends each");
            Assert.That(grips.GroupBy(grip => Math.Sign(grip.At[0])).Select(side => side.Count()), Is.EqualTo(new[] { 5, 5 }), "and a bowed grip between them");
            Assert.That(coffee.Spot.X, Is.LessThan(-phones.Width / 3), "the coffee machine by the left wall");
            Assert.That(armchair.Spot.X, Is.GreaterThan(phones.Width / 4), "the armchair on the right");
            Assert.That(cooler.Spot.X, Is.LessThan(desks.Average(desk => desk.At[0])), "the water cooler left of the desks");
            Assert.That(phones.Props.Count(prop => prop.Kind == PropKinds.PhonesPotPlant), Is.InRange(2, 10), "big plants in pots");
        });
    }

    /// <summary>
    /// The way to the agents is the phone booth at the back right, as in the reference: a door drawn as the booth (its glass
    /// door swings open when pointed at), open to every cat, as the reference's was to anyone who answered its call.
    /// </summary>
    [Test]
    public void ThePhones_HidesTheWayDownInItsPhoneBooth_AtTheBackRight()
    {
        var phones = Room(Phones);
        var booth = phones.GetDoor(Command);
        var lid = Content.PropDesignList.Single(d => d.Kind == PropKinds.PhonesBooth).Growth?.Where(step => (step.From ?? 0) == 0 && step.Until == 1).SelectMany(step => step.Parts).ToList() ?? [];

        Assert.Multiple(() =>
        {
            Assert.That(booth.Hatch?.Kind, Is.EqualTo(PropKinds.PhonesBooth));
            Assert.That(booth.Stairs, Is.False);
            Assert.That(booth.Requires, Is.Null, "anyone who finds it goes down");
            Assert.That(booth.Spot.X, Is.GreaterThan(phones.Width / 4), "on the right");
            Assert.That(booth.Spot.Z, Is.GreaterThan(phones.Depth / 4), "at the back");
            Assert.That(lid, Is.Not.Empty, "its door swings open");
            Assert.That(RoomFloor.Walks(phones, booth.Spot), Is.True, "a cat steps into it");
        });
    }

    /// <summary>
    /// As the reference's command room: the briefing table up wide round steps in the middle, a raised level across the back under
    /// a wall of screens with the lift up at its right end, the lab at the front right and the missions board on the right.
    /// </summary>
    [Test]
    public void TheCommandRoom_IsLaidOutAsTheReference()
    {
        var command = Room(Command);
        var lift = command.GetDoor(Phones);
        var table = Single(command, PropKinds.AgentsGridTable);
        var lab = Single(command, PropKinds.AgentsLabBench);
        var missions = Single(command, PropKinds.AgentsMissionTerminal);
        var towers = command.Props.Where(prop => prop.Kind == PropKinds.AgentsSpeakerTower).ToList();
        var tower = DesignOf(PropKinds.AgentsSpeakerTower);

        Assert.Multiple(() =>
        {
            Assert.That(lift.Hatch?.Kind, Is.EqualTo(PropKinds.AgentsGreatLift));
            Assert.That((lift.Spot.X > command.Width / 4, lift.Spot.Z > command.Depth / 4), Is.EqualTo((true, true)), "the lift at the back right");
            Assert.That(RoomFloor.Walks(command, lift.Spot), Is.True);
            Assert.That(Math.Abs(table.Spot.X), Is.LessThan(2), "the briefing table in the middle");
            Assert.That(DrawnWidth(table), Is.InRange(4.5, 6), "a big table with three chairs either side");
            Assert.That(table.Block, Is.GreaterThan(2), "cats walk round it");
            Assert.That(towers.Select(prop => Math.Sign(prop.Spot.X)).Order(), Is.EqualTo(new[] { -1, 1 }), "a speaker tower either side of the screen");
            Assert.That(towers.Select(prop => prop.Spot.Z), Has.All.GreaterThan((command.Depth / 2) - 1.5), "against the back wall");
            Assert.That(tower.Parts.Max(part => BackdropClearance.Box(part).Y1), Is.InRange(3.5, WallHeight), "from the floor nearly to the ceiling");
            Assert.That(DrawnWidth(missions), Is.GreaterThanOrEqualTo(2.8), "the missions board, big and standing free");
            Assert.That((lab.Spot.X > command.Width / 4, lab.Spot.Z < 0), Is.EqualTo((true, true)), "the lab at the front right");
            Assert.That(missions.Spot.X, Is.GreaterThan(command.Width / 3), "the missions board by the right wall");
        });
    }

    /// <summary>The room is on three levels, each step's edge lit so the climb shows: the floor, the table's round steps, and the back.</summary>
    [Test]
    public void TheCommandRoom_HasLitRoundStepsUpToItsTable_AndARaisedBack_ThatCatsWalkUpOnto()
    {
        var command = Room(Command);
        var table = Single(command, PropKinds.AgentsGridTable);
        var steps = command.Terraces.Where(terrace => terrace.Round).OrderBy(terrace => terrace.Height).ToList();
        var back = command.Terraces.Single(terrace => !terrace.Round);

        Assert.Multiple(() =>
        {
            Assert.That(command.Terraces.Select(terrace => terrace.Edge), Has.All.Not.Null);
            Assert.That(steps, Has.Count.EqualTo(3), "wide round steps");
            Assert.That(steps.Select(step => step.Width), Is.Ordered.Descending);
            Assert.That(steps[^1].Height, Is.GreaterThan(0.6));
            Assert.That(new Position(steps[^1].X, steps[^1].Z).DistanceTo(table.Spot), Is.LessThan(0.1), "the table on top of them");
            Assert.That(back.Height, Is.GreaterThan(steps[^1].Height));
            Assert.That(back.Width, Is.EqualTo(command.Width), "right across the back");
            Assert.That(RoomFloor.Walks(command, table.Spot with { X = table.Spot.X + 3.3 }), Is.True, "a cat stands beside the table, up its steps");
            Assert.That(RoomFloor.Walks(command, new Position(0, back.Z - 0.6)), Is.True, "and on the back level");
            Assert.That(ShapedFloor.OutOfReach(command, [table]), Is.Empty);
        });
    }

    /// <summary>
    /// The booth and the tube stand against the back wall, and their doors, which swing back about their left edge as they
    /// open (hatches.ts: hatchSwing), stay inside it.
    /// </summary>
    [TestCase(Phones, Command)]
    [TestCase(Command, Phones)]
    public void TheSecretWay_StandsAgainstTheBackWall_AndItsDoorSwingsOpenInsideIt(string id, string door)
    {
        var room = Room(id);
        var hatch = room.GetDoor(door);
        var design = Content.PropDesignList.Single(d => d.Kind == hatch.Hatch?.Kind);
        var fixedParts = design.Parts.Select(BackdropClearance.Box).ToList();
        var lid = (design.Growth ?? []).Where(step => (step.From ?? 0) == 0 && step.Until == 1).SelectMany(step => step.Parts).Select(BackdropClearance.Box).ToList();
        var hingeZ = lid.Max(box => box.Z1);
        var lidWidth = lid.Max(box => box.X1) - lid.Min(box => box.X0);
        var wall = room.Depth / 2;

        Assert.Multiple(() =>
        {
            Assert.That(hatch.Hatch?.Facing, Is.Zero);
            Assert.That(wall - (hatch.Spot.Z + fixedParts.Max(box => box.Z1)), Is.InRange(-0.02, 0.2), "its back against the wall");
            Assert.That(hatch.Spot.Z + hingeZ + lidWidth, Is.LessThanOrEqualTo(wall), "its door swung open stays inside the wall");
        });
    }

    /// <summary>A cat gets to both of the office's tables of Paw Four, and round to the booth.</summary>
    [Test]
    public void InThePhones_ACatGetsToBothGameTables() =>
        Assert.That(ShapedFloor.OutOfReach(Room(Phones), Room(Phones).Props.Where(prop => prop.Kind == PropKinds.Books2GameTable)), Is.Empty);

    /// <summary>The live rooms place these until they are published again: their kinds, designs and painters stay as they are.</summary>
    [Test]
    public void WhatTheLiveCommandRoomPlaces_StaysDrawable_AndItsTableStillPlays()
    {
        var old = new[] { PropKinds.AgentsBriefingTable, PropKinds.AgentsTube, PropKinds.AgentsCell, PropKinds.AgentsConsole, PropKinds.AgentsShelf, PropKinds.PhonesDeskBlock };

        Assert.Multiple(() =>
        {
            Assert.That(PropKinds.All, Is.SupersetOf(old));
            Assert.That(Content.PropDesignList.Select(design => design.Kind), Is.SupersetOf(old));
            Assert.That(Content.PainterList.Select(painter => painter.Id), Is.SupersetOf(new[] { "agents-floor", "agents-wall", "phones-floor", "phones-wall" }));
            Assert.That((Layout(Command) with { Props = [new Prop(PropKinds.AgentsBriefingTable, new Position(0, 1.75), 5.1)] }).ToDefinition(Command).GameTables, Is.EqualTo(1));
        });
    }

    /// <summary>The cell is built into the front left corner, its bars glowing beams that hum (they flicker), and no cat walks in it.</summary>
    [Test]
    public void TheCommandRoomsCell_IsInTheFrontLeftCorner_WithGlowingBars()
    {
        var command = Room(Command);
        var bars = Look(Command).Backdrop.Parts.Where(part => part is { Shape: "box", Height: 2.1, Cycle.Count: > 1 }).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(bars, Has.Count.GreaterThanOrEqualTo(10));
            Assert.That(bars.Select(bar => bar.At[0]), Has.All.LessThan(-command.Width / 4));
            Assert.That(bars.Select(bar => bar.At[2]), Has.All.LessThan(-command.Depth / 5));
            Assert.That(RoomFloor.Walks(command, new Position(-6.5, -4.5)), Is.False);
        });
    }

    /// <summary>Consoles and screens run round the back and both sides, so no wall is bare: a slope of keys at most two metres from the next, on each of the three.</summary>
    [Test]
    public void TheCommandRoomsWalls_AreABandOfConsoles()
    {
        var (halfWidth, halfDepth) = (Layout(Command).Width / 2, Layout(Command).Depth / 2);
        var desks = Look(Command).Backdrop.Parts.Where(part => part is { Shape: "box", Height: 0.12, Depth: 0.72 }).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(desks.Count(desk => desk.At[2] > halfDepth - 1), Is.GreaterThanOrEqualTo(5), "along the back");
            Assert.That(desks.Count(desk => desk.At[0] < 1 - halfWidth), Is.GreaterThanOrEqualTo(4), "down the left");
            Assert.That(desks.Count(desk => desk.At[0] > halfWidth - 1), Is.GreaterThanOrEqualTo(3), "down the right");
        });
    }

    /// <summary>
    /// The back wall is the reference's: one huge screen in the middle between speakers, a row of camera screens over it,
    /// and the badge pouring water at the right; it flickers and runs.
    /// </summary>
    [Test]
    public void TheCommandRoomsBackWall_HasItsHugeScreen_ItsCameraScreens_AndItsFountain()
    {
        var parts = Look(Command).Backdrop.Parts;
        var depth = Layout(Command).Depth;
        var onTheBack = parts.Select(BackdropClearance.Box).Where(box => box.Z0 > (depth / 2) - 0.6).ToList();
        var widest = onTheBack.Max(box => box.X1 - box.X0);

        Assert.Multiple(() =>
        {
            Assert.That(widest, Is.GreaterThanOrEqualTo(5.5), "a huge screen");
            Assert.That(parts.Count(part => part.Colour == "#7fe0c8"), Is.GreaterThanOrEqualTo(4), "camera screens over it");
            Assert.That(parts.Count(part => part.Cycle is { Count: > 1 }), Is.GreaterThanOrEqualTo(8), "screens and water that move");
        });
    }

    /// <summary>The furniture is drawn as big as the reference's is to its room.</summary>
    [TestCaseSource(nameof(Rooms))]
    public void TheBigPieces_AreDrawnAtTheReferencesScale(string id) =>
        Assert.That(
            Room(id).Props.Where(prop => prop.Kind != PropKinds.Books2GameTable).Select(prop => prop.Radius / DesignOf(prop.Kind).Size),
            Has.All.InRange(0.9, 1.7));

    /// <summary>A cat arriving in either room has its name clear of the doors'.</summary>
    [TestCaseSource(nameof(Rooms))]
    public void TheSpawn_StandsClearOfTheDoors(string id)
    {
        var room = Room(id);

        Assert.That(room.Doors.Select(door => door.Spot.DistanceTo(room.Spawn)), Has.All.GreaterThanOrEqualTo(3));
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
                Assert.That(Text(drafted.Growth ?? []), Is.EqualTo(Text(starting[kind].Growth)), kind);
                Assert.That(drafted.Parts.Concat((drafted.Growth ?? []).SelectMany(step => step.Parts)).Select(ReachOf), Has.All.LessThanOrEqualTo(drafted.Size + 1e-6), kind);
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
