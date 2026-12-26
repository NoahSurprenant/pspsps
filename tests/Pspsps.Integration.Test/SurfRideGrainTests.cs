using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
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
        var grain = GrainOf(Guid.NewGuid());
        var run = await grain.Start((int)SurfMode.Freestyle);
        await grain.Move(run, [0, 480, 240, 0]);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(3));
        var going = await grain.Move(run, ATrick[4..]);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(1));

        var paid = await grain.Finish(run, 66);
        var again = await grain.Finish(run, 66);

        Assert.Multiple(() =>
        {
            Assert.That(going, Is.True);
            Assert.That(paid?.Score, Is.EqualTo(10));
            Assert.That(paid?.Coins, Is.EqualTo(Math.Min(1, SurfPay.Cap(66))));
            Assert.That(paid?.AlreadyPaid, Is.False);
            Assert.That(again, Is.Null);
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

        var paid = await grain.Finish(run, SurfRide.MostTicks);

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
        var firstEnd = await grain.Finish(first, 100);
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
        var told = await grain.Finish(run, 3000);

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
        var none = await grain.Finish(1, 100);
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
