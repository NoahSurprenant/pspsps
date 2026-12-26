using Pspsps.Domain.Slide;

namespace Pspsps.Domain.Test;

public sealed class SlideTrackTests
{
    private static readonly int[] CrashKinds = [5, 6, 7, 11, 13, 22];

    [Test]
    public void ThereAreFourRuns_ForTwoTwoThreeAndFourCats() => Assert.That(SlideTrack.Seats, Is.EqualTo(new[] { 2, 2, 3, 4 }));

    [Test]
    public void ThereAre25KindsOfSegment() => Assert.That(SlideTrack.Kinds.Distinct().Count(), Is.EqualTo(25));

    [TestCase(1)]
    [TestCase(2)]
    [TestCase(3)]
    [TestCase(4)]
    public void ACourse_Is90Segments_FromTheStartToTheFinish_OfTheKindsThereAre(int run)
    {
        var track = SlideTrack.For(run);

        Assert.Multiple(() =>
        {
            Assert.That(track, Has.Count.EqualTo(90));
            Assert.That((track[0], track[^1]), Is.EqualTo((SlideTrack.Start, SlideTrack.Finish)));
            Assert.That(track.Skip(1).Take(3), Has.All.EqualTo(0), "a clear run-up");
            Assert.That(track.Skip(86).Take(3), Has.All.EqualTo(0), "a clear run-out");
            Assert.That(track.Distinct(), Is.SubsetOf(SlideTrack.Kinds));
        });
    }

    [TestCase(1)]
    [TestCase(2)]
    [TestCase(3)]
    [TestCase(4)]
    public void ACourse_IsTheSameEveryRace(int run)
    {
        var first = SlideTrack.For(run);
        var again = SlideTrack.For(run);

        Assert.That(again, Is.EqualTo(first));
    }

    /// <summary>The courses are pinned: the shared ride cases ride every run's as it is.</summary>
    [TestCase(1, "Run 1's course, weaving")]
    [TestCase(2, "Run 2's course, ridden straight")]
    [TestCase(3, "Run 3's course, ridden straight")]
    [TestCase(4, "Run 4's course, ridden straight")]
    public void ACourse_IsTheOneTheBrowserRodeToo(int run, string name) =>
        Assert.That(SlideTrack.For(run), Is.EqualTo(SlideRideTests.All().Single(c => c.Name == name).Track));

    [TestCase(1)]
    [TestCase(2)]
    [TestCase(3)]
    [TestCase(4)]
    public void ALargeCliff_IsAlwaysFollowedByItsBottom_AndARockOrLogNeverByAnother(int run)
    {
        var track = SlideTrack.For(run);
        for (var index = 1; index < track.Count; index++)
        {
            Assert.That(track[index] == SlideTrack.CliffBottom, Is.EqualTo(track[index - 1] == SlideTrack.Cliff), $"segment {index}");
            Assert.That(CrashKinds.Contains(track[index - 1]) && CrashKinds.Contains(track[index]), Is.False, $"segment {index}");
        }
    }

    [Test]
    public void TheFirstTwoRuns_HaveNoCliffs_TheOthersDo_AndTheFirstFewestRocksAndLogs()
    {
        static int Count(int run, IEnumerable<int> kinds) => SlideTrack.For(run).Count(kinds.Contains);
        int[] cliffs = [1, SlideTrack.Cliff];

        Assert.Multiple(() =>
        {
            Assert.That(Count(1, cliffs) + Count(2, cliffs), Is.Zero);
            Assert.That(Count(3, cliffs), Is.Positive);
            Assert.That(Count(4, cliffs), Is.Positive);
            Assert.That(Count(1, CrashKinds), Is.LessThan(new[] { 2, 3, 4 }.Min(run => Count(run, CrashKinds))));
        });
    }

    [Test]
    public void ThereIsNoRunFive() => Assert.Throws<ArgumentOutOfRangeException>(() => SlideTrack.For(5));
}
