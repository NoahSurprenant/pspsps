using Pspsps.Domain.Homes;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

/// <summary>The ground a door is entered from: from its mat back to the drawn door, so no cat walks past the mat and stands before the door outside it.</summary>
public sealed class DoorAreaTests
{
    private static readonly RoomDefinition Hall = new("hall", "Hall", Width: 16, Depth: 12, Spawn: new(0, -3), Capacity: 10);

    private static Door Only(RoomDefinition room, DoorLayout door) => room.WithDoorLayouts([door]).Doors.Single();

    private static DoorLayout Out(RoomEdge edge) => new("out", edge, 2, "square", "hall");

    [TestCase(RoomEdge.North, 2, 6)]
    [TestCase(RoomEdge.South, 2, -6)]
    [TestCase(RoomEdge.East, 8, 2)]
    [TestCase(RoomEdge.West, -8, 2)]
    public void ADoor_IsEnteredFromItsMatToTheWallBehindIt(RoomEdge edge, double atX, double atZ)
    {
        var door = Only(Hall, Out(edge));
        var (outX, outZ) = (Math.Sign(atX - door.Spot.X), Math.Sign(atZ - door.Spot.Z));
        Position From(double outward, double across) => new(door.Spot.X + (outX * outward) + (outZ * across), door.Spot.Z + (outZ * outward) + (outX * across));

        Assert.Multiple(() =>
        {
            Assert.That(door.InReach(new Position(atX, atZ)), Is.True, "right up against the wall, where a cat that walks on past the mat stops");
            Assert.That(door.InReach(From(1, 0.8)), Is.True, "in the corner between the wall and the mat's side");
            Assert.That(door.InReach(From(-0.8, 0)), Is.True, "at the front of the mat");
            Assert.That(door.InReach(From(-0.9, 0)), Is.False, "walking past in front of it");
            Assert.That(door.InReach(From(0, 0.9)), Is.False, "beside it");
            Assert.That(door.InReach(door.Arrival), Is.False, "a cat that comes in stands clear of it");
        });
    }

    [Test]
    public void ADoorBehindWhichSomethingStands_IsEnteredUpToThat()
    {
        var room = Hall with { Blocked = [[new(0, 2), new(4, 2), new(4, 5), new(0, 5)]] };
        var door = Only(room, Out(RoomEdge.North) with { Inset = 5 });

        Assert.Multiple(() =>
        {
            Assert.That(door.Spot, Is.EqualTo(new Position(2, 1)));
            Assert.That(door.Back, Is.EqualTo(1.05).Within(0.01));
            Assert.That(door.InReach(new Position(2, 2)), Is.True, "against the front of it");
            Assert.That(door.InReach(new Position(2, 5.5)), Is.False, "behind it");
        });
    }

    [Test]
    public void AGate_IsEnteredAcrossItsWholeWidth()
    {
        var gate = Only(Hall, Out(RoomEdge.North) with { Width = 3 });

        Assert.Multiple(() =>
        {
            Assert.That(gate.InReach(new Position(3.4, 5)), Is.True);
            Assert.That(gate.InReach(new Position(3.6, 5)), Is.False);
            Assert.That(() => Only(Hall, Out(RoomEdge.North) with { Width = 1 }), Throws.TypeOf<ArgumentOutOfRangeException>(), "narrower than a door");
        });
    }

    [TestCase(PropKinds.PlazaManhole, true)]
    [TestCase(PropKinds.ClubSpeakerHatch, true)]
    [TestCase(PropKinds.PhonesBooth, true)]
    [TestCase(PropKinds.PoolLadderUp, false)]
    [TestCase(PropKinds.LodgeStairs, false)]
    public void ASecretHatch_IsOnlyItsRoundSpot_AndAnyOtherIsWalkedInto(string kind, bool secret)
    {
        var door = Only(Hall, Out(RoomEdge.North) with { Hatch = new DoorHatch(kind) });

        Assert.Multiple(() =>
        {
            Assert.That(door.Hatch?.IsSecret, Is.EqualTo(secret));
            Assert.That(door.Back is null, Is.EqualTo(secret));
            Assert.That(door.InReach(new Position(2, 6)), Is.EqualTo(!secret));
        });
    }

    [Test]
    public void ADoor_MayStandOutOnAPathOfItsRoom_AndIsReachedByIt()
    {
        var garden = Hall with { Place = new WorldPlace(0, 0), Paths = [new RoomPath(RoomEdge.West, 3, 4, 5)], Blocked = [[new(5, -5), new(6, -5), new(6, -4)]] };
        var gate = new DoorLayout("gate", RoomEdge.North, -10, "park", "hall") { Inset = 2 };
        var room = garden.WithDoorLayouts([gate]);
        var door = room.Doors.Single();

        Assert.Multiple(() =>
        {
            Assert.That(door.Spot, Is.EqualTo(new Position(-10, 4)));
            Assert.That(door.InReach(new Position(-10, 5)), Is.True, "to the end of the path");
            Assert.That(RoomFloor.Problems(room), Is.Empty);
            Assert.That(PropPlacement.Problems(room), Is.Empty);
            Assert.That(RoomPaths.Problems([room]), Is.Empty, "a path may lead to a door instead of a room");
            Assert.That(RoomPaths.Problems([garden]), Has.One.Contain("doesn't end at another room"));
            Assert.That(() => Hall.WithDoorLayouts([gate]), Throws.TypeOf<ArgumentOutOfRangeException>(), "with no path there it is off the floor");
            Assert.That(RoomLayout.Of(room).Doors.Single(), Is.EqualTo(gate));
        });
    }

    [Test]
    public void AHomesDoor_IsEnteredUpToItsWall()
    {
        var door = Home.Layout.GetDoor(Home.DoorOut);

        Assert.That(door.InReach(new Position(door.Spot.X, Home.Layout.Depth / 2)), Is.True);
    }
}
