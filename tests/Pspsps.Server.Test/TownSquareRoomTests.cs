using Pspsps.Application.Rooms;

namespace Pspsps.Server.Test;

/// <summary>Town Square as rebuilt to its reference: three shop fronts in an arc, each with its own door.</summary>
public sealed class TownSquareRoomTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    // How far each front stands out from its mesh's origin, in metres (client/scripts/blender/townSquare*.py).
    [TestCase("cafe", "town-square-coffee", 1.15)]
    [TestCase("night-club", "town-square-club", 0.86)]
    [TestCase("shop", "town-square-clothes", 1.15)]
    public void EachShopsDoor_IsRightBeforeItsOwnFront(string door, string model, double front)
    {
        var layout = Content.RoomList.Single(room => room.Id == "town-square").Layout;
        var shop = Content.AllLooks.Single(look => look.Id == "town-square").Look.Backdrop.Parts.Single(part => part.Model == model);
        var turn = shop.Turn?[1] ?? 0;

        // The mesh's door is in the middle of its front, which faces -z until it is turned.
        var doorX = shop.At[0] - (front * Math.Sin(turn));

        Assert.That(layout.Doors.Single(d => d.ToRoom == door).Offset, Is.EqualTo(doorX).Within(0.3));
    }
}
