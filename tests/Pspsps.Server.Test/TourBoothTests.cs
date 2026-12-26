using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Tours;

namespace Pspsps.Server.Test;

/// <summary>
/// Peakside Village's tour booth is where cats take the tour guide quiz (the hub asks the room for it: HasTourBooth), and a
/// tour guide can give a tour of every room of the island: each has its line.
/// </summary>
public sealed class TourBoothTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private static IEnumerable<RoomDefinition> Rooms => Content.RoomList.Select(room => room.Layout.ToDefinition(room.Id));

    [Test]
    public void OnlyPeaksideVillage_HasTheTourBooth()
    {
        Assert.That(Rooms.Where(room => room.HasTourBooth).Select(room => room.Id), Is.EqualTo(new[] { "peakside-village" }));
    }

    [Test]
    public void EveryRoomOfTheIsland_HasATourLine_AndNoLineIsForARoomThatIsntThere()
    {
        var ids = Content.RoomList.Select(room => room.Id).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(ids.Where(id => TourLines.For(id) is null), Is.Empty, "rooms without a tour line");
            Assert.That(TourLines.All.Keys.Except(ids), Is.Empty, "lines for rooms that aren't in the file");
            Assert.That(RoomCatalog.All.Select(room => room.Id).Where(id => TourLines.For(id) is null), Is.Empty, "a new database's rooms too");
        });
    }
}
