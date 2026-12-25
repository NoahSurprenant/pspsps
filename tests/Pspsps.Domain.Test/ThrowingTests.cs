using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

/// <summary>
/// A cat throws at a spot near it, in any room and out in the open world: the room is told where from and where to, at
/// most one throw per cat every <see cref="Throwing.Cooldown"/>, never further than <see cref="Throwing.MaxDistance"/>.
/// Nothing is kept.
/// </summary>
public sealed class ThrowingTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 25, 12, 0, 0, TimeSpan.Zero);
    private static readonly RoomDefinition Room = new("test", "Test Room", Width: 30, Depth: 20, Spawn: new(1, 2), Capacity: 4);

    private static readonly Guid Tom = Guid.NewGuid();
    private static readonly Guid Felix = Guid.NewGuid();

    private static RoomState WithTomAndFelix()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, "tom-tab", Now);
        state.Join(Felix, "Felix", FurColor.Tuxedo, "felix-tab", Now);
        return state;
    }

    [Test]
    public void AThrow_GoesFromWhereTheCatStands_ToTheSpot()
    {
        var state = WithTomAndFelix();

        var thrown = state.Throw(Tom, new Position(4, -3), Now);

        Assert.That(thrown, Is.EqualTo(new CatThrow(Tom, new Position(1, 2), new Position(4, -3), Now)));
    }

    [Test]
    public void AThrowTooFar_LandsAsFarAsACatThrows_TowardTheSpot()
    {
        var state = WithTomAndFelix();

        var thrown = state.Throw(Tom, new Position(1 + 30, 2), Now);

        Assert.Multiple(() =>
        {
            Assert.That(thrown.To.Z, Is.EqualTo(2).Within(1e-9), "straight on toward the spot");
            Assert.That(thrown.From.DistanceTo(thrown.To), Is.LessThanOrEqualTo(Throwing.MaxDistance + 1e-9));
        });
    }

    [Test]
    public void AThrowInARoom_LandsOnItsFloor()
    {
        var state = WithTomAndFelix();
        state.Move(Tom, new Position(13, 8));

        var thrown = state.Throw(Tom, new Position(16, 12), Now);

        Assert.That(thrown.To, Is.EqualTo(new Position(15, 10)), "the room is 30 by 20 about its middle");
    }

    [Test]
    public void AThrowInAShapedRoom_LandsWhereItsFloorEnds_NotOnTheRectangleBeyond()
    {
        // Sand on the west half only (x from -15 to 0); the east half is sea.
        var beach = Room with { Walkable = [[new(-15, -10), new(0, -10), new(0, 10), new(-15, 10)]] };
        var state = new RoomState(beach);
        state.Join(Tom, "Tom", FurColor.Grey, "tom-tab", Now);
        state.Move(Tom, new Position(-4, 0));

        var thrown = state.Throw(Tom, new Position(4, 0), Now);

        Assert.Multiple(() =>
        {
            Assert.That(thrown.To.X, Is.LessThanOrEqualTo(0.01), "on the sand, at its edge");
            Assert.That(thrown.To.X, Is.GreaterThan(-0.5), "as far toward the spot as the sand goes");
            Assert.That(RoomFloor.Walks(beach, thrown.To), Is.True);
        });
    }

    [TestCase(double.NaN, 0)]
    [TestCase(0, double.PositiveInfinity)]
    public void AThrowAtNoSpot_IsRefused(double x, double z)
    {
        var state = WithTomAndFelix();

        var refused = Assert.Throws<DomainException>(() => state.Throw(Tom, new Position(x, z), Now));

        Assert.That(refused!.Message, Is.EqualTo("That isn't a spot to throw at."));
    }

    [Test]
    public void ACatThatIsNotHere_CantThrow()
    {
        var state = new RoomState(Room);
        state.Join(Felix, "Felix", FurColor.Tuxedo, "felix-tab", Now);

        var refused = Assert.Throws<DomainException>(() => state.Throw(Tom, new Position(0, 0), Now));

        Assert.That(refused!.Message, Is.EqualTo("You aren't in this room."));
    }

    [Test]
    public void EachCat_ThrowsAtMostOnceACooldown()
    {
        var state = WithTomAndFelix();
        state.Throw(Tom, new Position(0, 0), Now);

        var tooFast = Assert.Throws<DomainException>(() => state.Throw(Tom, new Position(0, 0), Now + Throwing.Cooldown - TimeSpan.FromMilliseconds(1)));

        Assert.Multiple(() =>
        {
            Assert.That(tooFast!.Message, Does.Contain("Not so fast"));
            Assert.That(state.Throw(Felix, new Position(0, 0), Now).PlayerId, Is.EqualTo(Felix), "each cat has its own wait");
            Assert.That(state.Throw(Tom, new Position(0, 0), Now + Throwing.Cooldown).PlayerId, Is.EqualTo(Tom));
        });
    }

    [Test]
    public void TheCooldown_IsHalfASecondToASecond()
    {
        Assert.That(Throwing.Cooldown, Is.InRange(TimeSpan.FromSeconds(0.5), TimeSpan.FromSeconds(1)));
    }

    [Test]
    public void ACatThatLeftAndCameBack_ThrowsAtOnce()
    {
        var state = WithTomAndFelix();
        state.Throw(Tom, new Position(0, 0), Now);
        state.Leave(Tom, "tom-tab");
        state.Join(Tom, "Tom", FurColor.Grey, "tom-tab", Now);

        Assert.That(state.Throw(Tom, new Position(0, 0), Now).PlayerId, Is.EqualTo(Tom));
    }

    // Out in the open world: "west" is 20 m square at the grid's origin (world x and z 0..20), "east" its neighbour.
    private static OverworldState OpenWorld()
    {
        var west = new RoomDefinition("west", "West", 20, 20, new Position(0, 0), 100) { Place = new WorldPlace(0, 0) };
        var east = new RoomDefinition("east", "East", 20, 20, new Position(0, 0), 100) { Place = new WorldPlace(10, 0) };
        var world = new OverworldState(new WorldSpace([west, east]), 100);
        world.Join(Tom, "Tom", FurColor.Grey, "tom-tab", Now, "west");
        return world;
    }

    [Test]
    public void OutInTheOpen_AThrowCrossesIntoTheNextRoom_ButNotOffTheWorld()
    {
        var world = OpenWorld();

        var across = world.Throw(Tom, new Position(16, 10), Now);
        var off = world.Throw(Tom, new Position(10, -30), Now + Throwing.Cooldown);

        Assert.Multiple(() =>
        {
            Assert.That(across, Is.EqualTo(new CatThrow(Tom, new Position(10, 10), new Position(16, 10), Now)));
            Assert.That(off.To.Z, Is.GreaterThanOrEqualTo(0), "on the world's floor");
            Assert.That(off.From.DistanceTo(off.To), Is.LessThanOrEqualTo(Throwing.MaxDistance + 1e-9));
        });
    }

    [Test]
    public void OutInTheOpen_AThrowIntoAGapBetweenRooms_StopsAtTheEdge_NeverOverTheGapBeyondItsReach()
    {
        // "west" is world x 0..20; "far" is x 30..50, past a 10 m gap of no floor.
        var west = new RoomDefinition("west", "West", 20, 20, new Position(0, 0), 100) { Place = new WorldPlace(0, 0) };
        var far = new RoomDefinition("far", "Far", 20, 20, new Position(0, 0), 100) { Place = new WorldPlace(15, 0) };
        var world = new OverworldState(new WorldSpace([west, far]), 100);
        world.Join(Tom, "Tom", FurColor.Grey, "tom-tab", Now, "west");
        world.Move(Tom, new Position(18, 10), Now);

        // Nearer the far room's edge than its own: snapped to the nearest floor, it would land 12 m away, over the gap.
        var thrown = world.Throw(Tom, new Position(27, 10), Now);

        Assert.Multiple(() =>
        {
            Assert.That(thrown.To.X, Is.InRange(19.5, 20.01), "at the edge of the cat's own room");
            Assert.That(thrown.From.DistanceTo(thrown.To), Is.LessThanOrEqualTo(Throwing.MaxDistance));
        });
    }

    [Test]
    public void OutInTheOpen_EachCat_ThrowsAtMostOnceACooldown_AndOnlyWhenOut()
    {
        var world = OpenWorld();
        world.Throw(Tom, new Position(12, 10), Now);

        var tooFast = Assert.Throws<DomainException>(() => world.Throw(Tom, new Position(12, 10), Now));
        var notOut = Assert.Throws<DomainException>(() => world.Throw(Felix, new Position(12, 10), Now));
        var noSpot = Assert.Throws<DomainException>(() => world.Throw(Tom, new Position(double.NaN, 1), Now + Throwing.Cooldown));

        Assert.Multiple(() =>
        {
            Assert.That(tooFast!.Message, Does.Contain("Not so fast"));
            Assert.That(notOut!.Message, Is.EqualTo("You aren't in the world."));
            Assert.That(noSpot!.Message, Is.EqualTo("That isn't a spot to throw at."));
        });
    }
}
