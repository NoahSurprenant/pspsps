using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Orleans.Core.Internal;
using Pspsps.Domain.Surf;
using Pspsps.Server.Game;

namespace Pspsps.Integration.Test;

/// <summary>
/// A player's run at the surf spot, on the real grain (SurfRideGrain) and its clock: ridden from the moves the browser
/// sent, never further than the time since it started, paid once, each run by its own number, and one left unheard
/// ended and paid by the grain.
/// </summary>
public sealed class SurfRideGrainTests
{
    private static GameFactory Game => PostgresFixture.Game;

    private static ISurfRideGrain GrainOf(Guid player) =>
        Game.Services.GetRequiredService<IGrainFactory>().GetGrain<ISurfRideGrain>(player);

    private static readonly int[] ATrick = [0, 480, 240, 0, 60, 480, 240, SurfRide.KeyW, 70, 480, 240, 0];

    /// <summary>The cat drops onto the wave and does a wave (10 points): the server rides the moves and counts it.</summary>
    [Test]
    public async Task ARun_IsRiddenFromItsMoves_AndPaidOnce()
    {
        var (player, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        var grain = GrainOf(player.Id);
        var run = await grain.Start((int)SurfMode.Freestyle);
        await grain.Move(run, [0, 480, 240, 0]);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(3));
        var going = await grain.Move(run, ATrick[4..]);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(1));

        var paid = await grain.FinishPaid(run, 66);
        var again = await grain.FinishPaid(run, 66);

        Assert.Multiple(() =>
        {
            Assert.That(going, Is.True);
            Assert.That(paid?.Score, Is.EqualTo(10));
            Assert.That(paid?.Coins, Is.EqualTo(Math.Min(1, SurfPay.Cap(66))));
            Assert.That(paid?.AlreadyPaid, Is.False);
            Assert.That(again, Is.EqualTo(paid));
        });
    }

    /// <summary>
    /// A pod from before the grain paid runs itself out on the old call: it is told to pay once, and asked again hears it was
    /// paid. A run whose pod stops is paid there, once, and the next activation doesn't know it.
    /// </summary>
    [Test]
    public async Task AnOldPodsEnd_IsPaidByItOnce_AndARunWhosePodStops_ByTheGrain()
    {
        var (player, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        var grain = GrainOf(player.Id);
        async Task<int> Ridden()
        {
            var run = await grain.Start((int)SurfMode.Freestyle);
            Game.GrainClock.Advance(TimeSpan.FromSeconds(3));
            await grain.Move(run, ATrick);
            return run;
        }

        var old = await Ridden();
#pragma warning disable CS0618 // The old call is what is tested.
        var first = await grain.Finish(old, 66);
        var again = await grain.Finish(old, 66);
#pragma warning restore CS0618
        var left = await Ridden();
        await grain.Cast<IGrainManagementExtension>().DeactivateOnIdle();
        var gone = await grain.FinishPaid(left, 66);
        await using var scope = Game.Services.CreateAsyncScope();
        var saved = await scope.ServiceProvider.GetRequiredService<Application.Players.IPlayerService>().FindAsync(player.Id, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That((first?.Coins, first?.AlreadyPaid), Is.EqualTo((1, false)));
            Assert.That((again?.Coins, again?.AlreadyPaid), Is.EqualTo((1, true)));
            Assert.That(gone, Is.Null);
            Assert.That(saved?.Coins, Is.EqualTo(player.Coins + 1), "the run left, paid by the grain; the old pod's end is its own to pay");
        });
    }

    /// <summary>Quiet for 40 seconds again and again, never abandoned: once a run has stood still for longer than it may, it is over, and paid.</summary>
    [Test]
    public async Task ARunAwayTooLongAllTold_IsEndedByTheGrain()
    {
        var grain = GrainOf(Guid.NewGuid());
        var run = await grain.Start((int)SurfMode.Freestyle);
        await grain.Move(run, []);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(3));
        await grain.Move(run, ATrick);
        var going = new List<bool>();
        for (var away = 0; away < 4; away++)
        {
            Game.GrainClock.Advance(TimeSpan.FromSeconds(40));
            going.Add(await grain.Move(run, []));
        }

        var told = await grain.FinishPaid(run, 5000);

        Assert.Multiple(() =>
        {
            Assert.That(going, Is.EqualTo(new[] { true, true, true, false }));
            Assert.That((told?.AlreadyPaid, told?.Score), Is.EqualTo((true, 10)));
        });
    }

    /// <summary>A run claimed straight after it started is ridden only as far as the clock allows: the trick it says came later never happened.</summary>
    [Test]
    public async Task ARunFinishedEarly_IsRiddenOnlyAsFarAsTheClock()
    {
        var grain = GrainOf(Guid.NewGuid());
        var run = await grain.Start((int)SurfMode.Freestyle);
        await grain.Move(run, ATrick);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(1));

        var paid = await grain.FinishPaid(run, SurfRide.MostTicks);

        Assert.That(paid?.Score, Is.Zero);
    }

    /// <summary>
    /// A second tab's run is its own: starting it ends the first tab's run (paid for what it rode, and said so to that tab),
    /// and the first tab's moves and end can't touch the second's.
    /// </summary>
    [Test]
    public async Task ASecondTabsRun_IsNotEndedByTheFirsts()
    {
        var grain = GrainOf(Guid.NewGuid());
        var first = await grain.Start((int)SurfMode.Freestyle);
        await grain.Move(first, [0, 480, 240, 0]);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(3));
        var second = await grain.Start((int)SurfMode.Freestyle);

        var firstMoves = await grain.Move(first, [80, 480, 240, 0]);
        var firstEnd = await grain.FinishPaid(first, 100);
        var secondMoves = await grain.Move(second, [0, 480, 240, 0]);

        Assert.Multiple(() =>
        {
            Assert.That(second, Is.Not.EqualTo(first));
            Assert.That(firstMoves, Is.False, "the first run is over");
            Assert.That(firstEnd?.AlreadyPaid, Is.True, "and was paid when the second started");
            Assert.That(secondMoves, Is.True, "the second goes on");
        });
    }

    /// <summary>
    /// A connection that drops and comes back carries on with the same run; a run left unheard longer than
    /// SurfRideGrain.Abandoned is ended and paid by the grain, and the tab that comes back is told what it was paid.
    /// </summary>
    [Test]
    public async Task ARunLeftUnheard_IsEndedAndPaidByTheGrain_ButAShortDropCarriesOn()
    {
        var grain = GrainOf(Guid.NewGuid());
        var run = await grain.Start((int)SurfMode.Freestyle);
        await grain.Move(run, [0, 480, 240, 0]);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(5));
        var afterADrop = await grain.Move(run, [60, 480, 240, SurfRide.KeyW, 70, 480, 240, 0]);
        Game.GrainClock.Advance(SurfRideGrain.Abandoned + TimeSpan.FromSeconds(1));

        var late = await grain.Move(run, [1500, 480, 240, 0]);
        var told = await grain.FinishPaid(run, 3000);

        Assert.Multiple(() =>
        {
            Assert.That(afterADrop, Is.True, "five seconds away: the run goes on");
            Assert.That(late, Is.False, "too long: the run was ended");
            Assert.That(told?.AlreadyPaid, Is.True);
            Assert.That(told?.Score, Is.EqualTo(10), "ridden up to its last move, the trick in it");
        });
    }

    [Test]
    public async Task MovesWithNoRun_CountForNothing_AndAnUnknownWay_IsRefused()
    {
        var grain = GrainOf(Guid.NewGuid());

        var going = await grain.Move(1, ATrick);
        var none = await grain.FinishPaid(1, 100);
        var unknown = await Assert.ThrowsAsync<GameRuleException>(() => grain.Start(42));

        Assert.Multiple(() =>
        {
            Assert.That(going, Is.False);
            Assert.That(none, Is.Null);
            Assert.That(unknown!.Message, Is.EqualTo("That isn't a way to surf."));
        });
    }

    [Test]
    public async Task OutsideARoomWithTheSurfSpot_SurfingIsRefused()
    {
        var (_, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        await hub.InvokeAsync<RoomSnapshot>("EnterWorld", "siamese");

        var start = await Assert.ThrowsAsync<HubException>(() => hub.InvokeAsync<int>("StartSurfing", "freestyle"));

        Assert.That(start!.Message, Does.Contain("The surf spot is at Sunny Cove."));
    }
}
