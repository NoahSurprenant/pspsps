using Microsoft.AspNetCore.SignalR;
using Pspsps.Server.Game;

namespace Pspsps.Server.Hubs;

// The games a player plays on their own screen, timed and paid by their grains (SoloGameGrain).
public sealed partial class GameHub
{
    /// <summary>The herding game's home: what starting or finishing a round away from it is told.</summary>
    internal const string HerdAtThePetPark = "Frogs are herded at the pen in the Pet Park.";

    private const string DjBoothIsInTheClub = "The DJ booth is in the Night Club.";

    // One of the games: which room it is started in (and, where <EndsThere>, ended in), what a cat elsewhere is told, what one
    // that ends without a start is told, and its grain's start and end.
    private sealed record SoloGame(
        Func<Domain.Rooms.RoomDefinition, bool> Has, string Where, bool EndsThere, string NotStarted, Func<int, Task> Start, Func<int, int, int, Task<int>> Finish);

    private SoloGame SoloGameOf(string game) => game switch
    {
        "cart" => new(room => room.HasMineCart, "The mine cart is in the Old Tunnels.", false, "That ride wasn't started.",
            grains.GetGrain<ICartRunGrain>(PlayerId).StartRun, (run, score, _) => grains.GetGrain<ICartRunGrain>(PlayerId).FinishPaid(run, score)),
        "haul" => new(room => room.HasCatnipSacks, "The catnip truck unloads at the Cat Café.", false, "That game wasn't started.",
            grains.GetGrain<ICatnipHaulGrain>(PlayerId).StartRun, (run, score, _) => grains.GetGrain<ICatnipHaulGrain>(PlayerId).FinishPaid(run, score)),
        "pizza" => new(room => room.HasPizzaBelt, "The pizza belt is in the Pizza Parlor.", false, "That shift wasn't started.",
            grains.GetGrain<IPizzaShiftGrain>(PlayerId).StartRun, (run, score, _) => grains.GetGrain<IPizzaShiftGrain>(PlayerId).FinishPaid(run, score)),
        "tube" => new(room => room.HasSpeedboat, "The boat is at the Dock.", false, "That ride wasn't started.",
            grains.GetGrain<ITubeRideGrain>(PlayerId).StartRun, (run, score, _) => grains.GetGrain<ITubeRideGrain>(PlayerId).FinishPaid(run, score)),
        "herding" => new(room => room.HasHerdingPen, HerdAtThePetPark, true, "That round wasn't started.",
            grains.GetGrain<IHerdingGrain>(PlayerId).StartRun, (run, caught, left) => grains.GetGrain<IHerdingGrain>(PlayerId).FinishPaid(run, caught, left)),
        "mix" => new(room => room.HasDjBooth, DjBoothIsInTheClub, true, "That song wasn't started.",
            grains.GetGrain<IDjMixGrain>(PlayerId).StartRun, (run, _, _) => grains.GetGrain<IDjMixGrain>(PlayerId).FinishPaid(run)),
        _ => throw new HubException("That isn't a game."),
    };

    /// <summary>
    /// Starts <paramref name="game"/> ("cart", "haul", "pizza", "tube", "herding" or "mix"), from its thing in the room this tab's
    /// cat is in. <paramref name="run"/> is the page's number for it: a start sent again, its answer lost, changes nothing.
    /// </summary>
    public async Task StartGame(string game, int run)
    {
        var solo = SoloGameOf(game);
        await EnsureInRoomWith(solo.Has, solo.Where);
        await solo.Start(run);
    }

    /// <summary>
    /// Ends the page's <paramref name="run"/> of <paramref name="game"/> and pays for it (Domain's CartRunPay, CatnipPay, PizzaPay,
    /// TubePay, HerdPay and DjMix): for its <paramref name="score"/> (herding: the frogs in the pen), a claim held against the
    /// time it had, and the half-seconds <paramref name="left"/> on a round's clock. Asked again it says the same; a run another
    /// has taken the place of is refused, and the other goes on. The coins paid, and the player's coins after.
    /// </summary>
    public async Task<CartRunPaidView> FinishGame(string game, int run, int score, int left)
    {
        var solo = SoloGameOf(game);
        if (solo.EndsThere)
        {
            await EnsureInRoomWith(solo.Has, solo.Where);
        }
        else
        {
            await EnsureCurrentTab();
        }

        int coins;
        try
        {
            coins = await solo.Finish(run, score, left);
        }
        catch (GameRuleException e)
        {
            throw new HubException(e.Message);
        }

        return coins < 0 ? throw new HubException(solo.NotStarted) : new CartRunPaidView(coins, await CoinsAsync());
    }

    /// <summary>
    /// The song recording has <paramref name="loops"/> loops playing from now: the server times them
    /// (<see cref="Domain.Mixing.DjMix"/>). Only from the booth's room: a cat that left it stopped its song (StopMixingIn).
    /// </summary>
    public async Task MixLoops(int loops)
    {
        await EnsureInRoomWith(room => room.HasDjBooth, DjBoothIsInTheClub);
        await grains.GetGrain<IDjMixGrain>(PlayerId).Play(loops);
    }

    // What a page from before the runs had numbers calls: a page left open plays on through an update.
    public Task StartCartRun() => StartGame("cart", 0);

    public Task<CartRunPaidView> FinishCartRun(int score) => FinishGame("cart", 0, score, 0);

    public Task StartCatnipHaul() => StartGame("haul", 0);

    public Task<CartRunPaidView> FinishCatnipHaul(int score) => FinishGame("haul", 0, score, 0);

    public Task StartPizzaShift() => StartGame("pizza", 0);

    public Task<CartRunPaidView> FinishPizzaShift(int score) => FinishGame("pizza", 0, score, 0);

    public Task StartTubeRide() => StartGame("tube", 0);

    public Task<CartRunPaidView> FinishTubeRide(int score) => FinishGame("tube", 0, score, 0);

    public Task StartHerding() => StartGame("herding", 0);

    public Task<CartRunPaidView> FinishHerding(int caught, int halfSecondsLeft) => FinishGame("herding", 0, caught, halfSecondsLeft);

    public Task StartMixing() => StartGame("mix", 0);

    public Task<CartRunPaidView> FinishMixing() => FinishGame("mix", 0, 0, 0);
}
