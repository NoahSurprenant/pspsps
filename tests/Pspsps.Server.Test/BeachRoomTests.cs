using System.Text.Json;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>The Beach as rebuilt to its reference: a great lighthouse on its rock island, two deck chairs under a striped umbrella, and one sea round it.</summary>
public sealed class BeachRoomTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private static readonly string[] NewKinds =
    [
        PropKinds.Beach2Lighthouse, PropKinds.Beach2DeckChair, PropKinds.Beach2Umbrella, PropKinds.Beach2CrateStack, PropKinds.Beach2Crate,
        PropKinds.Beach2Buoy, PropKinds.Beach2NetPile, PropKinds.Beach2Anchor,
    ];

    private static readonly string[] Waters = ["#d7f1f7", "#4fb3d9", "#28a2d1", "#8fd3ee"];

    private static RoomLayout Layout => Content.RoomList.Single(room => room.Id == "beach").Layout;

    private static IReadOnlyList<PropPart> Backdrop => Content.AllLooks.Single(look => look.Id == "beach").Look.Backdrop.Parts;

    [Test]
    public void TheBeach_HasItsGreatLighthouseTwoChairsAndAnUmbrella()
    {
        var kinds = Layout.Props.Select(prop => prop.Kind).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(kinds, Is.SupersetOf(NewKinds));
            Assert.That(Layout.Props.Single(prop => prop.Kind == PropKinds.Beach2Lighthouse).Radius, Is.GreaterThanOrEqualTo(5));
            Assert.That(kinds.Count(kind => kind == PropKinds.Beach2DeckChair), Is.EqualTo(2));
            Assert.That(kinds.Count(kind => kind == PropKinds.Beach2Umbrella), Is.EqualTo(1));
        });
    }

    [Test]
    public void TheBeachsNewDesigns_AreTheSameInBothFiles_AndDrawInsideTheirSizes()
    {
        var starting = PropDesignSeeder.Starting().ToDictionary(d => d.Kind);
        static string Text<T>(T value) => JsonSerializer.Serialize(value, ContentFile.Json);

        Assert.Multiple(() =>
        {
            foreach (var kind in NewKinds)
            {
                var drafted = Content.PropDesignList.Single(d => d.Kind == kind);
                Assert.That(starting.ContainsKey(kind), Is.True, kind);
                Assert.That(Text(drafted.Parts), Is.EqualTo(Text(starting[kind].Parts)), kind);
                Assert.That(drafted.Size, Is.EqualTo(starting[kind].Size), kind);
                foreach (var (part, index) in drafted.Parts.Select((p, i) => (p, i)))
                {
                    Assert.That(ReachOf(part), Is.LessThanOrEqualTo(drafted.Size + 1e-6), $"{kind}, part {index + 1}");
                }
            }
        });
    }

    [Test]
    public void TheBeach_IsOneRoundedLobe_WithAnOpenMiddleAndTheLighthouseOnItsKnoll()
    {
        var painter = Content.PainterList.Single(p => p.Id == "shore-beach");
        var lighthouse = Layout.Props.Single(prop => prop.Kind == PropKinds.Beach2Lighthouse).Spot;
        var middle = Layout.Props.Where(prop => Math.Abs(prop.Spot.X) < 8 && prop.Spot.Z is > -5 and < 3.5).Select(prop => prop.Kind).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(painter.Steps.Count(step => step.Op == "ellipse"), Is.GreaterThanOrEqualTo(8), "the shore is drawn with ovals, not a staircase of rectangles");
            Assert.That(painter.Steps.Any(step => step.Op == "rect" && step.Colour == "#a77c4f" && step.Y > 12), Is.False, "no pier deck at the bottom");
            Assert.That(lighthouse.X, Is.LessThan(-10));
            Assert.That(lighthouse.Z, Is.GreaterThan(5));
            Assert.That(middle.Except(new[] { "beach2-deck-chair", "beach2-umbrella", "field-sandcastle-small", "field-bucket" }), Is.Empty);
            Assert.That(Layout.Props.Any(prop => prop.Kind == "field-lifeguard-chair" && prop.Spot.Z < 0 && Math.Abs(prop.Spot.X) < 8), Is.False, "the tip is clear");
        });
    }

    [Test]
    public void TheBeach_Is40By24_AndPlacedAtMinus6Minus7()
    {
        Assert.Multiple(() =>
        {
            Assert.That((Layout.Width, Layout.Depth), Is.EqualTo((40.0, 24.0)));
            Assert.That(Layout.Place, Is.EqualTo(new WorldPlace(-6, -7)));
        });
    }

    [Test]
    public void TheBoardwalkToTheDock_IsStillThere_AndNothingIsLaidNorthOfTheFloor()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Backdrop.Count(part => part.Colour is "#a77c4f" or "#c9a06a" && part.At[0] > 20 && Math.Abs(part.At[2] - 9) < 1e-6), Is.EqualTo(7), "the planks");
            Assert.That(Backdrop.Count(part => part.Colour == "#7a5a44" && part.At[0] > 20 && (Math.Abs(part.At[2] - 7.3) < 1e-6 || Math.Abs(part.At[2] - 10.7) < 1e-6)), Is.EqualTo(8), "the posts");
            // Only the sea reaches north: anything else of ours there is the Scratching Peaks' ground.
            Assert.That(Backdrop.Where(part => part.At[2] > 12 && part.Colour != "#28a2d1"), Is.Empty);
            Assert.That(BackdropClearance.LowPartsOverTheFloor("beach", Layout, Backdrop), Is.Empty);
        });
    }

    [Test]
    public void TheBeachsPaintedFloor_UsesOnlyTheOneSeasColours()
    {
        var painter = Content.PainterList.Single(p => p.Id == "shore-beach");
        var text = JsonSerializer.Serialize(painter, ContentFile.Json);

        Assert.Multiple(() =>
        {
            Assert.That(text, Does.Contain("#d7f1f7").And.Contain("#4fb3d9"));

            // Any other colour that is more blue than red would be a fourth water.
            var blues = System.Text.RegularExpressions.Regex.Matches(text, "#[0-9a-f]{6}").Select(m => m.Value)
                .Where(colour => Convert.ToInt32(colour[5..7], 16) > Convert.ToInt32(colour[1..3], 16));
            Assert.That(blues.Except(Waters), Is.Empty);
        });
    }

    private static double ReachOf(PropPart part)
    {
        var tilted = part.Turn is { Length: > 0 } turn && (turn[0] != 0 || (turn.Length > 2 && turn[2] != 0));
        var (width, height, depth, diameter) = (part.Width ?? 0, part.Height ?? 0, part.Depth ?? 0, part.Diameter ?? 0);
        var reach = part.Shape switch
        {
            "box" => tilted ? Math.Sqrt((width * width) + (height * height) + (depth * depth)) / 2 : Math.Sqrt((width * width) + (depth * depth)) / 2,
            "cylinder" => tilted ? Math.Sqrt((diameter * diameter) + (height * height)) / 2 : diameter / 2,
            _ => diameter / 2,
        };
        var outline = part.Outlined == false ? 0 : 0.05;
        return Math.Sqrt((part.At[0] * part.At[0]) + (part.At[2] * part.At[2])) + reach + outline;
    }
}
