using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Pspsps.Domain.Flight;
using Pspsps.Server.Game;

namespace Pspsps.Integration.Test;

/// <summary>
/// A player's jetpack flight, on the real grain (FlightGrain) and its clock: flown from the moves the browser sent, never
/// further than the time since it started, paid once, and one left unheard ended and paid by the grain.
/// </summary>
public sealed class FlightGrainTests
{
    private static GameFactory Game => PostgresFixture.Game;

    private static IFlightGrain GrainOf(Guid player) => Game.Services.GetRequiredService<IGrainFactory>().GetGrain<IFlightGrain>(player);

    /// <summary>Off the Lighthouse and straight up until both jetpacks are dry: down by parachute, over, 0 points and nothing paid, once.</summary>
    [Test]
    public async Task AFlight_IsFlownFromItsMoves_AndFinishedOnce()
    {
        var grain = GrainOf(Guid.NewGuid());
        var flight = await grain.Start();
        Game.GrainClock.Advance(TimeSpan.FromSeconds(60));
        var going = await grain.Move(flight, [0, IslandFlight.Up]);

        var paid = await grain.Finish(flight, 1700);
        var again = await grain.Finish(flight, 1700);

        Assert.Multiple(() =>
        {
            Assert.That(going, Is.True);
            Assert.That(paid, Is.EqualTo(new FlightPaid(0, 0, 0, false)));
            Assert.That(again, Is.Null);
        });
    }

    /// <summary>The whole way round claimed a second after the start is flown a second: nothing scored, nothing paid.</summary>
    [Test]
    public async Task AFlightFinishedEarly_IsFlownOnlyAsFarAsTheClock()
    {
        var grain = GrainOf(Guid.NewGuid());
        var flight = await grain.Start();
        Game.GrainClock.Advance(TimeSpan.FromSeconds(1));
        await grain.Move(flight, [0, IslandFlight.Right]);

        var paid = await grain.Finish(flight, IslandFlight.MostTicks);

        Assert.That(paid, Is.EqualTo(new FlightPaid(0, 0, 0, false)));
    }

    /// <summary>
    /// A second tab's flight ends the first's, whose moves and end can't touch it; a flight a page keeps saying it is there
    /// for goes on, and one unheard of for FlightGrain.Abandoned is over, and its tab is told.
    /// </summary>
    [Test]
    public async Task AFlightLeftForAnother_OrUnheard_IsEndedByTheGrain_ButOneHeardOfGoesOn()
    {
        var grain = GrainOf(Guid.NewGuid());
        var first = await grain.Start();
        var second = await grain.Start();
        var firstMoves = await grain.Move(first, []);
        var firstEnd = await grain.Finish(first, 10);
        Game.GrainClock.Advance(FlightGrain.Abandoned - TimeSpan.FromSeconds(1));
        var heard = await grain.Move(second, []);
        Game.GrainClock.Advance(FlightGrain.Abandoned - TimeSpan.FromSeconds(1));
        var heardAgain = await grain.Move(second, []);
        Game.GrainClock.Advance(FlightGrain.Abandoned + TimeSpan.FromSeconds(1));
        var late = await grain.Move(second, []);
        var told = await grain.Finish(second, 100);

        Assert.Multiple(() =>
        {
            Assert.That(firstMoves, Is.False);
            Assert.That(firstEnd?.AlreadyPaid, Is.True);
            Assert.That((heard, heardAgain), Is.EqualTo((true, true)));
            Assert.That(late, Is.False);
            Assert.That(told?.AlreadyPaid, Is.True);
        });
    }

    [Test]
    public async Task OutsideARoomWithTheJetpack_FlyingIsRefused()
    {
        var (_, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        await hub.InvokeAsync<RoomSnapshot>("EnterWorld", "siamese");

        var start = await Assert.ThrowsAsync<HubException>(() => hub.InvokeAsync<int>("StartFlight"));

        Assert.That(start!.Message, Does.Contain("The jetpack is on top of the Lighthouse."));
    }
}
