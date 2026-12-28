using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>The Mall's hall: a big central block of two escalators round a glass fountain, a balcony brought forward over the floor, strong shopfronts and a glass roof; in front of them a curve of pale tiles, with three café tables on the right and clothes rails on the left.</summary>
public sealed class MallRoomTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private static RoomLayout Layout => Content.RoomList.Single(room => room.Id == "mall").Layout;

    private static IReadOnlyList<PropPart> Backdrop => Content.AllLooks.Single(look => look.Id == "mall").Look.Backdrop.Parts;

    [Test]
    public void TheCentralBlock_IsBig_AndSitsWellForwardOfTheBackWall()
    {
        // The escalators are the doors up to the upper level now, each drawn as the escalator at its foot (MallUpperTests).
        var escalators = Layout.ToDefinition("mall").Doors.Where(door => door.Hatch?.Kind == PropKinds.Mall4EscalatorUp).ToList();
        var drawn = Content.PropDesignList.Single(d => d.Kind == PropKinds.Mall4EscalatorUp);
        var fountain = Layout.Props.Single(prop => prop.Kind == PropKinds.Mall3Fountain);

        Assert.Multiple(() =>
        {
            Assert.That(escalators, Has.Count.EqualTo(2));
            Assert.That(drawn.Parts.Max(part => part.At[2]) - drawn.Parts.Min(part => part.At[2]), Is.GreaterThanOrEqualTo(3.1), "long escalators");
            Assert.That(fountain.Radius, Is.GreaterThanOrEqualTo(1.8));
            Assert.That(escalators.Select(e => e.Spot.Z), Has.All.LessThanOrEqualTo(3));
            Assert.That((Layout.Depth / 2) - fountain.Spot.Z, Is.GreaterThanOrEqualTo(3), "well forward of the back wall");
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
            Assert.That(Backdrop.Any(part => part.Colour == "#a8dcf5" && part.Width >= 28 && part.At[1] >= 8.5), Is.True, "a skylight band spans the room at the top");
        });
    }

    /// <summary>The front half is close and furnished large, right up to the front edge: tables of four chairs on the right, a full clothes rail on the left clear of the door's mat, and nothing in the way of the escalators.</summary>
    [Test]
    public void TheFrontHalf_IsFurnishedLarge_AndCatsGetToAllOfIt()
    {
        string[] tables = [PropKinds.Mall4TableFish, PropKinds.Mall4TableBurger, PropKinds.Mall4TableSoup];
        var room = Layout.ToDefinition("mall");
        var front = Layout.Props.Where(prop => prop.Spot.Z < 0).ToList();
        var rail = front.Single(prop => prop.Kind == PropKinds.Mall4ClothesRack);

        Assert.Multiple(() =>
        {
            Assert.That(Layout.Width, Is.LessThanOrEqualTo(18), "narrower, so what is in it is drawn larger");
            Assert.That(front.Where(prop => tables.Contains(prop.Kind)).Select(prop => prop.Kind), Is.EquivalentTo(tables), "each table once, each laid for its own meal");
            Assert.That(front.Where(prop => tables.Contains(prop.Kind)).Select(prop => (prop.Spot.X > 3, prop.Radius >= 1.8)), Has.All.EqualTo((true, true)));
            Assert.That(front.Count(prop => prop.Spot.Z - prop.Radius < (-Layout.Depth / 2) + 0.5), Is.GreaterThanOrEqualTo(4), "two tables, the rail and a catalogue come up to the front edge");
            Assert.That(rail.Radius, Is.GreaterThanOrEqualTo(2.1));
            Assert.That(rail.Spot.DistanceTo(room.Spawn) - rail.Radius, Is.GreaterThan(3), "it hides no cat that comes in");
            Assert.That(ShapedFloor.CutOff(room), Is.Empty);
            Assert.That(ShapedFloor.OutOfReach(room, Layout.Props.Where(prop => prop.Kind == PropKinds.CatalogueStand)), Is.Empty);
        });
    }
}
