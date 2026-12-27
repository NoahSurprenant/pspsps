using System.Text.Json;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;

namespace Pspsps.Server.Test;

/// <summary>
/// The frog furniture's designs (<see cref="ShopItem.ForPets"/>): each in both files and drawn the same, standing on the
/// floor with no part held up by nothing, and inside the size it is drawn at.
/// </summary>
public sealed class FrogFurnitureDesignTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private static IEnumerable<string> Kinds => ShopCatalog.All.Where(item => item.ForPets).Select(item => item.Id);

    [Test]
    public void ThereAreSixteenPieces_EachAKindOfProp() =>
        Assert.That(Kinds.ToList(), Has.Count.EqualTo(16).And.All.Matches<string>(PropKinds.All.Contains));

    [Test]
    public void EachDesign_IsInBothFiles_DrawnTheSame()
    {
        var starting = PropDesignSeeder.Starting().ToDictionary(d => d.Kind);
        static string Text<T>(T value) => JsonSerializer.Serialize(value, ContentFile.Json);

        Assert.Multiple(() =>
        {
            foreach (var kind in Kinds)
            {
                var drafted = Content.PropDesignList.SingleOrDefault(d => d.Kind == kind);
                Assert.That(drafted, Is.Not.Null, kind);
                Assert.That(starting.ContainsKey(kind), Is.True, kind);
                if (drafted is null || !starting.ContainsKey(kind))
                {
                    continue;
                }

                Assert.That(drafted.Size, Is.EqualTo(starting[kind].Size), kind);
                Assert.That(Text(drafted.Parts), Is.EqualTo(Text(starting[kind].Parts)), kind);
            }
        });
    }

    [Test]
    public void EachDesign_StandsOnTheFloor_WithNoPartFloating() =>
        Assert.Multiple(() =>
        {
            foreach (var kind in Kinds)
            {
                var boxes = Content.PropDesignList.Single(d => d.Kind == kind).Parts.Select(BackdropClearance.Box).ToList();
                Assert.That(boxes.Min(box => box.Y0), Is.InRange(-0.02, 0.02), kind);
                Assert.That(Floating(boxes), Is.Empty, $"{kind}: parts held up by nothing");
            }
        });

    [Test]
    public void EachDesign_DrawsInsideItsSize() =>
        Assert.Multiple(() =>
        {
            foreach (var kind in Kinds)
            {
                var design = Content.PropDesignList.Single(d => d.Kind == kind);
                Assert.That(design.Parts.Select(ReachOf), Has.All.LessThanOrEqualTo(design.Size + 1e-6), kind);
            }
        });

    // The parts (by number) not held up: neither on the ground nor touching, part by part, one that is.
    private static IEnumerable<int> Floating(List<(double X0, double X1, double Y0, double Y1, double Z0, double Z1)> boxes)
    {
        const double Touch = 0.02;
        var held = boxes.Select(box => box.Y0 <= Touch).ToArray();
        for (var grew = true; grew;)
        {
            grew = false;
            for (var i = 0; i < boxes.Count; i++)
            {
                var a = boxes[i];
                if (!held[i] && boxes.Where((_, j) => held[j]).Any(b => a.X0 <= b.X1 + Touch && b.X0 <= a.X1 + Touch && a.Y0 <= b.Y1 + Touch && b.Y0 <= a.Y1 + Touch && a.Z0 <= b.Z1 + Touch && b.Z0 <= a.Z1 + Touch))
                {
                    held[i] = grew = true;
                }
            }
        }

        return Enumerable.Range(0, boxes.Count).Where(i => !held[i]).Select(i => i + 1);
    }

    // How far across the floor a part reaches from the design's middle, its outline included.
    private static double ReachOf(PropPart part)
    {
        var tilted = part.Turn is { Length: > 0 } turn && (turn[0] != 0 || (turn.Length > 2 && turn[2] != 0));
        var width = part.Width ?? 0;
        var height = part.Height ?? 0;
        var depth = part.Depth ?? 0;
        var diameter = part.Diameter ?? 0;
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
