using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// Every door of every room in the content file: the ground it is entered from reaches the door that is drawn, no cat walks past
/// it or behind it, and a cat that comes in by it stands clear of every door.
/// </summary>
public sealed class EveryDoorTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private static readonly IReadOnlyList<RoomDefinition> Rooms = [.. Content.RoomList.Select(room => room.Layout.ToDefinition(room.Id))];

    private static IEnumerable<TestCaseData> Doors() =>
        Rooms.SelectMany(room => room.Doors.Select(door => new TestCaseData(room.Id, door.Id).SetArgDisplayNames(room.Id, door.Id)));

    private static (RoomDefinition Room, Door Door) Find(string roomId, string doorId)
    {
        var room = Rooms.Single(each => each.Id == roomId);
        return (room, room.GetDoor(doorId));
    }

    /// <summary>The spot <paramref name="outward"/> metres behind the door's (towards the drawn door), <paramref name="across"/> to its side.</summary>
    private static Position From(Door door, double outward, double across)
    {
        var (x, z) = door.Edge switch
        {
            RoomEdge.South => (0, -1),
            RoomEdge.East => (1, 0),
            RoomEdge.West => (-1, 0),
            _ => (0, 1),
        };
        return new Position(door.Spot.X + (x * outward) + (z * across), door.Spot.Z + (z * outward) + (x * across));
    }

    /// <summary>From every side a cat can come at it, walking on until something stops it: the way on is the door.</summary>
    [TestCaseSource(nameof(Doors))]
    public void NoCat_WalksPastTheDoor(string roomId, string doorId)
    {
        var (room, door) = Find(roomId, doorId);
        if (door.Hatch?.IsSecret == true)
        {
            Assert.That(door.Back, Is.Null, "a secret is only gone down on purpose");
            return;
        }

        var past = new List<string>();
        for (var across = -door.HalfWidth / 2; across <= (door.HalfWidth / 2) + 1e-9; across += door.HalfWidth / 4)
        {
            var stop = RoomFloor.WalkToward(spot => RoomFloor.Stands(room, spot), From(door, 0, across), From(door, 6, across));
            if (!door.InReach(stop))
            {
                past.Add($"a cat that walks on over the mat stops at {stop}, behind the door");
            }
        }

        Assert.Multiple(() =>
        {
            Assert.That(past, Is.Empty);
            Assert.That(door.Back, Is.LessThan(RoomFloor.MaxBehindDoor), "open ground behind the drawn door");
        });
    }

    [TestCaseSource(nameof(Doors))]
    public void ACatThatComesIn_StandsClearOfEveryDoor(string roomId, string doorId)
    {
        var (room, door) = Find(roomId, doorId);

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Stands(room, door.Arrival), Is.True);
            Assert.That(room.Doors.Where(other => other.InReach(door.Arrival)).Select(other => other.Id), Is.Empty);
            Assert.That(room.Doors.Where(other => other.InReach(room.Spawn)).Select(other => other.Id), Is.Empty, "nor does one that starts there");
        });
    }

    /// <summary>
    /// A door out on the floor that is not a hatch's own prop has something drawn within reach of it: scenery or a prop at the
    /// back of the ground it is entered from. (One at a room's edge is a doorway, or drawn in the wall or past the edge there.)
    /// </summary>
    [TestCaseSource(nameof(Doors))]
    public void TheDoor_ReachesWhatIsDrawn(string roomId, string doorId)
    {
        var (room, door) = Find(roomId, doorId);
        if (door.Hatch is not null || IsDoorwayInTheBackWall(room, door))
        {
            return;
        }

        var end = From(door, door.Back ?? 0, 0);
        var drawn = Content.AllLooks.Single(look => look.Id == roomId).Look.Backdrop.Parts;
        var near = drawn.Where(part => part.Shape != "model").Select(BackdropClearance.Box)
            .Where(box => box.Y1 > 0.1).Select(box => Gap(box.X0, box.X1, end.X, box.Z0, box.Z1, end.Z));

        // A building's model is a shop front some five metres wide, placed by its middle.
        var buildings = drawn.Where(part => part.Shape == "model").Select(part => end.DistanceTo(new Position(part.At[0], part.At[2])) - 2.5);
        var props = room.Props.Select(prop => prop.Spot.DistanceTo(end) - prop.Radius);

        Assert.That(near.Concat(buildings).Concat(props).Append(double.MaxValue).Min(), Is.LessThanOrEqualTo(2), "nothing is drawn where the door is");
    }

    private static bool IsDoorwayInTheBackWall(RoomDefinition room, Door door) =>
        door.Edge == RoomEdge.North && !door.Stairs && Content.AllLooks.Single(look => look.Id == room.Id).Look.OpenLandscape != true
        && (room.Depth / 2) - door.Spot.Z <= RoomDefinition.DoorInset + 1e-9;

    private static double Gap(double x0, double x1, double x, double z0, double z1, double z)
    {
        var (dx, dz) = (Math.Max(0, Math.Max(x0 - x, x - x1)), Math.Max(0, Math.Max(z0 - z, z - z1)));
        return Math.Sqrt((dx * dx) + (dz * dz));
    }

    /// <summary>The Plaza's door to the Pet Park is in the drawn gate: between its two posts, as wide as the gate stands open, and the walk west to the Dock goes by it.</summary>
    [Test]
    public void ThePetParksDoor_IsInTheGate_AndTheWalkToTheDockGoesBy()
    {
        var (plaza, door) = Find("plaza", "pet-park");
        var posts = Content.AllLooks.Single(look => look.Id == "plaza").Look.Backdrop.Parts.Where(part => part.Colour == "#d8cbb5" && part.Height >= 5).Select(part => part.At).OrderBy(at => at[0]).ToList();
        var world = new WorldSpace(Rooms);
        var dock = Rooms.Single(room => room.Id == "dock");
        var walk = dock.Paths.Single(path => path.Edge == RoomEdge.East);

        Assert.That(posts, Has.Count.EqualTo(2));
        Assert.Multiple(() =>
        {
            Assert.That(door.Spot.X, Is.EqualTo((posts[0][0] + posts[1][0]) / 2).Within(0.01), "in the middle of the gate");
            Assert.That(posts[0][2], Is.EqualTo(posts[1][2]).Within(0.01), "which faces the front");
            Assert.That(posts[0][2] - door.Spot.Z, Is.LessThan(1.5), "at its foot");
            Assert.That(door.Width, Is.GreaterThanOrEqualTo(2));
            var from = world.ToWorld("plaza", new Position(-12, 5));
            var to = world.ToWorld("dock", new Position(13, walk.Offset));
            Assert.That(world.WalkToward(from, new Position(to.X, from.Z)), Is.EqualTo(new Position(to.X, from.Z)), "straight on to the Dock");
            Assert.That(Enumerable.Range(0, 61).Select(i => new Position(-20 + (i * 0.1), 6.4)).Where(door.InReach), Is.Empty, "not into the gate, even along its near side");
        });
    }
}
