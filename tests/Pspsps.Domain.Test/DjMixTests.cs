using Pspsps.Domain.Mixing;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

/// <summary>
/// A song recorded at the DJ booth's mixer (<see cref="DjMix"/>): scored on the server's clock by how many loops play,
/// and for how long, never by what the browser says it scored.
/// </summary>
public sealed class DjMixTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 24, 20, 0, 0, TimeSpan.Zero);

    private static DateTimeOffset At(double seconds) => Now.AddSeconds(seconds);

    [Test]
    public void ASongWithNoLoopsPlaying_ScoresNothing()
    {
        var mix = DjMix.Record(Now);

        Assert.That(mix.Finish(At(60)), Is.Zero);
    }

    [Test]
    public void EachLoopPlaying_ScoresAPointASecond()
    {
        var mix = DjMix.Record(Now);
        mix.Play(1, At(0));
        mix.Play(3, At(10));
        mix.Play(2, At(30));

        // 10 s of one loop, 20 s of three, 30 s of two.
        Assert.That(mix.Score(At(60)), Is.EqualTo(10 + 60 + 60));
    }

    [Test]
    public void MoreLoopsForLonger_ScoresMore()
    {
        var few = DjMix.Record(Now);
        few.Play(1, At(0));
        var many = DjMix.Record(Now);
        many.Play(3, At(0));
        var longer = DjMix.Record(Now);
        longer.Play(3, At(0));

        Assert.Multiple(() =>
        {
            Assert.That(many.Score(At(30)), Is.GreaterThan(few.Score(At(30))));
            Assert.That(longer.Score(At(60)), Is.GreaterThan(many.Score(At(30))));
        });
    }

    [Test]
    public void ASong_PaysACoinForEveryTenPoints()
    {
        var mix = DjMix.Record(Now);
        mix.Play(3, At(0));

        // 3 loops for 45 s: 135 points.
        Assert.That(mix.Finish(At(45)), Is.EqualTo(13));
    }

    [TestCase(4)]
    [TestCase(9)]
    [TestCase(int.MaxValue)]
    public void NoMoreLoopsCountThanTheMixerHasRows(int claimed)
    {
        var mix = DjMix.Record(Now);
        mix.Play(claimed, At(0));

        Assert.Multiple(() =>
        {
            Assert.That(mix.Playing, Is.EqualTo(DjMix.MostLoops));
            Assert.That(mix.Score(At(10)), Is.EqualTo(DjMix.MostLoops * 10));
        });
    }

    [Test]
    public void ANegativeCount_IsNoLoops()
    {
        var mix = DjMix.Record(Now);
        mix.Play(-5, At(0));

        Assert.That(mix.Score(At(10)), Is.Zero);
    }

    [Test]
    public void ASongCountsOnlyItsFirstThreeMinutes_HoweverLongItIsLeftRecording()
    {
        var mix = DjMix.Record(Now);
        mix.Play(3, At(0));

        Assert.Multiple(() =>
        {
            Assert.That(mix.Score(At(DjMix.LongestSong.TotalSeconds)), Is.EqualTo(DjMix.MostScore));
            Assert.That(mix.Finish(At(3600)), Is.EqualTo(DjMix.MostCoins));
            Assert.That(DjMix.MostCoins, Is.EqualTo(54));
        });
    }

    [Test]
    public void ALoopTurnedOnAfterTheSongsEnd_AddsNothing()
    {
        var mix = DjMix.Record(Now);
        mix.Play(1, At(0));
        mix.Play(3, At(DjMix.LongestSong.TotalSeconds + 30));

        Assert.That(mix.Finish(At(DjMix.LongestSong.TotalSeconds + 90)), Is.EqualTo((int)DjMix.LongestSong.TotalSeconds / DjMix.PointsPerCoin));
    }

    [Test]
    public void AClockThatGoesBack_CountsNoTimeBackwards()
    {
        var mix = DjMix.Record(Now);
        mix.Play(3, At(0));
        mix.Play(3, At(20));
        mix.Play(1, At(10));

        Assert.That(mix.Score(At(20)), Is.EqualTo(60));
    }

    [Test]
    public void TheScoreSoFar_LeavesTheSongGoing()
    {
        var mix = DjMix.Record(Now);
        mix.Play(2, At(0));
        _ = mix.Score(At(10));

        Assert.That(mix.Score(At(20)), Is.EqualTo(40));
    }

    [Test]
    public void ARoomWithTheDjStage_HasTheMixer()
    {
        var club = new RoomDefinition("club", "Night Club", Width: 16, Depth: 11, Spawn: new Position(0, 0), Capacity: 10)
        {
            Props = [new Prop(PropKinds.ClubDjStage, new Position(-1, 2.75), 2.6, Block: 2.5)],
        };
        var plaza = new RoomDefinition("plaza", "Plaza", Width: 16, Depth: 11, Spawn: new Position(0, 0), Capacity: 10);

        Assert.Multiple(() =>
        {
            Assert.That(club.HasDjBooth, Is.True);
            Assert.That(plaza.HasDjBooth, Is.False);
        });
    }
}
