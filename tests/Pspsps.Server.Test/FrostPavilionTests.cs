using System.Text.Json;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The Dojo's element dojos, first the snow one: the Frost Pavilion, an open-air terrace beside the Dojo with three snow fort
/// lanes and two tables of Summit Siege, the snow dojo's game. Only ninjas get in: through the Dojo's ice door, or over the Dojo Courtyard's footbridge
/// across its pond, both sealed to every other cat. The Dojo's fire door leads to the Ember Hall (EmberHallTests), its water
/// door to the Cascade Hall (CascadeHallTests).
/// </summary>
public sealed class FrostPavilionTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Pavilion = "snow-dojo";
    private const string Dojo = "dojo";
    private const string Courtyard = "dojo-courtyard";

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    private static RoomDefinition Room(string id) => Layout(id).ToDefinition(id);

    private static readonly string[] NewKinds =
    [
        PropKinds.DojoFireClosed, PropKinds.DojoWaterClosed, PropKinds.CourtyardSnowBridge,
        PropKinds.SnowFortsTable, PropKinds.SnowFortWall, PropKinds.SnowBannerFire, PropKinds.SnowBannerWater, PropKinds.SnowBannerSnow,
        PropKinds.SnowRefereeStage, PropKinds.SnowBallStack, PropKinds.SnowSled, PropKinds.SnowPine, PropKinds.SnowSwordRack,
        PropKinds.SnowIceCat, PropKinds.SnowIceCrystals, PropKinds.SnowLantern, PropKinds.SummitTable,
    ];

    [TestCase(Dojo, Pavilion, Pavilion, Dojo)]
    [TestCase(Pavilion, Dojo, Dojo, Pavilion)]
    [TestCase(Courtyard, Pavilion, Pavilion, Courtyard)]
    [TestCase(Pavilion, Courtyard, Courtyard, Pavilion)]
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

    /// <summary>Both ways in are sealed to all but ninjas, so the Pavilion is; both ways out are open to every cat.</summary>
    [Test]
    public void TheWaysIn_AreSealedToAllButNinjas_AndTheWaysOutAreOpen()
    {
        var rooms = Content.RoomList.Select(room => room.Layout.ToDefinition(room.Id)).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(Room(Dojo).GetDoor(Pavilion).Requires, Is.EqualTo(DoorRequirement.Ninja));
            Assert.That(Room(Courtyard).GetDoor(Pavilion).Requires, Is.EqualTo(DoorRequirement.Ninja));
            Assert.That(Room(Pavilion).Doors.Select(door => door.Requires), Has.All.Null);
            Assert.That(DoorGates.ToEnter(rooms, Pavilion), Is.EqualTo(DoorRequirement.Ninja));
            Assert.That(DoorGates.ToEnter(rooms, Dojo), Is.Null);
            Assert.That(DoorGates.ToEnter(rooms, Courtyard), Is.Null);
            Assert.That(DoorGates.Problems(rooms), Is.Empty);
        });
    }

    /// <summary>The file is read and written as the editor and the content import do: a sealed door stays sealed.</summary>
    [Test]
    public void ASealedDoor_IsKeptSealed_WhenTheLayoutIsWrittenAndReadBack()
    {
        var text = JsonSerializer.Serialize(Layout(Dojo), ContentFile.Json);
        var read = JsonSerializer.Deserialize<RoomLayout>(text, ContentFile.Json)!;

        Assert.Multiple(() =>
        {
            Assert.That(text, Does.Contain("\"requires\":\"Ninja\""));
            Assert.That(read.Doors.Single(d => d.Id == Pavilion).Requires, Is.EqualTo(DoorRequirement.Ninja));
            Assert.That(read.Doors.Single(d => d.Id == Courtyard).Requires, Is.Null);
            Assert.That(read.ToDefinition(Dojo).SameAs(Room(Dojo)), Is.True);
        });
    }

    [Test]
    public void ThePavilion_IsARoomOfItsOwn_OpenAir_NotOnTheIslandMap() =>
        Assert.Multiple(() =>
        {
            Assert.That(Layout(Pavilion).Name, Is.EqualTo("Frost Pavilion"));
            Assert.That(Layout(Pavilion).Place, Is.Null, "reached only by its doors: a sealed room can't be in the open world");
            Assert.That(IslandMap.Places.Select(place => place.Room), Does.Not.Contain(Pavilion));
            Assert.That(Look(Pavilion).OpenLandscape, Is.True, "an open terrace under the sky");
            Assert.That(Look(Pavilion).Ground, Is.Not.Null, "snow all round it");
        });

    [TestCase(Pavilion)]
    [TestCase(Dojo)]
    [TestCase(Courtyard)]
    public void ACat_CanWalkFromTheSpawnToEveryDoorAndBack(string id) =>
        Assert.That(RoomFloor.Problems(Room(id)), Is.Empty);

    [TestCase(Pavilion)]
    [TestCase(Dojo)]
    [TestCase(Courtyard)]
    public void TheProps_KeepThePlacementRules(string id) =>
        Assert.That(PropPlacement.Problems(Room(id)), Is.Empty);

    [Test]
    public void ThePavilionsBackdrop_KeepsClearOfTheWalksAndTheProps_AndOffTheFloorBelowCatsHeads() =>
        Assert.Multiple(() =>
        {
            Assert.That(BackdropClearance.Problems(Pavilion, Layout(Pavilion), Look(Pavilion).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.InsideProps(Pavilion, Layout(Pavilion), Look(Pavilion).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.LowPartsOverTheFloor(Pavilion, Layout(Pavilion), Look(Pavilion).Backdrop.Parts), Is.Empty);
        });

    [Test]
    public void ThePavilion_IsRichlyDecorated_LikeTheRoomsRoundIt() =>
        Assert.Multiple(() =>
        {
            Assert.That(Look(Pavilion).Backdrop.Parts, Has.Count.GreaterThanOrEqualTo(100), "its scenery is thin");
            Assert.That(Layout(Pavilion).Props, Has.Count.GreaterThanOrEqualTo(20), "it has little in it");
            Assert.That(Content.PainterList.Any(p => p.Id == Look(Pavilion).Floor?.Painter && p.Surface == PaintSurfaces.Floor), Is.True, "its floor has a painter of its own in the file");
        });

    /// <summary>Three lanes side by side, each with a snow wall at either end and its element's banner; the referee's stage at the back; the tables in front.</summary>
    [Test]
    public void ThePavilion_HasThreeFortLanes_TheRefereesStage_AndTwoTablesOfSummitSiege()
    {
        var props = Layout(Pavilion).Props;
        var kinds = props.Select(prop => prop.Kind).ToList();
        var walls = props.Where(prop => prop.Kind == PropKinds.SnowFortWall).ToList();
        var stage = props.Single(prop => prop.Kind == PropKinds.SnowRefereeStage);
        var tables = props.Where(prop => prop.Kind == PropKinds.SummitTable).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(walls, Has.Count.EqualTo(6), "a wall at each end of three lanes");
            Assert.That(walls.Select(wall => Math.Round(wall.Spot.X, 2)).Distinct().Count(), Is.EqualTo(3), "three lanes side by side");
            foreach (var banner in new[] { PropKinds.SnowBannerFire, PropKinds.SnowBannerWater, PropKinds.SnowBannerSnow })
            {
                Assert.That(kinds.Count(kind => kind == banner), Is.EqualTo(1), banner);
            }

            Assert.That(stage.Spot.Z, Is.GreaterThan(walls.Max(wall => wall.Spot.Z)), "the stage is at the back, behind the lanes");
            Assert.That(stage.Block, Is.GreaterThan(0), "cats walk round the stage");
            Assert.That(tables, Has.Count.EqualTo(2));
            Assert.That(Room(Pavilion).SnowTables, Is.EqualTo(2));
            Assert.That(tables.Select(table => table.Spot.Z), Has.All.LessThan(walls.Min(wall => wall.Spot.Z)), "the tables are in front of the lanes");
            Assert.That(kinds, Does.Not.Contain(PropKinds.SnowFortsTable), "the Snow Forts table's place is the first table's");
            Assert.That(kinds, Is.SupersetOf(new[]
            {
                PropKinds.SnowBallStack, PropKinds.SnowSled, PropKinds.SnowPine, PropKinds.SnowSwordRack, PropKinds.SnowIceCat,
                PropKinds.SnowIceCrystals, PropKinds.SnowLantern,
            }));
        });
    }

    /// <summary>
    /// The lanes are the duel's three elements, fire, water and snow from left to right (DuelCard.cs): each banner over its
    /// lane, and each lane's floor (and its little copy on the Snow Forts table) tinted for it, the snow lane's icy (bluish
    /// white), never green, and not the water lane's blue.
    /// </summary>
    [Test]
    public void TheLanes_AreFireWaterAndSnow_TheirBannersAndFloorTintsInOrder()
    {
        var props = Layout(Pavilion).Props;
        var banners = new[] { PropKinds.SnowBannerFire, PropKinds.SnowBannerWater, PropKinds.SnowBannerSnow }
            .Select(kind => props.Single(prop => prop.Kind == kind).Spot.X).ToList();
        var floor = Content.PainterList.Single(p => p.Id == Look(Pavilion).Floor?.Painter);
        var lanes = floor.Steps.Where(step => step is { Op: "rect", Width: 4.5, Height: 5.6 }).OrderBy(step => step.X).ToList();
        static (int R, int G, int B) Rgb(string hex) =>
            (Convert.ToInt32(hex[1..3], 16), Convert.ToInt32(hex[3..5], 16), Convert.ToInt32(hex[5..7], 16));

        // The Snow Forts table shows the same three lanes in little, on its top.
        var table = Content.PropDesignList.Single(d => d.Kind == PropKinds.SnowFortsTable).Parts
            .Where(part => part is { Width: 0.36, Depth: 0.7 }).OrderBy(part => part.At[0]).ToList();

        Assert.That(lanes, Has.Count.EqualTo(3));
        Assert.That(table, Has.Count.EqualTo(3));
        var (fire, water, snow) = (Rgb(lanes[0].Colour!), Rgb(lanes[1].Colour!), Rgb(lanes[2].Colour!));
        var (tableFire, tableWater, tableSnow) = (Rgb(table[0].Colour!), Rgb(table[1].Colour!), Rgb(table[2].Colour!));
        Assert.Multiple(() =>
        {
            Assert.That(tableFire.R, Is.GreaterThan(tableFire.B), "the table's fire lane is warm");
            Assert.That(tableWater.B, Is.GreaterThan(tableWater.R), "the table's water lane is blue");
            Assert.That(tableSnow.B, Is.GreaterThanOrEqualTo(tableSnow.G).And.GreaterThanOrEqualTo(tableSnow.R), "the table's snow lane is icy, not green");
            Assert.That(Math.Min(tableSnow.R, Math.Min(tableSnow.G, tableSnow.B)), Is.GreaterThan(Math.Min(tableWater.R, Math.Min(tableWater.G, tableWater.B))), "the table's snow lane is whiter than its water lane");
            Assert.That(banners, Is.Ordered.Ascending, "fire, water, snow from left to right");
            Assert.That(fire.R, Is.GreaterThan(fire.B), "the fire lane is warm");
            Assert.That(water.B, Is.GreaterThan(water.R), "the water lane is blue");
            Assert.That(snow.B, Is.GreaterThanOrEqualTo(snow.G).And.GreaterThanOrEqualTo(snow.R), "the snow lane is icy, not green");
            Assert.That(Math.Min(snow.R, Math.Min(snow.G, snow.B)), Is.GreaterThan(Math.Min(water.R, Math.Min(water.G, water.B))), "the snow lane is whiter than the water lane");
        });
    }

    [Test]
    public void OnlyThePavilion_HasTablesOfSummitSiege() =>
        Assert.That(
            Content.RoomList.Where(room => room.Layout.ToDefinition(room.Id).SnowTables > 0).Select(room => room.Id),
            Is.EqualTo(new[] { Pavilion }));

    /// <summary>
    /// The live Pavilion placed the Snow Forts table, a game never opened: its kind stays drawable (and its "opens soon")
    /// until the room is published with the tables of Summit Siege in its place.
    /// </summary>
    [Test]
    public void TheOldSnowFortsTable_StaysDrawable_ForTheLiveRoom_ButNoRoomInTheFilePlacesIt()
    {
        Assert.Multiple(() =>
        {
            Assert.That(PropKinds.All, Does.Contain(PropKinds.SnowFortsTable));
            Assert.That(Content.PropDesignList.Select(d => d.Kind), Does.Contain(PropKinds.SnowFortsTable));
            Assert.That(Content.RoomList.SelectMany(room => room.Layout.Props).Select(prop => prop.Kind), Has.None.EqualTo(PropKinds.SnowFortsTable));
        });
    }

    /// <summary>
    /// The live Pavilion placed a leaf banner before the duel's third element became snow: its kind stays drawable until that
    /// room is published again with the snow banner, as every publish checks the whole live book's props.
    /// </summary>
    [Test]
    public void TheOldLeafBanner_StaysDrawable_ForTheLiveRoom_ButNoRoomInTheFilePlacesIt()
    {
        Assert.Multiple(() =>
        {
            Assert.That(PropKinds.All, Does.Contain(PropKinds.SnowBannerLeaf));
            Assert.That(Content.PropDesignList.Select(d => d.Kind), Does.Contain(PropKinds.SnowBannerLeaf));
            Assert.That(Content.RoomList.SelectMany(room => room.Layout.Props).Select(prop => prop.Kind), Has.None.EqualTo(PropKinds.SnowBannerLeaf));
        });
    }

    /// <summary>
    /// The Dojo's ice panel (its right wall) is now the door to the Pavilion, its mat in front of it. The fire panel (left
    /// wall) is the Ember Hall's door, the water panel (back wall) the Cascade Hall's.
    /// </summary>
    [Test]
    public void TheDojosIceDoor_LeadsToThePavilion()
    {
        var dojo = Room(Dojo);
        var ice = dojo.GetDoor(Pavilion);

        Assert.Multiple(() =>
        {
            Assert.That(Layout(Dojo).Doors.Select(d => d.ToRoom), Is.EquivalentTo(new[] { Courtyard, Pavilion, "fire-dojo", "water-dojo" }));
            Assert.That(ice.Edge, Is.EqualTo(RoomEdge.East));
            Assert.That(ice.Hatch, Is.Null, "walked onto, its mat in front of the painted door");
            Assert.That(ice.Spot.Z, Is.EqualTo(0.5).Within(0.3), "in front of the ice panel");
            Assert.That(dojo.HasDuelGate, Is.True, "the duels are where they were");
        });
    }

    /// <summary>The Courtyard's footbridge crosses its pond from the east bank; the pond, its fishing and the rod rack are as they were.</summary>
    [Test]
    public void TheCourtyardsFootbridge_CrossesItsPond_ToTheSealedDoor_AndThePondAndRodRackStay()
    {
        var courtyard = Room(Courtyard);
        var bridge = courtyard.GetDoor(Pavilion);
        var pond = courtyard.Pond!;

        Assert.Multiple(() =>
        {
            Assert.That(Layout(Courtyard).Place, Is.Not.Null, "the courtyard is still part of the open world");
            Assert.That(bridge.Hatch?.Kind, Is.EqualTo(PropKinds.CourtyardSnowBridge), "drawn as the footbridge, crossed by a tap on it or its button");
            Assert.That(bridge.Spot.DistanceTo(pond.Center), Is.InRange(pond.Radius, pond.Radius + 0.8), "at the foot of the bridge, on the bank");
            Assert.That(RoomFloor.Walks(courtyard, RoomFloor.StandSpot(courtyard, bridge)), Is.True);
            Assert.That((pond.Center, pond.Radius), Is.EqualTo((new Position(-7.5, -4), 1.5)));
            Assert.That(courtyard.Props.Count(prop => prop.Kind == PropKinds.RodRack), Is.EqualTo(1));
            Assert.That(Layout(Courtyard).Doors.Select(d => d.ToRoom), Is.EquivalentTo(new[] { Dojo, Pavilion }));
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
