using System.Text.Json;
using System.Text.Json.Nodes;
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
        PropKinds.LodgeFireplace, PropKinds.LodgeLogTable, PropKinds.LodgeBootBench, PropKinds.LoftChimney, PropKinds.LoftPaperPile,
    ];

    /// <summary>How high the Lodge's walls go, and the Loft's ridge: nothing of either room rises out of it.</summary>
    private const double WallHeight = 4;

    private const double LoftRidge = 6.5;

    /// <summary>How high something may stand beyond the Loft's floor at its sides: its low walls and the roof's foot on them.</summary>
    private const double LoftEave = 2.6;

    /// <summary>A design the file holds (every kind these rooms place is in it).</summary>
    private static (double Size, IReadOnlyList<PropPart> Parts) DesignOf(string kind)
    {
        var design = Content.PropDesignList.Single(d => d.Kind == kind);
        return (design.Size, design.Parts);
    }

    /// <summary>Everything a room draws standing on its floor, as drawn there: each prop's and each hatch's parts at its own size.</summary>
    private static IEnumerable<(string What, double Top)> DrawnTops(string id)
    {
        var room = Room(id);
        foreach (var prop in room.Props)
        {
            var design = DesignOf(prop.Kind);
            yield return (prop.Kind, design.Parts.Max(part => BackdropClearance.Box(part).Y1) * prop.Radius / design.Size);
        }

        foreach (var hatch in room.Doors.Select(door => door.Hatch).OfType<DoorHatch>())
        {
            yield return (hatch.Kind, DesignOf(hatch.Kind).Parts.Max(part => BackdropClearance.Box(part).Y1));
        }
    }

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
            Assert.That(Layout(id).Props, Has.Count.GreaterThanOrEqualTo(30), "it has little in it");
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

    /// <summary>
    /// The village is drawn as it was: but for its doors, its room in the file (its layout, props and look) is the one the
    /// door was added to, kept beside this test (peakside-village-before.json).
    /// </summary>
    [Test]
    public void TheVillage_IsAsItWas_ButForItsDoor()
    {
        using var stream = typeof(ContentFile).Assembly.GetManifestResourceStream("ContentDrafts.json")
            ?? throw new InvalidOperationException("no ContentDrafts.json in the build");
        var file = JsonNode.Parse(stream) ?? throw new InvalidOperationException("an empty content file");
        var now = (file["rooms"]?.AsArray().Single(room => room?["id"]?.GetValue<string>() == Village)?.DeepClone())
            ?? throw new InvalidOperationException("no village in the file");
        now["layout"]?.AsObject().Remove("doors");
        var before = JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "peakside-village-before.json")));

        Assert.That(JsonNode.DeepEquals(now, before), Is.True);
    }

    [Test]
    public void TheLodge_HasItsDoorOutOnTheLeftWall_AndItsStairsUpAtTheBackBesideTheFireplace()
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
            Assert.That(up.Spot.X, Is.GreaterThan(0), "right of the middle, beside the fireplace in the corner");
            Assert.That(up.Spot.DistanceTo(lodge.Props.Single(prop => prop.Kind == PropKinds.LodgeFireplace).Spot), Is.LessThan(4), "beside the fireplace");
            Assert.That(RoomFloor.Walks(lodge, up.Spot), Is.True, "a cat stands at the stairs' foot");
            Assert.That(RoomFloor.Walks(lodge, new Position(up.Spot.X, up.Spot.Z + 1.2)), Is.False, "the stairs themselves");
        });
    }

    /// <summary>
    /// The cuckoo clock's board under its face shows the viewer's own time on the left wall: a board along the wall (deeper
    /// than wide, so the browser turns its face into the room), big enough to read, with nothing of the backdrop in front of it.
    /// </summary>
    [Test]
    public void TheLodgesCuckooClock_ShowsTheTime_FacingIntoTheRoom_WhereItCanBeRead()
    {
        var parts = Look(Lodge).Backdrop.Parts;
        var board = parts.Single(part => part.Show == "time");
        var (_, x1, y0, y1, z0, z1) = BackdropClearance.Box(board);
        var face = x1 + 0.02;
        var inFront = parts.Where(part => part != board).Select(BackdropClearance.Box)
            .Where(box => box.X1 > face && box.X0 < face + 1.5 && box.Z1 > z0 + 0.02 && box.Z0 < z1 - 0.02 && box.Y1 > y0 + 0.02 && box.Y0 < y1 - 0.02);

        Assert.Multiple(() =>
        {
            Assert.That(x1, Is.LessThan(-Layout(Lodge).Width / 2), "on the left wall, past the floor");
            Assert.That(board.Depth.GetValueOrDefault(), Is.GreaterThan(board.Width.GetValueOrDefault()), "along the wall: its face is turned into the room");
            Assert.That(z1 - z0, Is.GreaterThanOrEqualTo(0.35), "wide enough to read");
            Assert.That(y1 - y0, Is.GreaterThanOrEqualTo(0.15), "high enough to read");
            Assert.That(inFront, Is.Empty, "nothing of the backdrop stands in front of it");
        });
    }

    /// <summary>The fireplace is the room's centrepiece, as in the reference: a stone chimney angled across the back right corner, out in the room, its fire flickering.</summary>
    [Test]
    public void TheLodgesFireplace_StandsAngledInTheBackRightCorner_AndItsFireFlickers()
    {
        var lodge = Room(Lodge);
        var fireplace = lodge.Props.Single(prop => prop.Kind == PropKinds.LodgeFireplace);
        var design = DesignOf(PropKinds.LodgeFireplace);
        var quarter = Math.IEEERemainder(fireplace.Facing, Math.PI / 2);

        Assert.Multiple(() =>
        {
            Assert.That((fireplace.Spot.X > lodge.Width / 4, fireplace.Spot.Z > lodge.Depth / 4), Is.EqualTo((true, true)), "in the back right");
            Assert.That(Math.Abs(quarter), Is.GreaterThan(0.4), "angled across the corner, not square to a wall");
            Assert.That(fireplace.Block, Is.GreaterThan(0.8), "cats walk round it");
            Assert.That(fireplace.Radius, Is.GreaterThanOrEqualTo(1.5), "a centrepiece");
            Assert.That(design.Parts.Count(part => part.Cycle is { Count: > 1 }), Is.GreaterThanOrEqualTo(5), "the flames flicker");
        });
    }

    /// <summary>Nothing pokes up out of the rooms: the Lodge's walls are 4 m high, the Loft's roof meets at its ridge.</summary>
    [TestCase(Lodge, WallHeight, WallHeight)]
    [TestCase(Loft, LoftRidge, WallHeight)]
    public void NothingRisesAboveTheRoom(string id, double backdropTop, double propTop) =>
        Assert.Multiple(() =>
        {
            Assert.That(Look(id).Backdrop.Parts.Select((part, i) => (i, BackdropClearance.Box(part).Y1)).Where(p => p.Y1 > backdropTop + 1e-9), Is.Empty, "backdrop parts above the top");
            Assert.That(DrawnTops(id).Where(drawn => drawn.Top > propTop + 1e-9), Is.Empty, "props above the top");
        });

    /// <summary>Nothing stands out in the dark round a room: the backdrop keeps to its walls, and past the Loft's low side walls nothing rises over the roof's foot.</summary>
    [TestCaseSource(nameof(Rooms))]
    public void NothingStandsOutsideTheWalls(string id)
    {
        var layout = Layout(id);
        var boxes = Look(id).Backdrop.Parts.Select((part, i) => (i, Box: BackdropClearance.Box(part))).ToList();
        var past = boxes.Where(p => p.Box.X0 < (-layout.Width / 2) - 1.0 || p.Box.X1 > (layout.Width / 2) + 1.0 || p.Box.Z1 > (layout.Depth / 2) + 0.6 || p.Box.Z0 < (-layout.Depth / 2) - 0.3);
        var overTheEave = boxes.Where(p => (p.Box.X0 >= layout.Width / 2 || p.Box.X1 <= -layout.Width / 2) && p.Box.Y1 > LoftEave);

        Assert.Multiple(() =>
        {
            Assert.That(past.Select(p => p.i), Is.Empty, "beyond the walls");
            if (id == Loft)
            {
                Assert.That(overTheEave.Select(p => p.i), Is.Empty, "standing past the low side walls, over the roof's foot");
            }
        });
    }

    /// <summary>The tables are numbered as a player reads the room: back to front, then left to right.</summary>
    [TestCaseSource(nameof(Rooms))]
    public void TheGameTables_AreNumberedBackToFront_ThenLeftToRight(string id)
    {
        var tables = Room(id).Props.Where(prop => prop.Kind == PropKinds.Books2GameTable).Select(prop => prop.Spot).ToList();

        Assert.That(tables, Is.EqualTo(tables.OrderByDescending(spot => spot.Z).ThenBy(spot => spot.X).ToList()));
    }

    /// <summary>A cat arriving in the Loft has its name clear of the stairs' name over the opening.</summary>
    [Test]
    public void TheLoftsSpawn_StandsClearOfTheStairs()
    {
        var loft = Room(Loft);

        Assert.That(loft.Doors.Select(door => door.Spot.DistanceTo(loft.Spawn)), Has.All.GreaterThanOrEqualTo(3));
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
            Assert.That((chair.Spot.X > lodge.Width / 4, chair.Spot.Z < -lodge.Depth / 8), Is.EqualTo((true, true)), "at the front right, by the fire");
            // Drawn as big as the reference's furniture is to its room.
            Assert.That(new[] { purple, orange, chair }.Select(prop => prop.Radius / DesignOf(prop.Kind).Size), Has.All.InRange(1.3, 1.5));
        });
    }

    /// <summary>The Loft is a cluttered attic: boxes, crates, trunks and papers round its tables and all over its right half and front.</summary>
    [Test]
    public void TheLoft_IsClutteredRoundItsTables_AndOverItsFrontAndRightHalf()
    {
        var loft = Room(Loft);
        string[] clutter = [PropKinds.LoftBoxes, PropKinds.LoftTrunks, PropKinds.LoftPaperPile, PropKinds.Beach2Crate, PropKinds.BookStack, PropKinds.BoutiqueChest];
        var junk = loft.Props.Where(prop => clutter.Contains(prop.Kind)).ToList();
        var tables = loft.Props.Where(prop => prop.Kind == PropKinds.Books2GameTable).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(junk, Has.Count.GreaterThanOrEqualTo(12));
            Assert.That(tables.Select(table => junk.Count(thing => thing.Spot.DistanceTo(table.Spot) < 2.6)), Has.All.GreaterThanOrEqualTo(1), "something stacked by every table");
            Assert.That(junk.Count(thing => thing.Spot.X > 0), Is.GreaterThanOrEqualTo(6), "the right half");
            Assert.That(junk.Count(thing => thing.Spot.Z < -loft.Depth / 6), Is.GreaterThanOrEqualTo(4), "the front");
            Assert.That(loft.Props.Count(prop => prop.Kind == PropKinds.LoftChimney), Is.EqualTo(1), "the chimney stands in the room");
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
