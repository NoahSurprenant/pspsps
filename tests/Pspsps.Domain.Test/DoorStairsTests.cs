using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

/// <summary>Doors that are a flight of stairs the room draws itself (the Night Club's painted staircase up): kept with the room, and an ordinary door otherwise.</summary>
public sealed class DoorStairsTests
{
    private static RoomDefinition Hall(params DoorLayout[] doors) =>
        new RoomDefinition("hall", "Hall", 16, 11, new(0, -3), 10).WithDoorLayouts(doors);

    [Test]
    public void AStaircase_IsADoorOneMetreIn_ThatSaysItIsStairs()
    {
        var hall = Hall(new DoorLayout("up", RoomEdge.North, 5, "lounge", "down") { Stairs = true });
        var door = hall.GetDoor("up");

        Assert.Multiple(() =>
        {
            Assert.That(door.Stairs, Is.True);
            Assert.That(door.Hatch, Is.Null, "walked onto like any door, not a hatch a cat is sent down");
            Assert.That(door.Spot, Is.EqualTo(new Position(5, 4.5)));
        });
    }

    [Test]
    public void AStaircaseDrawnAsAPropOfItsOwn_KeepsBoth_WhenTheRoomIsKeptAndReadBack()
    {
        var hall = Hall(new DoorLayout("up", RoomEdge.North, 2, "gallery", "down") { Inset = 5, Hatch = new DoorHatch("mall-escalator-up"), Stairs = true });

        var kept = RoomLayout.Of(hall).Doors.Single();
        var door = RoomLayout.Of(hall).ToDefinition("hall").GetDoor("up");

        Assert.Multiple(() =>
        {
            Assert.That((kept.Stairs, kept.Hatch?.Kind), Is.EqualTo(((bool?)true, "mall-escalator-up")));
            Assert.That((door.Stairs, door.Hatch?.Kind), Is.EqualTo((true, "mall-escalator-up")));
            Assert.That(door.Spot, Is.EqualTo(new Position(2, 0.5)));
        });
    }

    [Test]
    public void AnOrdinaryDoor_IsNoStaircase() =>
        Assert.That(Hall(new DoorLayout("out", RoomEdge.West, 2, "yard", "in")).GetDoor("out").Stairs, Is.False);

    [Test]
    public void AStaircase_StaysOne_WhenTheRoomIsKeptAndReadBack()
    {
        var hall = Hall(new DoorLayout("up", RoomEdge.North, 5, "lounge", "down") { Stairs = true }, new DoorLayout("out", RoomEdge.South, 2, "yard", "in"));

        var kept = RoomLayout.Of(hall).Doors;

        Assert.Multiple(() =>
        {
            Assert.That(kept[0].Stairs, Is.True);
            Assert.That(kept[1].Stairs, Is.Null, "an ordinary door keeps nothing about stairs");
            Assert.That(RoomLayout.Of(hall).ToDefinition("hall").SameAs(hall), Is.True);
            Assert.That(
                Hall(new DoorLayout("up", RoomEdge.North, 5, "lounge", "down")).SameAs(Hall(new DoorLayout("up", RoomEdge.North, 5, "lounge", "down") { Stairs = true })),
                Is.False,
                "a staircase is not the same as a doorway");
        });
    }
}
