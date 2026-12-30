using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

public sealed class RoomFloorTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 7, 12, 0, 0, TimeSpan.Zero);

    // A 20 by 20 beach: sand on its west half (x from -10 to 0), sea on the east.
    private static readonly Position[] Sand = [new(-10, -10), new(0, -10), new(0, 10), new(-10, 10)];

    // A rock in the middle of the sand, 2 m square.
    private static readonly Position[] Rock = [new(-6, -1), new(-4, -1), new(-4, 1), new(-6, 1)];

    private static RoomDefinition Beach(Position[][]? walkable = null, Position[][]? blocked = null) =>
        new("beach", "Beach", 20, 20, new Position(-8, 0), 10)
        {
            Place = new WorldPlace(0, 0),
            Walkable = walkable ?? [Sand],
            Blocked = blocked ?? [],
        };

    [Test]
    public void ARoomWithNoOutlines_IsWalkableAllOverItsRectangle_AndHasNoProblems()
    {
        var plain = new RoomDefinition("r", "R", 20, 20, new Position(0, 0), 10);

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.IsShaped(plain), Is.False);
            Assert.That(RoomFloor.Walks(plain, new Position(10, -10)), Is.True, "a corner of the rectangle");
            Assert.That(RoomFloor.Walks(plain, new Position(10.1, 0)), Is.False, "past the rectangle");
            Assert.That(RoomFloor.Problems(plain), Is.Empty);
        });
    }

    [Test]
    public void AWalkableOutline_KeepsOnlyTheGroundInsideIt_ItsEdgeIncluded()
    {
        var beach = Beach();

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Walks(beach, new Position(-5, 3)), Is.True, "on the sand");
            Assert.That(RoomFloor.Walks(beach, new Position(0, 3)), Is.True, "at the waterline");
            Assert.That(RoomFloor.Walks(beach, new Position(0.5, 3)), Is.False, "in the sea");
            Assert.That(RoomFloor.Walks(beach, new Position(-10, -10)), Is.True, "the sand's corner");
        });
    }

    [Test]
    public void TwoWalkableOutlines_AreBothGround()
    {
        Position[] pier = [new(0, -1), new(6, -1), new(6, 1), new(0, 1)];
        var beach = Beach([Sand, pier]);

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Walks(beach, new Position(5, 0)), Is.True, "out on the pier");
            Assert.That(RoomFloor.Walks(beach, new Position(5, 2)), Is.False, "beside the pier");
            Assert.That(RoomFloor.Problems(beach), Is.Empty);
        });
    }

    [Test]
    public void ABlockedOutline_TakesGroundAway_ButACatMayStandAgainstIt()
    {
        var beach = Beach(blocked: [Rock]);

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Walks(beach, new Position(-5, 0)), Is.False, "inside the rock");
            Assert.That(RoomFloor.Walks(beach, new Position(-6, 0)), Is.True, "against the rock's side");
            Assert.That(RoomFloor.Walks(beach, new Position(-7, 0)), Is.True, "beside the rock");
        });
    }

    [Test]
    public void ABlockedOutlineAlone_CutsAHoleInTheRectangle()
    {
        var yard = new RoomDefinition("yard", "Yard", 20, 20, new Position(-8, 0), 10) { Blocked = [Rock] };

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.IsShaped(yard), Is.True);
            Assert.That(RoomFloor.Walks(yard, new Position(5, 5)), Is.True);
            Assert.That(RoomFloor.Walks(yard, new Position(-5, 0)), Is.False);
        });
    }

    [Test]
    public void APropWithABlock_KeepsCatsOutOfItsCircle_AndOneWithoutLetsThemThrough()
    {
        var yard = new RoomDefinition("yard", "Yard", 20, 20, new Position(-8, 0), 10)
        {
            Props = [new Prop(PropKinds.Tree, new Position(0, 0), 2, Block: 0.5), new Prop(PropKinds.FlowerBed, new Position(5, 0), 1)],
        };
        bool Walks(Position spot) => RoomFloor.Walks(yard, spot);

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.IsShaped(yard), Is.True);
            Assert.That(Walks(new Position(0.2, 0)), Is.False, "at the trunk");
            Assert.That(Walks(new Position(0.5, 0)), Is.True, "against the trunk");
            Assert.That(Walks(new Position(1.5, 0)), Is.True, "under the branches");
            Assert.That(Walks(new Position(5, 0)), Is.True, "on the flower bed");
            Assert.That(RoomFloor.WalkToward(Walks, new Position(-8, 0), new Position(8, 0)).X, Is.EqualTo(-0.5).Within(1e-4), "up to the trunk");
            Assert.That(RoomFloor.IsShaped(yard with { Props = [new Prop(PropKinds.FlowerBed, new Position(5, 0), 1)] }), Is.False);
        });
    }

    [TestCase(-0.1)]
    [TestCase(2.5)]
    [TestCase(double.NaN)]
    public void APropThatBlocksFurtherThanItIsDrawn_OrLessThanNothing_IsAProblem(double block)
    {
        var yard = new RoomDefinition("yard", "Yard", 20, 20, new Position(-8, 0), 10);
        var tree = new Prop(PropKinds.Tree, new Position(0, 0), 2, Block: block);

        Assert.That(
            PropPlacement.CheckerFor(yard)(tree, []).Select(problem => problem.Says),
            Has.Some.EqualTo("blocks cats further out than it is drawn"));
    }

    [Test]
    public void AWalk_StopsAtTheWaterline()
    {
        var beach = Beach();

        var stop = RoomFloor.WalkToward(spot => RoomFloor.Walks(beach, spot), new Position(-5, 0), new Position(5, 0));

        Assert.Multiple(() =>
        {
            Assert.That(stop.X, Is.EqualTo(0).Within(1e-4));
            Assert.That(stop.Z, Is.EqualTo(0).Within(1e-9));
        });
    }

    [Test]
    public void AWalk_StopsInFrontOfARock_AndGoesAllTheWayWhenNothingIsInIt()
    {
        var beach = Beach(blocked: [Rock]);
        bool Walks(Position spot) => RoomFloor.Walks(beach, spot);

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.WalkToward(Walks, new Position(-9, 0), new Position(-2, 0)).X, Is.EqualTo(-6).Within(1e-4), "up to the rock");
            Assert.That(RoomFloor.WalkToward(Walks, new Position(-9, 5), new Position(-2, 5)), Is.EqualTo(new Position(-2, 5)), "past it");
            Assert.That(RoomFloor.WalkToward(Walks, new Position(5, 0), new Position(-5, 0)), Is.EqualTo(new Position(5, 0)), "a cat off the floor stays put");
        });
    }

    [Test]
    public void TheNearestWalkableSpot_IsTheSpotItself_OrTheClosestGround()
    {
        var beach = Beach();

        var fromTheSea = RoomFloor.Nearest(beach, new Position(4, 2));

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Nearest(beach, new Position(-3, 2)), Is.EqualTo(new Position(-3, 2)));
            Assert.That(RoomFloor.Walks(beach, fromTheSea), Is.True);
            Assert.That(fromTheSea.DistanceTo(new Position(0, 2)), Is.LessThan(0.5), "the waterline straight across");
        });
    }

    [Test]
    public void ARoomIsNotTheSameToACat_WhenItsOutlinesDiffer_AndTheySurviveTheLayoutRoundTrip()
    {
        var beach = Beach(blocked: [Rock]);
        var back = RoomLayout.Of(beach).ToDefinition("beach");

        Assert.Multiple(() =>
        {
            Assert.That(back.Walkable, Has.Count.EqualTo(1));
            Assert.That(back.Walkable[0], Is.EqualTo(Sand));
            Assert.That(back.Blocked[0], Is.EqualTo(Rock));
            Assert.That(beach.SameAs(back), Is.True, "the same outlines, in another list");
            Assert.That(beach.SameAs(beach with { Blocked = [] }), Is.False, "the rock is gone");
            Assert.That(beach.SameAs(beach with { Walkable = [] }), Is.False, "the sea is walkable");
        });
    }

    [Test]
    public void ALayoutWithNullOutlines_HasNone() =>
        Assert.Multiple(() =>
        {
            Assert.That(RoomLayout.Of(Beach()) with { Walkable = null! }, Has.Property(nameof(RoomLayout.Walkable)).Empty);
            Assert.That(RoomLayout.Of(Beach()) with { Blocked = null! }, Has.Property(nameof(RoomLayout.Blocked)).Empty);
        });

    [Test]
    public void AnOutlineWithTwoCorners_OrPastTheFloor_OrFlat_IsNamedWithItsProblem()
    {
        Position[] line = [new(0, 0), new(1, 1)];
        Position[] wide = [new(-11, -10), new(0, -10), new(0, 10)];
        Position[] flat = [new(-5, 0), new(0, 0), new(5, 0)];
        Position[] broken = [new(double.NaN, 0), new(0, 0), new(5, 5)];

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Problems(Beach([line])), Is.EqualTo(new[] { "beach/walkable outline 1: has fewer than 3 corners." }));
            Assert.That(RoomFloor.Problems(Beach([Sand, wide])), Is.EqualTo(new[] { "beach/walkable outline 2: reaches past the room's floor." }));
            Assert.That(RoomFloor.Problems(Beach(blocked: [flat])), Is.EqualTo(new[] { "beach/blocked outline 1: encloses no ground." }));
            Assert.That(RoomFloor.Problems(Beach(blocked: [broken])), Is.EqualTo(new[] { "beach/blocked outline 1: has a corner that is not a spot." }));
        });
    }

    [Test]
    public void ASpawnInTheSea_IsAProblem() =>
        Assert.That(
            RoomFloor.Problems(Beach() with { Spawn = new Position(5, 0) }),
            Is.EqualTo(new[] { "beach: the spawn is not on ground a cat can walk on." }));

    [Test]
    public void ADoorInTheSea_IsAProblem()
    {
        var beach = Beach().WithDoors(("east", RoomEdge.East, 0, "next", "west"));

        Assert.That(RoomFloor.Problems(beach), Is.EquivalentTo(new[]
        {
            "beach: the door east is not on ground a cat can walk on.",
            "beach: the way in by the door east is not on ground a cat can walk on.",
        }));
    }

    [Test]
    public void APathWhoseMouthIsInTheSea_IsAProblem()
    {
        var beach = Beach() with { Paths = [new RoomPath(RoomEdge.East, 0, 2, 4)] };

        Assert.That(RoomFloor.Problems(beach), Is.EqualTo(new[] { "beach: the mouth of path 1 is not on ground a cat can walk on." }));
    }

    [Test]
    public void ADoorOnAnIslandNoCatCanWalkTo_IsAProblem()
    {
        // Sand in the west, and an island of ground at the east edge with the door on it: sea between.
        Position[] island = [new(6, -3), new(10, -3), new(10, 3), new(6, 3)];
        var beach = Beach([Sand, island]).WithDoors(("east", RoomEdge.East, 0, "next", "west"));

        Assert.That(RoomFloor.Problems(beach), Is.EquivalentTo(new[]
        {
            "beach: a cat can't walk from the spawn to the door east.",
            "beach: a cat can't walk from the spawn to the way in by the door east.",
        }));
    }

    [Test]
    public void APondNoCatCanReach_IsAProblem_AndOneBesideTheSandIsFine()
    {
        var far = Beach() with { Pond = new Pond(new Position(8, 0), 1) };
        var near = Beach() with { Pond = new Pond(new Position(2, 0), 1.5) };

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Problems(far), Is.EqualTo(new[] { "beach: a cat can't walk to within reach of the pond." }));
            Assert.That(RoomFloor.Problems(near), Is.Empty);
        });
    }

    [Test]
    public void InTheWorld_ACatWalksUpToTheWaterAndNoFurther_AndIsInNoRoomOnTheSea()
    {
        var space = new WorldSpace([Beach()]);
        var sand = space.ToWorld("beach", new Position(-5, 0));
        var sea = space.ToWorld("beach", new Position(5, 0));

        var stop = space.WalkToward(sand, sea);

        Assert.Multiple(() =>
        {
            Assert.That(space.Contains(sand), Is.True);
            Assert.That(space.Contains(sea), Is.False);
            Assert.That(space.RoomAt(sea), Is.Null);
            Assert.That(space.ToLocal("beach", stop).X, Is.EqualTo(0).Within(1e-4));
            Assert.That(space.Contains(space.Clamp(sea)), Is.True, "the nearest floor to a spot on the sea is ground");
        });
    }

    [Test]
    public void InARoomOfItsOwn_ACatWalksUpToARockAndStops_WhereAPlainRoomLetsItAnywhere()
    {
        var shaped = new RoomState(new RoomDefinition("den", "Den", 20, 20, new Position(-8, 0), 10) { Blocked = [Rock] });
        var plain = new RoomState(new RoomDefinition("den", "Den", 20, 20, new Position(-8, 0), 10));
        var tom = Guid.NewGuid();
        shaped.Join(tom, "Tom", FurColor.Grey, "tab", Now);
        plain.Join(tom, "Tom", FurColor.Grey, "tab", Now);

        Assert.Multiple(() =>
        {
            Assert.That(shaped.Move(tom, new Position(8, 0)).X, Is.EqualTo(-6).Within(1e-4), "up to the rock");
            Assert.That(plain.Move(tom, new Position(8, 0)), Is.EqualTo(new Position(8, 0)));
        });
    }

    private static Position[] Box(double x0, double x1, double z0, double z1) => [new(x0, z0), new(x1, z0), new(x1, z1), new(x0, z1)];

    [Test]
    public void TheSeamWhereTwoBlockedOutlinesMeet_IsBlockedToo_ThoughTheirOuterEdgesAreGround()
    {
        // A wall in two pieces, one on top of the other: a cat once slid 1.4 m along the line between the Fort's.
        var yard = new RoomDefinition("yard", "Yard", 20, 20, new Position(-8, 0), 10) { Blocked = [Box(-6, -4, -1, 1), Box(-6, -4, 1, 3)] };

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Walks(yard, new Position(-5, 1)), Is.False, "on the seam, inside the wall");
            Assert.That(RoomFloor.Walks(yard, new Position(-6, 0)), Is.True, "against the wall's outer side");
            Assert.That(RoomFloor.Walks(yard, new Position(-6, 1)), Is.True, "where the seam comes out at the wall's side");
        });
    }

    [Test]
    public void AThinWallBetweenTheSpawnAndADoor_CutsTheDoorOff_ThoughItCoversNoPointOfTheCheckingGrid()
    {
        var yard = (new RoomDefinition("yard", "Yard", 20, 20, new Position(-8, 0), 10) { Blocked = [Box(0.15, 0.35, -10, 10)] })
            .WithDoors(("east", RoomEdge.East, 0, "next", "west"));

        Assert.That(RoomFloor.Problems(yard), Is.EquivalentTo(new[]
        {
            "yard: a cat can't walk from the spawn to the door east.",
            "yard: a cat can't walk from the spawn to the way in by the door east.",
        }));
    }

    [Test]
    public void ARoomTooLargeToCheck_IsAProblem_NotAnEndlessSearch()
    {
        var vast = new RoomDefinition("vast", "Vast", 5000, 5000, new Position(0, 0), 10) { Blocked = [Box(-6, -4, -1, 1)] };

        Assert.That(RoomFloor.Problems(vast), Is.EqualTo(new[] { "vast: is too large to check where a cat can walk." }));
    }

    [Test]
    public void APathThatEndsOnWaterInTheRoomItReaches_IsAProblem_AndOneThatEndsOnGroundIsFine()
    {
        // a: 20 m square at the origin, with a path 4 m east from the middle of its east edge; b starts where it ends.
        var a = new RoomDefinition("a", "A", 20, 20, new Position(0, 0), 10) { Place = new WorldPlace(0, 0), Paths = [new RoomPath(RoomEdge.East, 0, 2, 4)] };
        var b = new RoomDefinition("b", "B", 20, 20, new Position(5, 0), 10) { Place = new WorldPlace(12, 0) };
        var wetWest = b with { Walkable = [Box(0, 10, -10, 10)] };

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.PathEndProblems([a, b]), Is.Empty);
            Assert.That(RoomFloor.PathEndProblems([a, wetWest]), Is.EqualTo(new[] { "a/path 1: ends in b where no cat can walk." }));
        });
    }

    [Test]
    public void AnOverlayWhoseProp_BlocksTheOnlyWayToADoor_IsAProblemOfTheOverlay()
    {
        // An L of ground 2 m wide: along the south side, then up the east side to a door in the north edge. The prop is
        // wider than the ground there (one just as wide would leave the line along each side to walk).
        Position[] corridor = [new(-10, -9), new(9, -9), new(9, 10), new(7, 10), new(7, -7), new(-10, -7)];
        var yard = (new RoomDefinition("yard", "Yard", 20, 20, new Position(-8, -8), 10) { Walkable = [corridor] })
            .WithDoors(("north", RoomEdge.North, 8, "next", "south"));
        var window = new OverlayWindow(Now, Now.AddDays(1));
        var snowman = new RoomOverlay("snow", "yard", "Snow", window) { Adds = [new Prop(PropKinds.Tree, new Position(0, -8), 1.3, Block: 1.3)] };

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Problems(yard), Is.Empty);
            Assert.That(RoomOverlays.Problems(yard, [snowman]), Has.Some.EqualTo("yard/snow: yard: a cat can't walk from the spawn to the door north."));
        });
    }

    [Test]
    public void ARoomBook_NamesARoomWhoseSpawnIsOffItsGround()
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        var id = layouts.Keys.Order(StringComparer.Ordinal).First();
        var layout = layouts[id];
        // One small patch of ground in a corner, away from the spawn and the doors.
        var half = new Position(layout.Width / 2, layout.Depth / 2);
        Position[] corner = [new(-half.X, -half.Z), new(-half.X + 0.5, -half.Z), new(-half.X + 0.5, -half.Z + 0.5), new(-half.X, -half.Z + 0.5)];
        layouts[id] = layout with { Walkable = [corner] };

        Assert.That(RoomBook.Problems(layouts, []), Has.Some.EqualTo($"{id}: the spawn is not on ground a cat can walk on."));
    }

    [Test]
    public void ACatCouldHaveWalkedTo_TheGroundJoinedToTheSpawn_AndNowhereElse()
    {
        // The sand with a rock on it and a hut of one thin wall all round; and an islet out in the sea.
        Position[] islet = [new(5, -2), new(8, -2), new(8, 2), new(5, 2)];
        Position[] north = [new(-4, 5), new(-1, 5), new(-1, 5.3), new(-4, 5.3)];
        Position[] south = [new(-4, 8), new(-1, 8), new(-1, 8.3), new(-4, 8.3)];
        Position[] west = [new(-4.3, 5), new(-4, 5), new(-4, 8.3), new(-4.3, 8.3)];
        Position[] east = [new(-1, 5), new(-0.7, 5), new(-0.7, 8.3), new(-1, 8.3)];
        var beach = Beach([Sand, islet], [Rock, north, south, west, east]);

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.CanWalkTo(beach, new Position(-2.37, 3.21)), Is.True, "round the rock");
            Assert.That(RoomFloor.CanWalkTo(beach, new Position(0, -10)), Is.True, "the sand's corner");
            Assert.That(RoomFloor.CanWalkTo(beach, new Position(-4, 0.4)), Is.True, "right against the rock");
            Assert.That(RoomFloor.CanWalkTo(beach, new Position(-5, 0)), Is.False, "in the rock");
            Assert.That(RoomFloor.CanWalkTo(beach, new Position(3, 0)), Is.False, "in the sea");
            Assert.That(RoomFloor.Walks(beach, new Position(6, 0)), Is.True);
            Assert.That(RoomFloor.CanWalkTo(beach, new Position(6, 0)), Is.False, "on the islet, which no cat walks to");
            Assert.That(RoomFloor.Walks(beach, new Position(-2.5, 6.5)), Is.True);
            Assert.That(RoomFloor.CanWalkTo(beach, new Position(-2.5, 6.5)), Is.False, "shut in the hut");
            Assert.That(RoomFloor.CanWalkTo(beach, new Position(double.NaN, 0)), Is.False);
            Assert.That(RoomFloor.CanWalkTo(beach, new Position(double.PositiveInfinity, 0)), Is.False);
        });
    }

    [Test]
    public void ACatCouldHaveWalkedTo_AnySpotOfAPlainRoom()
    {
        var plain = new RoomDefinition("r", "R", 20, 20, new Position(0, 0), 10);

        Assert.That(RoomFloor.CanWalkTo(plain, new Position(-9.5, 10)), Is.True);
        Assert.That(RoomFloor.CanWalkTo(plain, new Position(-10.5, 10)), Is.False);
    }
}
