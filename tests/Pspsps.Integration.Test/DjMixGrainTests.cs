using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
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
    public async Task ASong_IsPaidOnce_ThenThereIsNoneToFinish()
    {
        var grain = GrainOf(Guid.NewGuid());
        await grain.Start();
        await grain.Play(3);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(40));

        var paid = await grain.Finish();
        var again = await grain.Finish();

        Assert.Multiple(() =>
        {
            Assert.That(paid, Is.EqualTo(3 * 40 / DjMix.PointsPerCoin));
            Assert.That(again, Is.EqualTo(-1));
        });
    }

    [Test]
    public async Task LoopsPlayedWithNoSongRecording_CountForNothing()
    {
        var grain = GrainOf(Guid.NewGuid());

        await grain.Play(3);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(60));
        var none = await grain.Finish();
        await grain.Start();
        Game.GrainClock.Advance(TimeSpan.FromSeconds(60));
        var fresh = await grain.Finish();

        Assert.Multiple(() =>
        {
            Assert.That(none, Is.EqualTo(-1), "no song to finish");
            Assert.That(fresh, Is.Zero, "a new song starts with nothing playing");
        });
    }

    [Test]
    public async Task ACatThatLeftTheClub_EarnsNothingAfterItLeft()
    {
        var grain = GrainOf(Guid.NewGuid());
        await grain.Start();
        await grain.Play(3);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(20));

        // What the hub does as the cat leaves the booth's room (GameHub.StopMixingIn); a modified page keeps claiming.
        await grain.Play(0);
        Game.GrainClock.Advance(TimeSpan.FromSeconds(120));

        Assert.That(await grain.Finish(), Is.EqualTo(3 * 20 / DjMix.PointsPerCoin));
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
