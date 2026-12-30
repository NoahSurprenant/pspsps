using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>Cat Homes Lane as the content file has it: two rooms south of the Plaza, one after the other, with the plots for the houses.</summary>
public sealed class LaneContentTests
{
    private const string Lane = "cat-homes-lane";
    private const string Hollow = "cat-homes-hollow";

    private static readonly ContentFile Content = ContentFile.Embedded();

    private static readonly IReadOnlyList<RoomDefinition> Placed =
        [.. Content.RoomList.Where(room => room.Layout.Place is not null).Select(room => room.Layout.ToDefinition(room.Id))];

    private static readonly WorldSpace World = new(Placed);

    private static RoomDefinition Room(string id) => Placed.Single(room => room.Id == id);

    [Test]
    public void TheLane_HasTwentyFourPlots_TwelveInEachRoom_AndTheMapsPinIsItsStart()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Room(Lane).Plots, Has.Count.EqualTo(12));
            Assert.That(Room(Hollow).Plots, Has.Count.EqualTo(12));
            Assert.That(HomePlot.LaneOf(Placed).Select(room => room.Id), Is.EqualTo(new[] { Lane, Hollow }), "the end by the Plaza fills first");
            Assert.That(IslandMap.Places.Single(place => place.Id == "cat-homes").Room, Is.EqualTo(Lane));
        });
    }

    /// <summary>The Plaza's paving, the lane under its arch, and the lane on into the Hollow meet with nothing between.</summary>
    [Test]
    public void ACat_WalksFromThePlaza_UnderTheArch_AndOnIntoTheHollow()
    {
        Assert.Multiple(() =>
        {
            AssertWalks(World.ToWorld("plaza", new Position(3.5, -9)), World.ToWorld(Lane, Room(Lane).Spawn));
            AssertWalks(World.ToWorld(Lane, new Position(14.2, -22)), World.ToWorld(Hollow, new Position(14, 22)));
        });
    }

    private static void AssertWalks(Position from, Position to) =>
        Assert.That(World.WalkToward(from, to), Is.EqualTo(to), $"from {from} to {to}");

    [Test]
    public void NoCat_WalksIntoThePond_OrThroughATreeOrTheArchsPosts_ButItFishesFromTheJetty()
    {
        var lane = Room(Lane);
        var pond = lane.Pond ?? throw new InvalidOperationException("no pond");
        string[] solid = [PropKinds.LaneTree, PropKinds.LaneTreeDark, PropKinds.LaneBlossom, PropKinds.LaneArchPost];
        var standing = new[] { lane, Room(Hollow) }.SelectMany(room => room.Props.Where(prop => solid.Contains(prop.Kind)).Select(prop => (room, prop))).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Walks(lane, pond.Center), Is.False);
            Assert.That(RoomFloor.Walks(lane, pond.Center with { X = pond.Center.X + pond.Radius }), Is.False, "nor over its stones");
            Assert.That(RoomFloor.Walks(lane, pond.Center with { Z = pond.Center.Z + pond.Radius + 0.3 }), Is.True, "the foot of the jetty (pondLife.ts, jettyStand)");
            Assert.That(standing.Select(each => each.prop.Kind).Distinct(), Is.EquivalentTo(solid));
            Assert.That(standing.Where(each => RoomFloor.Walks(each.room, each.prop.Spot)).Select(each => each.prop), Is.Empty);
        });
    }

    /// <summary>Each house's door is walked to from the lane's start, or the Hollow's: no tree or bench stands before it.</summary>
    [Test]
    public void EveryHousesStep_IsWalkedTo()
    {
        var cutOff = new[] { Lane, Hollow }.Select(Room)
            .SelectMany(room => room.Plots.Where(plot => Enumerable.Range(0, 4).Any(turn => !RoomFloor.CanWalkTo(room, plot.Step(turn)))))
            .Select(plot => plot.Id);

        Assert.That(cutOff, Is.Empty);
    }

    [Test]
    public void NothingStands_InAFrontYardOrOnTheWayToItsGate()
    {
        var inTheWay = new[] { Lane, Hollow }.Select(Room).SelectMany(room => room.Plots.SelectMany(plot => room.Props
            .Where(prop => Math.Abs(prop.Spot.X - plot.Spot.X) < HomePlot.Width / 2
                && prop.Spot.Z < plot.Spot.Z && prop.Spot.Z > plot.Spot.Z - HomePlot.HouseFront - HomePlot.YardDepth)
            .Select(prop => $"{plot.Id}: the {prop.Kind} at {prop.Spot}")));

        Assert.That(inTheWay, Is.Empty);
    }

    /// <summary>What a player reads of a plot is kept in the database under its ID: a renamed plot would take its house off the lane.</summary>
    [Test]
    public void ThePlots_KeepTheirIds()
    {
        var ids = Enumerable.Range(1, 12).Select(i => $"lane-{i}").Concat(Enumerable.Range(1, 12).Select(i => $"hollow-{i}"));

        Assert.That(Placed.SelectMany(room => room.Plots).Select(plot => plot.Id), Is.EquivalentTo(ids));
    }
}
