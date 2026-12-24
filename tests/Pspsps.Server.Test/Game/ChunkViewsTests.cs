using Pspsps.Domain;
using Pspsps.Domain.Rooms;
using Pspsps.Server.Game;

namespace Pspsps.Server.Test.Game;

public sealed class ChunkViewsTests
{
    [Test]
    public void ARoomsPath_IsSentAsAStripInMetresFromItsMiddle_AndARoomWithNoneSendsNone()
    {
        var west = new RoomDefinition("west", "West", 20, 20, new Position(0, 0), 10)
        {
            Place = new WorldPlace(0, 0),
            Paths = [new RoomPath(RoomEdge.North, 4, 2, 10), new RoomPath(RoomEdge.West, -2, 2, 6)],
        };
        var east = new RoomDefinition("east", "East", 20, 20, new Position(0, 0), 10) { Place = new WorldPlace(10, 0) };

        var chunks = ChunkViews.Of([west, east]);

        Assert.Multiple(() =>
        {
            Assert.That(chunks.Single(chunk => chunk.RoomId == "west").Paths, Is.EqualTo(new[] { new PathView(4, 15, 2, 10), new PathView(-13, -2, 6, 2) }));
            Assert.That(chunks.Single(chunk => chunk.RoomId == "east").Paths, Is.Null);
        });
    }

    [Test]
    public void ARoomsTerraces_AreSentInMetresFromItsMiddle_AndARoomWithNoneSendsNone()
    {
        var raised = new RoomDefinition("raised", "Raised", 20, 20, new Position(0, 0), 10)
        {
            Place = new WorldPlace(0, 0),
            Terraces = [new RoomTerrace(1, -2, 8, 6, 0.5)],
        };
        var flat = new RoomDefinition("flat", "Flat", 20, 20, new Position(0, 0), 10) { Place = new WorldPlace(10, 0) };

        var chunks = ChunkViews.Of([raised, flat]);

        Assert.Multiple(() =>
        {
            Assert.That(chunks.Single(chunk => chunk.RoomId == "raised").Terraces, Is.EqualTo(new[] { new TerraceView(1, -2, 8, 6, 0.5) }));
            Assert.That(chunks.Single(chunk => chunk.RoomId == "flat").Terraces, Is.Null);
        });
    }

    [Test]
    public void ATerracesSurface_IsSentToTheBrowser()
    {
        var peak = new RoomDefinition("peak", "Peak", 20, 20, new Position(0, 0), 10)
        {
            Place = new WorldPlace(0, 0),
            Terraces = [new RoomTerrace(1, -2, 8, 6, 9, Slope: "north", Base: 3, Surface: "mountain")],
        };

        Assert.That(ChunkViews.Of([peak]).Single().Terraces!.Single().Surface, Is.EqualTo("mountain"));
    }

    [Test]
    public void EveryPlacedRoom_IsDrawnAtItsWorldSpot_WithItsDoorsNamed_AndARoomOffTheMapIsLeftOut()
    {
        var west = new RoomDefinition("west", "West", 20, 20, new Position(0, 0), 10) { Place = new WorldPlace(0, 0) }
            .WithDoors(("in", RoomEdge.South, 0, "hall", "out"));
        var east = new RoomDefinition("east", "East", 20, 20, new Position(0, 0), 10) { Place = new WorldPlace(10, 0) };
        var hall = new RoomDefinition("hall", "The Hall", 8, 8, new Position(0, 0), 5);

        var chunks = ChunkViews.Of([west, east, hall]);

        Assert.Multiple(() =>
        {
            Assert.That(chunks.Select(chunk => chunk.RoomId), Is.EquivalentTo(new[] { "west", "east" }));
            var drawn = chunks.Single(chunk => chunk.RoomId == "east");
            Assert.That((drawn.X, drawn.Z), Is.EqualTo((30d, 10d)), "its middle, in world metres");
            Assert.That(chunks.Single(chunk => chunk.RoomId == "west").Doors.Single().ToRoomName, Is.EqualTo("The Hall"));
        });
    }

    /// <summary>
    /// A room off the map is drawn alone, from its own snapshot, not a chunk: its terraces go with it, as a chunk's do
    /// (the Wildpaw Glade's feast table stands up on its round plateau), and a room with none sends none.
    /// </summary>
    [Test]
    public void ATerraceView_IsMadeFromARoomsTerraces_AsTheyAre_AndNoneSendsNone() =>
        Assert.Multiple(() =>
        {
            Assert.That(TerraceView.From([new RoomTerrace(0.5, 2.2, 17, 9.6, 0.45, "#9fd07a", Round: true)]), Is.EqualTo(new[] { new TerraceView(0.5, 2.2, 17, 9.6, 0.45, "#9fd07a", Round: true) }));
            Assert.That(TerraceView.From([new RoomTerrace(1, -2, 8, 6, 9, Slope: "north", Base: 3, Surface: "mountain")]), Is.EqualTo(new[] { new TerraceView(1, -2, 8, 6, 9, Slope: "north", Base: 3, Surface: "mountain") }));
            Assert.That(TerraceView.From([]), Is.Null);
        });
}
