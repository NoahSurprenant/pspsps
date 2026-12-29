using Pspsps.Domain;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

public sealed class RoomLookTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 20, 12, 0, 0, TimeSpan.Zero);

    private static readonly RoomLook Good = new("#bfe3f2", "#9fd38a", "#cfc2a8", new LookBackdrop([]))
    {
        Floor = new LookPaint("planks", "#aa8855"),
        Wall = new LookPaint("bricks", Accent: "#123456"),
        Ground = new LookGround("#d9ccb2", "street"),
        Wildlife = "butterfly",
    };

    [Test]
    public void AGoodLook_HasNoProblems() => Assert.That(Good.Problems("loft"), Is.Empty);

    [Test]
    public void ACaveLook_IsKeptAsOne()
    {
        var look = Good with { Cave = true };
        var json = System.Text.Json.JsonSerializer.Serialize(look);

        Assert.Multiple(() =>
        {
            Assert.That(look.Problems("loft"), Is.Empty);
            Assert.That(System.Text.Json.JsonSerializer.Deserialize<RoomLook>(json)!.Cave, Is.True);
            Assert.That(RoomLookEntry.Of("loft", look, Now).Look.Cave, Is.True);
            Assert.That(Good.Cave, Is.Null);
        });
    }

    private static Position[] Corners(int count) => [.. Enumerable.Range(0, count).Select(i => new Position(Math.Cos(i * Math.Tau / count), Math.Sin(i * Math.Tau / count)))];

    [Test]
    public void AFloorDrawnInItsOwnOutlines_IsKept_AndALookFromBeforeThemHasNone()
    {
        var look = Good with { FloorShape = [Corners(RoomLook.MostFloorCorners), Corners(RoomLook.FewestFloorCorners)] };
        var json = System.Text.Json.JsonSerializer.Serialize(look);

        Assert.Multiple(() =>
        {
            Assert.That(look.Problems("loft"), Is.Empty);
            Assert.That(System.Text.Json.JsonSerializer.Deserialize<RoomLook>(json)!.FloorShape!.Select(outline => outline.Count), Is.EqualTo(new[] { 64, 3 }));
            Assert.That(System.Text.Json.JsonSerializer.Deserialize<RoomLook>("""{"Sky":"#bfe3f2","FloorColour":"#9fd38a","WallColour":"#cfc2a8","Backdrop":{"Parts":[]}}""")!.FloorShape, Is.Null);
        });
    }

    [Test]
    public void AFloorShape_NeedsOutlinesOfThreeCornersOrMore_EachSomewhere()
    {
        static IReadOnlyList<string> ProblemsOf(params Position[][] outlines) => (Good with { FloorShape = outlines }).Problems("loft");

        Assert.Multiple(() =>
        {
            Assert.That(ProblemsOf(), Has.Some.Contains("1 to 8 outlines"));
            Assert.That(ProblemsOf([.. Enumerable.Repeat(Corners(4), RoomLook.MostFloorOutlines + 1)]), Has.Some.Contains("1 to 8 outlines"));
            Assert.That(ProblemsOf(Corners(2)), Has.Some.Contains("3 to 64 corners"));
            Assert.That(ProblemsOf(Corners(65)), Has.Some.Contains("3 to 64 corners"));
            Assert.That(ProblemsOf([.. Corners(3), new Position(double.NaN, 0)]), Has.Some.Contains("3 to 64 corners"));
        });
    }

    private static readonly Position[] Square = [new(-2, -2), new(2, -2), new(2, 2), new(-2, 2)];

    [Test]
    public void AFloorShape_ThatCrossesItself_OrEnclosesNothing_IsRefused_AndABentOneIsNot()
    {
        static IReadOnlyList<string> ProblemsOf(params Position[] outline) => (Good with { FloorShape = [Square, outline] }).Problems("loft");

        Assert.Multiple(() =>
        {
            Assert.That(ProblemsOf(new(0, 0), new(2, 2), new(2, 0), new(0, 2)), Has.Some.Contains("outline 2 of its floor crosses itself").Or.Some.Contains("encloses nothing"), "a bow tie");
            Assert.That(ProblemsOf(new(0, 0), new(3, 2), new(3, 0), new(0, 1)), Has.Some.Contains("crosses itself"));
            Assert.That(ProblemsOf(new(0, 0), new(2, 0), new(2, 2), new(1, 0), new(0, 2)), Has.Some.Contains("crosses itself"), "a corner touching a side");
            Assert.That(ProblemsOf(new(0, 0), new(1, 0), new(2, 0)), Has.Some.Contains("encloses nothing"));
            Assert.That(ProblemsOf(new(0, 0), new(2, 0), new(2, 1), new(1, 1), new(1, 2), new(0, 2)), Is.Empty, "an L");
        });
    }

    [Test]
    public void AFloorDrawnInOutlines_KeepsToTheRoom_AndLiesUnderAllACatMayWalkOn()
    {
        var room = new RoomLayout("Loft", 8, 8, new Position(0, 0), 40) { Walkable = [[new(-1, -1), new(1, -1), new(1, 1), new(-1, 1)]] };
        static IReadOnlyList<string> ProblemsOf(RoomLayout layout, params Position[][] floor) => (Good with { Ground = null, FloorShape = floor }).PlaceProblems("loft", layout);
        Position[] bridge = [new(1.5, -0.5), new(4, -0.5), new(4, 0.5), new(1.5, 0.5)];

        Assert.Multiple(() =>
        {
            Assert.That(ProblemsOf(room, Square), Is.Empty);
            Assert.That(ProblemsOf(room, [.. Square.Select(corner => corner with { X = corner.X + 3 })]), Has.Some.Contains("drawn past the room").And.Some.Contains("no floor is drawn"));
            Assert.That(ProblemsOf(room with { Walkable = [] }, Square), Has.Some.Contains("no floor is drawn"), "all of the rectangle is walked on");
            Assert.That(ProblemsOf(room with { Walkable = [.. room.Walkable, bridge] }, Square), Has.Some.Contains("no floor is drawn"), "out over the drop");
            Assert.That(ProblemsOf(room with { Walkable = [.. room.Walkable, bridge] }, Square, bridge), Is.Empty, "on two pieces of floor that meet");
            Assert.That(ProblemsOf(room, [.. Square.Take(3), new(0, 0)]), Has.Some.Contains("no floor is drawn"), "a floor bent in under the walk");
            Assert.That((Good with { Ground = null }).PlaceProblems("loft", room), Is.Empty, "a whole rectangle");
        });
    }

    /// <summary>Up on a roof the ground lies far below the floor; a look without that is as it was.</summary>
    [TestCase(null, true)]
    [TestCase(0.0, true)]
    [TestCase(12.0, true)]
    [TestCase(LookGround.MaxDrop, true)]
    [TestCase(-1.0, false)]
    [TestCase(41.0, false)]
    [TestCase(double.NaN, false)]
    public void TheGround_MayLieFarBelowARoof_ButNotOverItNorOutOfSight(double? drop, bool good)
    {
        var look = Good with { Ground = new LookGround("#d9ccb2") { Drop = drop } };

        Assert.That(look.Problems("loft"), good ? Is.Empty : Has.Some.Contains("metres below its floor"));
    }

    /// <summary>The browser draws a placed room's ground with its neighbours', level: only a room off the map may stand high over its own.</summary>
    [TestCase(12.0, true, 1)]
    [TestCase(12.0, false, 0)]
    [TestCase(0.0, true, 0)]
    [TestCase(null, true, 0)]
    public void GroundFarBelow_IsForARoomOffTheMap(double? drop, bool onTheMap, int problems)
    {
        var look = Good with { Ground = new LookGround("#d9ccb2") { Drop = drop } };
        var layout = new RoomLayout("Loft", 20, 12, new Position(0, 0), 40) { Place = onTheMap ? new WorldPlace(3, -2) : null };

        Assert.That(look.PlaceProblems("loft", layout), Has.Count.EqualTo(problems));
    }

    [Test]
    public void ACave_IsIndoors_SoItCannotBeOpenLandscape()
    {
        var both = Good with { Cave = true, OpenLandscape = true };

        Assert.That(both.Problems("loft"), Has.Some.Contains("a cave is indoors: it cannot be open landscape"));
    }

    [Test]
    public void ALook_NeedsHexColoursAndPaintersTheBrowserKnows()
    {
        var bad = Good with
        {
            Sky = "blue",
            Floor = new LookPaint("marble"),
            Wall = new LookPaint("bricks", "red"),
            Ground = new LookGround("#d9ccb2", "mud"),
            Wildlife = "dragon",
            Backdrop = new LookBackdrop([], "castle"),
        };

        var problems = bad.Problems("loft");

        Assert.Multiple(() =>
        {
            Assert.That(problems, Has.Some.Contains("its sky"));
            Assert.That(problems, Has.Some.Contains("'marble' is not a floor painter"));
            Assert.That(problems, Has.Some.Contains("the wall painter's colours"));
            Assert.That(problems, Has.Some.Contains("'mud' is not a ground painter"));
            Assert.That(problems, Has.Some.Contains("'dragon' is not wildlife"));
            Assert.That(problems, Has.Some.Contains("'castle' is not a backdrop generator"));
        });
    }

    [Test]
    public void ABackdropsParts_AreHeldToTheSameRulesAsAPropsParts()
    {
        var bad = Good with { Backdrop = new LookBackdrop([new PropPart("box", [0, 1, 2], "nope")]) };

        Assert.That(bad.Problems("loft"), Has.Some.Contains("backdrop part 1"));
    }

    private static readonly PropPart Sign = new("box", [0, 1, 5], "#f2b632", Width: 2, Height: 1, Depth: 0.1);

    private static readonly PropPart Ball = new("ball", [0, 1, 4.9], "#ffffff", Diameter: 0.5);

    private static readonly PropPart Puck = new("cylinder", [0, 1, 4.9], "#23232b", Diameter: 0.5, Height: 0.2);

    [Test]
    public void ABackdropsSeason_IsKept_AndALookFromBeforeSeasonsHasNone()
    {
        var look = Good with { Backdrop = new LookBackdrop([Sign, Ball], Seasons: [new LookSeason("frozen", [new LookPartAt("ball", [0, 1, 4.9])], [Puck])]) };
        var kept = System.Text.Json.JsonSerializer.Deserialize<RoomLook>(System.Text.Json.JsonSerializer.Serialize(look))!.Backdrop.Seasons!.Single();

        Assert.Multiple(() =>
        {
            Assert.That(look.Problems("loft"), Is.Empty);
            Assert.That(kept.Look, Is.EqualTo("frozen"));
            Assert.That(kept.Removes.Single().Names(Ball), Is.True);
            Assert.That(kept.Removes.Single().Names(Sign), Is.False);
            Assert.That(kept.Adds.Single().Colour, Is.EqualTo(Puck.Colour));
            Assert.That(System.Text.Json.JsonSerializer.Deserialize<RoomLook>("""{"Sky":"#bfe3f2","FloorColour":"#9fd38a","WallColour":"#cfc2a8","Backdrop":{"Parts":[]}}""")!.Backdrop.Seasons, Is.Null);
        });
    }

    [Test]
    public void ABackdropsSeason_NamesALookOnce_RemovesOnlyWhatIsThere_AndAddsSoundParts()
    {
        static IReadOnlyList<string> ProblemsOf(params LookSeason[] seasons) => (Good with { Backdrop = new LookBackdrop([Sign, Ball], Seasons: seasons) }).Problems("loft");
        var frozen = new LookSeason("frozen", [], [Puck]);

        Assert.Multiple(() =>
        {
            Assert.That(ProblemsOf(frozen), Is.Empty);
            Assert.That(ProblemsOf(frozen, frozen), Has.Some.Contains("more than one season for the look 'frozen'"));
            Assert.That(ProblemsOf(frozen with { Look = " " }), Has.Some.Contains("names a look"));
            Assert.That(ProblemsOf(frozen with { Adds = null! }), Has.Some.Contains("lists what it removes and adds"));
            Assert.That(ProblemsOf(frozen with { Removes = [new LookPartAt("ball", [0, 1, 5])] }), Has.Some.Contains("removes a ball at 0, 1, 5"));
            Assert.That(ProblemsOf(frozen with { Adds = [Puck with { Colour = "nope" }] }), Has.Some.Contains("its season 'frozen', part 1"));
        });
    }

    [Test]
    public void ABackdropsSeason_WithNothingWhereAnEntryBelongs_IsRefusedInWords()
    {
        static IReadOnlyList<string> ProblemsOf(params LookSeason[] seasons) => (Good with { Backdrop = new LookBackdrop([Sign, Ball], Seasons: seasons) }).Problems("loft");
        var frozen = new LookSeason("frozen", [], [Puck]);

        Assert.Multiple(() =>
        {
            Assert.That(ProblemsOf(null!, null!), Has.Some.Contains("names a look, and lists what it removes and adds"));
            Assert.That(ProblemsOf(frozen with { Look = null! }), Has.Some.Contains("names a look"));
            Assert.That(ProblemsOf(frozen with { Removes = null! }), Has.Some.Contains("lists what it removes and adds"));
            Assert.That(ProblemsOf(frozen with { Removes = [null!] }), Has.Some.Contains("removes parts by their shape and where their middle is"));
            Assert.That(ProblemsOf(frozen with { Removes = [new LookPartAt("ball", null!)] }), Has.Some.Contains("removes parts by their shape and where their middle is"));
            Assert.That(ProblemsOf(frozen with { Adds = [null!] }), Has.Some.Contains("part 1: there is nothing there"));
        });
    }

    [Test]
    public void ABackdropsSeason_IsForASeasonalLookThereIs()
    {
        var look = Good with { Backdrop = new LookBackdrop([Sign, Ball], Seasons: [new LookSeason("frozen", [], [Puck])]) };

        Assert.Multiple(() =>
        {
            Assert.That(look.Problems("loft", LookNames.BuiltIn with { Variants = ["dusk", "frozen"] }), Is.Empty);
            Assert.That(look.Problems("loft", LookNames.BuiltIn with { Variants = ["dusk"] }), Has.Some.Contains("its season 'frozen' is for a look that is not one of (dusk)"));
        });
    }

    [Test]
    public void AKeptLook_IsCheckedWhenItIsMadeAndWhenItIsReplaced()
    {
        var entry = RoomLookEntry.Of("loft", Good, Now);

        Assert.Multiple(() =>
        {
            Assert.That(entry.Look, Is.EqualTo(Good));
            Assert.That(() => entry.Replace(Good with { WallColour = "x" }, Now), Throws.TypeOf<DomainException>());
            Assert.That(entry.Look, Is.EqualTo(Good), "a refused look changes nothing");
            Assert.That(() => RoomLookEntry.Of("loft", Good with { Sky = "x" }, Now), Throws.TypeOf<DomainException>());
        });
    }

    [Test]
    public void AVariantFloor_NamesAFloorPainterTheEntryKnows_LikeALooksFloor()
    {
        var floor = new LookPaint("rink-ice", "#d9f0fa");
        var known = LookNames.BuiltIn.With([(PaintSurfaces.Floor, "rink-ice")], []);

        Assert.Multiple(() =>
        {
            Assert.That(() => LookVariantEntry.Of("frozen", new LookVariant("#112233", "#445566", floor), Now), Throws.TypeOf<DomainException>(), "unknown to the built-in names");
            Assert.That(() => LookVariantEntry.Of("frozen", new LookVariant("#112233", "#445566", new LookPaint("brick")), Now, known), Throws.TypeOf<DomainException>());
            Assert.That(LookVariantEntry.Of("frozen", new LookVariant("#112233", "#445566", floor), Now, known).ToVariant().Floor, Is.EqualTo(floor));
            Assert.That(LookVariantEntry.Of("frozen", new LookVariant("#112233", "#445566", new LookPaint("tiles")), Now).Floor?.Painter, Is.EqualTo("tiles"));
        });
    }

    [Test]
    public void AVariant_NeedsANameAndTwoColours()
    {
        Assert.Multiple(() =>
        {
            Assert.That(new LookVariant("#112233", "#445566").Problems("spring"), Is.Empty);
            Assert.That(new LookVariant("#112233", "#445566").Problems("Bad Name"), Has.Count.EqualTo(1));
            Assert.That(new LookVariant("#112", "#445566").Problems("spring"), Has.Count.EqualTo(1));
            Assert.That(() => LookVariantEntry.Of("spring", new LookVariant("#112233", "nope"), Now), Throws.TypeOf<DomainException>());
            Assert.That(LookVariantEntry.Of("spring", new LookVariant("#112233", "#445566"), Now).ToVariant(), Is.EqualTo(new LookVariant("#112233", "#445566")));
        });
    }
}
