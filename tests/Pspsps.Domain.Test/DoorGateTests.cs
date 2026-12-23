using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

/// <summary>
/// A door that asks something of a cat before it lets it through (<see cref="DoorLayout.Requires"/>): the Dojo's doors to
/// its element dojos let in only ninjas. The room behind such a door asks the same of a cat coming in by any way at all.
/// </summary>
public sealed class DoorGateTests
{
    private static RoomDefinition Hall(params DoorLayout[] doors) =>
        new RoomDefinition("hall", "Hall", 16, 11, new(0, -3), 10).WithDoorLayouts(doors);

    private static DoorLayout Sealed(string id, string toRoom, string toDoor) =>
        new(id, RoomEdge.North, 0, toRoom, toDoor) { Requires = DoorRequirement.Ninja };

    /// <summary>The starting rooms as kept: Town Square with its doors to the café and the shop.</summary>
    private static Dictionary<string, RoomLayout> Starting() => RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);

    private static RoomLayout WithDoor(RoomLayout layout, string doorId, Func<DoorLayout, DoorLayout> change) =>
        layout with { Doors = [.. layout.Doors.Select(door => door.Id == doorId ? change(door) : door)] };

    [Test]
    public void AGate_IsKeptWithItsDoor_WhenTheRoomIsKeptAndReadBack()
    {
        var hall = Hall(Sealed("snow", "pavilion", "hall"), new DoorLayout("out", RoomEdge.South, 2, "yard", "in"));

        var kept = RoomLayout.Of(hall).Doors;
        var read = RoomLayout.Of(hall).ToDefinition("hall");

        Assert.Multiple(() =>
        {
            Assert.That(hall.GetDoor("snow").Requires, Is.EqualTo(DoorRequirement.Ninja));
            Assert.That(kept[0].Requires, Is.EqualTo(DoorRequirement.Ninja));
            Assert.That(kept[1].Requires, Is.Null, "an ordinary door asks nothing");
            Assert.That(read.GetDoor("snow").Requires, Is.EqualTo(DoorRequirement.Ninja));
            Assert.That(read.SameAs(hall), Is.True);
            Assert.That(Hall(new DoorLayout("snow", RoomEdge.North, 0, "pavilion", "hall")).SameAs(hall), Is.False, "a sealed door is not the same as an open one");
        });
    }

    [Test]
    public void TheRoomBehindASealedDoor_AsksTheSame_AndOtherRoomsAskNothing()
    {
        var hall = Hall(Sealed("snow", "pavilion", "hall"), new DoorLayout("out", RoomEdge.South, 2, "yard", "in"));
        var pavilion = new RoomDefinition("pavilion", "Pavilion", 12, 10, new(0, 0), 10)
            .WithDoorLayouts([new DoorLayout("hall", RoomEdge.South, 0, "hall", "snow")]);

        Assert.Multiple(() =>
        {
            Assert.That(DoorGates.ToEnter([hall, pavilion], "pavilion"), Is.EqualTo(DoorRequirement.Ninja));
            Assert.That(DoorGates.ToEnter([hall, pavilion], "hall"), Is.Null, "the way back out asks nothing");
            Assert.That(DoorGates.ToEnter([hall, pavilion], "yard"), Is.Null);
        });
    }

    [TestCase(null, false, true)]
    [TestCase(null, true, true)]
    [TestCase(DoorRequirement.Ninja, false, false)]
    [TestCase(DoorRequirement.Ninja, true, true)]
    public void OnlyANinja_PassesANinjasDoor(DoorRequirement? requirement, bool ninja, bool passes) =>
        Assert.That(DoorGates.MayPass(requirement, ninja), Is.EqualTo(passes));

    [TestCase(true, false, false)]
    [TestCase(false, true, true)]
    [TestCase(true, true, true)]
    public void OnlyACatHoldingTheSnowGem_PassesTheDoorToTusksCave(bool ninja, bool snowGem, bool passes) =>
        Assert.That(DoorGates.MayPass(DoorRequirement.SnowGem, ninja, snowGem), Is.EqualTo(passes));

    [Test]
    public void ASealedDoor_SaysWhatItAsks()
    {
        Assert.Multiple(() =>
        {
            Assert.That(DoorGates.SealedMessageFor(DoorRequirement.Ninja), Is.EqualTo(DoorGates.SealedMessage));
            Assert.That(DoorGates.SealedMessageFor(DoorRequirement.SnowGem), Does.Contain("snow gem"));
            Assert.That(DoorGates.MayPass(DoorRequirement.Ninja, ninja: false, snowGem: true), Is.False, "the gem is no ninja's pass");
        });
    }

    [Test]
    public void ABookWithASealedRoom_IsSound_WhenEveryDoorIntoItIsSealed()
    {
        var layouts = Starting();
        layouts["town-square"] = WithDoor(layouts["town-square"], "cafe", door => door with { Requires = DoorRequirement.Ninja });

        Assert.That(RoomBook.Problems(layouts, []), Is.Empty);
    }

    [Test]
    public void ARoom_ThatOneDoorSealsAndAnotherLeavesOpen_IsAProblem()
    {
        var layouts = Starting();
        layouts["town-square"] = WithDoor(layouts["town-square"], "cafe", door => door with { Requires = DoorRequirement.Ninja });
        // The shop gets a second way into the café, left open.
        layouts["shop"] = layouts["shop"] with { Doors = [.. layouts["shop"].Doors, new DoorLayout("cafe", RoomEdge.West, 0, "cafe", "shop")] };
        layouts["cafe"] = layouts["cafe"] with { Doors = [.. layouts["cafe"].Doors, new DoorLayout("shop", RoomEdge.East, 0, "shop", "cafe")] };

        Assert.That(RoomBook.Problems(layouts, []), Has.Some.Contains("cafe").And.Contains("some doors into it are sealed and some are not"));
    }

    [Test]
    public void TheStartingRoom_CannotBeSealed()
    {
        var layouts = Starting();
        layouts["cafe"] = WithDoor(layouts["cafe"], "town-square", door => door with { Requires = DoorRequirement.Ninja });
        layouts["shop"] = WithDoor(layouts["shop"], "town-square", door => door with { Requires = DoorRequirement.Ninja });

        Assert.That(RoomBook.Problems(layouts, []), Has.Some.Contains("town-square").And.Contains("every cat arrives in"));
    }

    [Test]
    public void ARoomOnTheWorldMap_CannotBeSealed_SinceCatsWalkIntoItFromItsNeighbours()
    {
        var yard = new RoomDefinition("yard", "Yard", 12, 10, new(0, 0), 10) { Place = new WorldPlace(0, 0) }
            .WithDoorLayouts([new DoorLayout("hall", RoomEdge.North, 0, "hall", "out")]);
        var hall = Hall(new DoorLayout("out", RoomEdge.South, 2, "yard", "hall") { Requires = DoorRequirement.Ninja });

        Assert.That(DoorGates.Problems([yard, hall]), Has.Some.Contains("yard").And.Contains("on the world map"));
    }
}
