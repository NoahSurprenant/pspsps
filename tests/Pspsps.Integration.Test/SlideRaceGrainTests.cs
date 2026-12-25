using Microsoft.Extensions.DependencyInjection;
using Pspsps.Domain.Slide;
using Pspsps.Server.Game;

namespace Pspsps.Integration.Test;

/// <summary>
/// A run of the Alpine Slide on the real grain (SlideRaceGrain), on the grains' clock: the race starts when its last sled is
/// taken and not before, the start's sleds are free again at once, a cat that leaves is out, and every place is paid once.
/// </summary>
public sealed class SlideRaceGrainTests
{
    private static GameFactory Game => PostgresFixture.Game;

    private static ISlideRaceGrain Run(int run) =>
        Game.Services.GetRequiredService<IGrainFactory>().GetGrain<ISlideRaceGrain>(SlideRaceGrain.KeyOf($"test-{Guid.NewGuid()}", "scratching-peaks", run));

    [Test]
    public async Task ARunOfThree_StartsWhenTheThirdSits_AndItsSledsAreFreeAgainForTheNext()
    {
        var (ann, bo, cy, di) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        var run = Run(3);

        var first = await run.Sit(ann, "Ann", 3);
        var second = await run.Sit(bo, "Bo", 3);
        var third = await run.Sit(cy, "Cy", 3);
        var next = await run.Sit(di, "Di", 3);
        var ann2 = await run.Look(ann);

        Assert.Multiple(() =>
        {
            Assert.That((first.View.State, second.View.State), Is.EqualTo(("waiting", "waiting")), "no starting with fewer");
            Assert.That((third.View.State, third.View.YourSeat, third.View.MsFromStart), Is.EqualTo(("racing", 2, -3000)));
            Assert.That(ann2.View.Cats.Select(c => c.Name), Is.EqualTo(new[] { "Ann", "Bo", "Cy" }));
            Assert.That((next.View.State, next.View.YourSeat, next.View.Cats.Count), Is.EqualTo(("waiting", 0, 1)));
            Assert.That(third.View.Track, Is.EqualTo(SlideTrack.For(3)));
        });
    }

    /// <summary>A cat whose connection drops is got up by the hub (Leave): out of the race and paid nothing; the other is paid once.</summary>
    [Test]
    public async Task ACatThatLeaves_IsOut_AndTheOtherIsPaidTwentyOnce()
    {
        var (ann, bo) = (Guid.NewGuid(), Guid.NewGuid());
        var run = Run(1);
        await run.Sit(ann, "Ann", 2);
        await run.Sit(bo, "Bo", 2);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(5));

        var left = await run.Leave(bo);
        await run.Steer(ann, 1, 10);
        Game.GrainClock.Advance(TimeSpan.FromMinutes(2));
        var done = await run.Look(ann);
        var again = await run.Look(ann);

        Assert.Multiple(() =>
        {
            Assert.That(left.View.Cats.Single(c => c.PlayerId == bo).Left, Is.True);
            Assert.That(done.Paid, Is.EqualTo(new[] { new SlidePaid(ann, 1, 20) }));
            Assert.That(again.Paid, Is.Empty, "never twice");
            Assert.That(done.View.State, Is.EqualTo("over"));
        });
    }
}
