using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

public sealed class RoomTerraceTests
{
    private static RoomDefinition Room(params RoomTerrace[] terraces) =>
        new("r", "R", 20, 20, new Position(0, 0), 10) { Place = new WorldPlace(0, 0), Terraces = terraces };

    [Test]
    public void ATerraceInsideTheFloor_IsFine_AndSurvivesTheLayoutRoundTrip()
    {
        var room = Room(new RoomTerrace(1, -2, 8, 6, 0.5));

        Assert.Multiple(() =>
        {
            Assert.That(RoomTerrace.Problems(room), Is.Empty);
            Assert.That(RoomLayout.Of(room).ToDefinition("r").Terraces, Is.EqualTo(room.Terraces));
            Assert.That(room.SameAs(room with { Terraces = [] }), Is.False, "a raised room is not the flat one");
        });
    }

    [TestCase(1, 0, 1, 6, 0.5, "is under 2 m across")]
    [TestCase(0, 0, 8, 6, 0, "is not between 0 and 3 m high")]
    [TestCase(0, 0, 8, 6, 3.5, "is not between 0 and 3 m high")]
    [TestCase(8, 0, 8, 6, 0.5, "reaches past the room's floor")]
    [TestCase(double.NaN, 0, 8, 6, 0.5, "has no size")]
    public void ABadTerrace_IsNamedWithItsProblem(double x, double z, double width, double depth, double height, string problem) =>
        Assert.That(RoomTerrace.Problems(Room(new RoomTerrace(x, z, width, depth, height))), Is.EqualTo(new[] { $"r/terrace 1: {problem}." }));

    [Test]
    public void ASlopedTerrace_IsFineAndKeepsItsSlopeThroughTheLayout()
    {
        var room = Room(new RoomTerrace(-6, 0, 8, 6, 1.5, Slope: "west"));

        Assert.Multiple(() =>
        {
            Assert.That(RoomTerrace.Problems(room), Is.Empty);
            Assert.That(RoomLayout.Of(room).ToDefinition("r").Terraces[0].Slope, Is.EqualTo("west"));
        });
    }

    [Test]
    public void AMountainsideRamp_MayClimbFromABaseToTwelveMetres_ButStepsStayUnderThree()
    {
        var steps = Room(new RoomTerrace(0, 0, 8, 6, 5));
        var ramp = Room(new RoomTerrace(0, 0, 8, 6, 9, Slope: "west", Base: 3));

        Assert.Multiple(() =>
        {
            Assert.That(RoomTerrace.Problems(ramp), Is.Empty);
            Assert.That(RoomLayout.Of(ramp).ToDefinition("r").Terraces[0].Base, Is.EqualTo(3));
            Assert.That(RoomTerrace.Problems(steps), Is.EqualTo(new[] { "r/terrace 1: is not between 0 and 3 m high." }));
        });
    }

    [Test]
    public void ABase_NeedsARampThatClimbsFromBelowItsHeight()
    {
        var flat = Room(new RoomTerrace(0, 0, 8, 6, 2, Base: 1));
        var over = Room(new RoomTerrace(0, 0, 8, 6, 2, Slope: "west", Base: 2));

        Assert.Multiple(() =>
        {
            Assert.That(RoomTerrace.Problems(flat).Count(), Is.EqualTo(1));
            Assert.That(RoomTerrace.Problems(over).Count(), Is.EqualTo(1));
        });
    }

    [Test]
    public void ASlopeToNowhere_IsNamedAsAProblem() =>
        Assert.That(RoomTerrace.Problems(Room(new RoomTerrace(0, 0, 8, 6, 0.5, Slope: "up"))), Is.EqualTo(new[] { "r/terrace 1: slopes toward up, which is not west, east, north or south." }));

    [TestCase("#5fd8f0", null, true)]
    [TestCase("cyan", null, false)]
    [TestCase("#5fd8f0", "west", false)]
    public void ItsLitEdge_IsAColour_AndForStepsAlone(string edge, string? slope, bool fine) =>
        Assert.That(RoomTerrace.Problems(Room(new RoomTerrace(0, 0, 8, 6, 0.5, Slope: slope, Edge: edge))),
            Is.EqualTo(fine ? [] : new[] { "r/terrace 1: its edge is a hex colour such as #5fd8f0, for steps and not a slope." }));

    [TestCase("mountain")]
    [TestCase("summit")]
    public void AMountainSurfaceOnARamp_IsFineAndIsKeptThroughTheLayout(string surface)
    {
        var room = Room(new RoomTerrace(0, 0, 8, 6, 9, Slope: "north", Base: 3, Surface: surface));

        Assert.Multiple(() =>
        {
            Assert.That(RoomTerrace.Problems(room), Is.Empty);
            Assert.That(RoomLayout.Of(room).ToDefinition("r").Terraces[0].Surface, Is.EqualTo(surface));
        });
    }

    [Test]
    public void AnUnknownSurface_IsNamedAsAProblem() =>
        Assert.That(RoomTerrace.Problems(Room(new RoomTerrace(0, 0, 8, 6, 2, Slope: "north", Surface: "lava"))),
            Is.EqualTo(new[] { "r/terrace 1: has the surface lava, which is not mountain or summit." }));

    [Test]
    public void ASurfaceOnSteps_IsNamedAsAProblem() =>
        Assert.That(RoomTerrace.Problems(Room(new RoomTerrace(0, 0, 8, 6, 0.5, Surface: "mountain"))),
            Is.EqualTo(new[] { "r/terrace 1: has a surface but no slope to carry it." }));

    /// <summary>A room off the world map sends its terraces in its own snapshot and is drawn with them (the Wildpaw Glade's plateau): it may have one.</summary>
    [Test]
    public void ARoomOffTheWorldMap_MayHaveATerrace() =>
        Assert.That(RoomTerrace.Problems(Room(new RoomTerrace(0, 0, 8, 6, 0.5)) with { Place = null }), Is.Empty);

    [Test]
    public void ALayoutWithNullTerraces_HasNone() =>
        Assert.That(RoomLayout.Of(Room()) with { Terraces = null! }, Has.Property(nameof(RoomLayout.Terraces)).Empty);
}
