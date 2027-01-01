using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Orleans.Core.Internal;
using Pspsps.Domain.Rooms;
using Pspsps.Server.Game;

namespace Pspsps.Integration.Test;

/// <summary>
/// The Night Club's music, over real connections and the real database: what one cat picks or mixes at the booth reaches
/// everyone there, and is still playing when the room has emptied and its grain gone.
/// </summary>
public sealed class ClubMusicTests
{
    private static GameFactory Game => PostgresFixture.Game;

    [Test]
    public async Task WhatOneCatPicksAndMixes_ReachesTheOthers_AndStaysWhenTheRoomHasGone()
    {
        var (tom, tomCookie) = await Game.SignInGuestAsync();
        var (_, felixCookie) = await Game.SignInGuestAsync();
        await using var tomHub = await Game.ConnectAsync(tomCookie);
        await using var felixHub = await Game.ConnectAsync(felixCookie);
        var felixHears = new ClubMusicHeard(felixHub);
        await AtTheBooth(tomHub, "rainy");
        await felixHub.InvokeAsync<RoomSnapshot>("EnterWorld", "rainy");
        await felixHub.InvokeAsync<RoomSnapshot>("GoToRoom", "night-club");

        await tomHub.InvokeAsync("PlayTrack", "techno");
        var picked = await felixHears.Next(music => music.Track == "techno");
        await tomHub.InvokeAsync("ClubLoop", "beat", "beat-busy");
        await tomHub.InvokeAsync("ClubLoop", "melody", "melody-pulse");
        var mixed = await felixHears.Next(music => music.Melody is not null);

        Assert.Multiple(() =>
        {
            Assert.That(picked.PlayerId, Is.EqualTo(tom.Id));
            Assert.That((mixed.Beat, mixed.Bass, mixed.Melody), Is.EqualTo(("beat-busy", (string?)null, "melody-pulse")));
            Assert.That(mixed.At, Is.InRange(0, ClubMusicView.Round));
        });

        // Everyone gone, and the room's grain with them: the next cat in hears what was left playing.
        await tomHub.InvokeAsync<RoomSnapshot>("GoToRoom", "town-square");
        await felixHub.InvokeAsync<RoomSnapshot>("GoToRoom", "town-square");
        await Game.Services.GetRequiredService<IGrainFactory>().GetGrain<IRoomGrain>(RoomKey.For("rainy", "night-club"))
            .Cast<IGrainManagementExtension>().DeactivateOnIdle();
        var back = await felixHub.InvokeAsync<RoomSnapshot>("GoToRoom", "night-club");

        Assert.That(back.Music, Is.Not.Null);
        Assert.Multiple(() =>
        {
            Assert.That((back.Music!.Track, back.Music.Beat, back.Music.Melody), Is.EqualTo(("techno", "beat-busy", "melody-pulse")));
            Assert.That(back.Music.PlayerId, Is.EqualTo(tom.Id));
        });
    }

    [Test]
    public async Task AwayFromTheBooth_NoCatMixes()
    {
        var (_, cookie) = await Game.SignInGuestAsync();
        await using var hub = await Game.ConnectAsync(cookie);
        await hub.InvokeAsync<RoomSnapshot>("EnterWorld", "calico");
        await hub.InvokeAsync<RoomSnapshot>("GoToRoom", "night-club");

        var refused = await Assert.ThrowsAsync<HubException>(() => hub.InvokeAsync("ClubLoop", "beat", "beat-skip"));

        Assert.That(refused!.Message, Does.Contain("Step up to the DJ booth to mix."));
    }

    [Test]
    public async Task ACatAnAdminMuted_CantPlayTheClubItsMusic()
    {
        var (admin, adminCookie) = await Game.SignInGuestAsync();
        var (felix, felixCookie) = await Game.SignInGuestAsync();
        Game.Admins.Add(admin.Id);
        await using var adminHub = await Game.ConnectAsync(adminCookie);
        await using var felixHub = await Game.ConnectAsync(felixCookie);
        await AtTheBooth(felixHub, "sunny");
        await adminHub.InvokeAsync<object>("Moderate", felix.Id, "mute", "Noise", "1h");

        var track = await Assert.ThrowsAsync<HubException>(() => felixHub.InvokeAsync("PlayTrack", "funk"));
        var loop = await Assert.ThrowsAsync<HubException>(() => felixHub.InvokeAsync("ClubLoop", "beat", "beat-skip"));

        Assert.Multiple(() =>
        {
            Assert.That(track!.Message, Does.Contain("muted"));
            Assert.That(loop!.Message, Does.Contain("muted"));
        });
    }

    // Into the Night Club of a world of its own, and up to the front of the DJ's stage.
    private static async Task AtTheBooth(HubConnection hub, string world)
    {
        await hub.InvokeAsync<RoomSnapshot>("EnterWorld", world);
        var club = await hub.InvokeAsync<RoomSnapshot>("GoToRoom", "night-club");
        var stage = club.Props.Single(prop => prop.Kind == PropKinds.ClubDjStage);
        await hub.InvokeAsync("Move", stage.X, stage.Z - stage.Radius - 0.4);
    }

    private sealed class ClubMusicHeard
    {
        private readonly System.Threading.Channels.Channel<ClubMusicView> _told = System.Threading.Channels.Channel.CreateUnbounded<ClubMusicView>();

        public ClubMusicHeard(HubConnection hub) => hub.On<ClubMusicView>("ClubMusicChanged", music => _told.Writer.TryWrite(music));

        public async Task<ClubMusicView> Next(Func<ClubMusicView, bool> match)
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            while (true)
            {
                var music = await _told.Reader.ReadAsync(timeout.Token);
                if (match(music))
                {
                    return music;
                }
            }
        }
    }
}
