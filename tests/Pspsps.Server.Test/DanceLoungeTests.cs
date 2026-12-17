using System.Text.Json;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The Dance Lounge, the Night Club's upper floor: reached up the staircase painted at the back right of the club, and
/// down its own stairs at the right of its balcony. An indoor room, as richly decorated as the club under it.
/// </summary>
public sealed class DanceLoungeTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Lounge = "dance-lounge";

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    private static RoomDefinition Room(string id) => Layout(id).ToDefinition(id);

    private static readonly string[] NewKinds =
    [
        PropKinds.ArcadeCabinetYarnDash, PropKinds.ArcadeCabinetKoiCatcher, PropKinds.LoungeFloorLamp, PropKinds.LoungeBigPlant,
        PropKinds.LoungeRoundTable, PropKinds.LoungeSnackBar, PropKinds.LoungeDrinksCart, PropKinds.LoungeStageStep, PropKinds.LoungeFloorCushions,
    ];

    [TestCase("night-club", "dance-lounge", "dance-lounge", "night-club")]
    [TestCase("dance-lounge", "night-club", "night-club", "dance-lounge")]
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

    [Test]
    public void TheLounge_IsIndoors_AndNotOnTheIslandMap() =>
        Assert.Multiple(() =>
        {
            Assert.That(Layout(Lounge).Place, Is.Null);
            Assert.That(Look(Lounge).OpenLandscape, Is.Not.True);
            Assert.That(IslandMap.Places.Select(place => place.Room), Does.Not.Contain(Lounge));
        });

    [TestCase("dance-lounge")]
    [TestCase("night-club")]
    public void ACat_CanWalkFromTheSpawnToEveryDoorAndBack(string id) =>
        Assert.That(RoomFloor.Problems(Room(id)), Is.Empty);

    [TestCase("dance-lounge")]
    [TestCase("night-club")]
    public void TheProps_KeepThePlacementRules(string id) =>
        Assert.That(PropPlacement.Problems(Room(id)), Is.Empty);

    [TestCase("dance-lounge")]
    [TestCase("night-club")]
    public void TheBackdrop_KeepsClearOfTheWalksAndTheProps(string id) =>
        Assert.That(BackdropClearance.Problems(id, Layout(id), Look(id).Backdrop.Parts), Is.Empty);

    [Test]
    public void TheLounge_HasNothingLowOverItsFloorOrInItsBackWall() =>
        Assert.Multiple(() =>
        {
            Assert.That(BackdropClearance.LowPartsOverTheFloor(Lounge, Layout(Lounge), Look(Lounge).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.InsideTheBackWall(Lounge, Layout(Lounge), Look(Lounge).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.InsideProps(Lounge, Layout(Lounge), Look(Lounge).Backdrop.Parts), Is.Empty);
        });

    [Test]
    public void TheLounge_IsWideAndRichlyDecorated_LikeTheClubUnderIt()
    {
        var look = Look(Lounge);

        Assert.Multiple(() =>
        {
            Assert.That((Layout(Lounge).Width, Layout(Lounge).Depth), Is.EqualTo((18.0, 10.0)));
            Assert.That(look.Backdrop.Parts, Has.Count.GreaterThanOrEqualTo(100), "its scenery is thin");
            Assert.That(Layout(Lounge).Props, Has.Count.GreaterThanOrEqualTo(10), "it has little in it");
            Assert.That(Content.PainterList.Any(p => p.Id == look.Floor?.Painter && p.Surface == PaintSurfaces.Floor), Is.True, "its carpet has a painter of its own in the file");
            Assert.That(Content.PainterList.Any(p => p.Id == look.Wall?.Painter && p.Surface == PaintSurfaces.Wall), Is.True, "its panelled wall has a painter of its own in the file");
        });
    }

    /// <summary>What the lounge was asked to have: round tables with armchairs round them, a lamp, a plant, a snack corner, a singer's step, and the two arcade cabinets against the back wall.</summary>
    [Test]
    public void TheLounge_HasItsTablesAndArmchairs_ALampAPlantASnackBarAStep_AndTwoArcadeCabinetsByTheBackWall()
    {
        var props = Layout(Lounge).Props;
        var tables = props.Where(prop => prop.Kind == PropKinds.LoungeRoundTable).ToList();
        var chairs = props.Where(prop => prop.Kind == PropKinds.ClubArmchair).ToList();
        var cabinets = props.Where(prop => prop.Kind.StartsWith("arcade-cabinet-", StringComparison.Ordinal)).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(tables, Has.Count.GreaterThanOrEqualTo(3));
            Assert.That(tables.Select(table => chairs.Count(chair => chair.Spot.DistanceTo(table.Spot) < 1.6)), Has.All.InRange(2, 3), "two or three armchairs round each table");
            Assert.That(props.Select(prop => prop.Kind), Is.SupersetOf(new[] { PropKinds.LoungeFloorLamp, PropKinds.LoungeBigPlant, PropKinds.LoungeSnackBar, PropKinds.LoungeDrinksCart, PropKinds.LoungeStageStep }));
            Assert.That(cabinets.Select(cabinet => cabinet.Kind), Is.EquivalentTo(new[] { PropKinds.ArcadeCabinetYarnDash, PropKinds.ArcadeCabinetKoiCatcher }), "two cabinets, each a kind of its own");
            Assert.That(cabinets.Select(cabinet => (Layout(Lounge).Depth / 2) - cabinet.Spot.Z - cabinet.Radius), Has.All.LessThan(0.1), "against the back wall");
            Assert.That(cabinets.Select(cabinet => cabinet.Block), Has.All.GreaterThan(0), "cats walk round a cabinet, not through it");
        });
    }

    [Test]
    public void TheTwoArcadeCabinets_AreDesignedApart()
    {
        static string Text<T>(T value) => JsonSerializer.Serialize(value, ContentFile.Json);
        var yarn = Content.PropDesignList.Single(d => d.Kind == PropKinds.ArcadeCabinetYarnDash);
        var koi = Content.PropDesignList.Single(d => d.Kind == PropKinds.ArcadeCabinetKoiCatcher);

        Assert.Multiple(() =>
        {
            Assert.That(Text(yarn.Parts), Is.Not.EqualTo(Text(koi.Parts)));
            Assert.That(yarn.Parts[0].Colour, Is.Not.EqualTo(koi.Parts[0].Colour), "cabinets of their own colours");
            Assert.That(new[] { yarn, koi }.Select(d => d.Parts.Any(part => part.Cycle is { Count: > 1 })), Has.All.True, "each screen plays something");
        });
    }

    [Test]
    public void TheNightClubsPaintedStaircase_IsNowADoorUpToTheLounge_AndTheStageStaysPut()
    {
        var club = Room("night-club");
        var up = club.GetDoor("dance-lounge");
        var stage = club.Props.Single(prop => prop.Kind == PropKinds.ClubDjStage);
        // The staircase on the club's back wall (its painter, club-back), from the floor's left edge: 11.75 to 14.25 of 16 m.
        var stairsFrom = 11.75 - (Layout("night-club").Width / 2);
        var stairsTo = 14.25 - (Layout("night-club").Width / 2);

        Assert.Multiple(() =>
        {
            Assert.That(up.Edge, Is.EqualTo(RoomEdge.North), "a doorway by the back wall");
            Assert.That(up.Hatch, Is.Null, "walked onto like any door, with its mat and its keyboard button");
            Assert.That(up.Stairs, Is.True, "drawn as its mat in front of the painted stairs, not as a wooden door over them");
            Assert.That(up.Spot.X, Is.InRange(stairsFrom + up.Radius, stairsTo - up.Radius), "at the foot of the painted stairs");
            Assert.That(stage.Spot, Is.EqualTo(new Position(-1, 2.75)), "the DJ stage does not move");
            Assert.That(stage.Block, Is.GreaterThan(0), "cats walk round the stage to the stairs, not through the DJ booth");
            Assert.That(club.Doors.Select(door => door.ToRoom), Is.EquivalentTo(new[] { "town-square", "boiler-room", "dance-lounge" }));
        });
    }

    /// <summary>
    /// Props need not keep off a walk the browser leads a cat round (the stage between the club's door and its stairs), but
    /// a walk to a spot that is not ground is walked straight, so it still counts: the cove's walk from its spawn point to
    /// the middle of its pond.
    /// </summary>
    [Test]
    public void ASofaOnTheCovesWalkFromItsSpawnToItsPond_IsStillRefused()
    {
        var cove = Layout("cove");
        var pond = cove.Pond ?? throw new AssertionException("the cove has a pond");
        var halfway = new Position((cove.Spawn.X + pond.Center.X) / 2, (cove.Spawn.Z + pond.Center.Z) / 2);
        var room = (cove with { Props = [.. cove.Props, new Prop(PropKinds.ClubSofa, halfway, 1.2)] }).ToDefinition("cove");

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Walks(room, pond.Center), Is.False, "the pond's middle is no ground");
            Assert.That(PropPlacement.Problems(room), Has.Some.Contains("is on the walk from the spawn point to the pond"));
        });
    }

    /// <summary>The club's way down is a hatch under its speaker, which cats can't stand in: its walks run from where a cat stands beside it, and still count.</summary>
    [Test]
    public void APropOnTheWalkFromTheClubsSpeakerHatch_IsStillRefused()
    {
        var club = Layout("night-club");
        var hatch = Room("night-club").GetDoor("boiler-room");
        var stand = RoomFloor.StandSpot(Room("night-club"), hatch);
        var onTheWayIn = new Prop(PropKinds.ClubTable, new Position(stand.X + 0.3, (stand.Z + hatch.Arrival.Z) / 2), 0.3);
        var room = (club with { Props = [.. club.Props, onTheWayIn] }).ToDefinition("night-club");

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Walks(Room("night-club"), hatch.Spot), Is.False, "the hatch is under the speaker");
            Assert.That(PropPlacement.Problems(room), Has.Some.Contains("is on the walk from the door boiler-room to the way in by the door boiler-room"));
        });
    }

    [Test]
    public void TheLoungesWayDown_IsStairsAtTheRightOfItsOpenFront()
    {
        var down = Room(Lounge).GetDoor("night-club");

        Assert.Multiple(() =>
        {
            Assert.That(down.Edge, Is.EqualTo(RoomEdge.South), "the open edge, over the club");
            Assert.That(down.Spot.X, Is.GreaterThan(Layout(Lounge).Width / 4), "on the right");
            Assert.That(down.Stairs, Is.True);
            Assert.That(down.Hatch, Is.Null);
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
                Assert.That(Layout(Lounge).Props.Where(prop => prop.Kind == kind).Select(prop => prop.Radius), Has.All.EqualTo(drafted.Size), $"{kind} is placed at its own size");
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
