using System.Text.Json;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The Dojo's element dojos, first the snow one: the Frost Pavilion, an open-air ledge beside the Dojo with a frozen pool in
/// its middle and two tables of Summit Siege, the snow dojo's game. Only ninjas get in: through the Dojo's ice door, or over the Dojo Courtyard's footbridge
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
        PropKinds.SnowNinjaStatueOpen, PropKinds.SnowNinjaStatueCrossed, PropKinds.SnowPouncingCat, PropKinds.SnowScarfCat,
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
            Assert.That(Room(Pavilion).Doors.Where(door => door.ToRoom != "tusk-cave").Select(door => door.Requires), Has.All.Null, "the ways out (the way into Tusk's cave asks the snow gem: TuskCaveTests)");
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
            Assert.That(Look(Pavilion).Ground?.Drop, Is.GreaterThan(20), "high on a cliff: outdoors, by the hour and in the weather");
        });

    /// <summary>The ice of the pool is painted as water is (blue well over red), which winter's snow never covers (weather.ts, isWater), so the emblem in it shows all year.</summary>
    [Test]
    public void ThePoolsIce_IsNeverCoveredByWintersSnow()
    {
        var floor = Content.PainterList.Single(p => p.Id == Look(Pavilion).Floor?.Painter);
        var ovals = floor.Steps.Where(step => step.Op == "ellipse").ToList();
        var pool = ovals.MaxBy(step => (step.Width ?? 0) * (step.Height ?? 0))!;
        var ice = ovals.Where(step => Math.Abs((step.X ?? 0) - (pool.X ?? 0)) < 0.5 && Math.Abs((step.Y ?? 0) - (pool.Y ?? 0)) < 0.5).Select(step => step.Colour!).ToList();

        Assert.That(ice, Has.Count.GreaterThanOrEqualTo(2));
        Assert.That(ice.Select(hex => Convert.ToInt32(hex[5..], 16) - Convert.ToInt32(hex[1..3], 16)), Has.All.GreaterThan(40));
    }

    /// <summary>The floor is the cliff top, as it is drawn; past its edge there is only cloud. (Every door is reached: ACat_CanWalkFromTheSpawnToEveryDoorAndBack.)</summary>
    [Test]
    public void NoWalk_CrossesTheDrop_AndACatCanGetToEveryTableAndEveryDoor()
    {
        var room = Room(Pavilion);
        var places = room.Props.Where(prop => prop.Kind == PropKinds.SummitTable).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(ShapedFloor.WalksOnAir(room, Look(Pavilion)), Is.Empty, "cats walk on air here");
            Assert.That(ShapedFloor.Cut(room, Look(Pavilion)), Is.GreaterThan(60), "the floor is not the whole rectangle");
            Assert.That(ShapedFloor.OutOfReach(room, places), Is.Empty);
        });
    }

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

    /// <summary>The kinds the Pavilion placed for Snow Forts, a game that never opened: gone from the room.</summary>
    private static readonly string[] SnowFortsKinds =
    [
        PropKinds.SnowFortsTable, PropKinds.SnowFortWall, PropKinds.SnowBannerFire, PropKinds.SnowBannerWater, PropKinds.SnowBannerSnow,
        PropKinds.SnowRefereeStage, PropKinds.SnowBallStack,
    ];

    /// <summary>
    /// A snowy cliff top: a frozen round pool with a paw of snowflakes in the middle of the floor, the two tables of
    /// Summit Siege either side of it, two great ice cats at the back, and snow-capped lanterns and ice crystals round
    /// the edges. Nothing of the fort lanes is left.
    /// </summary>
    [Test]
    public void ThePavilion_HasAFrozenPoolInTheMiddle_TheTablesEitherSide_AndTwoGreatIceCatsAtTheBack()
    {
        var props = Layout(Pavilion).Props;
        var kinds = props.Select(prop => prop.Kind).ToList();
        var tables = props.Where(prop => prop.Kind == PropKinds.SummitTable).ToList();
        var statues = props.Where(prop => prop.Kind is PropKinds.SnowPouncingCat or PropKinds.SnowScarfCat).ToList();
        var floor = Content.PainterList.Single(p => p.Id == Look(Pavilion).Floor?.Painter);
        // The pool: the floor's biggest oval, near the middle (the painter's metres run from the floor's back left corner).
        var pool = floor.Steps.Where(step => step.Op == "ellipse").MaxBy(step => (step.Width ?? 0) * (step.Height ?? 0))!;
        var (poolX, poolZ) = ((pool.X ?? 0) - (Layout(Pavilion).Width / 2), (Layout(Pavilion).Depth / 2) - (pool.Y ?? 0));

        Assert.Multiple(() =>
        {
            Assert.That(kinds.Intersect(SnowFortsKinds), Is.Empty, "the fort lanes, banners, snowball stacks, stage and table are gone");
            Assert.That(floor.Steps.Where(step => step is { Op: "rect", Width: 4.5, Height: 5.6 }), Is.Empty, "no lanes on the floor");
            Assert.That(pool.Width, Is.GreaterThanOrEqualTo(4), "a big round pool");
            Assert.That(Math.Abs(poolX), Is.LessThan(3), "in the middle");
            Assert.That(Math.Abs(poolZ), Is.LessThan(2));
            Assert.That(floor.Steps.Count(step => step.Op == "polygon"), Is.GreaterThanOrEqualTo(6), "a snowflake's arms and branches");
            Assert.That(tables, Has.Count.EqualTo(2));
            Assert.That(Room(Pavilion).SnowTables, Is.EqualTo(2));
            Assert.That(tables.Select(table => Math.Sign(table.Spot.X - poolX)).Distinct().Count(), Is.EqualTo(2), "one table either side of the pool");
            Assert.That(tables.Select(table => Math.Abs(table.Spot.Z - poolZ)), Has.All.LessThan(1.5));
            Assert.That(statues.Select(statue => statue.Kind).Distinct().Count(), Is.EqualTo(2), "an ice cat pouncing on a snowball, one sitting in its scarf");
            Assert.That(statues.Select(statue => statue.Spot.Z), Has.All.GreaterThan(4), "at the back");
            Assert.That(statues.Select(statue => statue.Block), Has.All.GreaterThan(0), "cats walk round them");
            Assert.That(kinds.Count(kind => kind == PropKinds.SnowLantern), Is.GreaterThanOrEqualTo(6));
            Assert.That(kinds.Count(kind => kind == PropKinds.SnowIceCrystals), Is.GreaterThanOrEqualTo(4));
        });
    }

    /// <summary>The live Pavilion places them until it is published with this layout: each stays drawable, though no room in the file places it.</summary>
    [Test]
    public void TheSnowFortsKinds_StayDrawable_ForTheLiveRoom_ButNoRoomInTheFilePlacesThem()
    {
        var placed = Content.RoomList.SelectMany(room => room.Layout.Props).Select(prop => prop.Kind).ToHashSet();
        var designed = Content.PropDesignList.Select(d => d.Kind).ToHashSet();

        Assert.Multiple(() =>
        {
            foreach (var kind in SnowFortsKinds)
            {
                Assert.That(PropKinds.All, Does.Contain(kind), kind);
                Assert.That(designed, Does.Contain(kind), kind);
                Assert.That(placed, Does.Not.Contain(kind), kind);
            }
        });
    }

    /// <summary>The live Pavilion places the ice statues from before until it is published again.</summary>
    [Test]
    public void TheOldIceStatues_StayDrawable_ForTheLiveRoom() =>
        Assert.That(Content.PropDesignList.Select(d => d.Kind), Is.SupersetOf(new[] { PropKinds.SnowNinjaStatueOpen, PropKinds.SnowNinjaStatueCrossed }));

    /// <summary>
    /// The content import replaces a painter at once, but a room's look goes live only when the room is published: the new floor is
    /// a painter of its own, named only by the draft's look, and the live room's painter is left as it was (its fort lanes), so
    /// the live Pavilion looks as it did until the one publish that puts the whole new room live.
    /// </summary>
    [Test]
    public void TheNewFloor_IsAPainterOfItsOwn_AndTheLiveRoomsPainterIsLeftAsItWas()
    {
        var old = Content.PainterList.Single(p => p.Id == "snow-dojo-floor");

        Assert.Multiple(() =>
        {
            Assert.That(Look(Pavilion).Floor?.Painter, Is.EqualTo("snow-dojo-cliff-floor"));
            Assert.That(old.Steps.Count(step => step is { Op: "rect", Width: 4.5, Height: 5.6 }), Is.EqualTo(3), "the live room's lanes, untouched");
            Assert.That(old.Steps.Any(step => step.Op == "polygon"), Is.False, "no snowflake on the live floor before the publish");
            Assert.That(Content.AllLooks.Where(look => look.Look.Floor?.Painter == "snow-dojo-floor"), Is.Empty, "the file's looks all moved off it");
        });
    }

    [Test]
    public void OnlyThePavilion_HasTablesOfSummitSiege() =>
        Assert.That(
            Content.RoomList.Where(room => room.Layout.ToDefinition(room.Id).SnowTables > 0).Select(room => room.Id),
            Is.EqualTo(new[] { Pavilion }));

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
    /// The Dojo's ice panel (its right wall) is now the door to the Pavilion, ajar on the snow. The fire panel (left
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
            Assert.That(ice.Hatch?.Kind, Is.EqualTo(PropKinds.DoorwaySlidingCold), "its own two leaves, ajar on the snow");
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
