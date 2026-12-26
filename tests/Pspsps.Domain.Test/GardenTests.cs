using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

/// <summary>
/// The community garden: five throws in quick succession make its tank overflow, the water reaches the sprinklers about
/// four seconds later, and while they spray the crop grows a stage every ten seconds or so, to a harvest that goes to the
/// shed. The tank drains a step every two and a half seconds, so the water only keeps running while cats keep throwing. A
/// sprouted crop left dry wilts, then dies, and the bare bed is sown again. Every cat in the room shares the one garden.
/// </summary>
public sealed class GardenTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 26, 12, 0, 0, TimeSpan.Zero);
    private static readonly Position Tank = new(5, 0);
    private static readonly Position Bed = new(-3, 0);

    private static readonly RoomDefinition Room = new("garden", "Garden", Width: 20, Depth: 14, Spawn: new(0, 0), Capacity: 10)
    {
        Props = [new Prop(PropKinds.GardenTank, Tank, 0.8), new Prop(PropKinds.GardenBed, Bed, 1.5), new Prop(PropKinds.GardenShed, new(5, 4), 1)],
    };

    private static DateTimeOffset At(double seconds) => Start + TimeSpan.FromSeconds(seconds);

    private static Garden NewGarden() => Garden.Of(Room, Start) ?? throw new InvalidOperationException("no garden");

    /// <summary>Five throws a half-second apart, from <paramref name="from"/>: enough to make the tank overflow.</summary>
    private static IEnumerable<double> Fill(double from) => Enumerable.Range(0, 5).Select(n => from + (n * 0.5));

    /// <summary>A throw every two seconds from <paramref name="from"/> to <paramref name="until"/>: enough to keep it overflowing.</summary>
    private static IEnumerable<double> Keep(double from, double until) =>
        Enumerable.Range(0, (int)((until - from) / 2) + 1).Select(n => from + (n * 2.0));

    /// <summary>
    /// Runs a garden for <paramref name="seconds"/>, half a second at a time, a throw into the tank at each of
    /// <paramref name="throws"/> (just after that moment's tick): what cats saw at each half second.
    /// </summary>
    private static Dictionary<double, GardenLook> Run(IEnumerable<double> throws, double seconds, Garden? garden = null)
    {
        garden ??= NewGarden();
        var times = throws.ToList();
        var seen = new Dictionary<double, GardenLook>();
        for (var half = 0; half <= seconds * 2; half++)
        {
            var t = half / 2.0;
            garden.Step(At(t));
            var thrown = times.Count(time => Math.Abs(time - t) < 1e-9);
            for (var n = 0; n < thrown; n++)
            {
                garden.Landed(Tank, At(t));
            }

            seen[t] = garden.Look;
        }

        return seen;
    }

    [Test]
    public void ARoom_HasAGarden_OnlyWithATankAndABed()
    {
        var bedOnly = Room with { Props = [new Prop(PropKinds.GardenBed, Bed, 1.5)] };
        var tankOnly = Room with { Props = [new Prop(PropKinds.GardenTank, Tank, 0.8)] };

        Assert.Multiple(() =>
        {
            Assert.That(Garden.Of(Room, Start), Is.Not.Null);
            Assert.That(Garden.Of(bedOnly, Start), Is.Null);
            Assert.That(Garden.Of(tankOnly, Start), Is.Null);
        });
    }

    [Test]
    public void ANewGarden_IsSown_WithAnEmptyTank_AndAnEmptyShed()
    {
        var garden = NewGarden();

        Assert.Multiple(() =>
        {
            Assert.That(garden.Look, Is.EqualTo(new GardenLook(0, false, false, CropStage.Seed, false, 0)));
            Assert.That(garden.ShedStage, Is.Zero);
            Assert.That(garden.Idle, Is.True);
        });
    }

    [Test]
    public void FourThrowsInTheTank_FillItAStepEach_AndTheFifthMakesItOverflow()
    {
        var seen = Run(Fill(0), 2);

        Assert.Multiple(() =>
        {
            Assert.That(seen[1.5], Is.EqualTo(new GardenLook(4, false, false, CropStage.Seed, false, 0)));
            Assert.That(seen[2].Flowing, Is.True);
            Assert.That(seen[2].Level, Is.EqualTo(Garden.OverflowLevel + 1), "the overflowing throw keeps the water running a step longer");
        });
    }

    [Test]
    public void AThrowThatMissesTheTank_DoesNothing()
    {
        var garden = NewGarden();

        Assert.Multiple(() =>
        {
            Assert.That(garden.Landed(Bed, At(0)), Is.False, "the bed is watered by the sprinklers, not by throws");
            Assert.That(garden.Landed(Tank with { X = Tank.X + 0.75 }, At(0)), Is.False, "beyond 85% of its radius");
            Assert.That(garden.Look.Level, Is.Zero);
            Assert.That(garden.Landed(Tank with { X = Tank.X + 0.65 }, At(0)), Is.True, "within 85% of its radius");
            Assert.That(garden.Look.Level, Is.EqualTo(1));
        });
    }

    [Test]
    public void TheTank_DrainsAStepEveryTwoAndAHalfSeconds()
    {
        var seen = Run([0, 0, 0], 8);

        Assert.Multiple(() =>
        {
            Assert.That(seen[0].Level, Is.EqualTo(3));
            Assert.That(seen[2].Level, Is.EqualTo(3));
            Assert.That(seen[2.5].Level, Is.EqualTo(2));
            Assert.That(seen[5].Level, Is.EqualTo(1));
            Assert.That(seen[7.5].Level, Is.Zero);
        });
    }

    [Test]
    public void FiveQuickThrows_OverflowOnlyBriefly_TooShortForTheWaterToReachTheSprinklers()
    {
        var seen = Run(Fill(0), 12);

        Assert.Multiple(() =>
        {
            Assert.That(seen[2.5], Is.EqualTo(new GardenLook(Garden.OverflowLevel, true, false, CropStage.Seed, false, 0)));
            Assert.That(seen[5], Is.EqualTo(new GardenLook(0, false, false, CropStage.Seed, false, 0)), "drained back, it stops and empties");
            Assert.That(seen.Values.Any(look => look.Spraying), Is.False);
        });
    }

    [Test]
    public void KeptOverflowing_TheSprinklersSprayFourSecondsLater_AndForThreeAndAHalfAfterItStops()
    {
        var seen = Run([.. Fill(0), .. Keep(4, 16)], 30);

        Assert.Multiple(() =>
        {
            Assert.That(seen[5.5].Spraying, Is.False);
            Assert.That(seen[6].Spraying, Is.True, "four seconds after it overflowed");
            Assert.That(seen[24.5].Flowing, Is.True);
            Assert.That(seen[25], Is.EqualTo(new GardenLook(0, false, true, CropStage.Seedling, false, 0)), "stopped overflowing; the pipes still spray");
            Assert.That(seen[28].Spraying, Is.True);
            Assert.That(seen[28.5].Spraying, Is.False);
        });
    }

    [Test]
    public void WhileTheSprinklersSpray_TheCropGrowsAStageEveryTenSecondsOrSo_ToAHarvest_AndIsSownAgain()
    {
        var garden = NewGarden();
        var seen = Run([.. Fill(0), .. Keep(4, 60)], 60, garden);

        Assert.Multiple(() =>
        {
            Assert.That(seen[15.5].Stage, Is.EqualTo(CropStage.Seed));
            Assert.That(seen[16].Stage, Is.EqualTo(CropStage.Seedling), "ten seconds of spray");
            Assert.That(seen[25].Stage, Is.EqualTo(CropStage.Seedling));
            Assert.That(seen[25.5].Stage, Is.EqualTo(CropStage.MidGrowth));
            Assert.That(seen[34.5].Stage, Is.EqualTo(CropStage.MidGrowth));
            Assert.That(seen[35].Stage, Is.EqualTo(CropStage.Adult));
            Assert.That(seen[44].Stage, Is.EqualTo(CropStage.Adult));
            Assert.That(seen[44].Harvests, Is.Zero);
            Assert.That(seen[44.5].Stage, Is.EqualTo(CropStage.Harvested));
            Assert.That(seen[44.5].Harvests, Is.EqualTo(1), "to the shed");
            Assert.That(seen[53.5].Stage, Is.EqualTo(CropStage.Harvested), "the bare bed, still watered");
            Assert.That(seen[54].Stage, Is.EqualTo(CropStage.Seed), "sown again ten seconds after the harvest");
            Assert.That(garden.ShedStage, Is.EqualTo(1));
        });
    }

    [Test]
    public void ASproutedCropLeftDry_WiltsAfterTenSeconds_DiesAfterTwenty_AndIsSownAgain_WithNothingForTheShed()
    {
        var seen = Run([.. Fill(0), .. Keep(4, 16)], 60);

        Assert.Multiple(() =>
        {
            Assert.That(seen[28.5], Is.EqualTo(new GardenLook(0, false, false, CropStage.MidGrowth, false, 0)), "the sprinklers just stopped");
            Assert.That(seen[38].Wilted, Is.False);
            Assert.That(seen[38.5].Wilted, Is.True, "ten seconds dry");
            Assert.That(seen[48], Is.EqualTo(new GardenLook(0, false, false, CropStage.MidGrowth, true, 0)));
            Assert.That(seen[48.5], Is.EqualTo(new GardenLook(0, false, false, CropStage.Harvested, false, 0)), "dead after twenty seconds dry");
            Assert.That(seen[58].Stage, Is.EqualTo(CropStage.Seed));
        });
    }

    [Test]
    public void AWiltedCrop_WateredAgain_LivesOn_ButPerksUpOnlyWhenItGrowsAStage()
    {
        var seen = Run([.. Fill(0), .. Keep(4, 16), 38.5, 39, 39.5, 40, 40.5, 41, .. Keep(43, 60)], 60);

        Assert.Multiple(() =>
        {
            Assert.That(seen[45], Is.EqualTo(new GardenLook(8, true, true, CropStage.MidGrowth, true, 0)), "watered, still drooping");
            Assert.That(seen[51], Is.EqualTo(new GardenLook(8, true, true, CropStage.MidGrowth, true, 0)), "past when it would have died");
            Assert.That(seen[51.5], Is.EqualTo(new GardenLook(8, true, true, CropStage.Adult, false, 0)), "grown a stage, fresh");
        });
    }

    [Test]
    public void ASownBed_NeverWilts_HoweverLongItIsLeftDry()
    {
        var garden = NewGarden();

        garden.Step(At(3600));

        Assert.Multiple(() =>
        {
            Assert.That(garden.Look, Is.EqualTo(new GardenLook(0, false, false, CropStage.Seed, false, 0)));
            Assert.That(garden.Idle, Is.True);
        });
    }

    [Test]
    public void TheShed_FillsAStageForEachHarvest_AndIsFullAfterThree()
    {
        var garden = NewGarden();
        var seen = Run([.. Fill(0), .. Keep(4, 240)], 240, garden);

        Assert.Multiple(() =>
        {
            Assert.That(seen[240].Harvests, Is.GreaterThan(Garden.ShedStages), "kept watering, the crop grows again and again");
            Assert.That(garden.ShedStage, Is.EqualTo(Garden.ShedStages));
        });
    }

    [Test]
    public void AnIdleGarden_SkipsAhead_AndItsTankStillDrainsOnTheBeat()
    {
        var garden = NewGarden();

        var changed = garden.Step(At(1000));
        garden.Landed(Tank, At(1000.1));
        garden.Step(At(1002.4));
        var before = garden.Look.Level;
        garden.Step(At(1002.5));

        Assert.Multiple(() =>
        {
            Assert.That(changed, Is.False);
            Assert.That(before, Is.EqualTo(1));
            Assert.That(garden.Look.Level, Is.Zero, "drained on the garden's own two-and-a-half-second beat");
        });
    }

    [Test]
    public void Step_SaysWhetherWhatCatsSeeChanged()
    {
        var garden = NewGarden();
        garden.Landed(Tank, At(0));

        Assert.Multiple(() =>
        {
            Assert.That(garden.Step(At(2)), Is.False, "still one step of water");
            Assert.That(garden.Step(At(2.5)), Is.True, "drained");
        });
    }

    [Test]
    public void ARoomAlone_HasItsGarden_AndAThrowInItsTankLandsInItsOwnFrame()
    {
        var gardens = Gardens.InRoom(Room, Start);

        var changed = gardens.Landed(Tank, At(0));

        Assert.Multiple(() =>
        {
            Assert.That(gardens.Any, Is.True);
            Assert.That(changed?.RoomId, Is.EqualTo("garden"));
            Assert.That(changed?.Look.Level, Is.EqualTo(1));
            Assert.That(gardens.Landed(Bed, At(0)), Is.Null, "nothing changed: the bed is watered by the sprinklers");
            Assert.That(gardens.Looks, Is.EqualTo(new[] { ("garden", new GardenLook(1, false, false, CropStage.Seed, false, 0)) }));
        });
    }

    [Test]
    public void ARoomWithoutATankAndABed_HasNoGarden()
    {
        var gardens = Gardens.InRoom(Room with { Props = [] }, Start);

        Assert.Multiple(() =>
        {
            Assert.That(gardens.Any, Is.False);
            Assert.That(gardens.Landed(Tank, At(0)), Is.Null);
            Assert.That(gardens.Looks, Is.Empty);
        });
    }

    [Test]
    public void OutInTheOpenWorld_AThrowFindsTheRoomItLandedIn_AndItsTankInThatRoomsFrame()
    {
        var garden = Room with { Place = new WorldPlace(10, 0) };
        var meadow = new RoomDefinition("meadow", "Meadow", 20, 14, new Position(0, 0), 10) { Place = new WorldPlace(0, 0) };
        var space = new WorldSpace([meadow, garden]);
        var gardens = Gardens.InWorld(space, Start);

        var inTheMeadow = gardens.Landed(space.ToWorld("meadow", Tank), At(0));
        var inTheTank = gardens.Landed(space.ToWorld("garden", Tank), At(0));

        Assert.Multiple(() =>
        {
            Assert.That(space.ToWorld("garden", Tank), Is.Not.EqualTo(Tank), "the garden's room is off the world's middle");
            Assert.That(inTheMeadow, Is.Null, "the same spot of another room, with no garden");
            Assert.That(inTheTank?.RoomId, Is.EqualTo("garden"));
            Assert.That(inTheTank?.Look.Level, Is.EqualTo(1));
            Assert.That(gardens.Looks.Select(look => look.RoomId), Is.EqualTo(new[] { "garden" }));
        });
    }

    [Test]
    public void Step_MovesEveryGardenOn_AndSaysWhichChanged()
    {
        var gardens = Gardens.InRoom(Room, Start);
        gardens.Landed(Tank, At(0));

        Assert.Multiple(() =>
        {
            Assert.That(gardens.Step(At(2)), Is.Empty);
            Assert.That(gardens.Step(At(2.5)), Is.EqualTo(new[] { ("garden", new GardenLook(0, false, false, CropStage.Seed, false, 0)) }));
        });
    }
}
