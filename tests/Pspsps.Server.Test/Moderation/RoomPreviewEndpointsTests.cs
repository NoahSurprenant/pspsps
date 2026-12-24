using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;
using Pspsps.Server.Game;
using Pspsps.Server.Moderation;

namespace Pspsps.Server.Test.Moderation;

public sealed class RoomPreviewEndpointsTests
{
    /// <summary>
    /// A draft room off the map is previewed as the game draws it, alone from its own snapshot: with its terraces (the
    /// Wildpaw Glade's plateau) and the outlines of the ground cats walk on and what stands in their way.
    /// </summary>
    [Test]
    public void APreviewOfARoomOffTheMap_CarriesItsTerracesAndItsOutlines()
    {
        Position[] ground = [new(-5, -5), new(5, -5), new(5, 5), new(-5, 5)];
        Position[] rock = [new(1, 1), new(2, 1), new(2, 2)];
        var glade = new RoomDefinition("glade", "Glade", 12, 12, new Position(0, -3), 10)
        {
            Terraces = [new RoomTerrace(0, 1, 8, 6, 0.45, "#9fd07a", Round: true)],
            Walkable = [ground],
            Blocked = [rock],
        };

        var snapshot = RoomPreviewEndpoints.SnapshotOf(new RoomPreview(glade, [glade]));

        Assert.Multiple(() =>
        {
            Assert.That(snapshot.Chunks, Is.Null, "drawn alone, off the map");
            Assert.That(snapshot.Terraces, Is.EqualTo(new[] { new TerraceView(0, 1, 8, 6, 0.45, "#9fd07a", Round: true) }));
            Assert.That(snapshot.Walkable?.Single().Corners, Is.EqualTo(ground.Select(p => new PointView(p.X, p.Z))));
            Assert.That(snapshot.Blocked?.Single().Corners, Is.EqualTo(rock.Select(p => new PointView(p.X, p.Z))));
        });
    }
}
