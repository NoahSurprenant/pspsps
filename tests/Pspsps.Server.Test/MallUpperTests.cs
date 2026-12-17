using System.Text.Json;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The Mall's upper level: the gallery the hall's walls show above its balcony, reached by the hall's two escalators, which
/// are now doors drawn as the escalators they were. Its shops are decoration (they sell nothing); the hall keeps its look.
/// </summary>
public sealed class MallUpperTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Hall = "mall";
    private const string Upper = "mall-upper";

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    private static RoomDefinition Room(string id) => Layout(id).ToDefinition(id);

    private static readonly string[] NewKinds =
    [
        PropKinds.MallEscalatorUp, PropKinds.MallTreeIsland, PropKinds.MallToyShelf, PropKinds.MallPetShelf,
        PropKinds.MallFlowerStand, PropKinds.MallTreatCart, PropKinds.MallDirectory,
    ];

    [TestCase(Hall, "mall-upper-west", Upper, "mall-west")]
    [TestCase(Hall, "mall-upper-east", Upper, "mall-east")]
    [TestCase(Upper, "mall-west", Hall, "mall-upper-west")]
    [TestCase(Upper, "mall-east", Hall, "mall-upper-east")]
    public void EachEscalator_LeadsToTheOtherEndOfItself_AndBack(string room, string door, string toRoom, string toDoor)
    {
        var there = Layout(room).Doors.Single(d => d.Id == door);
        var back = Layout(toRoom).Doors.Single(d => d.Id == toDoor);

        Assert.Multiple(() =>
        {
            Assert.That((there.ToRoom, there.ToDoor), Is.EqualTo((toRoom, toDoor)));
            Assert.That((back.ToRoom, back.ToDoor), Is.EqualTo((room, door)));
            Assert.That(there.Offset, Is.EqualTo(back.Offset), "the same escalator, so the same place across");
        });
    }

    [Test]
    public void TheUpperLevel_IsIndoors_AndNotOnTheIslandMap() =>
        Assert.Multiple(() =>
        {
            Assert.That(Layout(Upper).Place, Is.Null);
            Assert.That(Look(Upper).OpenLandscape, Is.Not.True);
            Assert.That(IslandMap.Places.Select(place => place.Room), Does.Not.Contain(Upper));
        });

    [TestCase(Upper)]
    [TestCase(Hall)]
    public void ACat_CanWalkFromTheSpawnToEveryDoorAndBack(string id) =>
        Assert.That(RoomFloor.Problems(Room(id)), Is.Empty);

    [TestCase(Upper)]
    [TestCase(Hall)]
    public void TheProps_KeepThePlacementRules(string id) =>
        Assert.That(PropPlacement.Problems(Room(id)), Is.Empty);

    [TestCase(Upper)]
    [TestCase(Hall)]
    public void TheBackdrop_KeepsClearOfTheWalksAndTheProps(string id) =>
        Assert.That(BackdropClearance.Problems(id, Layout(id), Look(id).Backdrop.Parts), Is.Empty);

    [Test]
    public void TheUpperLevel_HasNothingLowOverItsFloorOrInItsBackWall() =>
        Assert.Multiple(() =>
        {
            Assert.That(BackdropClearance.LowPartsOverTheFloor(Upper, Layout(Upper), Look(Upper).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.InsideTheBackWall(Upper, Layout(Upper), Look(Upper).Backdrop.Parts), Is.Empty);
            Assert.That(BackdropClearance.InsideProps(Upper, Layout(Upper), Look(Upper).Backdrop.Parts), Is.Empty);
        });

    [Test]
    public void TheUpperLevel_IsALongWideGallery_AsRichlyDecoratedAsTheHall()
    {
        var look = Look(Upper);

        Assert.Multiple(() =>
        {
            Assert.That((Layout(Upper).Width, Layout(Upper).Depth), Is.EqualTo((28.0, 10.0)));
            Assert.That(look.Backdrop.Parts, Has.Count.GreaterThanOrEqualTo(100), "its scenery is thin");
            Assert.That(Layout(Upper).Props, Has.Count.GreaterThanOrEqualTo(20), "it has little in it");
            Assert.That(Content.PainterList.Any(p => p.Id == look.Floor?.Painter && p.Surface == PaintSurfaces.Floor), Is.True, "its tiled floor has a painter of its own in the file");
            Assert.That(Content.PainterList.Any(p => p.Id == look.Wall?.Painter && p.Surface == PaintSurfaces.Wall), Is.True, "its shopfronts have a painter of their own in the file");
        });
    }

    /// <summary>Five shopfronts along the back wall, each in its own colour (the hall's shop colours), with a fascia, a sign and an awning over the cats' heads.</summary>
    [Test]
    public void TheUpperLevel_HasFiveShopfronts_InTheHallsShopColours()
    {
        string[] shops = ["#ff8a1f", "#f0409a", "#2fb04a", "#e0323a", "#2f6fd6"];
        var parts = Look(Upper).Backdrop.Parts;
        var backWall = Layout(Upper).Depth / 2;

        Assert.Multiple(() =>
        {
            foreach (var colour in shops)
            {
                var front = parts.Where(part => part.Colour == colour && part.At[2] > backWall - 1.5).ToList();
                Assert.That(front.Count(part => part.Shape == "box" && part.Width >= 4), Is.EqualTo(1), $"{colour}: one fascia across the shop");
                Assert.That(front.Count(part => part.Turn is { Length: 3 } turn && turn[0] != 0), Is.GreaterThanOrEqualTo(4), $"{colour}: a striped, sloping awning");
            }

            Assert.That(parts.Any(part => part.Colour == "#a8dcf5" && part.At[1] >= 4 && part.At[2] > backWall), Is.True, "a skylight of glass over the back wall");
        });
    }

    /// <summary>What the gallery was asked to have: shop displays (dress forms, hats, flowers, toys, pet supplies), a planter island with its tree and seats, a directory, a treat cart, benches, planters and the hall's pillars.</summary>
    [Test]
    public void TheUpperLevel_HasShopDisplays_AnIsland_ADirectory_ATreatCart_BenchesAndPillars()
    {
        var kinds = Layout(Upper).Props.Select(prop => prop.Kind).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(kinds, Is.SupersetOf(new[]
            {
                PropKinds.BoutiqueMannequin, PropKinds.HatShelf, PropKinds.MallFlowerStand, PropKinds.MallToyShelf, PropKinds.MallPetShelf,
                PropKinds.MallTreeIsland, PropKinds.MallDirectory, PropKinds.MallTreatCart, PropKinds.Bench, PropKinds.MallPlanter,
            }));
            Assert.That(kinds.Count(kind => kind == PropKinds.Mall2Column), Is.GreaterThanOrEqualTo(4), "pillars like the hall's between the shops");
            Assert.That(Layout(Upper).Props.Where(prop => prop.Kind == PropKinds.MallTreeIsland).Select(prop => Math.Abs(prop.Spot.X)), Has.All.LessThan(1), "the island is in the middle");
        });
    }

    [Test]
    public void TheShops_SellNothing_TheCataloguesStayInTheHall() =>
        Assert.Multiple(() =>
        {
            Assert.That(Room(Upper).HasCatalogue, Is.False);
            Assert.That(Room(Hall).Props.Count(prop => prop.Kind == PropKinds.CatalogueStand), Is.EqualTo(2));
        });

    /// <summary>
    /// The hall's two escalators are its doors up: each drawn as the escalator it was (the prop placed at 2.4 of its 2.15, as
    /// a door at its foot), at the same place, and cats still walk round them, not through.
    /// </summary>
    [Test]
    public void TheHallsEscalators_AreNowItsDoorsUp_DrawnAsTheyWereWhereTheyStood()
    {
        var hall = Room(Hall);
        var ups = hall.Doors.Where(door => door.ToRoom == Upper).OrderBy(door => door.Spot.X).ToList();
        var old = Content.PropDesignList.Single(d => d.Kind == PropKinds.Mall2Escalator);
        var drawn = Content.PropDesignList.Single(d => d.Kind == PropKinds.MallEscalatorUp);
        var scale = (2.4 - PropDesign.OutlineWidth) / (old.Size - PropDesign.OutlineWidth);

        Assert.Multiple(() =>
        {
            Assert.That(hall.Props.Select(prop => prop.Kind), Has.None.EqualTo(PropKinds.Mall2Escalator), "no escalator left as a prop that leads nowhere");
            Assert.That(ups.Select(door => door.Spot.X), Is.EqualTo(new[] { -4.8, 4.8 }));
            Assert.That(ups.Select(door => (door.Edge, door.Hatch?.Kind, door.Stairs)), Has.All.EqualTo(((RoomEdge?)RoomEdge.North, PropKinds.MallEscalatorUp, true)));
            Assert.That(drawn.Parts, Has.Count.EqualTo(old.Parts.Count));
            foreach (var door in ups)
            {
                Assert.That(RoomFloor.Walks(hall, new Position(door.Spot.X, 2.65)), Is.False, "cats walk round the escalator, not through it");
                Assert.That(RoomFloor.Walks(hall, door.Spot), Is.True, "a cat steps on at its foot");
            }

            for (var i = 0; i < old.Parts.Count; i++)
            {
                var (was, now) = (old.Parts[i], drawn.Parts[i]);
                var middle = 2.65 - ups[0].Spot.Z;
                Assert.That(now.At, Is.EqualTo(new[] { was.At[0] * scale, was.At[1] * scale, (was.At[2] * scale) + middle }).Within(0.002), $"part {i + 1} stands where it stood");
                Assert.That(now.Width ?? now.Diameter, Is.EqualTo((was.Width ?? was.Diameter) * scale).Within(0.002), $"part {i + 1} is as big as it was");
                Assert.That(now.Colour, Is.EqualTo(was.Colour));
            }
        });
    }

    /// <summary>Up here the escalators' tops are scenery past the open front (as the Dance Lounge's stairs down are), each a stairs door on its landing.</summary>
    [Test]
    public void TheUpperLevelsEscalators_ComeUpAtItsOpenFront_WhereTheHallsGoUp()
    {
        var downs = Room(Upper).Doors.OrderBy(door => door.Spot.X).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(downs.Select(door => door.ToRoom), Has.All.EqualTo(Hall));
            Assert.That(downs.Select(door => door.Spot.X), Is.EqualTo(new[] { -4.8, 4.8 }));
            Assert.That(downs.Select(door => (door.Edge, door.Hatch, door.Stairs)), Has.All.EqualTo(((RoomEdge?)RoomEdge.South, (DoorHatch?)null, true)));
            Assert.That(Look(Upper).Backdrop.Parts.Count(part => part.Colour == "#e8c84a" && part.At[1] < 0 && part.At[2] < -Layout(Upper).Depth / 2), Is.GreaterThanOrEqualTo(16), "the escalators' steps, running down to the hall");
        });
    }

    /// <summary>A kind goes in both files, drawn the same, and inside the circle placement keeps clear.</summary>
    [Test]
    public void TheNewDesigns_AreInBothFiles_AndDrawInsideTheirSize()
    {
        var starting = PropDesignSeeder.Starting().ToDictionary(d => d.Kind);
        static string Text<T>(T value) => JsonSerializer.Serialize(value, ContentFile.Json);

        Assert.Multiple(() =>
        {
            foreach (var kind in NewKinds)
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
                Assert.That(drafted.Parts.Select(ReachOf), Has.All.LessThanOrEqualTo(drafted.Size + 1e-6), kind);
                Assert.That(Layout(Upper).Props.Where(prop => prop.Kind == kind).Select(prop => prop.Radius), Has.All.EqualTo(drafted.Size), $"{kind} is placed at its own size");
            }
        });
    }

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
