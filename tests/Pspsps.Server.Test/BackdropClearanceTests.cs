using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>The cases <see cref="BackdropClearance"/> is there to catch, shown on a bare 14 x 10 room with its spawn in the middle and one door in the north edge.</summary>
public sealed class BackdropClearanceTests
{
    private static readonly RoomLayout Room = new("Test", 14, 10, new Position(0, 0), 10)
    {
        Doors = [new DoorLayout("north", RoomEdge.North, 0, "elsewhere", "south")],
    };

    private static PropPart Boulder(double x, double z, double diameter = 1) =>
        new("ball", [x, diameter * 0.3, z], "#a39a8a", Diameter: diameter, Height: diameter * 0.6);

    private static IEnumerable<string> Problems(params PropPart[] parts) => BackdropClearance.Problems("test", Room, parts);

    [Test]
    public void ABoulder_InTheMiddleOfTheFloor_AwayFromEveryWalkAndProp_IsOnTheWalkableFloor() =>
        Assert.That(Problems(Boulder(4, 2)), Has.Some.Contains("walkable floor"));

    [Test]
    public void ABoulder_ABitInsideTheFloorEdge_IsOnTheWalkableFloor() =>
        Assert.That(Problems(Boulder(6.2, 0.5)), Has.Some.Contains("walkable floor"));

    [Test]
    public void ABoulder_AgainstTheWall_IsFine() =>
        Assert.That(Problems(Boulder(6.5, 0.5)), Is.Empty);

    /// <summary>A room of its own whose ground is an outline has scenery inside its rectangle, off that ground; on it nothing stands, not even by its edge. A placed room's rectangle is all floor.</summary>
    [Test]
    public void ABoulder_OffTheGroundOfARoomWithItsOwnOutline_IsScenery_ButOnTheGroundItIsNot()
    {
        var round = Room with { Walkable = [[new(-3, -3), new(3, -3), new(3, 5), new(-3, 5)]] };
        var placed = round with { Place = new WorldPlace(0, 0) };
        static List<string> Of(RoomLayout room, PropPart part) =>
            [.. BackdropClearance.Problems("test", room, [part]), .. BackdropClearance.LowPartsOverTheFloor("test", room, [part])];

        Assert.Multiple(() =>
        {
            Assert.That(Of(round, Boulder(5, 2)), Is.Empty);
            Assert.That(Of(round, Boulder(3.2, 2)), Has.Some.Contains("walkable floor").And.Some.Contains("lower than 2 m"));
            // A board hung slantwise off the corner: the box that holds it reaches over the ground, the board does not.
            var board = new PropPart("box", [4, 1, -4], "#fff", Width: 3.2, Height: 1, Depth: 0.1);
            Assert.That(Of(round, board with { Turn = [0, -Math.PI / 4, 0] }), Is.Empty);
            Assert.That(Of(round, board with { Turn = [0, Math.PI / 4, 0] }), Is.Not.Empty, "turned the other way it points in");
            Assert.That(Of(placed, Boulder(5, 2)), Has.Some.Contains("walkable floor").And.Some.Contains("lower than 2 m"));
        });
    }

    [Test]
    public void ALowMarkOnTheFloor_AndAnOverheadBeam_AreFineAnywhere() =>
        Assert.That(Problems(
            new PropPart("box", [3, 0.01, 2], "#fff", Width: 2, Height: 0.02, Depth: 2),
            new PropPart("box", [0, 3.5, 2], "#fff", Width: 2, Height: 0.2, Depth: 2)), Is.Empty);

    [Test]
    public void AHillWhoseBoxCoversTheFloorButWhoseRoundBodyDoesNot_IsScenery() =>
        Assert.That(Problems(new PropPart("ball", [-12, 5, 8], "#9bbcae", Diameter: 14, Height: 10)), Is.Empty);

    [Test]
    public void ACylinderThatFlaresWider_IsMeasuredByItsWiderEnd()
    {
        var narrow = new PropPart("cylinder", [6.5, 0.5, 0.5], "#fff", Diameter: 0.4, Height: 1);
        var flared = narrow with { Top = 2 };

        Assert.Multiple(() =>
        {
            Assert.That(Problems(narrow), Is.Empty);
            Assert.That(Problems(flared), Has.Some.Contains("walkable floor"));
        });
    }

    [Test]
    public void APartOnTheStraightWalkFromTheSpawnToTheDoor_IsOnTheWalk() =>
        Assert.That(Problems(new PropPart("box", [0, 0.5, 3], "#fff", Width: 0.4, Height: 1, Depth: 0.4)), Has.Some.Contains("walk"));

    [Test]
    public void TwoFlatMarksAMillimetreApart_OverTheSameGround_Flicker_ButOneACentimetreProuder_DoesNot()
    {
        var mat = new PropPart("box", [2, 0.05, 2], "#a3d37f", Width: 2, Height: 0.1, Depth: 2);
        var stone = new PropPart("cylinder", [2.5, 0.071, 2], "#6e727c", Diameter: 0.5, Height: 0.06);

        Assert.Multiple(() =>
        {
            Assert.That(BackdropClearance.FlatPartsThatFlicker("test", Room, [mat, stone]), Has.Some.Contains("flicker"));
            Assert.That(BackdropClearance.FlatPartsThatFlicker("test", Room, [mat, stone with { At = [2.5, 0.08, 2] }]), Is.Empty);
            Assert.That(BackdropClearance.FlatPartsThatFlicker("test", Room, [mat, stone with { At = [9, 0.071, 2] }]), Is.Empty, "apart, off the floor");
        });
    }

    [Test]
    public void AFlatMarkProudOfTheFloorCovering_UnderARug_Flickers()
    {
        var room = Room with { Props = [new Prop(PropKinds.Rug, new Position(-3, 0), 1.2, 0)] };
        var mark = new PropPart("box", [-3, 0.05, 0], "#fff", Width: 1, Height: 0.1, Depth: 1);

        Assert.That(BackdropClearance.FlatPartsThatFlicker("test", room, [mark]), Has.Some.Contains("under the rug"));
    }
}
