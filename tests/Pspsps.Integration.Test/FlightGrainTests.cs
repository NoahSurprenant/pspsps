using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Orleans.Core.Internal;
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

    /// <summary>The whole way round (flight-cases.json): the pilot's flight of every level, and its ticks.</summary>
    private static (int[] Moves, int Ticks) RoundTheIsland()
    {
        using var file = System.Text.Json.JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "flight-cases.json")));
        var flown = file.RootElement.EnumerateArray().Single(each => each.GetProperty("name").GetString() == "every level, every can");
        return ([.. flown.GetProperty("moves").EnumerateArray().Select(number => number.GetInt32())], flown.GetProperty("ticks").GetInt32());
    }

    /// <summary>The answer to an end can be lost on its way: asked again, the grain says the same, and the coins came once.</summary>
    [Test]
    public async Task AnEndAskedForAgain_SaysTheSame_AndPaysOnce()
    {
        var (player, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        var grain = GrainOf(player.Id);
        var (moves, ticks) = RoundTheIsland();
        var flight = await grain.Start();
        await FlyAsync(grain, flight, moves, ticks);

        var first = await grain.Finish(flight, ticks);
        var again = await grain.Finish(flight, ticks);

        Assert.Multiple(() =>
        {
            Assert.That(first?.Completed, Is.True);
            Assert.That(first?.Coins, Is.GreaterThan(50));
            Assert.That(again, Is.EqualTo(first));
        });
        Assert.That(await SavedCoins(player.Id), Is.EqualTo(player.Coins + first!.Coins));
    }

    /// <summary>The flight's pod stops for an update in the third level: the two finished are paid, once, and the next pod doesn't know the flight.</summary>
    [Test]
    public async Task AFlightWhosePodStops_IsPaidForItsFinishedLevels_Once()
    {
        var (player, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        var grain = GrainOf(player.Id);
        var (moves, ticks) = RoundTheIsland();
        var flight = await grain.Start();
        var partWay = ticks / 2;
        await FlyAsync(grain, flight, moves, partWay);
        var flown = IslandFlight.Fly([.. moves.Chunk(2).Select(move => new FlightMove(move[0], move[1]))], partWay);

        await grain.Cast<IGrainManagementExtension>().DeactivateOnIdle();

        Assert.That(await grain.Move(flight, []), Is.False);
        Assert.That(await grain.Finish(flight, ticks), Is.Null);
        Assert.Multiple(() =>
        {
            Assert.That(flown.Finished, Is.GreaterThan(0));
            Assert.That(flown.Over, Is.False);
        });
        Assert.That(await SavedCoins(player.Id), Is.EqualTo(player.Coins + FlightPay.Coins(flown)));
    }

    /// <summary>
    /// Away three times for 110 seconds, each short of being abandoned: together more than a flight may stand still. It ends
    /// there on the server too, its finished levels paid once, and the tab that comes back is told.
    /// </summary>
    [Test]
    public async Task AFlightAwayTooLongAllTold_IsEnded_AndPaidForItsFinishedLevels()
    {
        var (player, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        var grain = GrainOf(player.Id);
        var (moves, ticks) = RoundTheIsland();
        var flight = await grain.Start();
        await grain.Move(flight, []);
        await FlyAsync(grain, flight, moves, ticks / 2);
        var going = new List<bool>();
        for (var away = 0; away < 3; away++)
        {
            Game.GrainClock.Advance(TimeSpan.FromSeconds(110));
            going.Add(await grain.Move(flight, []));
        }

        var told = await grain.Finish(flight, ticks);

        Assert.Multiple(() =>
        {
            Assert.That(going, Is.EqualTo(new[] { true, true, false }));
            Assert.That(told?.AlreadyPaid, Is.True);
            Assert.That(told?.Levels, Is.EqualTo(2));
            Assert.That(told?.Coins, Is.GreaterThan(0));
        });
        Assert.That(await SavedCoins(player.Id), Is.EqualTo(player.Coins + told!.Coins));
    }

    // Sends <moves> in time: each batch while its last move is new, a second at a time, on the grains' clock.
    private static async Task FlyAsync(IFlightGrain grain, int flight, int[] moves, int ticks)
    {
        for (var from = 0; from < ticks; from += IslandFlight.TicksPerSecond)
        {
            Game.GrainClock.Advance(TimeSpan.FromSeconds(1));
            await grain.Move(flight, [.. moves.Chunk(2).Where(move => move[0] >= from && move[0] < from + IslandFlight.TicksPerSecond).SelectMany(move => move)]);
        }
    }

    private static async Task<int> SavedCoins(Guid player)
    {
        await using var scope = Game.Services.CreateAsyncScope();
        var found = await scope.ServiceProvider.GetRequiredService<Application.Players.IPlayerService>().FindAsync(player, CancellationToken.None);
        return found?.Coins ?? throw new InvalidOperationException("no such player");
    }

    /// <summary>Off the Lighthouse and straight up until both jetpacks are dry: down by parachute, over, 0 points and nothing paid.</summary>
    [Test]
    public async Task AFlight_IsFlownFromItsMoves()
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
            Assert.That(again, Is.EqualTo(paid));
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
