using System.Text.Json;
using System.Text.Json.Nodes;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Foraging;
using Pspsps.Domain.Pets;
using Pspsps.Domain.Players;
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

    /// <summary>The white of a drawn frog's eye.</summary>
    private const string FrogEye = "#fdf7f0";

    /// <summary>The dark eye of the cats' heads on the Pet Shop's back wall.</summary>
    private const string CatEye = "#2a2230";

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    private static RoomDefinition Room(string id) => Layout(id).ToDefinition(id);

    private static readonly string[] NewKinds =
    [
        PropKinds.PetParkTreeHouse, PropKinds.PetParkZipTower, PropKinds.PetParkZipPost, PropKinds.PetParkTrough,
        PropKinds.PetParkHydrant, PropKinds.PetParkSlide, PropKinds.PetParkNoticeBoard, PropKinds.PetParkBeachBall,
        PropKinds.PetParkHerdingPen,
    ];

    /// <summary>The Pet Shop's props that step aside for the walks to its side door, each a little.</summary>
    private static readonly string[] ShopPropsThatStepAside =
    [
        PropKinds.PetShopGrotto, PropKinds.PetShopFoodMachine, PropKinds.PetShopWagon, PropKinds.PetShopBlueBed,
        PropKinds.PetShopBowls,
    ];

    /// <summary>The Pet Shop's props that step aside for the walks to its door to the Hotel, and how far: the easel and the toy ball change sides, the adoption stand and the big bed barely move.</summary>
    private static readonly Dictionary<string, double> ShopPropsThatMakeWayForTheHotel = new()
    {
        [PropKinds.PetShopAdoptStand] = 0.2, [PropKinds.PetShopBigBed] = 0.3, [PropKinds.PetShopEasel] = 6.2, [PropKinds.PetShopToyBall] = 6.2, [PropKinds.PetShopSurfboard] = 3.2,
    };

    /// <summary>How the camera looks down at a room: the rise per metre of a line from the floor back towards it (its pitch of 0.95 from overhead).</summary>
    private static readonly double SightRise = Math.Tan((Math.PI / 2) - 0.95);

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

    /// <summary>
    /// A run of backdrop parts redrawn as an animal: where it starts in the room before, how many parts it was and is now, the box that holds
    /// all of it now, and the middle of its two eyes, which are the only balls or discs of its <paramref name="EyeColour"/>.
    /// </summary>
    private sealed record Redrawn(int Start, int Was, int Is, double[] Box, double[] Eyes, string EyeColour = FrogEye);

    /// <summary>
    /// Takes the runs of backdrop parts that were redrawn out of <paramref name="now"/> and <paramref name="before"/>, so that all the rest is
    /// compared part for part, once each is where it belongs: neither moved, floating nor without its two eyes.
    /// </summary>
    private static void SetTheRedrawnAside(string id, JsonNode now, JsonNode before, params Redrawn[] runs)
    {
        var drawn = Look(id).Backdrop.Parts;
        var partsNow = now["look"]?["backdrop"]?["parts"]?.AsArray() ?? throw new InvalidOperationException("no backdrop now");
        var partsBefore = before["look"]?["backdrop"]?["parts"]?.AsArray() ?? throw new InvalidOperationException("no backdrop before");
        Assert.That(partsNow, Has.Count.EqualTo(partsBefore.Count + runs.Sum(run => run.Is - run.Was)), "nothing but the redrawn animals added or taken away");
        Assert.Multiple(() =>
        {
            foreach (var run in runs)
            {
                var start = run.Start + runs.Where(other => other.Start < run.Start).Sum(other => other.Is - other.Was);
                var parts = drawn.Skip(start).Take(run.Is).ToList();
                var boxes = parts.Select(BackdropClearance.Box).ToList();
                double[] box = [boxes.Min(b => b.X0), boxes.Max(b => b.X1), boxes.Min(b => b.Y0), boxes.Max(b => b.Y1), boxes.Min(b => b.Z0), boxes.Max(b => b.Z1)];
                var eyes = parts.Where(part => part.Shape != "box" && part.Colour == run.EyeColour).ToList();
                Assert.That(box, Is.EqualTo(run.Box).Within(0.02), $"{id}: the animal drawn from part {start + 1} is where it belongs, no bigger or smaller");
                Assert.That(eyes, Has.Count.EqualTo(2), $"{id}: the animal drawn from part {start + 1} has two eyes");
                Assert.That(Enumerable.Range(0, 3).Select(axis => eyes.Select(eye => eye.At[axis]).DefaultIfEmpty().Average()), Is.EqualTo(run.Eyes).Within(0.02), $"{id}: the eyes of the animal drawn from part {start + 1} are in its face");
            }
        });
        foreach (var run in runs)
        {
            // The runs before this one are out of both already, so it starts at one place in both.
            var from = run.Start - runs.Where(other => other.Start < run.Start).Sum(other => other.Was);
            partsNow.RemoveRange(from, run.Is);
            partsBefore.RemoveRange(from, run.Was);
        }
    }

    /// <summary>The opening of a doorway drawn as a front of its own (<see cref="DoorHatch.IsFront"/>), where the room has it: the first part of its design.</summary>
    internal static PropPart Opening(Door door)
    {
        var hatch = door.Hatch ?? throw new AssertionException($"{door.Id} has no front of its own");
        return PlacedParts(new Prop(hatch.Kind, door.Spot, DesignOf(hatch.Kind).Size, hatch.Facing)).First();
    }

    /// <summary>
    /// Takes out of a room as it was the door that was scenery then (its parts <paramref name="from"/> on, <paramref name="count"/> of them) and is
    /// the door itself now, and gives it the floor its painter has now, without the mat that was painted before the door.
    /// </summary>
    private static void SetTheDrawnDoorAside(JsonNode now, JsonNode before, int from, int count)
    {
        var parts = before["look"]?["backdrop"]?["parts"]?.AsArray() ?? throw new InvalidOperationException("no backdrop before");
        parts.RemoveRange(from, count);
        before["look"]!["floor"] = now["look"]?["floor"]?.DeepClone();
        foreach (var door in now["layout"]?["doors"]?.AsArray() ?? [])
        {
            door?.AsObject().Remove("hatch");
        }
    }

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

    /// <summary>The herding pen stands in the park, the one place frogs are herded, and cats walk round its fence.</summary>
    [Test]
    public void ThePark_HasTheHerdingPen()
    {
        var pen = Single(Room(Park), PropKinds.PetParkHerdingPen);

        Assert.Multiple(() =>
        {
            Assert.That(Room(Park).HasHerdingPen, Is.True);
            Assert.That(Content.RoomList.Where(room => room.Id != Park && room.Layout.ToDefinition(room.Id).HasHerdingPen), Is.Empty, "nowhere else");
            Assert.That(pen.Block, Is.GreaterThan(1), "cats walk round its fence");
        });
    }

    /// <summary>The Pet Park is as it was before the herding pen (pet-park-before.json), its props in the same order; the picture by the shop's door and the pets on the gate are frogs now.</summary>
    [Test]
    public void ThePark_IsAsItWas_ButForTheHerdingPen()
    {
        var now = RoomInTheFile(Park);
        var before = Before(Park);
        var propsNow = new JsonArray([.. (now["layout"]?["props"]?.AsArray() ?? throw new InvalidOperationException("no props now"))
            .Where(prop => prop?["kind"]?.GetValue<string>() != PropKinds.PetParkHerdingPen).Select(prop => prop?.DeepClone())]);
        var propsBefore = before["layout"]?["props"]?.DeepClone() ?? throw new InvalidOperationException("no props before");
        now["layout"]?.AsObject().Remove("props");
        before["layout"]?.AsObject().Remove("props");
        SetTheDrawnDoorAside(now, before, 7, 6);
        SetTheRedrawnAside(Park, now, before,
            new Redrawn(32, 5, 12, [-7.21, -6.69, 2.84, 3.44, 8.39, 8.43], [-6.95, 3.31, 8.4]),
            new Redrawn(41, 6, 19, [-2.47, -1.53, 1.32, 1.98, 8.5, 9.3], [-2, 1.87, 8.77]),
            new Redrawn(51, 6, 19, [1.53, 2.47, 1.32, 1.98, 8.5, 9.3], [2, 1.87, 8.77]));

        Assert.Multiple(() =>
        {
            Assert.That(JsonNode.DeepEquals(now, before), Is.True, "its look, size, doors and outlines");
            Assert.That(JsonNode.DeepEquals(propsNow, propsBefore), Is.True, "every prop it had, each as it was");
        });
    }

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
    /// Each patch can be tapped: nothing the park draws (a prop or its scenery) stands between it and the camera, and a cat
    /// walks to it from the spawn.
    /// </summary>
    [Test]
    public void EveryMushroomPatch_IsInSight_AndACatWalksToIt()
    {
        var park = Room(Park);
        var patches = park.Props.Where(prop => prop.Kind == PropKinds.FieldMushrooms).ToList();
        var solids = park.Props.Where(prop => prop.Kind != PropKinds.FieldMushrooms).SelectMany(PlacedParts).Concat(Look(Park).Backdrop.Parts)
            .Where(part => Thickness(part) >= 0.12).Select(BackdropClearance.Box).ToList();

        Assert.Multiple(() =>
        {
            foreach (var patch in patches)
            {
                Assert.That(solids.Where(box => Hides(box, patch.Spot)), Is.Empty, $"something drawn in front of the patch at {patch.Spot}");
                Assert.That(RoomFloor.Problems(park with { Spawn = Beside(park, patch.Spot) }), Is.Empty, $"a cat walks from the patch at {patch.Spot} to every door, so to the spawn");
            }
        });
    }

    /// <summary>
    /// A cat beside a patch in the park reaches it, named as the park's patch at its spot, as the forest's are. (The cat
    /// starts beside it: that it can walk there from the spawn is <see cref="EveryMushroomPatch_IsInSight_AndACatWalksToIt"/>.)
    /// </summary>
    [Test]
    public void ACatBesideAParkPatch_ReachesIt_AsThePatchOfThePark()
    {
        var park = Room(Park);
        var tom = Guid.NewGuid();

        Assert.Multiple(() =>
        {
            foreach (var patch in park.Props.Where(prop => prop.Kind == PropKinds.FieldMushrooms))
            {
                var state = new RoomState(park with { Spawn = Beside(park, patch.Spot) });
                state.Join(tom, "Tom", FurColor.Grey, "tom-tab", DateTimeOffset.UnixEpoch);

                Assert.That(state.MushroomsInReach(tom), Does.Contain(new MushroomPatch(Park, patch.Spot)));
            }
        });
    }

    /// <summary>
    /// The shop's side door is where its door is drawn: in the right wall, the yellow door under the striped awning, ajar on
    /// the daylight.
    /// </summary>
    [Test]
    public void ThePetShopsSideDoor_IsInItsRightWall_InFrontOfItsDrawnDoor()
    {
        var shop = Room(Shop);
        var door = shop.GetDoor(Park);
        var (_, _, _, _, z0, z1) = BackdropClearance.Box(Opening(door));

        Assert.Multiple(() =>
        {
            Assert.That(door.Edge, Is.EqualTo(RoomEdge.East), "in the right wall");
            Assert.That((door.Hatch?.Kind, door.Stairs), Is.EqualTo((PropKinds.DoorwayToPark, false)), "a yellow door ajar on the park, entered like any door");
            Assert.That(door.Spot.Z, Is.InRange(z0, z1), "in front of the drawn door");
            Assert.That(PropPlacement.BuildingOf(shop, door), Is.Null, "the door is drawn in the wall, no prop stands over it");
            Assert.That(shop.Doors.Select(d => d.Id), Is.EquivalentTo(new[] { Plaza, Park, "hotel" }));
        });
    }

    /// <summary>
    /// The shop is drawn as it was: but for its new door, its room in the file is the one the door was added to (pet-shop-before.json),
    /// except that cats no longer walk through the stone arch, and the props by the right wall stepped aside a little to clear the walks to the door. None changed but its spot. The face on
    /// the rug and the three toys on the left wall's shelf are frogs now, and the four heads on the back wall have cats' faces.
    /// </summary>
    [Test]
    public void ThePetShop_IsAsItWas_ButForItsTwoSideDoors_AndAFewPropsThatStepAside()
    {
        var now = RoomInTheFile(Shop);
        var before = Before(Shop);
        var propsNow = now["layout"]?["props"]?.Deserialize<List<Prop>>(ContentFile.Json) ?? throw new InvalidOperationException("no props now");
        var propsBefore = before["layout"]?["props"]?.Deserialize<List<Prop>>(ContentFile.Json) ?? throw new InvalidOperationException("no props before");
        foreach (var room in new[] { now, before })
        {
            room["layout"]?.AsObject().Remove("doors");
            room["layout"]?.AsObject().Remove("props");
            room["layout"]?.AsObject().Remove("blocked");
        }

        SetTheDrawnDoorAside(now, before, 163, 4);
        SetTheRedrawnAside(Shop, now, before,
            new Redrawn(24, 18, 22, [-2.4, 2.4, 0, 0.08, -3, 1.75], [0, 0.04, 1]),
            new Redrawn(42, 10, 18, [-6.07, -4.73, 2.9, 4.31, 3.78, 5.1], [-5.4, 3.62, 3.94], CatEye),
            new Redrawn(52, 10, 18, [-0.67, 0.67, 2.9, 4.31, 3.78, 5.1], [0, 3.62, 3.94], CatEye),
            new Redrawn(62, 10, 18, [2.33, 3.67, 2.9, 4.31, 3.78, 5.1], [3, 3.62, 3.94], CatEye),
            new Redrawn(72, 10, 18, [5.23, 6.57, 2.9, 4.31, 3.78, 5.1], [5.9, 3.62, 3.94], CatEye),
            new Redrawn(170, 5, 19, [-6.99, -6.51, 2.36, 2.76, -3.98, -3.42], [-6.67, 2.69, -3.7]),
            new Redrawn(175, 5, 19, [-6.99, -6.51, 2.36, 2.76, -3.28, -2.72], [-6.67, 2.69, -3]),
            new Redrawn(180, 5, 19, [-6.99, -6.51, 2.36, 2.76, -2.58, -2.02], [-6.67, 2.69, -2.3]));

        Assert.Multiple(() =>
        {
            Assert.That(JsonNode.DeepEquals(now, before), Is.True, "its look, painters, size and spawn");
            Assert.That(propsNow.Select(p => (p.Kind, p.Radius, p.Facing, p.Block)), Is.EqualTo(propsBefore.Select(p => (p.Kind, p.Radius, p.Facing, p.Block))), "the same props, each as big and turned as before");
            for (var i = 0; i < Math.Min(propsNow.Count, propsBefore.Count); i++)
            {
                var moved = propsNow[i].Spot.DistanceTo(propsBefore[i].Spot);
                var limit = ShopPropsThatMakeWayForTheHotel.GetValueOrDefault(propsNow[i].Kind, ShopPropsThatStepAside.Contains(propsNow[i].Kind) ? 1.8 : 0.0);
                Assert.That(moved, Is.LessThanOrEqualTo(limit), propsNow[i].Kind);
            }
        });
    }

    /// <summary>
    /// The props that stepped aside for the door don't hide what the shop draws behind them: the food machine stays as near
    /// its old spot as the door's walks let it (in front of the green exit sign), the grotto's drawn edge is clear of the
    /// Plaza door frame's side posts, and the surfboard stands in the front corner, off the yellow door.
    /// </summary>
    [Test]
    public void TheShopPropsThatStepAside_KeepOffWhatTheShopDraws()
    {
        var shop = Room(Shop);
        var parts = Look(Shop).Backdrop.Parts;
        var frame = parts.Where(part => part.Colour == "#f2d25a" && part.At[2] > shop.Depth / 2 - 0.5 && Math.Abs(part.At[0]) < 2 && part.Height >= 2).Select(BackdropClearance.Box).ToList();
        var drawnDoor = BackdropClearance.Box(Opening(shop.GetDoor(Park)));
        var foodMachine = Single(shop, PropKinds.PetShopFoodMachine);
        var grotto = Single(shop, PropKinds.PetShopGrotto);
        var surfboard = Single(shop, PropKinds.PetShopSurfboard);

        Assert.Multiple(() =>
        {
            Assert.That(foodMachine.Spot.Z, Is.LessThanOrEqualTo(2.35), "the food machine back towards its old spot (1.7), as far as the door's walks allow");
            Assert.That(PlacedParts(grotto).Select(BackdropClearance.Box).Min(box => box.X0) - PropDesign.OutlineWidth, Is.GreaterThanOrEqualTo(frame.Max(box => box.X1)), "the grotto clear of the Plaza door's frame");
            Assert.That(surfboard.Spot.Z + surfboard.Radius, Is.LessThan(drawnDoor.Z0 - 2), "the surfboard well in front of the yellow door");
        });
    }

    /// <summary>The shop sells frogs, so its stand has one of each of the ten colours on it, every one with two eyes, and a frog on its sign.</summary>
    [Test]
    public void TheAdoptionStand_HasAFrogOfEveryColour()
    {
        string[] bodies = ["#4f95dc", "#f39ac4", "#4b4a58", "#6dbd4b", "#9a72d8", "#e2533f", "#f5d33f", "#f7f4ef", "#f08c36", "#8f5e3d"];
        var parts = DesignOf(PropKinds.PetShopAdoptStand).Parts;

        Assert.Multiple(() =>
        {
            Assert.That(bodies, Has.Length.EqualTo(Enum.GetValues<FrogColour>().Length));
            Assert.That(bodies.Where(body => !parts.Any(part => part.Shape == "ball" && part.Colour == body)), Is.Empty, "a frog of every colour");
            Assert.That(parts.Count(part => part.Shape == "ball" && part.Colour == FrogEye), Is.EqualTo(2 * bodies.Length), "two eyes each");
            Assert.That(parts.Count(part => part.Shape == "cylinder" && part.Colour == FrogEye), Is.EqualTo(2), "the frog on the sign");
        });
    }

    /// <summary>
    /// The four heads hung over the shop's back wall are cats': each has two pale inner ears in its ears, a muzzle, a nose in the middle of it
    /// and two whiskers either side that reach past its cheeks.
    /// </summary>
    [TestCase("#f6e27a", -5.4)]
    [TestCase("#f6a6d0", 0)]
    [TestCase("#f2706a", 3)]
    [TestCase("#b98ae8", 5.9)]
    public void TheHeadsOnTheBackWall_AreCats(string fur, double x)
    {
        var near = Look(Shop).Backdrop.Parts.Where(part => Math.Abs(part.At[0] - x) < 0.8 && part.At[1] is > 3.2 and < 4.2 && part.At[2] is > 3.7 and < 4.6).ToList();
        var head = near.Single(part => part.Shape == "ball" && part.Diameter == 1.2);
        var ears = near.Where(part => part.Shape == "cylinder" && part.Top == 0).ToList();
        var whiskers = near.Where(part => part.Shape == "box" && part.Width > 0.3).Select(BackdropClearance.Box).ToList();

        Assert.Multiple(() =>
        {
            Assert.That((head.Colour, head.At[0], head.At[1]), Is.EqualTo((fur, x, 3.5)), "as big and where it was");
            Assert.That(ears.Count(ear => ear.Colour == fur), Is.EqualTo(2), "two ears");
            Assert.That(ears.Count(ear => ear.Colour != fur && ear.At[2] < head.At[2]), Is.EqualTo(2), "a pale inside to each");
            Assert.That(near.Count(part => part.Colour == "#e0567c" && Math.Abs(part.At[0] - x) < 0.01), Is.EqualTo(1), "a nose");
            Assert.That((whiskers.Count(box => box.X0 < x - 0.6), whiskers.Count(box => box.X1 > x + 0.6)), Is.EqualTo((2, 2)), "whiskers past its cheeks");
        });
    }

    /// <summary>
    /// The treat tower's frog is one shape on a pale round label against the green trunk: a pink head, its two eyes on bumps of its own skin
    /// that rise over it, all of it inside the label and in front of the trunk.
    /// </summary>
    [Test]
    public void TheTreatTowersFrog_StandsOutFromTheTrunk()
    {
        const string pink = "#f39ac4";
        var parts = DesignOf(PropKinds.PetShopTreatTower).Parts;
        var front = BackdropClearance.Box(parts.Single(part => part.Shape == "cylinder" && part.Colour == "#6fb84a")).Z0;
        var skin = parts.Where(part => part.Colour == pink).ToList();
        var head = skin.MaxBy(part => part.Diameter) ?? throw new InvalidOperationException("no frog");
        var label = parts.Single(part => part.Colour == "#fdf0c8");

        Assert.Multiple(() =>
        {
            Assert.That(skin, Has.Count.EqualTo(3), "a head and a bump for each eye");
            Assert.That(skin.Append(label).Select(part => BackdropClearance.Box(part).Z0), Has.All.LessThan(front), "all in front of the trunk");
            foreach (var part in skin)
            {
                var fromMiddle = Math.Sqrt(Math.Pow(part.At[0] - label.At[0], 2) + Math.Pow(part.At[1] - label.At[1], 2));
                Assert.That(fromMiddle + (part.Diameter / 2), Is.LessThan(label.Diameter.GetValueOrDefault() / 2), "inside the label, so none of it is against the green");
            }

            foreach (var white in parts.Where(part => part.Colour == FrogEye))
            {
                var bump = skin.Single(part => part != head && Math.Abs(part.At[0] - white.At[0]) < 0.05 && Math.Abs(part.At[1] - white.At[1]) < 0.05);
                Assert.That(white.Diameter, Is.LessThan(bump.Diameter.GetValueOrDefault() - 0.05), "skin all round each eye");
                Assert.That((bump.At[1] + (bump.Diameter / 2) > head.At[1] + (head.Diameter / 2), bump.At[1] - (bump.Diameter / 2) < head.At[1] + (head.Diameter / 2)), Is.EqualTo((true, true)), "on top of the head, joined to it");
            }
        });
    }

    /// <summary>The other animals drawn for sale, at play and on the park's boards are frogs too, each with its two eyes on their bumps.</summary>
    [TestCase(PropKinds.PetShopEasel, 1)]
    [TestCase(PropKinds.PetShopTreatTower, 1)]
    [TestCase(PropKinds.PetParkNoticeBoard, 3)]
    [TestCase(PropKinds.PetParkSlide, 1)]
    [TestCase(PropKinds.PetParkTreeHouse, 1)]
    [TestCase(PropKinds.Plaza2PetStatue, 1)]
    [TestCase(PropKinds.GladeFeastTable, 4)]
    public void TheseProps_ShowTheGamesFrogs(string kind, int frogs) =>
        Assert.That(DesignOf(kind).Parts.Count(part => part.Colour == FrogEye), Is.EqualTo(2 * frogs));

    /// <summary>
    /// The Plaza is drawn as it was (plaza-before.json) but for the park's gate: squared to the front, a frog beside each post,
    /// with a path up to it from the walk west, on which its door stands; and for the way south to Cat Homes Lane: its paving runs on
    /// to the edge (plaza3-apron), and one clump of flowers stepped off it.
    /// </summary>
    [Test]
    public void ThePlaza_IsAsItWas_ButForItsDoor()
    {
        var now = RoomInTheFile(Plaza);
        var before = Before(Plaza);
        var doorsBefore = before["layout"]?["doors"]?.DeepClone() ?? throw new InvalidOperationException("no doors before");
        var doorsNow = new JsonArray([.. (now["layout"]?["doors"]?.AsArray() ?? throw new InvalidOperationException("no doors now"))
            .Where(door => door?["id"]?.GetValue<string>() != Park).Select(door => door?.DeepClone())]);
        // Every building's door has a front of its own now, and stands before the middle of it.
        foreach (var door in doorsNow.Concat(doorsBefore.AsArray()).Where(door => door?["id"]?.GetValue<string>() != "underground-pool"))
        {
            door?.AsObject().Remove("hatch");
            door?.AsObject().Remove("offset");
            door?.AsObject().Remove("inset");
        }

        const int gateAt = 72;
        const int gateBefore = 41;
        const int gateNow = 67;
        var gate = Look(Plaza).Backdrop.Parts.Skip(gateAt).Take(gateNow).ToList();
        // Lanterns light the gate and the way through it.
        const int lanternsNow = 40;
        var allNow = now["look"]!["backdrop"]!["parts"]!.AsArray();
        var lanterns = Look(Plaza).Backdrop.Parts.TakeLast(lanternsNow).ToList();
        allNow.RemoveRange(allNow.Count - lanternsNow, lanternsNow);

        // The Hotel's carpet ran on past the edge as a red box; the path it lies on now is drawn as high as it lies. The coloured pads before the other shops are gone.
        before["look"]!["backdrop"]!["parts"]!.AsArray().RemoveAt(5);
        var terraces = Layout(Plaza).Terraces;
        var carpet = terraces[^1];
        foreach (var room in new[] { now, before })
        {
            var ground = room["layout"]!["terraces"]!.AsArray();
            ground.RemoveRange(3, ground.Count - 3);
        }

        foreach (var (room, gateParts) in new[] { (now, gateNow), (before, gateBefore) })
        {
            room["layout"]?.AsObject().Remove("doors");
            room["layout"]?.AsObject().Remove("paths");
            var parts = room["look"]?["backdrop"]?["parts"]?.AsArray() ?? throw new InvalidOperationException("no backdrop");
            for (var i = 0; i < gateParts; i++)
            {
                parts.RemoveAt(gateAt);
            }

            // The big tree behind the shops, trunk and leaves, which stepped aside from before the Phones' door.
            parts.RemoveAt(206);
            parts.RemoveAt(206);
        }

        var floorNow = now["look"]?["floor"]?["painter"]?.GetValue<string>();
        now["look"]!["floor"]!["painter"] = before["look"]?["floor"]?["painter"]?.DeepClone();
        MoveBack(now, PropKinds.FieldFlowers, """{"x":0.9,"z":-9.4}""", """{"x":2.4,"z":-9.6}""");

        Assert.Multiple(() =>
        {
            Assert.That(floorNow, Is.EqualTo("plaza3-apron"));
            Assert.That(gate.Count(part => part.Colour == FrogEye), Is.EqualTo(4), "two frogs on the gate, with their two eyes each");
            Assert.That(Layout(Plaza).Paths, Is.EqualTo(new[] { new RoomPath(RoomEdge.East, 5, 3, 6), new RoomPath(RoomEdge.West, 7.65, 2.3, 4), new RoomPath(RoomEdge.North, -3.75, 2, 1) }), "the walk east, the way up to the gate, and the Hotel's carpet up to its doors");
            Assert.That(terraces, Has.Count.EqualTo(4), "no pads before the shops");
            Assert.That(lanterns.Select(part => part.At[0]), Has.All.InRange(-19.5, -14.3), "at the gate, and nowhere else");
            Assert.That((carpet.X, carpet.Width, carpet.Colour), Is.EqualTo((-3.75, 2.0, "#c4262e")), "the carpet, as wide as the path it goes on by");
            Assert.That(JsonNode.DeepEquals(now, before), Is.True);
            Assert.That(JsonNode.DeepEquals(doorsNow, doorsBefore), Is.True, "every door it had, each as it was");
        });
    }

    private static void MoveBack(JsonNode room, string kind, string from, string to)
    {
        var there = JsonNode.Parse(from);
        var moved = room["layout"]?["props"]?.AsArray()
            .Single(prop => prop?["kind"]?.GetValue<string>() == kind && JsonNode.DeepEquals(prop["spot"], there))
            ?? throw new InvalidOperationException($"no {kind} at {from}");
        moved["spot"] = JsonNode.Parse(to);
    }

    /// <summary>
    /// The Plaza's door to the park is in the park gate the Plaza draws at its back left (two tall posts under the arch, past the
    /// edge of its floor): its mat at the gate's foot, as wide as it stands open, on the path up to it.
    /// </summary>
    [Test]
    public void ThePlazasParkDoor_IsInItsDrawnParkGate()
    {
        var plaza = Room(Plaza);
        var door = plaza.GetDoor(Park);
        var posts = Look(Plaza).Backdrop.Parts.Where(part => part.Colour == "#d8cbb5" && part.Height >= 5).ToList();
        var gate = new Position(posts.Average(part => part.At[0]), posts.Average(part => part.At[2]));

        Assert.Multiple(() =>
        {
            Assert.That(posts, Has.Count.EqualTo(2), "the gate's two posts");
            Assert.That(door.Edge, Is.EqualTo(RoomEdge.North), "a cat goes through it away from the front, and comes back out before it");
            Assert.That((door.Hatch, door.Stairs), Is.EqualTo(((DoorHatch?)null, false)));
            Assert.That(door.Spot.DistanceTo(gate), Is.LessThan(1.5), "at the gate's foot");
            Assert.That(door.Spot.Z, Is.GreaterThan(plaza.Depth / 4), "at the back, where the gate is");
            Assert.That(RoomFloor.OnPath(plaza, door.Spot), Is.True);
            Assert.That(RoomFloor.OnPath(plaza, door.Arrival), Is.True);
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

    /// <summary>The zip line's two cables run side by side from the tower's top down to the post's, overhead, so cats walk under them.</summary>
    [Test]
    public void TheZipCables_RunSideBySide_OverheadFromTheTowerDownToThePost()
    {
        var park = Room(Park);
        var tower = Single(park, PropKinds.PetParkZipTower);
        var post = Single(park, PropKinds.PetParkZipPost);
        var length = tower.Spot.DistanceTo(post.Spot);
        var cables = Look(Park).Backdrop.Parts.Where(part => part.Shape == "box" && part.Colour == "#d8b25a" && part.Width > length - 1).ToList();
        var towerTop = PlacedParts(tower).Max(part => BackdropClearance.Box(part).Y1);

        Assert.That(cables, Has.Count.EqualTo(2), "two cables");
        Assert.Multiple(() =>
        {
            foreach (var (x0, x1, y0, y1, z0, z1) in cables.Select(BackdropClearance.Box))
            {
                Assert.That(y0, Is.GreaterThan(2), "overhead");
                Assert.That(y1, Is.LessThanOrEqualTo(towerTop), "from no higher than the tower");
                Assert.That(new[] { x0, x1, z0, z1 }, Is.EqualTo(new[] { Math.Min(tower.Spot.X, post.Spot.X), Math.Max(tower.Spot.X, post.Spot.X), Math.Min(tower.Spot.Z, post.Spot.Z), Math.Max(tower.Spot.Z, post.Spot.Z) }).Within(0.8), "from the tower to the post");
            }

            Assert.That(Math.Abs(cables[0].At[0] - cables[1].At[0]) + Math.Abs(cables[0].At[2] - cables[1].At[2]), Is.GreaterThan(0.4), "side by side, apart");
        });
    }

    /// <summary>
    /// The park has the reference's mass: a rock outcrop under the zip tower with wide stone stairs up it, a broad boardwalk
    /// bridging from those rocks to the hollow tree along the back of the paving, a hollow tree across the right third with a
    /// trunk over three metres wide, a long half-pipe slide, a big notice board and a beach ball.
    /// </summary>
    [Test]
    public void ThePark_HasTheReferencesMass()
    {
        var park = Room(Park);
        var tower = PlacedParts(Single(park, PropKinds.PetParkZipTower)).ToList();
        var tree = PlacedParts(Single(park, PropKinds.PetParkTreeHouse)).ToList();
        var rocks = tower.Where(part => part.Colour is "#9aa0aa" or "#767c88" or "#b9bec6").Select(BackdropClearance.Box).ToList();
        var steps = tower.Where(part => part.Colour == "#8a909a").ToList();
        var deck = tree.Where(part => part.Colour is "#b9814a" or "#dcae6e" && part.Height <= 0.15 && part.At[1] > 0.3).Select(BackdropClearance.Box).ToList();
        var trunk = tree.Where(part => part.Shape == "cylinder" && part.Colour == "#8a5a34").MaxBy(part => part.Diameter) ?? throw new InvalidOperationException("no trunk");
        var slide = Single(park, PropKinds.PetParkSlide);
        var w = park.Width;

        Assert.Multiple(() =>
        {
            Assert.That(rocks.Max(box => box.X1) - rocks.Min(box => box.X0), Is.GreaterThanOrEqualTo(3), "a big outcrop under the tower");
            Assert.That(rocks.Max(box => box.Y1), Is.GreaterThanOrEqualTo(1.2), "rising above a cat");
            Assert.That(steps, Has.Count.GreaterThanOrEqualTo(4), "stone stairs up it");
            Assert.That(steps.Select(part => part.Width ?? 0), Has.All.GreaterThanOrEqualTo(1.5), "wide stairs");
            Assert.That(deck.Min(box => box.X0), Is.LessThan(rocks.Max(box => box.X1) + 0.8), "the boardwalk reaches the rocks");
            Assert.That(deck.Max(box => box.X1), Is.GreaterThan(trunk.At[0] - (trunk.Diameter.GetValueOrDefault() / 2)), "and the tree");
            Assert.That(deck.Max(box => box.Z1) - deck.Min(box => box.Z0), Is.GreaterThanOrEqualTo(1.5), "a broad deck");
            Assert.That(trunk.Diameter, Is.GreaterThanOrEqualTo(3), "a great trunk");
            Assert.That(tree.Select(BackdropClearance.Box).Max(box => box.X1), Is.GreaterThan(w / 3), "the tree reaching across the right third");
            Assert.That(trunk.At[0], Is.GreaterThan(w / 4), "in the right third");
            Assert.That(slide.Radius, Is.GreaterThanOrEqualTo(3.2), "a long slide");
            Assert.That(Single(park, PropKinds.PetParkNoticeBoard).Radius, Is.GreaterThanOrEqualTo(1.6), "a big notice board");
            Assert.That(park.Props.Select(prop => prop.Kind), Has.Member(PropKinds.PetParkBeachBall).And.No.Member(PropKinds.PetShopToyBall), "a beach ball, not the shop's toy ball");
        });
    }

    /// <summary>
    /// The front scenery frames the view without hiding the park: every prop's base, and a cat's feet (0.3 m up) anywhere on
    /// the walkable front metre of the floor, stay in sight of the camera.
    /// </summary>
    [Test]
    public void TheFrontScenery_HidesNoPropsBase_NorACatsFeetOnTheFrontStrip()
    {
        var park = Room(Park);
        var front = -park.Depth / 2;
        var scenery = Look(Park).Backdrop.Parts.Where(part => part.At[2] < front && Thickness(part) >= 0.12).Select(BackdropClearance.Box).ToList();
        var strip = Enumerable.Range(0, (int)(park.Width / 0.25) + 1).SelectMany(i => Enumerable.Range(1, 4).Select(j => new Position(-park.Width / 2 + (i * 0.25), front + (j * 0.25))))
            .Where(spot => RoomFloor.Walks(park, spot)).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(strip, Is.Not.Empty, "the front strip is walked on");
            Assert.That(park.Props.Where(prop => scenery.Any(box => Hides(box, prop.Spot, 0))).Select(prop => $"{prop.Kind} at {prop.Spot}"), Is.Empty, "props whose base the front scenery hides");
            Assert.That(strip.Where(spot => scenery.Any(box => Hides(box, spot, 0.3))).Select(spot => spot.ToString()), Is.Empty, "spots on the front strip where a cat's feet are hidden");
        });
    }

    /// <summary>
    /// The front of the view is framed as the reference's, by thick, uneven greenery: clusters of bushes of varied sizes
    /// (nothing in a row, the gaps between them uneven, the bushes at varied depths), a big mass at the front middle tall
    /// enough to overlap the paving's front edge in the view, clusters growing towards the corners, and a big pine at
    /// each corner, partly past the view's edge.
    /// </summary>
    [Test]
    public void TheFront_IsFramedByUnevenClusters_AndBigCornerPines()
    {
        var park = Room(Park);
        var (front, side) = (-park.Depth / 2, park.Width / 2);
        var beyond = Look(Park).Backdrop.Parts.Where(part => part.At[2] < front && part.At[2] > front - 6).ToList();
        var pines = beyond.Where(part => PineColours.Contains(part.Colour)).Select(BackdropClearance.Box).ToList();
        var leaves = beyond.Where(part => !IsPineTrunkOrRock(part) && Math.Abs(part.At[0]) < side + 1).ToList();
        var clusters = new List<(double X0, double X1, double Top)>();
        foreach (var box in leaves.Select(BackdropClearance.Box).OrderBy(box => box.X0))
        {
            if (clusters.Count > 0 && box.X0 <= clusters[^1].X1)
            {
                clusters[^1] = (clusters[^1].X0, Math.Max(clusters[^1].X1, box.X1), Math.Max(clusters[^1].Top, box.Y1));
            }
            else
            {
                clusters.Add((box.X0, box.X1, box.Y1));
            }
        }

        var gaps = clusters.Zip(clusters.Skip(1), (a, b) => b.X0 - a.X1).ToList();
        var depths = leaves.Select(part => part.At[2]).ToList();
        Assert.That(clusters, Has.Count.GreaterThanOrEqualTo(2), "at least two clusters, with a gap between");

        Assert.Multiple(() =>
        {
            Assert.That(pines.Select(box => Math.Abs(box.X0 + box.X1) / 2), Has.All.GreaterThan(side - 1), "pines only at the corners");
            Assert.That(pines.Any(box => (box.X0 + box.X1) / 2 < -side + 0.5 && box.Y1 >= 7), Is.True, "a big pine at the front left corner, partly past the view's edge");
            Assert.That(pines.Any(box => (box.X0 + box.X1) / 2 > side - 0.5 && box.Y1 >= 7), Is.True, "a big pine at the front right corner, partly past the view's edge");
            Assert.That(clusters, Has.Count.InRange(3, 8), "clusters, not a row and not one band");
            Assert.That(clusters.Any(c => c.X0 < -1 && c.X1 > 1 && c.Top >= 1.4), Is.True, "a big mass at the front middle");
            Assert.That(clusters[0].X0, Is.LessThan(-side + 2), "clusters growing to the left corner");
            Assert.That(clusters[^1].X1, Is.GreaterThan(side - 2), "and to the right one");
            Assert.That(clusters.Max(c => c.Top), Is.GreaterThanOrEqualTo(1.5 * clusters.Min(c => c.Top)), "of varied heights");
            Assert.That(clusters.Max(c => c.X1 - c.X0), Is.GreaterThanOrEqualTo(2 * clusters.Min(c => c.X1 - c.X0)), "of varied widths");
            Assert.That(gaps.Max() - gaps.Min(), Is.GreaterThanOrEqualTo(0.5 * gaps.Average()), "unevenly spaced");
            Assert.That(depths.Max() - depths.Min(), Is.GreaterThanOrEqualTo(1.0), "at varied depths, not in a line");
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

    /// <summary>The play equipment is drawn as big as the reference's is to its park (the long slide is drawn long instead: see <see cref="ThePark_HasTheReferencesMass"/>).</summary>
    [Test]
    public void TheBigPieces_AreDrawnAtTheReferencesScale()
    {
        var park = Room(Park);
        string[] big = [PropKinds.PetParkTreeHouse, PropKinds.PetParkZipTower, PropKinds.PetParkZipPost];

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
    internal static IEnumerable<PropPart> PlacedParts(Prop prop)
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

    /// <summary>A part's thinnest measure: ropes, cables and painted marks are thinner than anything that hides the ground.</summary>
    private static double Thickness(PropPart part) => part.Shape switch
    {
        "box" => Math.Min(part.Width ?? 0, Math.Min(part.Height ?? 0, part.Depth ?? 0)),
        "cylinder" => Math.Min(Math.Max(part.Diameter ?? 0, part.Top ?? 0), part.Height ?? 0),
        _ => part.Diameter ?? 0,
    };

    /// <summary>Whether <paramref name="box"/> stands on the line from the ground at <paramref name="spot"/> (a hand's height up) back to the camera.</summary>
    internal static bool Hides((double X0, double X1, double Y0, double Y1, double Z0, double Z1) box, Position spot, double up = 0.2)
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

    private static readonly string[] PineColours = ["#2f7d4a", "#3a9156", "#47a363", "#56b572"];

    /// <summary>The front scenery's pines (their needles and trunks) and rocks: everything else past the front edge is greenery.</summary>
    private static bool IsPineTrunkOrRock(PropPart part) =>
        PineColours.Contains(part.Colour) || part.Colour is "#7a5a44" or "#9aa0aa" or "#767c88";

    /// <summary>A spot a cat stands on beside <paramref name="spot"/>, half a metre off it.</summary>
    private static Position Beside(RoomDefinition room, Position spot) =>
        Enumerable.Range(0, 8).Select(i => new Position(spot.X + (0.5 * Math.Cos(i * Math.PI / 4)), spot.Z + (0.5 * Math.Sin(i * Math.PI / 4))))
            .First(near => RoomFloor.Walks(room, near));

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
