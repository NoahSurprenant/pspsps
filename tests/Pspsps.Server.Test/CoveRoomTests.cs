using System.Text.Json;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>Sunny Cove as rebuilt to its reference: a lifeguard hut, stairs and a cliff behind the floor, a surf shack and a beach camp on it.</summary>
public sealed class CoveRoomTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private static readonly string[] NewKinds =
    [
        PropKinds.CoveHutSteps, PropKinds.CoveSurfboardRack, PropKinds.CoveTikiTable, PropKinds.CoveChest, PropKinds.CoveLampPost,
        PropKinds.CoveStarRock,
    ];

    private static RoomLayout Layout => Content.RoomList.Single(room => room.Id == "cove").Layout;

    private static IReadOnlyList<PropPart> Backdrop => Content.AllLooks.Single(look => look.Id == "cove").Look.Backdrop.Parts;

    [Test]
    public void TheCove_HasItsHutStepsTableBoardsAndCampOnTheFloor()
    {
        var kinds = Layout.Props.Select(prop => prop.Kind).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(kinds, Is.SupersetOf(NewKinds));
            Assert.That(kinds.Count(kind => kind == PropKinds.FieldLog), Is.EqualTo(3), "three logs round the bonfire");
            Assert.That(kinds.Count(kind => kind == PropKinds.FieldTowel), Is.EqualTo(2));
        });
    }

    [Test]
    public void TheCovesBackdrop_HasARedRoofedHutAndTwinklingLights_AndNothingLowOverTheFloorOrInTheBackWall()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Backdrop.Any(part => part.Colour == "#b8323a" && part.Width >= 11), Is.True, "the hut's roof");
            Assert.That(Backdrop.Count(part => part.Cycle is { Count: 4 } && part.At[1] > 2), Is.GreaterThanOrEqualTo(20), "the string of lights");
            Assert.That(BackdropClearance.LowPartsOverTheFloor("cove", Layout, Backdrop), Is.Empty);
            Assert.That(BackdropClearance.InsideTheBackWall("cove", Layout, Backdrop), Is.Empty);
        });
    }

    [Test]
    public void TheForestPathsWayIntoTheCove_IsOpen()
    {
        static bool InTheWay(double x, double z, double halfX, double halfZ) => x + halfX > -17 && x - halfX < -7 && z + halfZ > -1.8 && z - halfZ < 1.8;

        Assert.Multiple(() =>
        {
            Assert.That(Layout.Props.Where(p => InTheWay(p.Spot.X, p.Spot.Z, p.Radius - 0.001, p.Radius - 0.001)), Is.Empty);
            Assert.That(Backdrop.Where(part => part.At[1] + ((part.Height ?? part.Diameter ?? 0) / 2) > 0.3
                && InTheWay(part.At[0], part.At[2], (part.Width ?? part.Diameter ?? 0) / 2, (part.Depth ?? part.Diameter ?? 0) / 2)), Is.Empty);
        });
    }

    [Test]
    public void TheCovesNewDesigns_AreTheSameInTheFileAndTheStartingOnes()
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
            }
        });
    }
}
