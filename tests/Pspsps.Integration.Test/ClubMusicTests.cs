using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Orleans.Core.Internal;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Worlds;
using Pspsps.Infrastructure.Persistence;
using Pspsps.Server.Game;

namespace Pspsps.Integration.Test;

/// <summary>
/// The DJ booth's music, over real connections and the real database: what one cat picks or mixes reaches everyone in the
/// room, and is still playing when the room has emptied and its grain gone. The booth stands in the café, in a draft only
/// the admins' preview world plays.
/// </summary>
public sealed class ClubMusicTests
{
    private static GameFactory Game => PostgresFixture.Game;

    private static PspspsDbContext Db() => new(new DbContextOptionsBuilder<PspspsDbContext>()
        .UseNpgsql(PostgresFixture.ConnectionString)
        .UseSnakeCaseNamingConvention()
        .Options);

    [Test]
    public async Task WhatOneCatPicksAndMixes_ReachesTheOthers_AndStaysWhenTheRoomHasGone()
    {
        var ct = CancellationToken.None;
        var (tom, tomCookie) = await Game.SignInGuestAsync();
        var (felix, felixCookie) = await Game.SignInGuestAsync();
        Game.Admins.Add(tom.Id);
        Game.Admins.Add(felix.Id);
        await using var db = Db();
        var editor = new RoomEditor(db, Game.Services.GetRequiredService<IRoomLibrary>(), TimeProvider.System);
        var cafe = (await editor.GetAsync("cafe", ct))!.Published!;
        var stage = new Prop(PropKinds.ClubDjStage, new Position(1.5, 0.5), 0.6, Block: 0.3);

        try
        {
            Assert.That(await editor.SaveDraftAsync("cafe", cafe with { Props = [.. cafe.Props, stage] }, tom.Id, null, ct), Is.Empty);
            await using var tomHub = await Game.ConnectAsync(tomCookie);
            await using var felixHub = await Game.ConnectAsync(felixCookie);
            var felixHears = new ClubMusicHeard(felixHub);
            await tomHub.InvokeAsync<RoomSnapshot>("EnterWorld", WorldCatalog.PreviewId);
            await tomHub.InvokeAsync<RoomSnapshot>("GoToRoom", "cafe");
            await tomHub.InvokeAsync("Move", stage.Spot.X, stage.Spot.Z - stage.Radius - 0.4);
            await felixHub.InvokeAsync<RoomSnapshot>("EnterWorld", WorldCatalog.PreviewId);
            await felixHub.InvokeAsync<RoomSnapshot>("GoToRoom", "cafe");

            await tomHub.InvokeAsync("PlayTrack", "techno");
            var picked = await felixHears.Next(music => music.Track == "techno");
            await tomHub.InvokeAsync("ClubLoop", "beat", "beat-busy");
            await tomHub.InvokeAsync("ClubLoop", "melody", "melody-pulse");
            var mixed = await felixHears.Next(music => music.Melody is not null);

            Assert.Multiple(() =>
            {
                Assert.That(picked.TrackBy, Is.EqualTo(tom.Id));
                Assert.That((mixed.Beat, mixed.Bass, mixed.Melody), Is.EqualTo(("beat-busy", (string?)null, "melody-pulse")));
                Assert.That(mixed.At, Is.InRange(0, ClubMusicView.Round));
            });

            // Everyone gone, and the room's grain with them: the next cat in hears what was left playing.
            await tomHub.InvokeAsync<RoomSnapshot>("GoToRoom", "town-square");
            await felixHub.InvokeAsync<RoomSnapshot>("GoToRoom", "town-square");
            await Game.Services.GetRequiredService<IGrainFactory>().GetGrain<IRoomGrain>(RoomKey.For(WorldCatalog.PreviewId, "cafe"))
                .Cast<IGrainManagementExtension>().DeactivateOnIdle();
            var back = await felixHub.InvokeAsync<RoomSnapshot>("GoToRoom", "cafe");

            Assert.That(back.Music, Is.Not.Null);
            Assert.Multiple(() =>
            {
                Assert.That((back.Music!.Track, back.Music.Beat, back.Music.Melody), Is.EqualTo(("techno", "beat-busy", "melody-pulse")));
                Assert.That((back.Music.TrackBy, back.Music.BeatBy), Is.EqualTo(((Guid?)tom.Id, (Guid?)tom.Id)));
            });
        }
        finally
        {
            await editor.DiscardDraftAsync("cafe", tom.Id, ct);
        }
    }

    [Test]
    public async Task AnAdminsMute_StopsTheCatsLoops_ForGood_AndADatabaseThatHangs_NeverHoldsTheRoom()
    {
        var ct = CancellationToken.None;
        var (admin, adminCookie) = await Game.SignInGuestAsync();
        var (tom, tomCookie) = await Game.SignInGuestAsync();
        Game.Admins.Add(admin.Id);
        Game.Admins.Add(tom.Id);
        await using var db = Db();
        var editor = new RoomEditor(db, Game.Services.GetRequiredService<IRoomLibrary>(), TimeProvider.System);
        var cafe = (await editor.GetAsync("cafe", ct))!.Published!;
        var stage = new Prop(PropKinds.ClubDjStage, new Position(1.5, 0.5), 0.6, Block: 0.3);

        try
        {
            Assert.That(await editor.SaveDraftAsync("cafe", cafe with { Props = [.. cafe.Props, stage] }, admin.Id, null, ct), Is.Empty);
            await using var adminHub = await Game.ConnectAsync(adminCookie);
            await using var tomHub = await Game.ConnectAsync(tomCookie);
            var tomHears = new ClubMusicHeard(tomHub);
            await tomHub.InvokeAsync<RoomSnapshot>("EnterWorld", WorldCatalog.PreviewId);
            await tomHub.InvokeAsync<RoomSnapshot>("GoToRoom", "cafe");
            await tomHub.InvokeAsync("Move", stage.Spot.X, stage.Spot.Z - stage.Radius - 0.4);

            await using (await db.Database.BeginTransactionAsync(ct))
            {
                await db.Database.ExecuteSqlRawAsync("LOCK TABLE club_music IN ACCESS EXCLUSIVE MODE", ct);
                // Heard by the room, and the call answers, though the table can't be written.
                await tomHub.InvokeAsync("ClubLoop", "beat", "beat-busy").WaitAsync(TimeSpan.FromSeconds(15), ct);
            }

            await tomHub.InvokeAsync("ClubLoop", "bass", "bass-a");
            await tomHears.Next(music => music.Bass == "bass-a");

            // An admin only to have walked into the preview world: admins aren't muted.
            Game.Admins.Remove(tom.Id);
            await adminHub.InvokeAsync<object>("Moderate", tom.Id, "mute", "Noise", "1h");

            var after = await tomHears.Next(music => music.Bass is null);
            Assert.That((after.Beat, after.BeatBy), Is.EqualTo(((string?)null, (Guid?)null)));
            var kept = await db.ClubMusic.AsNoTracking().SingleAsync(m => m.RoomKey == RoomKey.For(WorldCatalog.PreviewId, "cafe"), ct);
            Assert.That((kept.Beat, kept.Bass), Is.EqualTo(((string?)null, (string?)null)));
        }
        finally
        {
            await editor.DiscardDraftAsync("cafe", admin.Id, ct);
        }
    }

    [Test]
    public async Task ACatAnAdminMuted_CantPlayTheRoomItsMusic()
    {
        var (admin, adminCookie) = await Game.SignInGuestAsync();
        var (felix, felixCookie) = await Game.SignInGuestAsync();
        Game.Admins.Add(admin.Id);
        await using var adminHub = await Game.ConnectAsync(adminCookie);
        await using var felixHub = await Game.ConnectAsync(felixCookie);
        await felixHub.InvokeAsync<RoomSnapshot>("EnterWorld", "siamese");
        await adminHub.InvokeAsync<object>("Moderate", felix.Id, "mute", "Noise", "1h");

        var track = await Assert.ThrowsAsync<HubException>(() => felixHub.InvokeAsync("PlayTrack", "funk"));
        var loop = await Assert.ThrowsAsync<HubException>(() => felixHub.InvokeAsync("ClubLoop", "beat", "beat-skip"));

        Assert.Multiple(() =>
        {
            Assert.That(track!.Message, Does.Contain("muted"));
            Assert.That(loop!.Message, Does.Contain("muted"));
        });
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
