using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

/// <summary>Doors drawn as hatches in the floor (a speaker over a ladder down, a manhole cover): further in than an edge's doorway, and drawn as a prop design.</summary>
public sealed class DoorHatchTests
{
    private static readonly DoorHatch Speaker = new(PropKinds.Bench, 0.4);

    private static RoomDefinition Hall(params DoorLayout[] doors) =>
        new RoomDefinition("hall", "Hall", 16, 11, new(0, -3), 10).WithDoorLayouts(doors);

    [Test]
    public void AHatch_StandsItsInsetInFromItsEdge_AndCatsComeOutOfItTowardsTheMiddle()
    {
        var hall = Hall(new DoorLayout("down", RoomEdge.North, -4.8, "cellar", "up") { Inset = 4.1, Hatch = Speaker });
        var door = hall.GetDoor("down");

        Assert.Multiple(() =>
        {
            Assert.That(door.Spot.X, Is.EqualTo(-4.8).Within(1e-9));
            Assert.That(door.Spot.Z, Is.EqualTo(1.4).Within(1e-9));
            Assert.That(door.Arrival.Z, Is.EqualTo(1.4 - 0.8 - Door.StepIn).Within(1e-9));
            Assert.That(door.Hatch, Is.EqualTo(Speaker));
        });
    }

    [Test]
    public void ADoorWithNoInset_StandsOneMetreIn_AsEveryDoorDid()
    {
        var hall = Hall(new DoorLayout("out", RoomEdge.West, 2, "yard", "in"));

        Assert.Multiple(() =>
        {
            Assert.That(hall.GetDoor("out").Spot, Is.EqualTo(new Position(-7, 2)));
            Assert.That(hall.GetDoor("out").Hatch, Is.Null);
        });
    }

    [TestCase(0.5)]
    [TestCase(10.5)]
    [TestCase(double.NaN)]
    public void AHatch_OffTheFloor_DoesNotFit(double inset) =>
        Assert.That(() => Hall(new DoorLayout("down", RoomEdge.North, 0, "cellar", "up") { Inset = inset }), Throws.TypeOf<ArgumentOutOfRangeException>());

    [Test]
    public void AHatch_DrawnAsNothing_IsRefused() =>
        Assert.That(() => Hall(new DoorLayout("down", RoomEdge.North, 0, "cellar", "up") { Inset = 3, Hatch = new DoorHatch(" ") }), Throws.ArgumentException);

    [Test]
    public void AHatch_KeepsItsInsetAndDrawing_WhenTheRoomIsKeptAndReadBack()
    {
        var layout = new DoorLayout("down", RoomEdge.North, -4.8, "cellar", "up") { Inset = 4.1, Hatch = Speaker };
        var hall = Hall(layout, new DoorLayout("out", RoomEdge.South, 2, "yard", "in"));

        var kept = RoomLayout.Of(hall).Doors;

        Assert.Multiple(() =>
        {
            Assert.That(kept[0].Inset, Is.EqualTo(4.1).Within(1e-9));
            Assert.That(kept[0].Hatch, Is.EqualTo(Speaker));
            Assert.That(kept[1].Inset, Is.Null, "an ordinary door keeps no inset");
            Assert.That(RoomLayout.Of(hall).ToDefinition("hall").SameAs(hall), Is.True);
        });
    }

    [Test]
    public void AHatch_DrawnAsAKindTheBrowserDoesNotKnow_IsAPlacementProblem()
    {
        var hall = Hall(new DoorLayout("down", RoomEdge.North, -4.8, "cellar", "up") { Inset = 4.1, Hatch = new DoorHatch("no-such-thing") });

        Assert.That(PropPlacement.Problems(hall), Is.EqualTo(new[] { "hall: the door down is drawn as no-such-thing, which is no kind of prop the browser draws" }));
    }

    [Test]
    public void PropsKeepClearOfAHatch_AsOfAnyDoor()
    {
        var hall = Hall(new DoorLayout("down", RoomEdge.North, -4.8, "cellar", "up") { Inset = 4.1, Hatch = Speaker }) with
        {
            Props = [new Prop(PropKinds.Bench, new Position(-4.8, 2.2), 0.5)],
        };

        Assert.That(PropPlacement.Problems(hall), Does.Contain("hall: the bench at (-4.8, 2.2) is on the door down"));
    }

    // A square of floor taken away round (-4.8, 1.4), where the speaker over the hatch stands: cats walk round it, not into it.
    private static readonly IReadOnlyList<Position> UnderTheSpeaker =
        [new(-5.3, 0.9), new(-4.3, 0.9), new(-4.3, 1.9), new(-5.3, 1.9)];

    [Test]
    public void AHatchUnderSomethingCatsCannotWalkInto_IsStoodBeside_WithinReach_AndTheRoomIsSound()
    {
        var hall = Hall(new DoorLayout("down", RoomEdge.North, -4.8, "cellar", "up") { Inset = 4.1, Hatch = Speaker }) with
        {
            Blocked = [UnderTheSpeaker],
        };
        var door = hall.GetDoor("down");

        var stand = RoomFloor.StandSpot(hall, door);

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Walks(hall, door.Spot), Is.False, "a cat can't walk into the speaker");
            Assert.That(RoomFloor.Walks(hall, stand), Is.True);
            Assert.That(door.InReach(stand), Is.True, "close enough to go down from");
            Assert.That(RoomFloor.Problems(hall), Is.Empty);
        });
    }

    [Test]
    public void AHatchOnOpenFloor_IsStoodOn()
    {
        var hall = Hall(new DoorLayout("down", RoomEdge.North, -4.8, "cellar", "up") { Inset = 4.1, Hatch = Speaker }) with
        {
            Blocked = [[new(6, -5), new(7, -5), new(7, -4)]],
        };

        Assert.That(RoomFloor.StandSpot(hall, hall.GetDoor("down")), Is.EqualTo(hall.GetDoor("down").Spot));
    }

    [Test]
    public void AnOrdinaryDoorUnderSomethingCatsCannotWalkInto_IsStillAProblem()
    {
        var hall = Hall(new DoorLayout("down", RoomEdge.North, -4.8, "cellar", "up") { Inset = 4.1 }) with
        {
            Blocked = [UnderTheSpeaker],
        };

        Assert.That(RoomFloor.Problems(hall), Does.Contain("hall: the door down is not on ground a cat can walk on."));
    }
}
