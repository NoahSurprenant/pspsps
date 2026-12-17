using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>The Mall as rebuilt to its reference: a big central block of two escalators round a glass fountain, a balcony brought forward over the floor, strong shopfronts and a glass roof.</summary>
public sealed class MallRoomTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private static RoomLayout Layout => Content.RoomList.Single(room => room.Id == "mall").Layout;

    private static IReadOnlyList<PropPart> Backdrop => Content.AllLooks.Single(look => look.Id == "mall").Look.Backdrop.Parts;

    [Test]
    public void TheCentralBlock_IsBig_AndSitsWellForwardOfTheBackWall()
    {
        // The escalators are the doors up to the upper level now, each drawn as the escalator at its foot (MallUpperTests).
        var escalators = Layout.ToDefinition("mall").Doors.Where(door => door.Hatch?.Kind == PropKinds.MallEscalatorUp).ToList();
        var drawn = Content.PropDesignList.Single(d => d.Kind == PropKinds.MallEscalatorUp);
        var fountain = Layout.Props.Single(prop => prop.Kind == PropKinds.Mall3Fountain);

        Assert.Multiple(() =>
        {
            Assert.That(escalators, Has.Count.EqualTo(2));
            Assert.That(drawn.Parts.Max(part => part.At[2]) - drawn.Parts.Min(part => part.At[2]), Is.GreaterThanOrEqualTo(3.5), "long escalators");
            Assert.That(fountain.Radius, Is.GreaterThanOrEqualTo(1.95));
            Assert.That(escalators.Select(e => e.Spot.Z), Has.All.LessThanOrEqualTo(3));
            Assert.That(fountain.Spot.Z, Is.LessThanOrEqualTo(3.5));
        });
    }

    [Test]
    public void TheBalcony_ReachesFarOverTheFloor()
    {
        var frontOfTheBalcony = Backdrop.Where(part => part.Colour == "#e4ecf2").Min(part => part.At[2] - ((part.Depth ?? 0) / 2));

        Assert.That(frontOfTheBalcony, Is.LessThanOrEqualTo(2), "the balcony's front edge is in the middle of the floor, not against the back wall");
    }

    [Test]
    public void TheUpperLevel_HasFiveStrongShopColours_AndAGlassRoofBand()
    {
        string[] shops = ["#f0409a", "#ff8a1f", "#2fb04a", "#e0323a", "#2f6fd6"];
        var colours = Backdrop.Select(part => part.Colour).ToHashSet();

        Assert.Multiple(() =>
        {
            Assert.That(colours, Is.SupersetOf(shops));
            Assert.That(Backdrop.Any(part => part.Colour == "#a8dcf5" && part.Width >= 28 && part.At[1] >= 9), Is.True, "a skylight band spans the room at the top");
        });
    }
}
