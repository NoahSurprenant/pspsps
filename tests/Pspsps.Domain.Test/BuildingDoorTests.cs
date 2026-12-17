using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

/// <summary>
/// A door into a building the room draws as one of its props (the Beach's lighthouse): a doorway further in than an edge's
/// door, at the foot of the building, so the building's own circle holds it.
/// </summary>
public sealed class BuildingDoorTests
{
    private static readonly Position Tower = new(0, 3);

    /// <summary>A shore 20 by 14 with the door 6.2 m in from its north edge (at z 0.8), at the foot of a tower whose circle (radius 3) holds it.</summary>
    private static RoomDefinition Shore(double inset = 6.2, params Prop[] props) =>
        new RoomDefinition("shore", "Shore", 20, 14, new(6, -4), 10)
            .WithDoorLayouts([new DoorLayout("tower", RoomEdge.North, 0, "tower-inside", "out") { Inset = inset }])
        with
        { Props = props.Length > 0 ? props : [new Prop(PropKinds.Bench, Tower, 3)] };

    [Test]
    public void TheBuilding_StandsOverItsOwnDoor()
    {
        var shore = Shore();

        Assert.Multiple(() =>
        {
            Assert.That(PropPlacement.BuildingOf(shore, shore.GetDoor("tower")), Is.EqualTo(shore.Props[0]));
            Assert.That(PropPlacement.Problems(shore), Is.Empty);
        });
    }

    [Test]
    public void ADoorOneMetreIn_IsNoBuildingsDoor_AndAPropOverItIsInTheWay()
    {
        var shore = Shore(1, new Prop(PropKinds.Bench, new(0, 4.5), 1.6));

        Assert.Multiple(() =>
        {
            Assert.That(PropPlacement.BuildingOf(shore, shore.GetDoor("tower")), Is.Null);
            Assert.That(PropPlacement.Problems(shore), Has.Some.Contains("is on the door tower"));
        });
    }

    [Test]
    public void AnythingElseOverTheDoor_IsStillInTheWay()
    {
        var shore = Shore(6.2, new Prop(PropKinds.Bench, Tower, 3), new Prop(PropKinds.Bench, new(-1.4, 0.6), 0.4));

        Assert.That(PropPlacement.Problems(shore), Has.Some.Contains("the bench at (-1.4, 0.6) is on the door tower"));
    }

    [Test]
    public void TheBuilding_StillKeepsOffTheWayIn()
    {
        // A tower so big that it stands where a cat coming out of it lands.
        var shore = Shore(6.2, new Prop(PropKinds.Bench, Tower, 3.8));

        Assert.That(PropPlacement.Problems(shore), Has.Some.Contains("is on the way in by the door tower"));
    }

    [Test]
    public void AHatchOrStairs_InsideAProp_IsNoBuildingsDoor()
    {
        var hatch = new RoomDefinition("shore", "Shore", 20, 14, new(6, -4), 10)
            .WithDoorLayouts([new DoorLayout("tower", RoomEdge.North, 0, "cellar", "up") { Inset = 6.2, Hatch = new DoorHatch(PropKinds.Bench) }])
            with
        { Props = [new Prop(PropKinds.Bench, Tower, 3)] };
        var stairs = new RoomDefinition("shore", "Shore", 20, 14, new(6, -4), 10)
            .WithDoorLayouts([new DoorLayout("tower", RoomEdge.North, 0, "loft", "down") { Inset = 6.2, Stairs = true }])
            with
        { Props = [new Prop(PropKinds.Bench, Tower, 3)] };

        Assert.Multiple(() =>
        {
            Assert.That(PropPlacement.BuildingOf(hatch, hatch.GetDoor("tower")), Is.Null);
            Assert.That(PropPlacement.BuildingOf(stairs, stairs.GetDoor("tower")), Is.Null);
            Assert.That(PropPlacement.Problems(stairs), Has.Some.Contains("is on the door tower"));
        });
    }
}
