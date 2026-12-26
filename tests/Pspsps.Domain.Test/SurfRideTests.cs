using System.Text.Json;
using Pspsps.Domain.Surf;

namespace Pspsps.Domain.Test;

/// <summary>
/// The surfing game's ride: the runs in surf-ride-cases.json, which the browser's copy (client/src/surf.test.ts) rides
/// too, so a run comes out alike on both from the same moves; and the reference's rules one at a time.
/// </summary>
public sealed class SurfRideTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public sealed record Expect(
        int Tick, string Phase, int Style, int Lives, int Ridden, int Distance, bool Completed, IReadOnlyList<int> Scores, int Place, IReadOnlyList<int> Judges,
        int Spins, int Flips, int LongestTube);

    public sealed record RunCase(string Name, string Mode, int Seed, int Ticks, IReadOnlyList<int> Moves, Expect Expect);

    public sealed record Helpers(
        IReadOnlyList<IReadOnlyList<int>> Degrees, IReadOnlyList<IReadOnlyList<int>> RoundDiv, IReadOnlyList<IReadOnlyList<int>> Wrap,
        IReadOnlyList<JsonElement> Judges, IReadOnlyList<int> Dice);

    private sealed record RunCases(Helpers Helpers, IReadOnlyList<RunCase> Cases);

    private static RunCases Loaded() =>
        JsonSerializer.Deserialize<RunCases>(System.IO.File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "surf-ride-cases.json")), Json)
        ?? throw new InvalidOperationException("No cases.");

    /// <summary>The scripted runs of the file.</summary>
    internal static IReadOnlyList<RunCase> Runs() => Loaded().Cases;

    private static IEnumerable<TestCaseData> Cases() => Loaded().Cases.Select(c => new TestCaseData(c).SetArgDisplayNames(c.Name));

    /// <summary>The moves of a case: each is written as its tick, pointer x and y less the move before's, then its buttons.</summary>
    internal static List<SurfMove> MovesOf(IReadOnlyList<int> packed)
    {
        var moves = new List<SurfMove>();
        var (tick, x, y) = (0, 0, 0);
        for (var at = 0; at + 3 < packed.Count; at += 4)
        {
            (tick, x, y) = (tick + packed[at], x + packed[at + 1], y + packed[at + 2]);
            moves.Add(new SurfMove(tick, x, y, packed[at + 3]));
        }

        return moves;
    }

    private static SurfMove At(int tick, int x, int y, int buttons = 0) => new(tick, x, y, buttons);

    /// <summary>The long runs: a competition placed by its judges, survival to its end past the shark, and the barrel's bonuses.</summary>
    [Test]
    public void TheFile_HasAPlacedCompetition_ASurvivalToItsEnd_AndALongBarrel()
    {
        var cases = Loaded().Cases;
        Assert.Multiple(() =>
        {
            Assert.That(cases.Any(c => c.Mode == "competition" && c.Expect.Place > 0 && c.Expect.Scores.Count == 9), Is.True);
            Assert.That(cases.Any(c => c.Mode == "survival" && c.Expect.Completed && c.Expect.Distance >= 10000), Is.True);
            Assert.That(cases.Max(c => c.Expect.LongestTube), Is.GreaterThan(3000));
            Assert.That(cases.Max(c => c.Expect.Spins), Is.Positive);
            Assert.That(cases.Max(c => c.Expect.Flips), Is.Positive);
        });
    }

    [Test]
    public void TheFile_HasCasesOfEveryMode() =>
        Assert.That(Loaded().Cases.Select(c => c.Mode).Distinct(), Is.EquivalentTo(new[] { "freestyle", "lesson", "competition", "survival" }));

    [TestCaseSource(nameof(Cases))]
    public void TheServer_RidesAsTheBrowserDoes(RunCase run)
    {
        ArgumentNullException.ThrowIfNull(run);
        var ride = SurfRide.Ride(Enum.Parse<SurfMode>(run.Mode, ignoreCase: true), run.Seed, MovesOf(run.Moves), run.Ticks);

        Assert.That(
            new Expect(
                ride.Tick, ride.Phase.ToString().ToLowerInvariant(), ride.Style, ride.Lives, ride.Ridden, ride.Distance, ride.Completed, ride.Scores, ride.Place, ride.Judges,
                ride.Spins, ride.Flips, ride.LongestTube),
            Is.EqualTo(run.Expect).Using<Expect>((a, b) => a with { Scores = [], Judges = [] } == b with { Scores = [], Judges = [] }
                && a.Scores.SequenceEqual(b.Scores) && a.Judges.SequenceEqual(b.Judges)));
    }

    [Test]
    public void TheHelpers_WorkOutAsTheBrowsersDo()
    {
        var helpers = Loaded().Helpers;
        Assert.Multiple(() =>
        {
            foreach (var c in helpers.Degrees)
            {
                Assert.That(SurfRide.Degrees(c[0], c[1]), Is.EqualTo(c[2]), $"degrees({c[0]}, {c[1]})");
            }

            foreach (var c in helpers.RoundDiv)
            {
                Assert.That(SurfRide.RoundDiv(c[0], c[1]), Is.EqualTo(c[2]), $"{c[0]} / {c[1]}");
            }

            foreach (var c in helpers.Wrap)
            {
                Assert.That(SurfRide.Wrap(c[0]), Is.EqualTo(c[1]), $"wrap({c[0]})");
            }

            Assert.That(SurfRide.Throws(12345, helpers.Dice.Count, 300), Is.EqualTo(helpers.Dice), "the dice");
            foreach (var c in helpers.Judges)
            {
                var parts = c.EnumerateArray().ToList();
                Assert.That(SurfRide.JudgesOf(parts[0].GetInt32()), Is.EqualTo(parts[1].EnumerateArray().Select(j => j.GetInt32())), $"judges of {parts[0]}");
            }
        });
    }

    /// <summary>The cat drops onto the wave and rides it; a trick key starts a trick, which pays 10 on its sixth frame.</summary>
    [Test]
    public void ABasicTrick_OnTheWater_PaysTen_AsItStarts()
    {
        List<SurfMove> moves = [At(0, 480, 240), At(60, 480, 240, SurfRide.KeyW), At(70, 480, 240)];

        Assert.Multiple(() =>
        {
            Assert.That(SurfRide.Ride(SurfMode.Freestyle, 1, moves, 65).Style, Is.Zero, "still starting");
            Assert.That(SurfRide.Ride(SurfMode.Freestyle, 1, moves, 66).Style, Is.EqualTo(10));
        });
    }

    /// <summary>A second key while the first trick is ending makes a combo (W then A: the Paw Wave), 20 more.</summary>
    [Test]
    public void ASecondKey_AsTheFirstTrickEnds_MakesACombo_ThatPaysTwenty()
    {
        List<SurfMove> moves = [At(0, 480, 240), At(100, 480, 240, SurfRide.KeyW), At(110, 480, 240), At(113, 480, 240, SurfRide.KeyA), At(118, 480, 240)];

        Assert.Multiple(() =>
        {
            Assert.That(SurfRide.Ride(SurfMode.Freestyle, 1, moves, 107).Style, Is.EqualTo(10), "the wave");
            Assert.That(SurfRide.Ride(SurfMode.Freestyle, 1, moves, 120).Style, Is.EqualTo(10), "the combo starting");
            Assert.That(SurfRide.Ride(SurfMode.Freestyle, 1, moves, 121).Style, Is.EqualTo(30), "the combo landed");
        });
    }

    /// <summary>Too deep down the face the cat loses balance; a trick key pressed off balance throws it off the board.</summary>
    [Test]
    public void ATrickKey_PressedOffBalance_IsAWipeout()
    {
        List<SurfMove> deep = [At(0, 480, 420)];
        List<SurfMove> trick = [At(0, 480, 420), At(57, 480, 420, SurfRide.KeyW)];

        var without = SurfRide.Ride(SurfMode.Freestyle, 1, deep, 58);
        var with = SurfRide.Ride(SurfMode.Freestyle, 1, trick, 58);

        Assert.Multiple(() =>
        {
            Assert.That(without.Phase, Is.EqualTo(SurfPhase.Riding), "off balance, still riding");
            Assert.That(with.Phase, Is.EqualTo(SurfPhase.Wipeout));
        });
    }

    /// <summary>Three boards: each wipeout costs one, and the third ends the run (52 ticks to fall, 138 to wipe out, 75 back).</summary>
    [TestCase(SurfMode.Freestyle)]
    [TestCase(SurfMode.Competition)]
    [TestCase(SurfMode.Survival)]
    public void TheThirdWipeout_EndsTheRun(SurfMode mode)
    {
        var ride = SurfRide.Ride(mode, 1, [At(0, 480, 500)], 3000);

        Assert.Multiple(() =>
        {
            Assert.That(ride.Over, Is.True);
            Assert.That(ride.Lives, Is.EqualTo(1));
            Assert.That(ride.Tick, Is.EqualTo((2 * (52 + 138 + 75)) + 52 + 74));
        });
    }

    /// <summary>A free ride is one wave: 3000 frames, the 100 of its ending, and the water draining away.</summary>
    [Test]
    public void AFreeRide_LastsOneWave()
    {
        var safe = Loaded().Cases.Single(c => c.Name.StartsWith("a safe freestyle", StringComparison.Ordinal));
        var ride = SurfRide.Ride(SurfMode.Freestyle, safe.Seed, MovesOf(safe.Moves), SurfRide.MostTicks);

        Assert.Multiple(() =>
        {
            Assert.That(ride.Over, Is.True);
            Assert.That(ride.Lives, Is.EqualTo(SurfRide.Boards), "no wipeout");
            Assert.That(ride.Tick, Is.EqualTo(3000 + 100 + 152));
        });
    }

    [TestCase(0, false, 0)]
    [TestCase(1, false, 10)]
    [TestCase(2, false, 30)]
    [TestCase(3, false, 60)]
    [TestCase(10, false, 550)]
    [TestCase(3, true, 120)]
    public void Flips_PayTenForTheFirst_ThenTenMoreForEachMore_TwiceThatHoldingATrick(int flips, bool holding, int points) =>
        Assert.That(SurfRide.FlipPointsOf(flips, holding), Is.EqualTo(points));

    /// <summary>A competition has nine judges, three a wave, each liking something else: none twice.</summary>
    [Test]
    public void ACompetition_HasNineDifferentJudges()
    {
        var judges = Enumerable.Range(1, 50).Select(SurfRide.JudgesOf).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(judges.All(set => set.Count == 9 && set.Distinct().Count() == 9), Is.True);
            Assert.That(judges.SelectMany(set => set), Is.All.InRange(1, 14));
            Assert.That(new SurfRide(SurfMode.Freestyle, 1).Judges, Is.Empty);
        });
    }

    /// <summary>A wave that showed nothing scores nothing, but for perfect balance, which it kept.</summary>
    [Test]
    public void AJudge_ScoresNothing_ForAWaveThatShowedNothing_ButBalanceKept() =>
        Assert.That(Enumerable.Range(1, 14).Select(new SurfRide(SurfMode.Competition, 1).JudgeScore), Is.EqualTo(new[] { 0, 0, 0, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0 }));
}
