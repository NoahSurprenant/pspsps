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
                past.Add($"a cat that walks on towards the door stops at {stop}, behind the door");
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
    /// The door itself is drawn where a cat goes in: a doorway the browser draws in the back wall, the hatch's own design at its
    /// spot, or, in the room's scenery and props or a building's model, a door leaf, a pair of posts or a flight of steps, in the
    /// middle of the ground the door is entered from and right behind it.
    /// </summary>
    [TestCaseSource(nameof(Doors))]
    public void TheDoor_IsDrawnWhereACatGoesIn(string roomId, string doorId)
    {
        var (room, door) = Find(roomId, doorId);

        Assert.That(IsDrawn(room, door), Is.True, $"no door is drawn at {door.Spot}, whose ground ends {door.Back:F2} m behind it");
    }

    /// <summary>The doors that were drawn somewhere else, or not at all, would fail: the Phones' behind the log pile, and the Pet Park's beside its gate.</summary>
    [TestCase("peakside-village", "peakside-phones", RoomEdge.North, 13, 2.15)]
    [TestCase("plaza", "pet-park", RoomEdge.West, 7.7, 1.0)]
    [TestCase("town-square", "cafe", RoomEdge.North, -3, 1.0)]
    public void ADoorBesideItsDrawnOne_IsFound(string roomId, string doorId, RoomEdge edge, double offset, double inset)
    {
        var layout = Content.RoomList.Single(room => room.Id == roomId).Layout;
        var room = (layout with
        {
            Doors = [.. layout.Doors.Where(door => door.Id == doorId).Select(door => door with { Edge = edge, Offset = offset, Inset = inset, Width = null })],
        }).ToDefinition(roomId);

        Assert.That(IsDrawn(room, room.GetDoor(doorId)), Is.False);
    }

    private static bool IsDrawn(RoomDefinition room, Door door)
    {
        if (door.Hatch is { } hatch)
        {
            if (hatch.IsFront)
            {
                return IsFrontOfItsDoorway(room, door);
            }

            var design = Content.PropDesignList.Single(each => each.Kind == hatch.Kind);
            var drawn = PetParkTests.PlacedParts(new Prop(hatch.Kind, door.Spot, design.Size, hatch.Facing)).Select(part => Seen(door, part)).ToList();
            // Under the cat, or right behind the ground it goes in from (a staircase's lowest step), and to either side of its middle.
            const double toEitherSide = 0.35;
            // Stairs that climb along the wall start beside the cat: something of them is a step from it.
            return (door.Stairs && drawn.Any(part => part.Away <= 1.3)) || (drawn.Count > 0 && drawn.Min(part => part.Near) <= door.Back.GetValueOrDefault() + 0.6 && drawn.Max(part => part.Far) >= 0
                && drawn.Min(part => part.Left) <= -toEitherSide && drawn.Max(part => part.Right) >= toEitherSide);
        }

        var look = Content.AllLooks.Single(each => each.Id == room.Id).Look;
        var backWall = door.Edge == RoomEdge.North && !door.Stairs && look.OpenLandscape != true && (room.Depth / 2) - door.Spot.Z <= RoomDefinition.DoorInset + 1e-9;
        if (backWall)
        {
            return true;
        }

        var parts = look.Backdrop.Parts.Where(part => part.Shape != "model").Concat(room.Props.SelectMany(PetParkTests.PlacedParts)).Select(part => Seen(door, part)).ToList();
        return HasLeaf(door, parts) || HasPosts(door, parts) || HasSteps(door, parts) || look.Backdrop.Parts.Any(part => HasModelsDoor(door, part));
    }

    /// <summary>The buildings' models, by the front their door has: a front stands in its own building's doorway.</summary>
    private static readonly Dictionary<string, string> ModelsOfFronts = new()
    {
        [PropKinds.DoorwayCafe] = "town-square-coffee", [PropKinds.DoorwayClothes] = "town-square-clothes", [PropKinds.DoorwayClub] = "town-square-club",
        [PropKinds.DoorwayPetshop] = "plaza-pet-shop", [PropKinds.DoorwayHotel] = "plaza-hotel", [PropKinds.DoorwayMall] = "plaza-mall", [PropKinds.DoorwayPizza] = "plaza-pizza",
        [PropKinds.DoorwayLodge] = "ski-lodge", [PropKinds.DoorwayPhones] = "ski-phones",
    };

    /// <summary>A front's opening is as big as a door, right behind the middle of the ground it is entered from, and in the doorway of its building, if that is a model.</summary>
    private static bool IsFrontOfItsDoorway(RoomDefinition room, Door door)
    {
        var opening = Seen(door, PetParkTests.Opening(door));
        var fits = opening is { High: >= 1, High: <= 4.5, Wide: >= 0.5, Wide: <= 3.4 } && Math.Abs(opening.Middle) <= OffMiddle
            && opening.Far >= 0 && opening.Near <= door.Back + PastTheGround;
        return fits && (!ModelsOfFronts.TryGetValue(door.Hatch!.Kind, out var model)
            || Content.AllLooks.Single(each => each.Id == room.Id).Look.Backdrop.Parts.Any(part => part.Model == model && HasModelsDoor(door, part)));
    }

    /// <summary>A part's box as a cat at the door sees it: from <c>Near</c> to <c>Far</c> behind the door's spot, <c>Left</c> to <c>Right</c> of its middle.</summary>
    private sealed record Box(double Near, double Far, double Left, double Right, double Foot, double Top)
    {
        public double Middle => (Left + Right) / 2;

        public double Wide => Right - Left;

        /// <summary>How far it is from the door's spot, over the ground.</summary>
        public double Away => Math.Sqrt(Math.Pow(Math.Max(0, Math.Max(Near, -Far)), 2) + Math.Pow(Math.Max(0, Math.Max(Left, -Right)), 2));

        public double High => Top - Foot;
    }

    private static Box Seen(Door door, PropPart part)
    {
        var (x0, x1, y0, y1, z0, z1) = BackdropClearance.Box(part);
        var corners = new[] { new Position(x0, z0), new Position(x1, z1) }.Select(corner => Behind(door, corner)).ToList();
        return new Box(corners.Min(at => at.Outward), corners.Max(at => at.Outward), corners.Min(at => at.Across), corners.Max(at => at.Across), y0, y1);
    }

    private static (double Outward, double Across) Behind(Door door, Position spot)
    {
        var (dx, dz) = (spot.X - door.Spot.X, spot.Z - door.Spot.Z);
        return door.Edge switch
        {
            RoomEdge.South => (-dz, dx),
            RoomEdge.East => (dx, dz),
            RoomEdge.West => (-dx, dz),
            _ => (dz, dx),
        };
    }

    // How far off the middle, and how far past the end of the ground, the door may be drawn.
    private const double OffMiddle = 0.6;
    private const double PastTheGround = 1.6;

    /// <summary>A leaf, or the dark of an opening: taller than a cat, as wide as a door and no wider, standing on the ground.</summary>
    private static bool HasLeaf(Door door, IEnumerable<Box> parts) => parts.Any(part =>
        part.High is >= 1.2 and <= 4.5 && part.Foot < 0.8 && part.Wide is >= 0.6 and <= 3.4
        && Math.Abs(part.Middle) <= OffMiddle && part.Near >= door.Back - 0.6 && part.Near <= door.Back + PastTheGround);

    /// <summary>A post either side, the same way off and as far back as each other: a gate, a porch, a bridge's rails.</summary>
    private static bool HasPosts(Door door, IReadOnlyList<Box> parts)
    {
        var posts = parts.Where(part => part.High >= 0.7 && part.Foot < 0.8 && part.Wide <= 1 && part.Far - part.Near <= 1.3
            && part.Far >= -door.Radius && part.Near <= door.Back + PastTheGround).ToList();
        return posts.Any(left => left.Middle is < -0.8 and > -3 && posts.Any(right => Math.Abs(right.Middle + left.Middle) < 0.35 && Math.Abs(right.Near - left.Near) < 0.4));
    }

    /// <summary>Two steps or more, one higher than the other, or the planks of a bridge.</summary>
    private static bool HasSteps(Door door, IEnumerable<Box> parts) => parts.Where(part =>
        part.Wide is >= 0.8 and <= 3.4 && part.High <= 0.6 && part.Far - part.Near <= 0.9
        && Math.Abs(part.Middle) <= 0.35 && part.Near >= door.Back - 0.6 && part.Near <= door.Back + 3).Select(part => part.Top).Distinct().Count() >= 2;

    /// <summary>The buildings that are one mesh, and how far right of the mesh's middle its door is; each door is in the front, 0.8 m before the middle.</summary>
    private static readonly Dictionary<string, double> DoorsOfModels = new()
    {
        ["town-square-coffee"] = 0, ["town-square-club"] = 0, ["town-square-clothes"] = 0, ["plaza-pet-shop"] = 0, ["plaza-hotel"] = 0,
        ["plaza-mall"] = 0, ["plaza-pizza"] = 0, ["ski-lodge"] = 0.6, ["ski-phones"] = 0,
    };

    private static bool HasModelsDoor(Door door, PropPart part)
    {
        if (part.Model is not { } model || !DoorsOfModels.TryGetValue(model, out var right))
        {
            return false;
        }

        const double front = -0.8;
        var (turn, scale) = (part.Turn?[1] ?? 0, part.Scale ?? 1);
        var at = Behind(door, new Position(
            part.At[0] + (((right * Math.Cos(turn)) + (front * Math.Sin(turn))) * scale), part.At[2] + (((-right * Math.Sin(turn)) + (front * Math.Cos(turn))) * scale)));
        return Math.Abs(at.Across) <= OffMiddle && at.Outward >= 0 && at.Outward <= door.Back + PastTheGround;
    }

    /// <summary>
    /// No names tell doors apart, so two in one room drawn as the same thing lead to the same place (the Mall's two escalators): never
    /// to two (the Hotel lift's cars each picture their floor).
    /// </summary>
    [Test]
    public void TwoHatchesDrawnAlike_LeadToOnePlace() =>
        Assert.That(
            Rooms.SelectMany(room => room.Doors.Where(door => door.Hatch is not null).GroupBy(door => door.Hatch!.Kind)
                .Where(alike => alike.Select(door => door.ToRoom).Distinct().Count() > 1).Select(alike => $"{room.Id}: {alike.Key}")),
            Is.Empty);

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
