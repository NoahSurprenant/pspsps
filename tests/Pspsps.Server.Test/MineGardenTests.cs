using System.Text.Json;
using System.Text.Json.Nodes;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>
/// The Mine Shack has a community garden: a bed of five crops in rows of four in front of where cats arrive, a water tank
/// on a stand beside it that throws fill (its pipe runs to the sprinklers along the bed's back), and a shed its harvests go
/// to. Its bed is drawn at the crop's stage, its tank at the water's, its shed as full as the harvests made it. Nothing
/// else in the Mine Shack changed.
/// </summary>
public sealed class MineGardenTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private const string Mine = "mine";

    private static readonly string[] GardenKinds = [PropKinds.GardenBed, PropKinds.GardenTank, PropKinds.GardenShed];

    private static RoomDefinition Room => Content.RoomList.Single(room => room.Id == Mine).Layout.ToDefinition(Mine);

    private static Prop Single(string kind) => Room.Props.Single(prop => prop.Kind == kind);

    private static JsonNode RoomInTheFile()
    {
        using var stream = typeof(ContentFile).Assembly.GetManifestResourceStream("ContentDrafts.json")
            ?? throw new InvalidOperationException("no ContentDrafts.json in the build");
        var file = JsonNode.Parse(stream) ?? throw new InvalidOperationException("an empty content file");
        return file["rooms"]?.AsArray().Single(room => room?["id"]?.GetValue<string>() == Mine)?.DeepClone()
            ?? throw new InvalidOperationException("no mine in the file");
    }

    private static JsonNode Before() =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "mine-before.json")))
            ?? throw new InvalidOperationException("no mine before");

    [Test]
    public void TheMineShack_HasOneBed_OneTank_AndOneShed_DrawnKindsWithDesigns()
    {
        var designs = Content.PropDesignList.Select(design => design.Kind).ToList();

        Assert.Multiple(() =>
        {
            foreach (var kind in GardenKinds)
            {
                Assert.That(Room.Props.Count(prop => prop.Kind == kind), Is.EqualTo(1), kind);
                Assert.That(PropKinds.All, Does.Contain(kind));
                Assert.That(designs, Does.Contain(kind));
            }

            Assert.That(Garden.Of(Room, DateTimeOffset.UnixEpoch), Is.Not.Null, "a garden to grow");
        });
    }

    [Test]
    public void TheGarden_KeepsThePlacementRules_AndCatsStillWalkEverywhere() =>
        Assert.Multiple(() =>
        {
            Assert.That(PropPlacement.Problems(Room), Is.Empty);
            Assert.That(RoomFloor.Problems(Room), Is.Empty);
        });

    [Test]
    public void TheTank_IsAboutACatsSize_ToHit_AndTheGroundBesideItIsOpen()
    {
        var tank = Single(PropKinds.GardenTank);
        var inFront = new Position(tank.Spot.X, tank.Spot.Z - tank.Radius - 0.5);

        Assert.Multiple(() =>
        {
            Assert.That(tank.Radius, Is.InRange(0.5, 1.0));
            Assert.That(tank.Block, Is.LessThan(tank.Radius * Garden.TankHitShare), "a throw stopped at its stand still goes in");
            Assert.That(RoomFloor.Walks(Room, inFront), Is.True, $"{inFront}, in front of it, is ground");
            Assert.That(tank.Spot.DistanceTo(Single(PropKinds.GardenBed).Spot), Is.LessThan(3.5), "beside the bed it waters");
            Assert.That(tank.Spot.DistanceTo(Room.Spawn), Is.LessThan(Throwing.MaxDistance), "in reach from where cats arrive");
        });
    }

    [Test]
    public void TheBed_GrowsThroughEveryStageTheBrowserDraws_HealthyAndWilted()
    {
        var bed = Content.PropDesignList.Single(design => design.Kind == PropKinds.GardenBed);

        Assert.Multiple(() =>
        {
            // 0 sown, 1 seedlings, 2 half grown, 3 grown, 4 harvested; 5 to 7 wilted seedlings, half grown and grown.
            for (var stage = 0; stage < 8; stage++)
            {
                Assert.That((bed.Growth ?? []).Count(step => (step.From ?? 0) <= stage && stage < (step.Until ?? int.MaxValue)), Is.EqualTo(1), $"stage {stage}");
            }

            Assert.That(PropDesign.Problems(bed.Kind, bed.Size, bed.Parts, bed.Growth), Is.Empty);
        });
    }

    [Test]
    public void TheTank_ShowsEachStepOfWater_AndOverflowing_AndTheShedFillsInThree()
    {
        var tank = Content.PropDesignList.Single(design => design.Kind == PropKinds.GardenTank);
        var shed = Content.PropDesignList.Single(design => design.Kind == PropKinds.GardenShed);
        static int Drawn(DraftPropDesign design, int stage) => (design.Growth ?? []).Where(step => (step.From ?? 0) <= stage && stage < (step.Until ?? int.MaxValue)).Sum(step => step.Parts.Count);

        Assert.Multiple(() =>
        {
            Assert.That(Drawn(tank, 0), Is.Zero, "empty");
            for (var stage = 1; stage <= 5; stage++)
            {
                Assert.That(Drawn(tank, stage), Is.GreaterThan(0), $"stage {stage}");
            }

            Assert.That(Drawn(tank, 5), Is.GreaterThan(Drawn(tank, 4)), "overflowing: full, and spilling");
            Assert.That(Drawn(shed, 0), Is.Zero, "a barrel, and nothing harvested yet");
            Assert.That(Drawn(shed, 1), Is.LessThan(Drawn(shed, 2)));
            Assert.That(Drawn(shed, 2), Is.LessThan(Drawn(shed, Garden.ShedStages)));
        });
    }

    /// <summary>The Mine Shack is as it was: its room in the file is the one the garden was added to (mine-before.json), its props in the same order, but for the
    /// tunnel's dark mouth with its lanterns, and the paved way north to the Dojo Courtyard.</summary>
    [Test]
    public void TheMineShack_IsAsItWas_ButForItsGarden_ItsTunnelsMouth_AndTheWayNorth()
    {
        var now = RoomInTheFile();
        var before = Before();
        var propsNow = new JsonArray([.. (now["layout"]?["props"]?.AsArray() ?? throw new InvalidOperationException("no props now"))
            .Where(prop => !GardenKinds.Contains(prop?["kind"]?.GetValue<string>())).Select(prop => prop?.DeepClone())]);
        var propsBefore = before["layout"]?["props"]?.DeepClone() ?? throw new InvalidOperationException("no props before");
        now["layout"]?.AsObject().Remove("props");
        before["layout"]?.AsObject().Remove("props");
        const int before587 = 587;
        var parts = now["look"]?["backdrop"]?["parts"]?.AsArray() ?? throw new InvalidOperationException("no backdrop");
        var mouth = parts.Skip(before587).Select(part => part.Deserialize<PropPart>(ContentFile.Json)!).ToList();
        parts.RemoveRange(before587, parts.Count - before587);
        before["look"]!["floor"] = now["look"]?["floor"]?.DeepClone();
        before["look"]!["floorColour"] = now["look"]?["floorColour"]?.DeepClone();
        var tunnels = Room.GetDoor("tunnels").Spot;

        Assert.Multiple(() =>
        {
            Assert.That(JsonNode.DeepEquals(now, before), Is.True, "its look, size, paths and outlines");
            Assert.That(JsonNode.DeepEquals(propsNow, propsBefore), Is.True, "every prop it had, each as it was");
            Assert.That(mouth.Select(part => Math.Abs(part.At[0] - tunnels.X)), Has.All.LessThan(1.2), "nothing added but at the tunnel's mouth");
            Assert.That(propsBefore.Deserialize<List<Prop>>(ContentFile.Json)?.Any(prop => GardenKinds.Contains(prop.Kind)), Is.False);
        });
    }
}
