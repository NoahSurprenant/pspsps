using System.Text.Json;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Foraging;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The wooden arch at the back of Peakside Village is a real door now, out to the Wildpaw Glade: a clearing in the woods
/// where wild pets live, with a great feast stump for a table (its great seat and stump seats round it), burrows under
/// straw thatch, a tree house, a golden statue over the bushes, a cliff ledge on the left and pines round it. It is a room
/// of its own, off the island map, reached only through the arch. Cats play Paw Four at the feast table, and pick mushrooms.
/// </summary>
public sealed class WildpawGladeTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Glade = "wildpaw-glade";
    private const string Village = "peakside-village";

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    private static RoomDefinition Room(string id) => Layout(id).ToDefinition(id);

    private static readonly string[] NewKinds =
    [
        PropKinds.GladeFeastTable, PropKinds.GladeBurrow, PropKinds.GladeTreeHouse, PropKinds.GladePlatformTree,
        PropKinds.GladeCliffLedge, PropKinds.GladeRockSteps, PropKinds.GladeRockBank, PropKinds.GladeCatStatue,
    ];

    /// <summary>How the camera looks down at a room: the rise per metre of a line from the floor back towards it (its pitch of 0.95 from overhead).</summary>
    private static readonly double SightRise = Math.Tan((Math.PI / 2) - 0.95);

    private const string Gold = "#e0b030";
    private const string SawnWood = "#d9b47a";
    private const string SeatLip = "#a8743f";
    private const string GreatSeatBack = "#8a5a34";

    private static (double Size, IReadOnlyList<PropPart> Parts) DesignOf(string kind)
    {
        var design = Content.PropDesignList.Single(d => d.Kind == kind);
        return (design.Size, design.Parts);
    }

    private static Prop Single(RoomDefinition room, string kind) => room.Props.Single(prop => prop.Kind == kind);

    [TestCase(Village, Glade, Glade, Village)]
    [TestCase(Glade, Village, Village, Glade)]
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

    /// <summary>The glade lies beyond the village's arch, its only way in: a room of its own, off the map.</summary>
    [Test]
    public void TheGlade_IsARoomOfItsOwn_NotOnTheIslandMapOrInTheOpenWorld() =>
        Assert.Multiple(() =>
        {
            Assert.That(Layout(Glade).Place, Is.Null);
            Assert.That(IslandMap.Places.Select(place => place.Room), Does.Not.Contain(Glade));
            Assert.That(Layout(Glade).Doors.Select(door => door.ToRoom), Is.EquivalentTo(new[] { Village }));
        });

    [TestCase(Glade)]
    [TestCase(Village)]
    public void ACat_CanWalkFromTheSpawnToEveryDoorAndBack(string id) =>
        Assert.That(RoomFloor.Problems(Room(id)), Is.Empty);

    [TestCase(Glade)]
    [TestCase(Village)]
    public void TheProps_KeepThePlacementRules(string id) =>
        Assert.That(PropPlacement.Problems(Room(id)), Is.Empty);

    [TestCase(Glade)]
    [TestCase(Village)]
    public void TheBackdrop_KeepsClearOfTheWalksAndTheProps(string id) =>
        Assert.Multiple(() =>
        {
            Assert.That(BackdropClearance.Problems(id, Layout(id), Look(id).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.InsideProps(id, Layout(id), Look(id).Backdrop.Parts), Is.Empty);
        });

    /// <summary>Nothing of the scenery sticks into the glade's floor, low enough to walk into, nor stands in its back edge.</summary>
    [Test]
    public void TheGladesBackdrop_HasNothingLowOverItsFloorOrInItsBackEdge() =>
        Assert.Multiple(() =>
        {
            Assert.That(BackdropClearance.LowPartsOverTheFloor(Glade, Layout(Glade), Look(Glade).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.InsideTheBackWall(Glade, Layout(Glade), Look(Glade).Backdrop.Parts), Is.Empty);
        });

    /// <summary>
    /// Richly decorated as the reference is, out in the woods: a few big pieces round open lawn and paths (no scattered
    /// fillers), the forest, bushes, statue and trees round it, and its ground painted with its lawns and path.
    /// </summary>
    [Test]
    public void TheGlade_IsRichlyDecorated_OutInTheOpen_WithAPainterOfItsOwn() =>
        Assert.Multiple(() =>
        {
            Assert.That(Look(Glade).Backdrop.Parts, Has.Count.GreaterThanOrEqualTo(250), "its scenery is thin");
            Assert.That(Layout(Glade).Props, Has.Count.InRange(9, 14), "as full as the reference");
            Assert.That(Look(Glade).OpenLandscape, Is.True, "out in the open, with no walls round it");
            Assert.That(Look(Glade).Ground, Is.Not.Null, "grass beyond its floor");
            Assert.That(Content.PainterList.Any(p => p.Id == Look(Glade).Floor?.Painter && p.Surface == PaintSurfaces.Floor), Is.True, "its ground has a painter of its own in the file");
            Assert.That(Room(Glade).Props.Count(prop => prop.Radius < 0.6), Is.LessThanOrEqualTo(2), "no small scraps scattered over the ground");
            Assert.That(Room(Glade).Props.Count(prop => prop.Radius >= 2.2), Is.GreaterThanOrEqualTo(4), "big pieces at the reference's scale");
        });

    /// <summary>Something to do: Paw Four at the feast table, the room's only game table, and a patch of mushrooms to pick.</summary>
    [Test]
    public void TheFeastTable_IsATableOfPawFour_AndAPatchOfMushroomsGrowsByTheBurrow()
    {
        var glade = Room(Glade);
        var patches = glade.Props.Where(prop => prop.Kind == PropKinds.FieldMushrooms).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(glade.GameTables, Is.EqualTo(1));
            Assert.That(glade.Props.Count(prop => prop.Kind == PropKinds.Books2GameTable), Is.Zero, "the feast table is the room's only table");
            Assert.That(patches, Has.Count.EqualTo(1));
            Assert.That(patches.Select(patch => RoomFloor.Walks(glade, patch.Spot)), Has.All.True, "a cat stands at the patch");
        });
    }

    /// <summary>The patch can be tapped: nothing the glade draws stands between it and the camera, and a cat walks to it from the spawn, and reaches it there.</summary>
    [Test]
    public void TheMushroomPatch_IsInSight_AndACatWalksToIt_AndReachesIt()
    {
        var glade = Room(Glade);
        var patch = Single(glade, PropKinds.FieldMushrooms);
        var solids = glade.Props.Where(prop => prop.Kind != PropKinds.FieldMushrooms).SelectMany(PlacedParts).Concat(Look(Glade).Backdrop.Parts)
            .Where(part => Thickness(part) >= 0.12).Select(BackdropClearance.Box).ToList();
        var beside = Beside(glade, patch.Spot);
        var state = new RoomState(glade with { Spawn = beside });
        var tom = Guid.NewGuid();
        state.Join(tom, "Tom", FurColor.Grey, "tom-tab", DateTimeOffset.UnixEpoch);

        Assert.Multiple(() =>
        {
            Assert.That(solids.Where(box => Hides(box, patch.Spot)), Is.Empty, "something drawn in front of the patch");
            Assert.That(RoomFloor.Problems(glade with { Spawn = beside }), Is.Empty, "a cat walks from the patch to the door, so to the spawn");
            Assert.That(state.MushroomsInReach(tom), Does.Contain(new MushroomPatch(Glade, patch.Spot)));
        });
    }

    /// <summary>
    /// The village's door to the glade is under its wooden arch: its mat on the paving in front of the arch's two posts
    /// (drawn past the edge of the floor), between them, where the path through the arch begins. It stands as far in from
    /// the edge as it must for the walks from it to the Lodge and the Phones to keep clear of the signpost, the arrow sign
    /// and the lamp by the arch, which stay where they were.
    /// </summary>
    [Test]
    public void TheVillagesArch_IsARealDoor_ItsMatInFrontOfTheArch()
    {
        var village = Room(Village);
        var door = village.GetDoor(Glade);
        var posts = Look(Village).Backdrop.Parts.Where(part => part.Shape == "box" && part.Colour == "#8a5a3a" && part.Height >= 4).ToList();
        var arch = new Position(posts.Average(part => part.At[0]), posts.Average(part => part.At[2]));

        Assert.Multiple(() =>
        {
            Assert.That(posts, Has.Count.EqualTo(2), "the arch's two posts");
            Assert.That(posts.Select(part => part.At[2]), Has.All.GreaterThan(village.Depth / 2), "the arch stands past the floor's back edge");
            Assert.That((door.Hatch, door.Stairs, door.Requires), Is.EqualTo(((DoorHatch?)null, false, (DoorRequirement?)null)), "walked onto like any door, with its mat and its keyboard button");
            Assert.That(door.Edge, Is.EqualTo(RoomEdge.North));
            Assert.That(door.Spot.X, Is.InRange(posts.Min(part => part.At[0]) + door.Radius, posts.Max(part => part.At[0]) - door.Radius), "between the arch's posts");
            Assert.That(door.Spot.DistanceTo(arch), Is.LessThan(4.5), "just in front of the arch");
            Assert.That(PropPlacement.BuildingOf(village, door), Is.Null, "no prop stands over it");
            Assert.That(RoomFloor.Walks(village, door.Spot), Is.True, "on the village's ground as it was: none added");
            Assert.That(RoomFloor.Walks(village, door.Arrival), Is.True);
        });
    }

    /// <summary>The village's other doors are as they were: the Lodge's at its porch steps, the Phones' on its apron.</summary>
    [Test]
    public void TheVillagesOtherDoors_AreAsTheyWere()
    {
        var doors = Layout(Village).Doors.Where(door => door.Id != Glade).Select(door => (door.Id, door.Edge, door.Offset, door.ToRoom, door.ToDoor, door.Inset));

        Assert.That(doors, Is.EqualTo(new[]
        {
            ("peakside-lodge", RoomEdge.North, 9.6, "peakside-lodge", Village, (double?)2.4),
            ("peakside-phones", RoomEdge.North, 13.0, "peakside-phones", Village, (double?)2.15),
        }));
    }

    /// <summary>
    /// Laid out as the reference: the feast table at the back of the middle with its great seat behind it, the cliff ledge
    /// on the left towards the front, a burrow at the back left and one on the right, the tree house at the back right, the
    /// door at the front where the path comes in, and the golden statue over the bushes behind the table, at its left.
    /// </summary>
    [Test]
    public void TheGlade_IsLaidOutAsTheReference()
    {
        var glade = Room(Glade);
        var table = Single(glade, PropKinds.GladeFeastTable);
        var ledge = Single(glade, PropKinds.GladeCliffLedge);
        var house = Single(glade, PropKinds.GladeTreeHouse);
        var burrows = glade.Props.Where(prop => prop.Kind == PropKinds.GladeBurrow).ToList();
        var door = glade.GetDoor(Village);
        var statue = Look(Glade).Backdrop.Parts.Where(part => part.Colour == Gold).Select(BackdropClearance.Box).ToList();
        var (w, d) = (glade.Width, glade.Depth);

        Assert.Multiple(() =>
        {
            Assert.That((Math.Abs(table.Spot.X) < 1, table.Spot.Z > 0), Is.EqualTo((true, true)), "the feast table at the back of the middle");
            Assert.That(glade.Props.MaxBy(prop => prop.Radius), Is.EqualTo(table), "the biggest piece");
            Assert.That((ledge.Spot.X < -w / 4, ledge.Spot.Z < 0), Is.EqualTo((true, true)), "the ledge on the left, towards the front");
            Assert.That(burrows, Has.Count.EqualTo(2));
            Assert.That(burrows.Count(b => b.Spot.X < -w / 4 && b.Spot.Z > d / 4), Is.EqualTo(1), "a burrow at the back left");
            Assert.That(burrows.Count(b => b.Spot.X > w / 4 && b.Spot.Z < 0), Is.EqualTo(1), "a burrow on the right");
            Assert.That((house.Spot.X > w / 4, house.Spot.Z > d / 4), Is.EqualTo((true, true)), "the tree house at the back right");
            Assert.That((door.Edge, Math.Abs(door.Spot.X) < 1.5), Is.EqualTo((RoomEdge.South, true)), "the way back at the front, where the path comes in");
            Assert.That(statue, Is.Not.Empty, "the golden statue");
            Assert.That(statue.Select(box => (box.X0 + box.X1) / 2), Has.All.LessThan(table.Spot.X), "left of the table");
            Assert.That(statue.Select(box => box.Z0), Has.All.GreaterThan(d / 2), "past the floor, over the bushes behind the table");
            Assert.That(statue.Max(box => box.Y1), Is.GreaterThanOrEqualTo(4), "standing high over them");
            Assert.That(glade.Props.Select(prop => prop.Kind), Has.Member(PropKinds.GladeRockBank).And.Member(PropKinds.Dock2ArrowSign), "the bank of rock and the sign back to the village");
        });
    }

    /// <summary>
    /// Every seat round the feast table faces it: each seat's back (the great seat's high back, each stump's lip of bark)
    /// stands on its far side from the table's middle, so a cat sat on it looks at the table. The great seat is behind it.
    /// </summary>
    [Test]
    public void EverySeat_FacesTheFeastTable()
    {
        var parts = DesignOf(PropKinds.GladeFeastTable).Parts;
        var tops = SeatTops(parts);
        var backs = parts.Where(part => part.Shape == "box" && ((part.Colour == SeatLip && part.Height < 0.3) || (part.Colour == GreatSeatBack && part.Width > 0.3))).ToList();

        Assert.That(tops, Has.Count.EqualTo(5), "the great seat and four stump seats");
        Assert.Multiple(() =>
        {
            foreach (var top in tops)
            {
                var (sx, sz) = (top.At[0], top.At[2]);
                var own = backs.Where(part => Math.Sqrt(Math.Pow(part.At[0] - sx, 2) + Math.Pow(part.At[2] - sz, 2)) < top.Diameter.GetValueOrDefault()).ToList();
                Assert.That(own, Is.Not.Empty, $"the seat at {sx},{sz} has a back");
                var (bx, bz) = (own.Average(part => part.At[0]) - sx, own.Average(part => part.At[2]) - sz);
                var (ox, oz) = (sx, sz);
                var along = ((bx * ox) + (bz * oz)) / (Math.Sqrt((bx * bx) + (bz * bz)) * Math.Sqrt((ox * ox) + (oz * oz)));
                Assert.That(along, Is.GreaterThan(0.9), $"the seat at {sx},{sz} has its back away from the table, so it faces it");
            }

            var greatSeat = tops.MaxBy(top => top.Diameter) ?? throw new InvalidOperationException("no great seat");
            Assert.That((Math.Abs(greatSeat.At[0]) < 0.1, greatSeat.At[2] > 2), Is.EqualTo((true, true)), "the great seat behind the table");
        });
    }

    /// <summary>
    /// The big pieces are drawn as big as the reference's are to its clearing: the feast table over four metres across its
    /// top, the tree house tall, each grown by a tenth to a half (a prop is drawn at its radius).
    /// </summary>
    [Test]
    public void TheBigPieces_AreDrawnAtTheReferencesScale()
    {
        var glade = Room(Glade);
        var table = Single(glade, PropKinds.GladeFeastTable);
        var house = Single(glade, PropKinds.GladeTreeHouse);
        string[] big = [PropKinds.GladeFeastTable, PropKinds.GladeCliffLedge, PropKinds.GladeTreeHouse];
        var tableTop = DesignOf(PropKinds.GladeFeastTable).Parts.Where(part => part.Shape == "cylinder" && part.Colour == SawnWood).Max(part => part.Diameter.GetValueOrDefault());

        Assert.Multiple(() =>
        {
            Assert.That(big.Select(kind => Single(glade, kind)).Select(prop => prop.Radius / DesignOf(prop.Kind).Size), Has.All.InRange(1.1, 1.6));
            Assert.That(tableTop * table.Radius / DesignOf(table.Kind).Size, Is.GreaterThanOrEqualTo(4), "a great table top");
            Assert.That(DesignOf(house.Kind).Parts.Max(part => BackdropClearance.Box(part).Y1) * house.Radius / DesignOf(house.Kind).Size, Is.GreaterThanOrEqualTo(7), "a tall tree house");
        });
    }

    /// <summary>Cats walk round the table, each of its seats, the ledge and the bank: none of them is walked over.</summary>
    [Test]
    public void CatsWalkRoundTheTableItsSeatsTheLedgeAndTheBank()
    {
        var glade = Room(Glade);
        var table = Single(glade, PropKinds.GladeFeastTable);
        var k = table.Radius / DesignOf(table.Kind).Size;
        var seats = SeatTops(DesignOf(table.Kind).Parts).Select(part => new Position(table.Spot.X + (part.At[0] * k), table.Spot.Z + (part.At[2] * k)));

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Walks(glade, table.Spot), Is.False, "the table");
            Assert.That(seats.Where(seat => RoomFloor.Walks(glade, seat)), Is.Empty, "the seats");
            Assert.That(RoomFloor.Walks(glade, Single(glade, PropKinds.GladeCliffLedge).Spot), Is.False, "the ledge");
            Assert.That(RoomFloor.Walks(glade, Single(glade, PropKinds.GladeRockBank).Spot), Is.False, "the bank");
        });
    }

    /// <summary>
    /// The front scenery frames the view without hiding the glade: every prop's base, and a cat's feet (0.3 m up) anywhere
    /// on the walkable front metre of the floor, stay in sight of the camera.
    /// </summary>
    [Test]
    public void TheFrontScenery_HidesNoPropsBase_NorACatsFeetOnTheFrontStrip()
    {
        var glade = Room(Glade);
        var front = -glade.Depth / 2;
        var scenery = Look(Glade).Backdrop.Parts.Where(part => part.At[2] < front && Thickness(part) >= 0.12).Select(BackdropClearance.Box).ToList();
        var strip = Enumerable.Range(0, (int)(glade.Width / 0.25) + 1).SelectMany(i => Enumerable.Range(1, 4).Select(j => new Position(-glade.Width / 2 + (i * 0.25), front + (j * 0.25))))
            .Where(spot => RoomFloor.Walks(glade, spot)).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(scenery, Is.Not.Empty, "the front is framed");
            Assert.That(strip, Is.Not.Empty, "the front strip is walked on");
            Assert.That(glade.Props.Where(prop => scenery.Any(box => Hides(box, prop.Spot, 0))).Select(prop => $"{prop.Kind} at {prop.Spot}"), Is.Empty, "props whose base the front scenery hides");
            Assert.That(strip.Where(spot => scenery.Any(box => Hides(box, spot, 0.3))).Select(spot => spot.ToString()), Is.Empty, "spots on the front strip where a cat's feet are hidden");
        });
    }

    /// <summary>A cat arriving in the glade has its name clear of the door's.</summary>
    [Test]
    public void TheSpawn_StandsClearOfTheDoor()
    {
        var glade = Room(Glade);

        Assert.That(glade.Doors.Select(door => door.Spot.DistanceTo(glade.Spawn)), Has.All.GreaterThanOrEqualTo(3));
    }

    /// <summary>
    /// Nothing of the new designs floats or sinks: each stands on the ground, and every part of it is held up, by the ground
    /// or by a part that is (touching it, within a couple of centimetres).
    /// </summary>
    [Test]
    public void TheNewDesigns_StandOnTheGround_WithNoPartFloating() =>
        Assert.Multiple(() =>
        {
            foreach (var kind in NewKinds)
            {
                var boxes = DesignOf(kind).Parts.Select(BackdropClearance.Box).ToList();
                Assert.That(boxes.Min(box => box.Y0), Is.InRange(-0.02, 0.02), kind);
                Assert.That(Floating(boxes), Is.Empty, $"{kind}: parts held up by nothing");
            }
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

    /// <summary>Each seat's sawn top in the feast table's design (its outer ring of cut wood, low down: the table's own top is higher), one a seat.</summary>
    private static List<PropPart> SeatTops(IReadOnlyList<PropPart> parts) =>
        [.. parts.Where(part => part.Shape == "cylinder" && part.Colour == SawnWood && part.At[1] < 1)
            .GroupBy(part => (Math.Round(part.At[0], 2), Math.Round(part.At[2], 2)))
            .Select(rings => rings.MaxBy(part => part.Diameter) ?? throw new InvalidOperationException("no ring"))];

    /// <summary>The parts (by number) not held up: neither on the ground nor touching, part by part, one that is.</summary>
    private static IEnumerable<int> Floating(List<(double X0, double X1, double Y0, double Y1, double Z0, double Z1)> boxes)
    {
        const double Touch = 0.02;
        var held = boxes.Select(box => box.Y0 <= Touch).ToArray();
        for (var grew = true; grew;)
        {
            grew = false;
            for (var i = 0; i < boxes.Count; i++)
            {
                var a = boxes[i];
                if (!held[i] && boxes.Where((_, j) => held[j]).Any(b => a.X0 <= b.X1 + Touch && b.X0 <= a.X1 + Touch && a.Y0 <= b.Y1 + Touch && b.Y0 <= a.Y1 + Touch && a.Z0 <= b.Z1 + Touch && b.Z0 <= a.Z1 + Touch))
                {
                    held[i] = grew = true;
                }
            }
        }

        return Enumerable.Range(0, boxes.Count).Where(i => !held[i]).Select(i => i + 1);
    }

    /// <summary>A prop's parts as drawn in the room: turned to its facing, grown to its radius, at its spot.</summary>
    private static IEnumerable<PropPart> PlacedParts(Prop prop)
    {
        var (size, parts) = DesignOf(prop.Kind);
        var k = prop.Radius / size;
        var (cos, sin) = (Math.Cos(prop.Facing), Math.Sin(prop.Facing));
        return parts.Select(part => part with
        {
            At = [prop.Spot.X + (((part.At[0] * cos) + (part.At[2] * sin)) * k), part.At[1] * k, prop.Spot.Z + (((-part.At[0] * sin) + (part.At[2] * cos)) * k)],
            Width = part.Width * k,
            Height = part.Height * k,
            Depth = part.Depth * k,
            Diameter = part.Diameter * k,
            Top = part.Top * k,
            Turn = [part.Turn is { Length: > 0 } x ? x[0] : 0, (part.Turn is { Length: > 1 } y ? y[1] : 0) + prop.Facing, part.Turn is { Length: > 2 } z ? z[2] : 0],
        });
    }

    /// <summary>A part's thinnest measure: thin marks are thinner than anything that hides the ground.</summary>
    private static double Thickness(PropPart part) => part.Shape switch
    {
        "box" => Math.Min(part.Width ?? 0, Math.Min(part.Height ?? 0, part.Depth ?? 0)),
        "cylinder" => Math.Min(Math.Max(part.Diameter ?? 0, part.Top ?? 0), part.Height ?? 0),
        _ => part.Diameter ?? 0,
    };

    /// <summary>Whether <paramref name="box"/> stands on the line from the ground at <paramref name="spot"/> (a hand's height up) back to the camera.</summary>
    private static bool Hides((double X0, double X1, double Y0, double Y1, double Z0, double Z1) box, Position spot, double up = 0.2)
    {
        if (spot.X <= box.X0 || spot.X >= box.X1)
        {
            return false;
        }

        // The line goes towards the front (-z) and up: at t metres forward it is SightRise t up from <up>.
        var from = Math.Max(0, Math.Max(spot.Z - box.Z1, (box.Y0 - up) / SightRise));
        var to = Math.Min(spot.Z - box.Z0, (box.Y1 - up) / SightRise);
        return from < to;
    }

    /// <summary>A spot a cat stands on beside <paramref name="spot"/>, half a metre off it.</summary>
    private static Position Beside(RoomDefinition room, Position spot) =>
        Enumerable.Range(0, 8).Select(i => new Position(spot.X + (0.5 * Math.Cos(i * Math.PI / 4)), spot.Z + (0.5 * Math.Sin(i * Math.PI / 4))))
            .First(near => RoomFloor.Walks(room, near));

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
