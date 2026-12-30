using System.Text.Json;
using System.Text.Json.Nodes;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Pets;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The Hotel's three floors, joined only by its elevator: the lobby (a food court and pet beds), the Hotel Spa over it (a gym
/// on the left, a spa on the right) and the Hotel Roof (a pool, tables, sofa beds and a DJ table, open to the sky). A frog out
/// on a walk uses the care stations on each floor.
/// </summary>
public sealed class HotelTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Lobby = "hotel";
    private const string Spa = "hotel-spa";
    private const string Roof = "hotel-roof";

    private const string Shop = "pet-shop";

    private static readonly string[] Floors = [Lobby, Spa, Roof];

    /// <summary>The lobby's props that step aside for the walks to its elevator, so its cars are seen, and to its Pet Shop door, each a little (the plant by the elevator goes to the food court's corner).</summary>
    private static readonly Dictionary<string, double> LobbyPropsThatStepAside = new()
    {
        [PropKinds.Plant] = 5.3, [PropKinds.HotelJuiceBar] = 0.8, [PropKinds.CafeTable] = 1, [PropKinds.Globe] = 1.4, [PropKinds.HotelSideTable] = 1.6,
        [PropKinds.Armchair] = 0.5, [PropKinds.HotelLuggageCart] = 0.75,
    };

    private static readonly string[] NewInTheLobby = [PropKinds.HotelSnackTable, PropKinds.HotelFloorSign];

    private static readonly string[] NewKinds =
    [
        PropKinds.HotelSnackTable, PropKinds.HotelFloorSign, PropKinds.HotelLiftToLobby, PropKinds.HotelLiftToSpa, PropKinds.HotelLiftToRoof,
        PropKinds.HotelStepBoard, PropKinds.HotelTreadmill, PropKinds.HotelWeights, PropKinds.HotelPunchingBag, PropKinds.HotelGymSound,
        PropKinds.HotelSpaBench, PropKinds.HotelSpaDivider, PropKinds.HotelGroomingChair, PropKinds.HotelGroomingRecliner, PropKinds.HotelVanity,
        PropKinds.HotelProductShelf, PropKinds.HotelShowerCorner, PropKinds.HotelGroomingStool, PropKinds.HotelTowelBasket,
        PropKinds.HotelRoofPool, PropKinds.HotelRoofBooth, PropKinds.HotelRoofBench, PropKinds.HotelRoofDaybed, PropKinds.HotelRoofDjTable, PropKinds.HotelRoofTill,
        PropKinds.HotelRoofTowels, PropKinds.HotelRoofLounger, PropKinds.HotelRoofSideTable, PropKinds.HotelRoofPlanter,
    ];

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    private static RoomDefinition Room(string id) => Layout(id).ToDefinition(id);

    /// <summary>Which care station each of a room's props is.</summary>
    private static IEnumerable<(CareStation Station, Prop Prop)> Stations(string id) =>
        Room(id).Props.Where(prop => CareStations.Of(prop.Kind) is not null).Select(prop => (CareStations.Of(prop.Kind)!.Value, prop));

    /// <summary>The lift car to each floor, wherever it stands: a bell for the lobby, a drop of water for the Spa, a sun for the Roof.</summary>
    private static string LiftTo(string floor) => floor switch
    {
        Lobby => PropKinds.HotelLiftToLobby,
        Spa => PropKinds.HotelLiftToSpa,
        _ => PropKinds.HotelLiftToRoof,
    };

    [TestCase(Lobby, Spa)]
    [TestCase(Lobby, Roof)]
    [TestCase(Spa, Roof)]
    public void TheElevator_JoinsEveryTwoFloors_BothWays(string lower, string upper)
    {
        var up = Layout(lower).Doors.Single(door => door.ToRoom == upper);
        var down = Layout(upper).Doors.Single(door => door.ToRoom == lower);

        Assert.Multiple(() =>
        {
            Assert.That((up.ToDoor, down.ToDoor), Is.EqualTo((down.Id, up.Id)));
            Assert.That((up.Hatch?.Kind, down.Hatch?.Kind), Is.EqualTo((LiftTo(upper), LiftTo(lower))), "a car with a picture of the floor it goes to");
            Assert.That((up.Stairs, down.Stairs), Is.EqualTo(((bool?)null, (bool?)null)), "an elevator, no stairs");
        });
    }

    [Test]
    public void TheFloorsHaveNoOtherWaysOut_ThanTheElevatorAndTheLobbysDoorsToThePlazaAndThePetShop() =>
        Assert.Multiple(() =>
        {
            Assert.That(Layout(Lobby).Doors.Select(door => door.ToRoom), Is.EqualTo(new[] { "plaza", Spa, Roof, Shop }));
            Assert.That(Layout(Spa).Doors.Select(door => door.ToRoom), Is.EquivalentTo(new[] { Lobby, Roof }));
            Assert.That(Layout(Roof).Doors.Select(door => door.ToRoom), Is.EquivalentTo(new[] { Lobby, Spa }));
            Assert.That(Floors.Select(floor => Layout(floor).Place), Has.All.Null, "off the island map, behind the Plaza's door");
        });

    /// <summary>
    /// The Pet Shop's door drawn in the lobby's right wall is a door, and the stone arch in the Pet Shop, with its door, is the other
    /// end of it: each stands ajar where its door was drawn, and a cat coming through stands clear of every door.
    /// </summary>
    [Test]
    public void TheLobbysPetShopDoor_LeadsToTheStoneArchInThePetShop_AndBack()
    {
        var (lobby, shop) = (Room(Lobby), Room(Shop));
        var (there, back) = (lobby.GetDoor(Shop), shop.GetDoor(Lobby));
        var drawn = BackdropClearance.Box(PetParkTests.Opening(there));
        var arch = shop.Props.Single(prop => prop.Kind == PropKinds.PetShopStoneArch);

        Assert.Multiple(() =>
        {
            Assert.That((there.ToRoom, there.ToDoor, back.ToRoom, back.ToDoor), Is.EqualTo((Shop, Lobby, Lobby, Shop)));
            Assert.That((there.Edge, back.Edge), Is.EqualTo((RoomEdge.East, RoomEdge.West)));
            Assert.That(there.Spot.Z, Is.InRange(drawn.Z0, drawn.Z1), "in front of the door in the lobby's wall");
            Assert.That(PropPlacement.BuildingOf(shop, back), Is.EqualTo(arch), "the arch's own door");
            foreach (var room in new[] { lobby, shop })
            {
                Assert.That(room.Doors.SelectMany(door => room.Doors.Select(other => other.Spot.DistanceTo(door.Arrival) - other.Radius)), Has.All.GreaterThan(0), $"{room.Id}: no cat arrives in a door");
                Assert.That(RoomFloor.Problems(room), Is.Empty);
                Assert.That(PropPlacement.Problems(room), Is.Empty);
            }
        });
    }

    /// <summary>On each floor two lift cars stand open in the gold frame drawn in the left wall, one for each other floor, the higher floor's further back, side by side.</summary>
    [TestCase(Lobby)]
    [TestCase(Spa)]
    [TestCase(Roof)]
    public void TheElevatorsCars_StandOpenInItsDrawnFrame(string id)
    {
        var room = Room(id);
        var drawn = Look(id).Backdrop.Parts.Where(part => part.Colour == "#e8c85a" && part.Height == 3.3 && part.At[0] <= -room.Width / 2).Select(BackdropClearance.Box).Single();
        var cars = room.Doors.Where(door => door.Hatch?.Kind.StartsWith("hotel-lift-to-", StringComparison.Ordinal) == true).OrderBy(door => door.Spot.Z).ToList();
        var open = cars.Select(car => BackdropClearance.Box(PetParkTests.Opening(car))).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(cars, Has.Count.EqualTo(2));
            Assert.That(cars.Select(door => door.Edge), Has.All.EqualTo(RoomEdge.West));
            Assert.That(open.Select(car => car.Z0), Has.All.GreaterThanOrEqualTo(drawn.Z0 - 0.05));
            Assert.That(open.Select(car => car.Z1), Has.All.LessThanOrEqualTo(drawn.Z1 + 0.05));
            Assert.That(open[0].Z1, Is.LessThan(open[1].Z0), "each its own opening");
            Assert.That(Array.IndexOf(Floors, cars[0].ToRoom), Is.LessThan(Array.IndexOf(Floors, cars[1].ToRoom)), "the higher floor's further back");
        });
    }

    [TestCase(Lobby)]
    [TestCase(Spa)]
    [TestCase(Roof)]
    public void ACat_CanWalkFromTheSpawnToEveryDoorAndBack_AndTheProps_KeepThePlacementRules(string id) =>
        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Problems(Room(id)), Is.Empty);
            Assert.That(PropPlacement.Problems(Room(id)), Is.Empty);
        });

    [TestCase(Spa)]
    [TestCase(Roof)]
    public void TheBackdrops_KeepClearOfTheWalksThePropsAndTheFloor(string id) =>
        Assert.Multiple(() =>
        {
            var parts = Look(id).Backdrop.Parts;
            Assert.That(BackdropClearance.Problems(id, Layout(id), parts), Is.Empty);
            Assert.That(BackdropClearance.LowPartsOverTheFloor(id, Layout(id), parts), Is.Empty);
            Assert.That(BackdropClearance.InsideTheBackWall(id, Layout(id), parts), Is.Empty);
            Assert.That(BackdropClearance.InsideProps(id, Layout(id), parts), Is.Empty);
        });

    [Test]
    public void EachFloor_SeesToItsNeeds() =>
        Assert.Multiple(() =>
        {
            Assert.That(Room(Lobby).CareStations, Is.EquivalentTo(new[] { CareStation.Eat, CareStation.Rest }), "the lobby: the food court and the beds");
            Assert.That(Room(Spa).CareStations, Is.EquivalentTo(new[] { CareStation.Play, CareStation.Clean }), "the spa: the gym and the grooming chairs");
            Assert.That(Room(Roof).CareStations, Is.EquivalentTo(Enum.GetValues<CareStation>()), "the roof: every need");
        });

    /// <summary>How far past a prop's edge the browser sends a cat that uses it (props.ts, besideGap).</summary>
    private const double BesideGap = 0.4;

    /// <summary>
    /// Where the browser's button for a prop sends the cat (props.ts, besideProp): just past its edge, in front of it first and then
    /// round both sides to the back, on the floor and in no prop's circle. Null when there is no such spot.
    /// </summary>
    private static Position? StandBeside(RoomDefinition room, Prop prop) =>
        Enumerable.Range(0, 8)
            .Select(i => (-Math.PI / 2) + (((i + 1) / 2) * (Math.PI / 4) * (i % 2 == 0 ? -1 : 1)))
            .Select(angle => new Position(prop.Spot.X + (Math.Cos(angle) * (prop.Radius + BesideGap)), prop.Spot.Z + (Math.Sin(angle) * (prop.Radius + BesideGap))))
            .Where(spot => Math.Abs(spot.X) <= room.Width / 2 && Math.Abs(spot.Z) <= room.Depth / 2
                && room.Props.All(other => spot.DistanceTo(other.Spot) > other.Radius))
            .Select(spot => (Position?)spot).FirstOrDefault();

    /// <summary>The spot the browser sends a cat to for each station is there, and is floor a cat walks to.</summary>
    [TestCase(Lobby)]
    [TestCase(Spa)]
    [TestCase(Roof)]
    public void EveryStation_HasGroundBesideItForACat(string id)
    {
        var room = Room(id);

        Assert.Multiple(() =>
        {
            foreach (var (station, prop) in Stations(id))
            {
                var spot = StandBeside(room, prop);
                Assert.That(spot, Is.Not.Null, $"{station}: {prop.Kind} at {prop.Spot}");
                Assert.That(spot is { } there && RoomFloor.Problems(room with { Spawn = there }).Count == 0, Is.True, $"a cat walks between {spot} and every door, so to the {prop.Kind} at {prop.Spot}");
            }
        });
    }

    /// <summary>
    /// On the two new floors a cat and its frog show wherever a cat is sent: nothing the room draws (a parasol, the front rail) stands
    /// between the camera and a frog at the spawn point or at any station's spot, nor before the face of a cat behind a roof booth.
    /// </summary>
    [TestCase(Spa)]
    [TestCase(Roof)]
    public void ACatAndItsFrog_ShowAtTheSpawnAtEveryStation_AndBehindEachBooth(string id)
    {
        const double frog = 0.35;
        const double face = 0.75;
        var room = Room(id);
        var solids = room.Props.SelectMany(PetParkTests.PlacedParts).Concat(Look(id).Backdrop.Parts).Select(BackdropClearance.Box).ToList();
        var stands = Stations(id).Select(s => StandBeside(room, s.Prop)).OfType<Position>().Append(room.Spawn).ToList();
        var behind = room.Props.Where(prop => prop.Kind == PropKinds.HotelRoofBooth).Select(prop => new Position(prop.Spot.X, prop.Spot.Z + prop.Radius + 0.3));

        Assert.Multiple(() =>
        {
            Assert.That(stands, Has.Count.EqualTo(Stations(id).Count() + 1));
            Assert.That(stands.Where(spot => solids.Any(box => PetParkTests.Hides(box, spot, frog))), Is.Empty);
            Assert.That(behind.Where(spot => solids.Any(box => PetParkTests.Hides(box, spot, face))), Is.Empty);
        });
    }

    /// <summary>The gym is on the left of the wooden aisle and the spa on its right, where a throw is a soap bubble (soapyAt in throwing.ts: right of 1.6).</summary>
    [Test]
    public void TheGymIsLeftOfTheAisle_AndTheGroomingRight() =>
        Assert.Multiple(() =>
        {
            Assert.That(Stations(Spa).Where(s => s.Station == CareStation.Play).Select(s => s.Prop.Spot.X + s.Prop.Radius), Has.All.LessThan(-1.6));
            Assert.That(Stations(Spa).Where(s => s.Station == CareStation.Clean).Select(s => s.Prop.Spot.X - s.Prop.Radius), Has.All.GreaterThan(1.6));
            Assert.That(Room(Spa).Spawn.X, Is.Zero, "cats come in on the aisle");
        });

    /// <summary>The roof is outdoors as the browser decides it: it has ground, far below, so the hour's light, the weather and winter's snow reach it. The spa under it has none.</summary>
    [Test]
    public void TheRoof_IsOutdoors_WithTheGroundFarBelow_AndTheSpaIndoors()
    {
        var pool = Room(Roof).Props.Single(prop => prop.Kind == PropKinds.HotelRoofPool);

        Assert.Multiple(() =>
        {
            Assert.That(Look(Roof).Ground?.Drop, Is.EqualTo(12));
            Assert.That(Look(Roof).OpenLandscape, Is.True, "no walls round it");
            Assert.That((Look(Spa).Ground, Look(Spa).OpenLandscape), Is.EqualTo(((LookGround?)null, (bool?)null)));
            Assert.That(Room(Roof).Props.Max(prop => prop.Radius), Is.EqualTo(pool.Radius), "the pool is the biggest thing on it");
            Assert.That(pool.Block, Is.GreaterThan(2.5), "cats walk round the pool");
        });
    }

    [TestCase(Spa, 200, 20)]
    [TestCase(Roof, 300, 15)]
    public void TheNewFloors_AreRichlyDecorated_WithPaintersOfTheirOwn(string id, int parts, int props)
    {
        var look = Look(id);

        Assert.Multiple(() =>
        {
            Assert.That(look.Backdrop.Parts, Has.Count.GreaterThanOrEqualTo(parts), "its scenery is thin");
            Assert.That(Layout(id).Props, Has.Count.GreaterThanOrEqualTo(props), "it has little in it");
            Assert.That(Content.PainterList.Any(p => p.Id == look.Floor?.Painter && p.Surface == PaintSurfaces.Floor), Is.True);
            Assert.That(id == Roof || Content.PainterList.Any(p => p.Id == look.Wall?.Painter && p.Surface == PaintSurfaces.Wall), Is.True);
        });
    }

    /// <summary>
    /// The lobby is as it was (hotel-before.json) but for its elevator's doors and its Pet Shop door, its snack table and floor sign, the frog on its Pet Shop sign, and the few
    /// props that step aside for the walks to them: none of those changed but its spot.
    /// </summary>
    [Test]
    public void TheLobby_IsAsItWas_ButForItsElevator_ItsNewProps_AndAFewThatStepAside()
    {
        var now = RoomInTheFile(Lobby);
        var before = JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "hotel-before.json"))) ?? throw new InvalidOperationException("no hotel before");
        var propsNow = Take<Prop>(now, "props").Where(prop => !NewInTheLobby.Contains(prop.Kind)).ToList();
        var propsBefore = Take<Prop>(before, "props");
        var doorsNow = Take<DoorLayout>(now, "doors").Where(door => door.ToRoom is not (Spa or Roof or Shop)).Select(door => door with { Hatch = null });
        var doorsBefore = Take<DoorLayout>(before, "doors");
        // The creature on the Pet Shop's sign was eight parts, from the big blue ball: a frog sits there now.
        var partsNow = TakeParts(now);
        var partsBefore = TakeParts(before);
        // The lift's gold doors and the Pet Shop's door were scenery: they stand open now, and are the doors themselves. The mats painted before them are gone.
        partsBefore.RemoveRange(199, 3);
        partsBefore.RemoveRange(185, 7);
        before["look"]!["floor"] = now["look"]?["floor"]?.DeepClone();
        var creature = partsBefore.FindIndex(part => part.Contains("\"diameter\":0.75", StringComparison.Ordinal) && part.Contains("#4fb8e8", StringComparison.Ordinal));
        var rest = partsBefore[(creature + 8)..];

        Assert.Multiple(() =>
        {
            Assert.That(JsonNode.DeepEquals(now, before), Is.True, "its look, painters, size and spawn");
            Assert.That(partsNow[..creature], Is.EqualTo(partsBefore[..creature]), "its scenery up to the sign's frog");
            Assert.That(partsNow[^rest.Count..], Is.EqualTo(rest), "and after it");
            Assert.That(partsNow, Has.Count.InRange(partsBefore.Count, partsBefore.Count + 20), "only a frog in the creature's place");
            Assert.That(doorsNow, Is.EqualTo(doorsBefore), "its door to the Plaza");
            Assert.That(propsNow.Select(p => (p.Kind, p.Radius, p.Facing, p.Block)), Is.EqualTo(propsBefore.Select(p => (p.Kind, p.Radius, p.Facing, p.Block))), "the same props, each as big and turned as before");
            Assert.That(propsNow.Zip(propsBefore).Count(pair => pair.First.Spot != pair.Second.Spot), Is.EqualTo(9), "no more than nine step aside");
            foreach (var (prop, was) in propsNow.Zip(propsBefore))
            {
                Assert.That(prop.Spot.DistanceTo(was.Spot), Is.LessThanOrEqualTo(LobbyPropsThatStepAside.GetValueOrDefault(prop.Kind)), prop.Kind);
            }
        });
    }

    /// <summary>The lobby's two creatures are the game's own frogs: eyes up on their heads, no tufts of fur (a cone for each) anywhere on them.</summary>
    [Test]
    public void TheFountainAndThePetShopSign_HaveFrogsOnThem()
    {
        const string eyeWhite = "#fdf7f0";
        var fountain = Content.PropDesignList.Single(design => design.Kind == PropKinds.HotelFountain).Parts;
        var sign = Look(Lobby).Backdrop.Parts.Where(part => part.At[0] > 8.4 && part.At[1] > 4.2 && part.At[2] is > 0 and < 2.5).ToList();

        Assert.Multiple(() =>
        {
            foreach (var parts in new[] { fountain, sign })
            {
                var eyes = parts.Where(part => part.Colour == eyeWhite).ToList();
                Assert.That(eyes, Has.Count.EqualTo(2));
                Assert.That(eyes.Select(eye => parts.Count(part => part.Shape == "ball" && part.Diameter > eye.Diameter * 2 && part.At[1] > eye.At[1])), Has.All.Zero, "its eyes stand over its body");
                Assert.That(parts.Where(part => part.Shape == "cylinder" && part.Top == 0), Is.Empty);
            }
        });
    }

    /// <summary>A kind goes in both files, drawn the same.</summary>
    [Test]
    public void TheNewDesigns_AreInBothFiles_AndOnTheList()
    {
        var starting = PropDesignSeeder.Starting().ToDictionary(d => d.Kind);
        static string Text<T>(T value) => JsonSerializer.Serialize(value, ContentFile.Json);

        Assert.Multiple(() =>
        {
            Assert.That(NewKinds, Is.SubsetOf(PropKinds.All));
            foreach (var kind in NewKinds)
            {
                var drafted = Content.PropDesignList.Single(d => d.Kind == kind);
                Assert.That(Text(drafted.Parts), Is.EqualTo(Text(starting[kind].Parts)), kind);
                Assert.That(drafted.Size, Is.EqualTo(starting[kind].Size), kind);
            }
        });
    }

    private static JsonNode RoomInTheFile(string id)
    {
        using var stream = typeof(ContentFile).Assembly.GetManifestResourceStream("ContentDrafts.json")
            ?? throw new InvalidOperationException("no ContentDrafts.json in the build");
        var file = JsonNode.Parse(stream) ?? throw new InvalidOperationException("an empty content file");
        return file["rooms"]?.AsArray().Single(room => room?["id"]?.GetValue<string>() == id)?.DeepClone()
            ?? throw new InvalidOperationException($"no {id} in the file");
    }

    /// <summary>The room's scenery, each part as its text, taken out of the room.</summary>
    private static List<string> TakeParts(JsonNode room)
    {
        var backdrop = room["look"]?["backdrop"]?.AsObject() ?? throw new InvalidOperationException("no backdrop");
        var parts = backdrop["parts"]?.AsArray().Select(part => part?.ToJsonString() ?? string.Empty).ToList() ?? throw new InvalidOperationException("no parts");
        backdrop.Remove("parts");
        return parts;
    }

    /// <summary>The layout's list <paramref name="name"/>, taken out of the room.</summary>
    private static List<T> Take<T>(JsonNode room, string name)
    {
        var layout = room["layout"]?.AsObject() ?? throw new InvalidOperationException("no layout");
        var list = layout[name]?.Deserialize<List<T>>(ContentFile.Json) ?? throw new InvalidOperationException($"no {name}");
        layout.Remove(name);
        return list;
    }
}
