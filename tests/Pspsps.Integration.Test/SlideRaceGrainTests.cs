using Microsoft.Extensions.DependencyInjection;
using Pspsps.Application.Players;
using Pspsps.Domain.Slide;
using Pspsps.Server.Game;

namespace Pspsps.Integration.Test;

/// <summary>
/// A run of the Alpine Slide on the real grain (SlideRaceGrain), on the grains' clock: the race starts when its last sled is
/// taken and not before, the start's sleds are free again at once, a cat that leaves is out, and every place is paid once,
/// by the grain, even after every cat stopped calling.
/// </summary>
public sealed class SlideRaceGrainTests
{
    private static GameFactory Game => PostgresFixture.Game;

    private static ISlideRaceGrain Run(int run) =>
        Game.Services.GetRequiredService<IGrainFactory>().GetGrain<ISlideRaceGrain>(SlideRaceGrain.KeyOf($"test-{Guid.NewGuid()}", "scratching-peaks", run));

    private static async Task<int> CoinsOf(Guid player) =>
        (await Game.Get<IPlayerService>().FindAsync(player, CancellationToken.None))?.Coins ?? throw new InvalidOperationException("no such cat");

    [Test]
    public async Task ARunOfThree_StartsWhenTheThirdSits_AndItsSledsAreFreeAgainForTheNext()
    {
        var (ann, bo, cy, di) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        var run = Run(3);

        var first = await run.Sit(ann, "Ann", 3, "a");
        var second = await run.Sit(bo, "Bo", 3, "b");
        var third = await run.Sit(cy, "Cy", 3, "c");
        var next = await run.Sit(di, "Di", 3, "d");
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

    /// <summary>
    /// Both cats cross the line and close the panel three ticks after the last of them did, before its place is final, and
    /// nobody calls again: the grain's timer pays both places all the same, once each.
    /// </summary>
    [Test]
    public async Task PlacesFinalAfterTheLastCall_ArePaidByTheGrainsTimer()
    {
        var (ann, _) = await Game.SignInGuestAsync();
        var (bo, _) = await Game.SignInGuestAsync();
        var (annBefore, boBefore) = (await CoinsOf(ann.Id), await CoinsOf(bo.Id));
        var run = Run(1);
        await run.Sit(ann.Id, "Ann", 2, "a");
        await run.Sit(bo.Id, "Bo", 2, "b");
        var last = Enumerable.Range(0, 2).Max(seat => SlideRide.Ride(seat, 2, [], SlideTrack.For(1), SlideRace.MostTicks).FinishTick);
        Game.GrainClock.Advance(SlideRace.GetReady + TimeSpan.FromMilliseconds((last + 3) * SlideRide.TickMs));

        await run.Leave(ann.Id, "a");
        await run.Leave(bo.Id, "b");
        Game.GrainClock.Advance(TimeSpan.FromMilliseconds((SlideRace.Lag + 1) * SlideRide.TickMs));

        var gained = 0;
        for (var wait = 0; wait < 40 && gained < 30; wait++)
        {
            await Task.Delay(250);
            gained = await CoinsOf(ann.Id) - annBefore + (await CoinsOf(bo.Id) - boBefore);
        }

        await Task.Delay(1500);
        Assert.That(await CoinsOf(ann.Id) - annBefore + (await CoinsOf(bo.Id) - boBefore), Is.EqualTo(30), "20 and 10, once each");
    }

    /// <summary>A cat whose connection drops is got up by the hub (Leave): out of the race and paid nothing.</summary>
    [Test]
    public async Task ACatThatLeaves_IsOut()
    {
        var (ann, bo) = (Guid.NewGuid(), Guid.NewGuid());
        var run = Run(1);
        await run.Sit(ann, "Ann", 2, "a");
        await run.Sit(bo, "Bo", 2, "b");
        Game.GrainClock.Advance(TimeSpan.FromSeconds(5));

        var stale = await run.Leave(bo, "an-old-tab");
        var left = await run.Leave(bo, "b");

        Assert.Multiple(() =>
        {
            Assert.That(stale.View.Cats.Single(c => c.PlayerId == bo).Left, Is.False, "another tab's leave leaves the seat be");
            Assert.That(left.View.Cats.Single(c => c.PlayerId == bo).Left, Is.True);
        });
    }
}
