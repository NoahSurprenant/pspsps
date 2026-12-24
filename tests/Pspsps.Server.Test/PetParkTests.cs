using System.Text.Json;
using System.Text.Json.Nodes;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The Pet Shop's drawn side door on its right wall is a real door now, out to the Pet Park: an open-air park for pets
/// behind the shop (a hollow tree with a tyre swing and a boardwalk, a zip line, a slide, a feeding trough, a hydrant), with
/// mushrooms to pick under its trees, and a gate at its back that opens onto the Plaza, where the Plaza draws its park
/// gate. The park is a room of its own, reached by those two doors, off the island map.
/// </summary>
public sealed class PetParkTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Park = "pet-park";
    private const string Shop = "pet-shop";
    private const string Plaza = "plaza";

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    private static RoomDefinition Room(string id) => Layout(id).ToDefinition(id);

    private static readonly string[] NewKinds =
    [
        PropKinds.PetParkTreeHouse, PropKinds.PetParkZipTower, PropKinds.PetParkZipPost, PropKinds.PetParkTrough,
        PropKinds.PetParkHydrant, PropKinds.PetParkSlide, PropKinds.PetParkNoticeBoard,
    ];

    /// <summary>The Pet Shop's props that step aside for the walks to its side door, each a little.</summary>
    private static readonly string[] ShopPropsThatStepAside =
    [
        PropKinds.PetShopTreatTower, PropKinds.PetShopGrotto, PropKinds.PetShopFoodMachine, PropKinds.PetShopWagon,
        PropKinds.PetShopBlueBed, PropKinds.PetShopBowls, PropKinds.PetShopSurfboard,
    ];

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

    private static JsonNode Before(string id) =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, $"{id}-before.json")))
            ?? throw new InvalidOperationException($"no {id} before");

    [TestCase(Shop, Park, Park, Shop)]
    [TestCase(Park, Shop, Shop, Park)]
    [TestCase(Plaza, Park, Park, Plaza)]
    [TestCase(Park, Plaza, Plaza, Park)]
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

    /// <summary>The park is fenced in behind the shop, its only ways in the shop's side door and its gate: a room of its own, off the map, as the Pet Shop is.</summary>
    [Test]
    public void ThePark_IsARoomOfItsOwn_NotOnTheIslandMapOrInTheOpenWorld() =>
        Assert.Multiple(() =>
        {
            Assert.That(Layout(Park).Place, Is.Null);
            Assert.That(IslandMap.Places.Select(place => place.Room), Does.Not.Contain(Park));
            Assert.That(Layout(Park).Doors.Select(door => door.ToRoom), Is.EquivalentTo(new[] { Shop, Plaza }));
        });

    [TestCase(Park)]
    [TestCase(Shop)]
    [TestCase(Plaza)]
    public void ACat_CanWalkFromTheSpawnToEveryDoorAndBack(string id) =>
        Assert.That(RoomFloor.Problems(Room(id)), Is.Empty);

    [TestCase(Park)]
    [TestCase(Shop)]
    [TestCase(Plaza)]
    public void TheProps_KeepThePlacementRules(string id) =>
        Assert.That(PropPlacement.Problems(Room(id)), Is.Empty);

    [TestCase(Park)]
    [TestCase(Shop)]
    [TestCase(Plaza)]
    public void TheBackdrop_KeepsClearOfTheWalksAndTheProps(string id) =>
        Assert.Multiple(() =>
        {
            Assert.That(BackdropClearance.Problems(id, Layout(id), Look(id).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.InsideProps(id, Layout(id), Look(id).Backdrop.Parts), Is.Empty);
        });

    [Test]
    public void TheParksBackdrop_HasNothingLowOverItsFloorOrInItsBackWall() =>
        Assert.Multiple(() =>
        {
            Assert.That(BackdropClearance.LowPartsOverTheFloor(Park, Layout(Park), Look(Park).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.InsideTheBackWall(Park, Layout(Park), Look(Park).Backdrop.Parts), Is.Empty);
        });

    /// <summary>
    /// Richly decorated as the reference is, outdoors: a few big pieces of play equipment round open paths (no scattered
    /// fillers), the shop's wall, the gate, fences, trees and hills round it, and a ground painted with lawns, paths and paving.
    /// </summary>
    [Test]
    public void ThePark_IsRichlyDecorated_OutInTheOpen_WithAPainterOfItsOwn() =>
        Assert.Multiple(() =>
        {
            Assert.That(Look(Park).Backdrop.Parts, Has.Count.GreaterThanOrEqualTo(200), "its scenery is thin");
            Assert.That(Layout(Park).Props, Has.Count.InRange(12, 18), "as full as the reference");
            Assert.That(Look(Park).OpenLandscape, Is.True, "out in the open, with no walls round it");
            Assert.That(Look(Park).Ground, Is.Not.Null, "grass beyond its floor");
            Assert.That(Content.PainterList.Any(p => p.Id == Look(Park).Floor?.Painter && p.Surface == PaintSurfaces.Floor), Is.True, "its ground has a painter of its own in the file");
            Assert.That(Room(Park).Props.Count(prop => prop.Radius < 0.6), Is.LessThanOrEqualTo(3), "no small scraps scattered over the ground");
        });

    /// <summary>Something to do: mushrooms to pick under the park's trees and pines, each patch on ground a cat walks to.</summary>
    [Test]
    public void ThePark_HasMushroomsToPick()
    {
        var park = Room(Park);
        var patches = park.Props.Where(prop => prop.Kind == PropKinds.FieldMushrooms).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(patches, Has.Count.EqualTo(3));
            Assert.That(patches.Select(patch => RoomFloor.Walks(park, patch.Spot)), Has.All.True, "a cat stands at each patch");
        });
    }

    /// <summary>
    /// The shop's side door is where its door is drawn: in the right wall, the yellow door under the striped awning, its mat
    /// on the floor in front of it like any door's.
    /// </summary>
    [Test]
    public void ThePetShopsSideDoor_IsInItsRightWall_InFrontOfItsDrawnDoor()
    {
        var shop = Room(Shop);
        var door = shop.GetDoor(Park);
        var drawn = Look(Shop).Backdrop.Parts.Single(part => part.Colour == "#f2d25a" && part.At[0] > shop.Width / 2 - 0.1);

        Assert.Multiple(() =>
        {
            Assert.That(door.Edge, Is.EqualTo(RoomEdge.East), "in the right wall");
            Assert.That((door.Hatch, door.Stairs), Is.EqualTo(((DoorHatch?)null, false)), "walked onto like any door, with its mat and its keyboard button");
            Assert.That(Math.Abs(door.Spot.Z - drawn.At[2]), Is.LessThan(drawn.Depth.GetValueOrDefault() / 2), "in front of the drawn door");
            Assert.That(PropPlacement.BuildingOf(shop, door), Is.Null, "the door is drawn in the wall, no prop stands over it");
            Assert.That(shop.Doors.Select(d => d.Id), Is.EquivalentTo(new[] { Plaza, Park }));
        });
    }

    /// <summary>
    /// The shop is drawn as it was: but for its new door, its room in the file is the one the door was added to (pet-shop-before.json),
    /// except that the props by the right wall stepped aside a little to clear the walks to the door. None changed but its spot.
    /// </summary>
    [Test]
    public void ThePetShop_IsAsItWas_ButForItsDoor_AndAFewPropsThatStepAside()
    {
        var now = RoomInTheFile(Shop);
        var before = Before(Shop);
        var propsNow = now["layout"]?["props"]?.Deserialize<List<Prop>>(ContentFile.Json) ?? throw new InvalidOperationException("no props now");
        var propsBefore = before["layout"]?["props"]?.Deserialize<List<Prop>>(ContentFile.Json) ?? throw new InvalidOperationException("no props before");
        foreach (var room in new[] { now, before })
        {
            room["layout"]?.AsObject().Remove("doors");
            room["layout"]?.AsObject().Remove("props");
        }

        Assert.Multiple(() =>
        {
            Assert.That(JsonNode.DeepEquals(now, before), Is.True, "its look, painters, size and spawn");
            Assert.That(propsNow.Select(p => (p.Kind, p.Radius, p.Facing, p.Block)), Is.EqualTo(propsBefore.Select(p => (p.Kind, p.Radius, p.Facing, p.Block))), "the same props, each as big and turned as before");
            for (var i = 0; i < Math.Min(propsNow.Count, propsBefore.Count); i++)
            {
                var moved = propsNow[i].Spot.DistanceTo(propsBefore[i].Spot);
                Assert.That(moved, Is.LessThanOrEqualTo(ShopPropsThatStepAside.Contains(propsNow[i].Kind) ? 1.8 : 0.0), propsNow[i].Kind);
            }
        });
    }

    /// <summary>The Plaza is drawn as it was: its room in the file is the one the door was added to (plaza-before.json).</summary>
    [Test]
    public void ThePlaza_IsAsItWas_ButForItsDoor()
    {
        var now = RoomInTheFile(Plaza);
        var before = Before(Plaza);
        var doorsBefore = before["layout"]?["doors"]?.AsArray().Select(d => d?["id"]?.GetValue<string>()).ToList()
            ?? throw new InvalidOperationException("no doors before");
        now["layout"]?.AsObject().Remove("doors");
        before["layout"]?.AsObject().Remove("doors");

        Assert.Multiple(() =>
        {
            Assert.That(JsonNode.DeepEquals(now, before), Is.True);
            Assert.That(Layout(Plaza).Doors.Select(d => d.Id).Except(new[] { Park }), Is.EquivalentTo(doorsBefore));
        });
    }

    /// <summary>
    /// The Plaza's door to the park is in front of the park gate the Plaza draws at its back left (two tall posts under the
    /// arch, past the edge of its floor): its mat at the back of the Plaza's west side, on its ground.
    /// </summary>
    [Test]
    public void ThePlazasParkDoor_LiesInFrontOfItsDrawnParkGate()
    {
        var plaza = Room(Plaza);
        var door = plaza.GetDoor(Park);
        var posts = Look(Plaza).Backdrop.Parts.Where(part => part.Colour == "#d8cbb5" && part.Height >= 5).ToList();
        var gate = new Position(posts.Average(part => part.At[0]), posts.Average(part => part.At[2]));

        Assert.Multiple(() =>
        {
            Assert.That(posts, Has.Count.EqualTo(2), "the gate's two posts");
            Assert.That(door.Edge, Is.EqualTo(RoomEdge.West));
            Assert.That((door.Hatch, door.Stairs), Is.EqualTo(((DoorHatch?)null, false)));
            Assert.That(door.Spot.DistanceTo(gate), Is.LessThan(4.5), "just in front of the gate");
            Assert.That(door.Spot.Z, Is.GreaterThan(plaza.Depth / 4), "at the back, where the gate is");
            Assert.That(RoomFloor.Walks(plaza, door.Spot), Is.True);
        });
    }

    /// <summary>
    /// Laid out as the reference: the shop's side door at the back left, the gate in the middle of the back with the trough
    /// between them and the hydrant before the gate; the hollow tree on the right; the zip line's tower left of the middle
    /// and its post at the front; the slide at the front left; the notice board at the front right.
    /// </summary>
    [Test]
    public void ThePark_IsLaidOutAsTheReference()
    {
        var park = Room(Park);
        var shopDoor = park.GetDoor(Shop);
        var gate = park.GetDoor(Plaza);
        var tree = Single(park, PropKinds.PetParkTreeHouse);
        var tower = Single(park, PropKinds.PetParkZipTower);
        var post = Single(park, PropKinds.PetParkZipPost);
        var trough = Single(park, PropKinds.PetParkTrough);
        var hydrant = Single(park, PropKinds.PetParkHydrant);
        var slide = Single(park, PropKinds.PetParkSlide);
        var board = Single(park, PropKinds.PetParkNoticeBoard);
        var (w, d) = (park.Width, park.Depth);

        Assert.Multiple(() =>
        {
            Assert.That((shopDoor.Edge, shopDoor.Spot.X < -w / 4), Is.EqualTo((RoomEdge.North, true)), "the shop's door at the back left");
            Assert.That((gate.Edge, Math.Abs(gate.Spot.X) < 1), Is.EqualTo((RoomEdge.North, true)), "the gate in the middle of the back");
            Assert.That(trough.Spot.X, Is.InRange(shopDoor.Spot.X, gate.Spot.X), "the trough between them");
            Assert.That(trough.Spot.Z, Is.GreaterThan(d / 4), "along the back");
            Assert.That((hydrant.Spot.X < gate.Spot.X, hydrant.Spot.Z > 0), Is.EqualTo((true, true)), "the hydrant before the gate, on its left");
            Assert.That((tree.Spot.X > w / 6, tree.Spot.Z > 0), Is.EqualTo((true, true)), "the hollow tree on the right");
            Assert.That((tower.Spot.X < 0, post.Spot.X > tower.Spot.X, post.Spot.Z < tower.Spot.Z - 3), Is.EqualTo((true, true, true)), "the zip line runs from left of the middle down to the front");
            Assert.That((slide.Spot.X < -w / 4, slide.Spot.Z < 0), Is.EqualTo((true, true)), "the slide at the front left");
            Assert.That((board.Spot.X > w / 4, board.Spot.Z < 0), Is.EqualTo((true, true)), "the notice board at the front right");
            Assert.That(new[] { tree, tower, trough }.Select(prop => prop.Block), Has.All.GreaterThan(0.8), "cats walk round the big pieces");
        });
    }

    /// <summary>The zip line's cable runs from the tower's top down to the post's, overhead, so cats walk under it.</summary>
    [Test]
    public void TheZipCable_RunsOverheadFromTheTowerDownToThePost()
    {
        var park = Room(Park);
        var tower = Single(park, PropKinds.PetParkZipTower);
        var post = Single(park, PropKinds.PetParkZipPost);
        var length = tower.Spot.DistanceTo(post.Spot);
        var cable = Look(Park).Backdrop.Parts.Single(part => part.Shape == "box" && part.Colour == "#d8b25a" && part.Width > length - 0.1);
        var (x0, x1, y0, y1, z0, z1) = BackdropClearance.Box(cable);
        var towerTop = DesignOf(PropKinds.PetParkZipTower).Parts.Max(part => BackdropClearance.Box(part).Y1) * tower.Radius / DesignOf(PropKinds.PetParkZipTower).Size;

        Assert.Multiple(() =>
        {
            Assert.That(y0, Is.GreaterThan(2), "overhead");
            Assert.That(y1, Is.LessThanOrEqualTo(towerTop), "from no higher than the tower");
            Assert.That(x0, Is.EqualTo(Math.Min(tower.Spot.X, post.Spot.X)).Within(0.1), "from the tower to the post across");
            Assert.That(x1, Is.EqualTo(Math.Max(tower.Spot.X, post.Spot.X)).Within(0.1), "from the tower to the post across");
            Assert.That(z0, Is.EqualTo(Math.Min(tower.Spot.Z, post.Spot.Z)).Within(0.1), "from the tower to the post along");
            Assert.That(z1, Is.EqualTo(Math.Max(tower.Spot.Z, post.Spot.Z)).Within(0.1), "from the tower to the post along");
        });
    }

    /// <summary>The Pet Shop's wall is drawn behind its door at the back left, the gate's golden arch behind the gate.</summary>
    [Test]
    public void TheShopsWallAndTheGate_AreDrawnBehindTheirDoors()
    {
        var park = Room(Park);
        var parts = Look(Park).Backdrop.Parts;
        var wall = parts.Where(part => part.Colour == "#f2d46a").Select(BackdropClearance.Box).ToList();
        var arch = parts.Where(part => part.Colour == "#d8a82a" && part.Shape == "cylinder" && part.Height >= 3).ToList();
        var shopDoor = park.GetDoor(Shop).Spot;
        var gate = park.GetDoor(Plaza).Spot;

        Assert.Multiple(() =>
        {
            Assert.That(wall.Any(box => box.X0 < shopDoor.X - 3 && box.X1 > shopDoor.X + 3 && box.Z0 > park.Depth / 2 && box.Y1 >= 4.5), Is.True, "the shop's tall wall behind its door");
            Assert.That(arch, Has.Count.EqualTo(2), "the arch's two golden posts");
            Assert.That(arch.Select(part => part.At[0] - gate.X), Has.All.InRange(-2.0, 2.0), "either side of the gate");
            Assert.That(arch.Select(part => part.At[2]), Has.All.GreaterThan(park.Depth / 2), "past the floor's edge");
        });
    }

    /// <summary>The play equipment is drawn as big as the reference's is to its park.</summary>
    [Test]
    public void TheBigPieces_AreDrawnAtTheReferencesScale()
    {
        var park = Room(Park);
        string[] big = [PropKinds.PetParkTreeHouse, PropKinds.PetParkZipTower, PropKinds.PetParkZipPost, PropKinds.PetParkSlide];

        Assert.Multiple(() =>
        {
            Assert.That(big.Select(kind => Single(park, kind)).Select(prop => prop.Radius / DesignOf(prop.Kind).Size), Has.All.InRange(1.2, 1.4));
            Assert.That(Single(park, PropKinds.PetParkTreeHouse).Radius, Is.GreaterThanOrEqualTo(4), "the hollow tree is the biggest piece");
            Assert.That(DesignOf(PropKinds.PetParkTreeHouse).Parts.Max(part => BackdropClearance.Box(part).Y1) * Single(park, PropKinds.PetParkTreeHouse).Radius / DesignOf(PropKinds.PetParkTreeHouse).Size, Is.GreaterThanOrEqualTo(4.5), "and the tallest");
        });
    }

    /// <summary>A cat arriving in the park has its name clear of the doors'.</summary>
    [Test]
    public void TheSpawn_StandsClearOfTheDoors()
    {
        var park = Room(Park);

        Assert.That(park.Doors.Select(door => door.Spot.DistanceTo(park.Spawn)), Has.All.GreaterThanOrEqualTo(3));
    }

    /// <summary>Nothing of the new designs floats or sinks: each stands on the ground.</summary>
    [Test]
    public void TheNewDesigns_StandOnTheGround() =>
        Assert.Multiple(() =>
        {
            foreach (var kind in NewKinds)
            {
                Assert.That(DesignOf(kind).Parts.Min(part => BackdropClearance.Box(part).Y0), Is.InRange(-0.02, 0.02), kind);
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
