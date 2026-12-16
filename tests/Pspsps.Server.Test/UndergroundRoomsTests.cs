using System.Text.Json;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The rooms under the town: the Boiler Room under the Night Club, and the Underground Pool between it, the Old Tunnels'
/// cave opening and the Plaza. Indoor rooms, reached only by their doors, as richly decorated as the rooms round them.
/// </summary>
public sealed class UndergroundRoomsTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private static readonly string[] Rooms = ["boiler-room", "underground-pool"];

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    private static RoomDefinition Room(string id) => Layout(id).ToDefinition(id);

    private static readonly string[] NewKinds =
    [
        PropKinds.BoilerTank, PropKinds.BoilerPipes, PropKinds.BoilerCabinet, PropKinds.BoilerCrates, PropKinds.BoilerWorkbench,
        PropKinds.BoilerCatBasket, PropKinds.BoilerDrums, PropKinds.BoilerCoalBin,
        PropKinds.PoolLifeguardChair, PropKinds.PoolRingStand, PropKinds.PoolKickboards, PropKinds.PoolLadder, PropKinds.PoolStartBlock,
        PropKinds.PoolTowelBench, PropKinds.PoolFloat, PropKinds.PoolRulesSign,
    ];

    [TestCase("boiler-room", "underground-pool", "underground-pool", "boiler-room")]
    [TestCase("underground-pool", "boiler-room", "boiler-room", "underground-pool")]
    [TestCase("underground-pool", "mine-tunnels", "mine-tunnels", "underground-pool")]
    [TestCase("mine-tunnels", "underground-pool", "underground-pool", "mine-tunnels")]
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
    public void TheRoom_IsIndoors_AndNotOnTheIslandMap(string id) =>
        Assert.Multiple(() =>
        {
            Assert.That(Layout(id).Place, Is.Null);
            Assert.That(IslandMap.Places.Select(place => place.Room), Does.Not.Contain(id));
        });

    [TestCaseSource(nameof(Rooms))]
    public void ACat_CanWalkFromTheSpawnToEveryDoorAndBack(string id) =>
        Assert.That(RoomFloor.Problems(Room(id)), Is.Empty);

    [TestCaseSource(nameof(Rooms))]
    public void TheProps_KeepThePlacementRules(string id) =>
        Assert.That(PropPlacement.Problems(Room(id)), Is.Empty);

    [TestCaseSource(nameof(Rooms))]
    public void TheBackdrop_KeepsClearOfTheWalksAndTheProps(string id) =>
        Assert.That(BackdropClearance.Problems(id, Layout(id), Look(id).Backdrop.Parts), Is.Empty);

    [TestCaseSource(nameof(Rooms))]
    public void TheRoom_IsRichlyDecorated_LikeTheRoomsRoundIt(string id) =>
        Assert.Multiple(() =>
        {
            Assert.That(Look(id).Backdrop.Parts, Has.Count.GreaterThanOrEqualTo(100), "its scenery is thin");
            Assert.That(Layout(id).Props, Has.Count.GreaterThanOrEqualTo(10), "it has little in it");
            Assert.That(Content.PainterList.Any(p => p.Id == Look(id).Floor?.Painter && p.Surface == PaintSurfaces.Floor), Is.True, "its floor has a painter of its own in the file");
        });

    [Test]
    public void TheBoilerRoom_HasItsBoilerCratesCabinetsAndNoticeBoard_AndAPaintedBrickWall()
    {
        var kinds = Layout("boiler-room").Props.Select(prop => prop.Kind).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(kinds, Is.SupersetOf(new[] { PropKinds.BoilerTank, PropKinds.BoilerCrates, PropKinds.BoilerCabinet, PropKinds.TunnelNoticeBoard }));
            Assert.That(Layout("boiler-room").Props.Single(prop => prop.Kind == PropKinds.BoilerTank).Block, Is.GreaterThan(0), "a cat walks round the boiler, not through it");
            Assert.That(Look("boiler-room").Wall?.Painter, Is.EqualTo("boiler-wall"));
            Assert.That(Content.PainterList.Any(p => p.Id == "boiler-wall" && p.Surface == PaintSurfaces.Wall), Is.True);
            Assert.That(Look("boiler-room").Backdrop.Parts.Any(part => part.Show == "time"), Is.True, "a clock on the wall");
        });
    }

    [Test]
    public void ThePool_IsAnIceCave_WithWaterNoCatWalksIn_ALifeguardChairARingAndKickboards()
    {
        var pool = Room("underground-pool");

        Assert.Multiple(() =>
        {
            Assert.That(Look("underground-pool").Cave, Is.True);
            Assert.That(pool.Blocked, Has.Count.EqualTo(1), "the water");
            Assert.That(RoomFloor.Walks(pool, new Position(-3, -2.8)), Is.False, "in the water");
            Assert.That(RoomFloor.Walks(pool, new Position(3, 0)), Is.True, "beside it");
            Assert.That(pool.Props.Select(prop => prop.Kind), Is.SupersetOf(new[] { PropKinds.PoolLifeguardChair, PropKinds.PoolRingStand, PropKinds.PoolKickboards, PropKinds.PoolLadder }));
        });
    }

    [Test]
    public void TheOldTunnels_DoorToThePool_IsAtTheCaveOpeningOnTheirLeft()
    {
        var door = Layout("mine-tunnels").Doors.Single(d => d.ToRoom == "underground-pool");
        var opening = Look("mine-tunnels").Backdrop.Parts.First(part => part.Colour == "#141a33" && part.At[0] < -8.4);

        Assert.Multiple(() =>
        {
            Assert.That(door.Edge, Is.EqualTo(RoomEdge.West));
            Assert.That(door.Offset, Is.EqualTo(opening.At[2]).Within(0.3));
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
