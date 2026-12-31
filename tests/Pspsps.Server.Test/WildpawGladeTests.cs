using System.Text.Json;
using System.Text.Json.Nodes;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The wooden arch at the back of Peakside Village is a real door now, out to the Wildpaw Glade: a clearing in the woods
/// where wild pets live, with a great feast stump for a table up on a round plateau (its great seat and stump seats round
/// it, a little frog on each), burrows under straw thatch, a tree house, a golden statue over the bushes, a great
/// cliff ledge with a cave on the left and pines round it. It is a room of its own, off the island map, reached only
/// through the arch. Cats play Paw Four at the feast table.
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
        PropKinds.GladeFeastTable, PropKinds.GladeBurrow, PropKinds.GladeCliffLedge, PropKinds.GladeRockSteps, PropKinds.GladeRockBank,
    ];

    /// <summary>How the camera looks down at a room: the rise per metre of a line from the floor back towards it (its pitch of 0.95 from overhead).</summary>
    private static readonly double SightRise = Math.Tan((Math.PI / 2) - 0.95);

    private const string Gold = "#e0b030";
    private const string Glow = "#ffd866";
    private const string SawnWood = "#d9b47a";
    private const string SeatLip = "#a8743f";
    private const string GreatSeatBack = "#93603a";
    private const string CaveDark = "#2b2026";
    private const string Paving = "#cdb98a";

    private static (double Size, IReadOnlyList<PropPart> Parts) DesignOf(string kind)
    {
        var design = Content.PropDesignList.Single(d => d.Kind == kind);
        return (design.Size, design.Parts);
    }

    private static Prop Single(RoomDefinition room, string kind) => room.Props.Single(prop => prop.Kind == kind);

    private static JsonNode RoomInTheFile(string id)
    {
        using var stream = typeof(ContentFile).Assembly.GetManifestResourceStream("ContentDrafts.json")
            ?? throw new InvalidOperationException("no ContentDrafts.json in the build");
        var file = JsonNode.Parse(stream) ?? throw new InvalidOperationException("an empty content file");
        return file["rooms"]?.AsArray().Single(room => room?["id"]?.GetValue<string>() == id)?.DeepClone()
            ?? throw new InvalidOperationException($"no {id} in the file");
    }

    private static JsonNode VillageBefore() =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "peakside-village-before.json")))
            ?? throw new InvalidOperationException("no village before");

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
    /// fillers), the forest, bushes, statue and trees round it, its ground painted with its lawns and path, and that ground
    /// running on past the floor in the floor's own green, so the clearing has no hard edge.
    /// </summary>
    [Test]
    public void TheGlade_IsRichlyDecorated_OutInTheOpen_WithAPainterOfItsOwn()
    {
        var painter = Content.PainterList.SingleOrDefault(p => p.Id == Look(Glade).Floor?.Painter && p.Surface == PaintSurfaces.Floor);

        Assert.Multiple(() =>
        {
            Assert.That(Look(Glade).Backdrop.Parts, Has.Count.GreaterThanOrEqualTo(250), "its scenery is thin");
            Assert.That(Layout(Glade).Props, Has.Count.InRange(9, 14), "as full as the reference");
            Assert.That(Look(Glade).OpenLandscape, Is.True, "out in the open, with no walls round it");
            Assert.That(painter, Is.Not.Null, "its ground has a painter of its own in the file");
            Assert.That(painter?.Steps[0].Colour, Is.EqualTo(Look(Glade).Ground?.Colour), "the grass past the floor is the floor's own, so its edge doesn't show");
            Assert.That(Room(Glade).Props.Count(prop => prop.Radius < 0.6), Is.LessThanOrEqualTo(2), "no small scraps scattered over the ground");
            Assert.That(Room(Glade).Props.Count(prop => prop.Radius >= 2.2), Is.GreaterThanOrEqualTo(4), "big pieces at the reference's scale");
        });
    }

    /// <summary>Something to do: Paw Four at the feast table, the room's only game table. No mushrooms: the world has as many patches as picking may pay for.</summary>
    [Test]
    public void TheFeastTable_IsTheGladesTableOfPawFour() =>
        Assert.Multiple(() =>
        {
            Assert.That(Room(Glade).GameTables, Is.EqualTo(1));
            Assert.That(Room(Glade).Props.Count(prop => prop.Kind == PropKinds.Books2GameTable), Is.Zero, "the feast table is the room's only table");
            Assert.That(Room(Glade).Props.Count(prop => prop.Kind == PropKinds.FieldMushrooms), Is.Zero);
        });

    /// <summary>
    /// The village's door to the glade is under its wooden arch, at the start of the path through it: its mat on the arch's
    /// axis as near the arch as a door's mat stands, the path's strip running from the arch down to the floor's edge with
    /// two plank steps, and its paving on over the floor to the mat. Cats come in through it clear of the spawn.
    /// </summary>
    [Test]
    public void TheVillagesArch_IsARealDoor_AtTheStartOfThePathThroughIt()
    {
        var village = Room(Village);
        var door = village.GetDoor(Glade);
        var parts = Look(Village).Backdrop.Parts;
        var posts = parts.Where(part => part.Shape == "box" && part.Colour == "#8a5a3a" && part.Height >= 4).ToList();
        var arch = new Position(posts.Average(part => part.At[0]), posts.Average(part => part.At[2]));
        var paving = parts.Where(part => part.Shape == "box" && part.Colour == Paving && Math.Abs(part.At[0] - arch.X) < 0.01).Select(BackdropClearance.Box).ToList();
        var steps = parts.Where(part => part.Shape == "box" && part.Colour == "#a9744a" && Math.Abs(part.At[0] - arch.X) < 0.01 && part.At[1] < 0.6).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(posts, Has.Count.EqualTo(2), "the arch's two posts");
            Assert.That(posts.Select(part => part.At[2]), Has.All.GreaterThan(village.Depth / 2), "the arch stands past the floor's back edge");
            Assert.That((door.Hatch, door.Stairs, door.Requires), Is.EqualTo(((DoorHatch?)null, false, (DoorRequirement?)null)), "walked onto like any door, with its mat and its keyboard button");
            Assert.That(door.Edge, Is.EqualTo(RoomEdge.North));
            Assert.That(door.Spot.X, Is.EqualTo(arch.X).Within(1e-9), "on the arch's axis");
            Assert.That(door.Spot.DistanceTo(arch), Is.LessThan(2.8), "close in front of the arch");
            Assert.That(PropPlacement.BuildingOf(village, door), Is.Null, "no prop stands over it");
            Assert.That(RoomFloor.Walks(village, door.Spot), Is.True, "on the village's ground as it was: none added");
            Assert.That(door.Arrival.DistanceTo(village.Spawn), Is.GreaterThanOrEqualTo(1.2), "a cat coming in stands clear of the spawn");
            Assert.That(paving.Any(box => box.Z0 <= village.Depth / 2 + 1e-9 && box.Z1 >= arch.Z + 1), Is.True, "the path's strip runs from past the arch down to the floor's edge");
            Assert.That(paving.Any(box => box.Y1 <= 0.05 && box.Z0 <= door.Spot.Z && box.Z1 >= village.Depth / 2 - 1e-9), Is.True, "its paving runs on over the floor to the mat");
            Assert.That(steps, Has.Count.EqualTo(2), "two plank steps up onto it at the edge");
        });
    }

    /// <summary>
    /// The village is drawn as it was (peakside-village-before.json) but for the arch's door: its doors and ground are
    /// checked by the doors' own tests; of its props only the signpost by the arch steps 0.4 m aside off the mat, and it
    /// and the arrow sign by the arch are solid now (cats walk round them; the lamp post there is walked past, as lamps are); of its scenery only the arch's path
    /// strip reaches the floor's edge, with two plank steps and the paving to the mat after it.
    /// </summary>
    [Test]
    public void TheVillage_IsAsItWas_ButForTheArchsDoor_ItsPath_AndTheSolidSignsByIt()
    {
        var now = RoomInTheFile(Village);
        var before = VillageBefore();
        var propsNow = now["layout"]?["props"]?.Deserialize<List<Prop>>(ContentFile.Json) ?? throw new InvalidOperationException("no props now");
        var propsBefore = before["layout"]?["props"]?.Deserialize<List<Prop>>(ContentFile.Json) ?? throw new InvalidOperationException("no props before");
        var partsNow = now["look"]?["backdrop"]?["parts"]?.AsArray() ?? throw new InvalidOperationException("no parts now");
        var partsBefore = before["look"]?["backdrop"]?["parts"]?.AsArray() ?? throw new InvalidOperationException("no parts before");
        var strip = partsBefore.Select((part, i) => (part, i)).Single(p => p.part?["colour"]?.GetValue<string>() == Paving && p.part?["depth"]?.GetValue<double>() == 7.5).i;
        var expectedProps = propsBefore.Select(prop => (prop.Kind, prop.Spot.X, prop.Spot.Z) switch
        {
            (PropKinds.ShoreSignpost, 1.6, 6.6) => prop with { Spot = new Position(2, 6.6), Block = 0.45 },
            (PropKinds.Dock2ArrowSign, 3.6, 6.9) => prop with { Spot = new Position(3.6, 7.1), Block = 0.45 },
            // Out of the way of the chairlift and the walks to it (ChairliftTests).
            (PropKinds.Village2TubePile, -3, 1.5) => prop with { Spot = new Position(-2, 0.1) },
            (PropKinds.ShoreTubes, -0.6, -1.4) => prop with { Spot = new Position(0.9, -1.6) },
            (PropKinds.ShoreTubes, 1, -0.4) => prop with { Spot = new Position(2, -0.4) },
            (PropKinds.ShorePine, -12.2, -4.4) => prop with { Spot = new Position(-12.2, -6.6) },
            _ => prop,
        }).ToList();
        var stripNow = partsNow[strip]?.Deserialize<PropPart>(ContentFile.Json) ?? throw new InvalidOperationException("no strip");
        var stripBefore = partsBefore[strip]?.Deserialize<PropPart>(ContentFile.Json) ?? throw new InvalidOperationException("no strip before");
        now["layout"]?.AsObject().Remove("paths");
        var apron = partsBefore.Select((part, i) => (part, i)).Single(p => p.part?["at"]?.ToJsonString() == "[15.7,0.015,7.2]").i;
        foreach (var room in new[] { now, before })
        {
            room["layout"]?.AsObject().Remove("doors");
            room["layout"]?.AsObject().Remove("walkable");
            room["layout"]?.AsObject().Remove("props");
            room["look"]?["backdrop"]?.AsObject().Remove("parts");
        }

        Assert.Multiple(() =>
        {
            Assert.That(JsonNode.DeepEquals(now, before), Is.True, "its look, painters, size, spawn and place");
            Assert.That(propsNow, Is.EqualTo(expectedProps), "the same props, but the signs by the arch");
            Assert.That(partsNow, Has.Count.EqualTo(partsBefore.Count + 10), "ten new parts: two steps and the paving before the arch, the same at the Phones' doors, and the lantern under the arch, last");
            Assert.That(Enumerable.Range(0, strip).Where(i => !JsonNode.DeepEquals(partsNow[i], partsBefore[i])), Is.Empty, "the parts before the strip, as they were");
            Assert.That(Enumerable.Range(strip + 1, partsBefore.Count - strip - 1).Where(i => i != apron && !JsonNode.DeepEquals(partsNow[i + 3], partsBefore[i])), Is.Empty, "the parts after it, as they were, but for the Phones' apron, which is the path to its door now");
            Assert.That(stripNow with { Depth = stripBefore.Depth, At = stripBefore.At }, Is.EqualTo(stripBefore).Using<PropPart>((a, b) => JsonSerializer.Serialize(a, ContentFile.Json) == JsonSerializer.Serialize(b, ContentFile.Json)), "the strip as it was but for its depth and where it lies along z");
            Assert.That((stripNow.At[0], stripNow.At[1]), Is.EqualTo((stripBefore.At[0], stripBefore.At[1])), "at the same x and height");
            Assert.That(BackdropClearance.Box(stripNow).Z1, Is.EqualTo(BackdropClearance.Box(stripBefore).Z1).Within(1e-9), "the strip still runs as far back");
            Assert.That(BackdropClearance.Box(stripNow).Z0, Is.EqualTo(Layout(Village).Depth / 2).Within(1e-9), "and now down to the floor's edge");
            Assert.That(Enumerable.Range(strip + 1, 3).Select(i => partsNow[i]?["colour"]?.GetValue<string>()), Is.EqualTo(new[] { "#a9744a", "#a9744a", Paving }));
        });
    }

    /// <summary>The village's other doors: the Lodge's at its porch steps, the Phones' on its apron, before the building's own doors.</summary>
    [Test]
    public void TheVillagesOtherDoors_AreAtTheirBuildings()
    {
        var doors = Layout(Village).Doors.Where(door => door.Id != Glade && door.Hatch?.IsLift != true).Select(door => (door.Id, door.Edge, door.Offset, door.ToRoom, door.ToDoor, door.Inset));

        Assert.That(doors, Is.EqualTo(new[]
        {
            ("peakside-lodge", RoomEdge.North, 9.6, "peakside-lodge", Village, (double?)2.4),
            ("peakside-phones", RoomEdge.North, 17.3, "peakside-phones", Village, (double?)0.62),
        }));
    }

    /// <summary>
    /// Laid out as the reference: the feast table at the back of the middle up on a round plateau, its great seat behind
    /// it, a bank of rock along the plateau's right running to the back right, the cliff ledge on the left towards the
    /// front, the burrow on its rock steps at the back left and one on the right, the tree house past the back right, the
    /// door at the front where the path comes in, and the golden statue over the bushes behind the table, at its left.
    /// </summary>
    [Test]
    public void TheGlade_IsLaidOutAsTheReference()
    {
        var glade = Room(Glade);
        var table = Single(glade, PropKinds.GladeFeastTable);
        var ledge = Single(glade, PropKinds.GladeCliffLedge);
        var steps = Single(glade, PropKinds.GladeRockSteps);
        var bank = Single(glade, PropKinds.GladeRockBank);
        var burrow = Single(glade, PropKinds.GladeBurrow);
        var door = glade.GetDoor(Village);
        var plateau = glade.Terraces.Single();
        var parts = Look(Glade).Backdrop.Parts;
        var statue = parts.Where(part => part.Colour == Gold).Select(BackdropClearance.Box).ToList();
        var treeHouse = parts.Where(part => part.Colour == Glow && part.At[2] > glade.Depth / 2).ToList();
        var (w, d) = (glade.Width, glade.Depth);
        var inPlateau = Math.Pow((table.Spot.X - plateau.X) / (plateau.Width / 2), 2) + Math.Pow((table.Spot.Z - plateau.Z) / (plateau.Depth / 2), 2);

        Assert.Multiple(() =>
        {
            Assert.That((Math.Abs(table.Spot.X) < 1, table.Spot.Z > 0), Is.EqualTo((true, true)), "the feast table at the back of the middle");
            Assert.That(glade.Props.MaxBy(prop => prop.Radius), Is.EqualTo(table), "the biggest piece");
            Assert.That(plateau.Round, Is.True, "a round plateau");
            Assert.That(plateau.Height, Is.InRange(0.3, 0.6), "a step or two up");
            Assert.That(inPlateau, Is.LessThan(0.2), "the table up on its middle");
            Assert.That(bank.Spot.X, Is.GreaterThan(plateau.X + (plateau.Width / 2) - 1.5), "the bank along the plateau's right");
            Assert.That((Math.Cos(bank.Facing) > 0, -Math.Sin(bank.Facing) > 0), Is.EqualTo((true, true)), "running to the back right");
            Assert.That((ledge.Spot.X < -w / 4, ledge.Spot.Z < 0), Is.EqualTo((true, true)), "the ledge on the left, towards the front");
            Assert.That((steps.Spot.X < -w / 4, steps.Spot.Z > d / 4), Is.EqualTo((true, true)), "the burrow on its rock steps at the back left");
            Assert.That((burrow.Spot.X > w / 4, burrow.Spot.Z < 0), Is.EqualTo((true, true)), "a burrow on the right");
            Assert.That(treeHouse.Select(part => part.At[0]), Has.All.GreaterThan(w / 4), "the tree house past the back right");
            Assert.That(treeHouse, Is.Not.Empty);
            Assert.That((door.Edge, Math.Abs(door.Spot.X) < 1.5), Is.EqualTo((RoomEdge.South, true)), "the way back at the front, where the path comes in");
            Assert.That(statue, Is.Not.Empty, "the golden statue");
            Assert.That(statue.Select(box => (box.X0 + box.X1) / 2), Has.All.LessThan(table.Spot.X), "left of the table");
            Assert.That(statue.Select(box => box.Z0), Has.All.GreaterThan(d / 2), "past the floor, over the bushes behind the table");
            Assert.That(statue.Max(box => box.Y1), Is.GreaterThanOrEqualTo(4), "standing high over them");
        });
    }

    /// <summary>
    /// The great cliff ledge is huge, as the reference's: over six metres across and four high, a shelf jutting out over its
    /// front, and a cave's dark mouth under it.
    /// </summary>
    [Test]
    public void TheCliffLedge_IsHuge_WithAnOverhangAndACave()
    {
        var ledge = Single(Room(Glade), PropKinds.GladeCliffLedge);
        var (size, parts) = DesignOf(ledge.Kind);
        var k = ledge.Radius / size;
        var boxes = parts.Select(BackdropClearance.Box).ToList();
        var cave = parts.Where(part => part.Colour == CaveDark).Select(BackdropClearance.Box).ToList();
        var body = boxes.Where(box => box.Y0 < 0.01).ToList();

        Assert.Multiple(() =>
        {
            Assert.That((boxes.Max(box => box.X1) - boxes.Min(box => box.X0)) * k, Is.GreaterThanOrEqualTo(6), "over six metres across");
            Assert.That(boxes.Max(box => box.Y1) * k, Is.GreaterThanOrEqualTo(4), "over four metres high");
            Assert.That(cave, Is.Not.Empty, "a cave");
            Assert.That(cave.Max(box => box.Y1) * k, Is.GreaterThanOrEqualTo(1.8), "its mouth tall enough to walk into");
            Assert.That(boxes.Any(box => box.Y0 > 2 && box.Z0 < cave.Min(c => c.Z0) && box.X0 <= cave.Min(c => c.X0) && box.X1 >= cave.Max(c => c.X1)), Is.True, "a shelf jutting out over the cave's mouth");
            Assert.That(body, Is.Not.Empty);
        });
    }

    /// <summary>
    /// Every seat round the feast table faces it: each seat's back (the great seat's high back, each stump's lip of bark)
    /// stands on its far side from the table's middle, so a cat sat on it looks at the table. The great seat is behind it,
    /// its back one smooth round piece, not boards; a little frog sits on each stump seat.
    /// </summary>
    [Test]
    public void EverySeat_FacesTheFeastTable_TheGreatSeatHasASmoothHighBack_AndAFrogSitsOnEachStump()
    {
        var parts = DesignOf(PropKinds.GladeFeastTable).Parts;
        var tops = SeatTops(parts);
        var backs = parts.Where(part => (part.Shape == "box" && part.Colour == SeatLip && part.Height < 0.3) || (part.Shape == "cylinder" && part.Colour == GreatSeatBack)).ToList();
        var pets = parts.Where(part => part.Shape == "ball" && part.Diameter is > 0.6 and < 0.7 && part.At[1] > 0.6).ToList();

        Assert.That(tops, Has.Count.EqualTo(5), "the great seat and four stump seats");
        Assert.Multiple(() =>
        {
            foreach (var top in tops)
            {
                var (sx, sz) = (top.At[0], top.At[2]);
                var own = backs.Where(part => Math.Sqrt(Math.Pow(part.At[0] - sx, 2) + Math.Pow(part.At[2] - sz, 2)) < top.Diameter.GetValueOrDefault()).ToList();
                Assert.That(own, Is.Not.Empty, $"the seat at {sx},{sz} has a back");
                var (bx, bz) = (own.Average(part => part.At[0]) - sx, own.Average(part => part.At[2]) - sz);
                var along = ((bx * sx) + (bz * sz)) / (Math.Sqrt((bx * bx) + (bz * bz)) * Math.Sqrt((sx * sx) + (sz * sz)));
                Assert.That(along, Is.GreaterThan(0.9), $"the seat at {sx},{sz} has its back away from the table, so it faces it");
            }

            var greatSeat = tops.MaxBy(top => top.Diameter) ?? throw new InvalidOperationException("no great seat");
            Assert.That((Math.Abs(greatSeat.At[0]) < 0.1, greatSeat.At[2] > 2), Is.EqualTo((true, true)), "the great seat behind the table");
            var back = parts.Where(part => part.Shape == "cylinder" && part.Colour == GreatSeatBack).ToList();
            Assert.That(back, Has.Count.EqualTo(1), "its back one smooth round piece");
            Assert.That(back.Single().Height, Is.GreaterThanOrEqualTo(1.8), "a high back");
            Assert.That(parts.Count(part => part.Shape == "box" && part.Colour == "#8a5a34"), Is.Zero, "no boards");
            Assert.That(tops.Where(top => top != greatSeat).Select(top => pets.Count(pet => Math.Abs(pet.At[0] - top.At[0]) < 0.3 && Math.Abs(pet.At[2] - top.At[2]) < 0.3 && pet.At[1] > top.At[1])), Has.All.EqualTo(1), "a frog on each stump seat");
        });
    }

    /// <summary>
    /// The big pieces are drawn as big as the reference's are to its clearing: the feast table over four metres across its
    /// top, each grown by a tenth to a half (a prop is drawn at its radius); two big pines at the front right.
    /// </summary>
    [Test]
    public void TheBigPieces_AreDrawnAtTheReferencesScale()
    {
        var glade = Room(Glade);
        var table = Single(glade, PropKinds.GladeFeastTable);
        string[] big = [PropKinds.GladeFeastTable, PropKinds.GladeCliffLedge];
        var tableTop = DesignOf(PropKinds.GladeFeastTable).Parts.Where(part => part.Shape == "cylinder" && part.Colour == SawnWood).Max(part => part.Diameter.GetValueOrDefault());
        var pines = glade.Props.Where(prop => prop.Kind == PropKinds.FieldPine).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(big.Select(kind => Single(glade, kind)).Select(prop => prop.Radius / DesignOf(prop.Kind).Size), Has.All.InRange(1.1, 1.6));
            Assert.That(tableTop * table.Radius / DesignOf(table.Kind).Size, Is.GreaterThanOrEqualTo(4), "a great table top");
            Assert.That(pines, Has.Count.EqualTo(2), "two big pines");
            Assert.That(pines.Select(pine => (pine.Spot.X > glade.Width / 4, pine.Spot.Z < -glade.Depth / 4)), Has.All.EqualTo((true, true)), "at the front right");
        });
    }

    /// <summary>Cats walk round the table, each of its seats, the ledge, the bank and the rock steps: none of them is walked over.</summary>
    [Test]
    public void CatsWalkRoundTheTableItsSeatsTheLedgeTheBankAndTheSteps()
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
            Assert.That(RoomFloor.Walks(glade, Single(glade, PropKinds.GladeRockSteps).Spot), Is.False, "the rock steps");
        });
    }

    /// <summary>
    /// The front scenery frames the view without hiding the glade: every prop's base, and a cat's feet (0.3 m up) anywhere
    /// on the walkable front metre of the floor, stay in sight of the camera. A chunky boulder stands in it at the left.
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
            Assert.That(scenery.Any(box => box.X1 < 0 && box.Y1 - box.Y0 >= 1 && box.X1 - box.X0 >= 2), Is.True, "a chunky boulder at the front left");
            Assert.That(strip, Is.Not.Empty, "the front strip is walked on");
            Assert.That(glade.Props.Where(prop => scenery.Any(box => Hides(box, prop.Spot, 0))).Select(prop => $"{prop.Kind} at {prop.Spot}"), Is.Empty, "props whose base the front scenery hides");
            Assert.That(strip.Where(spot => scenery.Any(box => Hides(box, spot, 0.3))).Select(spot => spot.ToString()), Is.Empty, "spots on the front strip where a cat's feet are hidden");
        });
    }

    /// <summary>
    /// Nothing floats off the plateau's edge: a prop stands at the ground's height at its middle (up on the plateau, on a
    /// step of it or on the grass), so every part of it that stands on the ground must have ground under it no more than a
    /// few centimetres lower, or it hangs in the air (the bank of rock along the plateau's right, the great seat's back).
    /// </summary>
    [Test]
    public void NoPartOfAPropStandingOnTheGround_HangsOverLowerGround()
    {
        var glade = Room(Glade);
        var hanging = new List<string>();
        foreach (var prop in glade.Props)
        {
            var under = GroundHeight(glade.Terraces, prop.Spot);
            foreach (var (x0, x1, y0, _, z0, z1) in PlacedParts(prop).Select(BackdropClearance.Box).Where(box => box.Y0 <= 0.05))
            {
                var (cx, cz) = ((x0 + x1) / 2, (z0 + z1) / 2);
                foreach (var spot in new Position[] { new(cx, cz), new(x0, cz), new(x1, cz), new(cx, z0), new(cx, z1) })
                {
                    var drop = under - GroundHeight(glade.Terraces, spot);
                    if (drop > 0.05)
                    {
                        hanging.Add($"{prop.Kind} at {prop.Spot}: a part over {spot} hangs {drop:F2} m up");
                    }
                }
            }
        }

        Assert.That(hanging.Distinct(), Is.Empty);
    }

    /// <summary>A cat arriving in the glade has its name clear of the door's.</summary>
    [Test]
    public void TheSpawn_StandsClearOfTheDoor()
    {
        var glade = Room(Glade);

        Assert.That(glade.Doors.Select(door => door.Spot.DistanceTo(glade.Spawn)), Has.All.GreaterThanOrEqualTo(4.5));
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

    /// <summary>A kind goes in both files, drawn the same, and inside the circle placement keeps clear; each is placed in the glade.</summary>
    [Test]
    public void TheNewDesigns_AreInBothFiles_DrawInsideTheirSize_AndArePlaced()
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
                Assert.That(Layout(Glade).Props.Select(prop => prop.Kind), Has.Member(kind), $"{kind} is placed");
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

    /// <summary>
    /// How high the ground is at <paramref name="spot"/>, as the browser stacks a terrace (terraces.ts, slabs and
    /// groundHeight): steps of about 0.2 m, each reaching a little further out than the one over it, the top a hair higher
    /// when it is painted.
    /// </summary>
    private static double GroundHeight(IReadOnlyList<RoomTerrace> terraces, Position spot)
    {
        const double StepRise = 0.2;
        const double StepsReach = 1;
        var height = 0.0;
        foreach (var terrace in terraces.Where(terrace => terrace.Slope is null))
        {
            var count = Math.Max(1, (int)Math.Round(terrace.Height / StepRise, MidpointRounding.AwayFromZero));
            for (var i = 0; i < count; i++)
            {
                var outward = StepsReach * (count - 1 - i) / count;
                var dx = (spot.X - terrace.X) / ((terrace.Width / 2) + outward);
                var dz = (spot.Z - terrace.Z) / ((terrace.Depth / 2) + outward);
                var covers = terrace.Round ? (dx * dx) + (dz * dz) <= 1 : Math.Abs(dx) <= 1 && Math.Abs(dz) <= 1;
                var top = (terrace.Height * (i + 1) / count) + (terrace.Colour is null ? 0 : 0.01);
                if (covers && top > height)
                {
                    height = top;
                }
            }
        }

        return height;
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
