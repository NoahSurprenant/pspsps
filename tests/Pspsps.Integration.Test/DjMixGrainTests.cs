using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Orleans.Core.Internal;
using Pspsps.Domain.Mixing;
using Pspsps.Server.Game;

namespace Pspsps.Integration.Test;

/// <summary>
/// A player's song at the DJ booth's mixer, on the real grain (DjMixGrain) and its clock: paid once, timed by the server,
/// and never for what plays after the cat left the booth's room (the hub stops it then: Play(0)).
/// </summary>
public sealed class DjMixGrainTests
{
    private static GameFactory Game => PostgresFixture.Game;

    private static IDjMixGrain GrainOf(Guid player) =>
        Game.Services.GetRequiredService<IGrainFactory>().GetGrain<IDjMixGrain>(player);

    [Test]
    public async Task ASong_IsPaidOnce_AndItsEndAskedForAgain_SaysTheSame()
    {
        var (player, _) = await Game.SignInGuestAsync();
        var grain = GrainOf(player.Id);
        await grain.StartRun(1);
        await grain.Play(3);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(40));

        var paid = await grain.FinishPaid(1);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(40));
        var again = await grain.FinishPaid(1);

        Assert.Multiple(() =>
        {
            Assert.That(paid, Is.EqualTo(3 * 40 / DjMix.PointsPerCoin));
            Assert.That(again, Is.EqualTo(paid));
        });
        Assert.That(await SavedCoins(player.Id), Is.EqualTo(player.Coins + paid));

        // The next song is its own.
        await grain.StartRun(2);
        Assert.That(await grain.FinishPaid(2), Is.Zero);
    }

    /// <summary>As the song's, for a game whose score the browser claims (ClaimedGameGrain: the cart, and the four like it).</summary>
    [Test]
    public async Task ARide_IsPaidOnce_AndItsEndAskedForAgain_SaysTheSame()
    {
        var (player, _) = await Game.SignInGuestAsync();
        var grain = Game.Services.GetRequiredService<IGrainFactory>().GetGrain<ICartRunGrain>(player.Id);
        Assert.That(await grain.FinishPaid(1, 1000), Is.EqualTo(-1), "none started");
        await grain.StartRun(1);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(60));

        var paid = await grain.FinishPaid(1, 1000);
        var again = await grain.FinishPaid(1, 1000);

        Assert.That((paid, again), Is.EqualTo((40, 40)));
        Assert.That(await SavedCoins(player.Id), Is.EqualTo(player.Coins + 40));
    }

    /// <summary>The end of a ride sent late, once the next is going, leaves the next alone, as does a start sent again.</summary>
    [Test]
    public async Task ACallForAnotherRide_NeverTouchesTheOneGoing()
    {
        var (player, _) = await Game.SignInGuestAsync();
        var grain = Game.Services.GetRequiredService<IGrainFactory>().GetGrain<ICartRunGrain>(player.Id);
        await grain.StartRun(1);
        await grain.StartRun(2);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(60));

        var late = await grain.FinishPaid(1, 0);
        await grain.StartRun(1);
        await grain.StartRun(2);
        var paid = await grain.FinishPaid(2, 1000);
        await grain.StartRun(2);
        var again = await grain.FinishPaid(2, 1000);

        Assert.That((late, paid, again), Is.EqualTo((-1, 40, 40)));
        Assert.That(await SavedCoins(player.Id), Is.EqualTo(player.Coins + 40));
    }

    /// <summary>A page from before rides had numbers starts and ends its own as it did.</summary>
    [Test]
    public async Task RidesWithNoNumber_EachStartAnew()
    {
        var (player, _) = await Game.SignInGuestAsync();
        var grain = Game.Services.GetRequiredService<IGrainFactory>().GetGrain<ICartRunGrain>(player.Id);
        var paid = new List<int>();
        for (var ride = 0; ride < 2; ride++)
        {
            await grain.StartRun(0);
            Game.GrainClock.Advance(TimeSpan.FromSeconds(60));
            paid.Add(await grain.FinishPaid(0, 1000));
        }

        Assert.That(paid, Is.EqualTo(new[] { 40, 40 }));
        Assert.That(await SavedCoins(player.Id), Is.EqualTo(player.Coins + 80));
    }

    /// <summary>The server that timed a ride is replaced: the next pays it for all its time, once, whichever of them is asked again.</summary>
    [Test]
    public async Task ARideWhoseServerIsReplaced_IsPaidByTheNext_Once()
    {
        var (player, _) = await Game.SignInGuestAsync();
        var grain = Game.Services.GetRequiredService<IGrainFactory>().GetGrain<ICartRunGrain>(player.Id);
        await grain.StartRun(1);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(60));

        await grain.Cast<IGrainManagementExtension>().DeactivateOnIdle();
        var paid = await grain.FinishPaid(1, 1000);
        await grain.Cast<IGrainManagementExtension>().DeactivateOnIdle();
        var again = await grain.FinishPaid(1, 1000);

        Assert.That((paid, again), Is.EqualTo((40, 40)));
        Assert.That(await SavedCoins(player.Id), Is.EqualTo(player.Coins + 40));
    }

    [Test]
    public async Task ASongWhoseServerIsReplaced_KeepsWhatItScored_AndGoesOn()
    {
        var (player, _) = await Game.SignInGuestAsync();
        var grain = GrainOf(player.Id);
        await grain.StartRun(1);
        await grain.Play(3);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(20));

        await grain.Cast<IGrainManagementExtension>().DeactivateOnIdle();
        // Answered by the next activation, once the old one has gone (as the hub says it when the connection closes): nothing
        // counts until the browser is back and says what plays.
        await grain.Play(0);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(30));
        await grain.Play(1);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(10));

        Assert.That(await grain.FinishPaid(1), Is.EqualTo(((3 * 20) + 10) / DjMix.PointsPerCoin));
    }

    [Test]
    public async Task ARideLeftLongAgo_IsNotTakenUp()
    {
        var (player, _) = await Game.SignInGuestAsync();
        var grain = Game.Services.GetRequiredService<IGrainFactory>().GetGrain<ICartRunGrain>(player.Id);
        await grain.StartRun(1);
        await grain.Cast<IGrainManagementExtension>().DeactivateOnIdle();
        Game.GrainClock.Advance(Domain.Runs.KeptGame.Longest + TimeSpan.FromSeconds(1));

        Assert.That(await grain.FinishPaid(1, 1000), Is.EqualTo(-1));
    }

    private static async Task<int> SavedCoins(Guid player)
    {
        await using var scope = Game.Services.CreateAsyncScope();
        var found = await scope.ServiceProvider.GetRequiredService<Application.Players.IPlayerService>().FindAsync(player, CancellationToken.None);
        return found?.Coins ?? throw new InvalidOperationException("no such player");
    }

    [Test]
    public async Task LoopsPlayedWithNoSongRecording_CountForNothing()
    {
        var grain = GrainOf(Guid.NewGuid());

        await grain.Play(3);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(60));
        var none = await grain.FinishPaid(1);
        await grain.StartRun(1);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(60));
        var fresh = await grain.FinishPaid(1);

        Assert.Multiple(() =>
        {
            Assert.That(none, Is.EqualTo(-1), "no song to finish");
            Assert.That(fresh, Is.Zero, "a new song starts with nothing playing");
        });
    }

    [Test]
    public async Task ACatThatLeftTheClub_EarnsNothingAfterItLeft()
    {
        var (player, _) = await Game.SignInGuestAsync();
        var grain = GrainOf(player.Id);
        await grain.StartRun(1);
        await grain.Play(3);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(20));

        // What the hub does as the cat leaves the booth's room (GameHub.StopMixingIn); a modified page keeps claiming.
        await grain.Play(0);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(120));

        Assert.That(await grain.FinishPaid(1), Is.EqualTo(3 * 20 / DjMix.PointsPerCoin));
    }

    [Test]
    public async Task OutsideARoomWithTheBooth_ASongIsRefused_StartLoopsAndFinish()
    {
        var (_, hub) = await Game.ConnectGuestAsync();
        await using var _ = hub;
        await hub.InvokeAsync<RoomSnapshot>("EnterWorld", "siamese");

        var start = await Assert.ThrowsAsync<HubException>(() => hub.InvokeAsync("StartMixing"));
        var loops = await Assert.ThrowsAsync<HubException>(() => hub.InvokeAsync("MixLoops", 3));
        var finish = await Assert.ThrowsAsync<HubException>(() => hub.InvokeAsync<CartRunPaidView>("FinishMixing"));

        Assert.Multiple(() =>
        {
            Assert.That(start!.Message, Does.Contain("The DJ booth is in the Night Club."));
            Assert.That(loops!.Message, Does.Contain("The DJ booth is in the Night Club."));
            Assert.That(finish!.Message, Does.Contain("The DJ booth is in the Night Club."));
        });
    }
}
