using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Game;

// What a DJ booth's room plays: held with the room, told to everyone in it, and kept in the database, so it stays when the
// room empties, moves to another pod or the server starts again.
internal sealed partial class RoomGrain
{
    // The longest the room's turn waits on the database for its music: everything else in the room waits behind it.
    private static readonly TimeSpan MusicPatience = TimeSpan.FromSeconds(3);

    public async Task DropClubMusic(Guid playerId)
    {
        if (_world is null && _state.DropMusicOf(playerId))
        {
            await MusicChanged();
        }

        // Asking can be what activated this room.
        GoIfEmpty();
    }

    private async Task RestoreMusic(CancellationToken cancellationToken)
    {
        if (_state.Track is null)
        {
            return;
        }

        try
        {
            using var patience = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            patience.CancelAfter(MusicPatience);
            await using var scope = scopes.CreateAsyncScope();
            if (await scope.ServiceProvider.GetRequiredService<IClubMusicService>().FindAsync(_key, patience.Token) is { } kept)
            {
                _state.Restore(kept);
            }
        }
        catch (Exception e) when (!cancellationToken.IsCancellationRequested)
        {
            // The room opens with its own track rather than not at all.
            LogMusicNotRead(logger, e, _key);
        }
    }

    private ClubMusicView? MusicView() => _state.Track is { } track
        ? new ClubMusicView(
            _state.TrackBy, track, _state.Beat, _state.Bass, _state.Melody, ClubMusicView.AtOf(time.GetUtcNow()),
            _state.BeatBy, _state.BassBy, _state.MelodyBy)
        : null;

    private async Task MusicChanged()
    {
        var view = MusicView()!;
        await broadcaster.ClubMusicChanged(_key, view);
        try
        {
            using var patience = new CancellationTokenSource(MusicPatience);
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<IClubMusicService>().SaveAsync(
                new ClubMusic(_key, view.Track, view.Beat, view.Bass, view.Melody).PutOnBy(view.TrackBy, view.BeatBy, view.BassBy, view.MelodyBy),
                patience.Token);
        }
        catch (Exception e)
        {
            // It plays on; only the next start of the room would not have it.
            LogMusicNotSaved(logger, e, _key);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "What room {RoomKey} played couldn't be read")]
    private static partial void LogMusicNotRead(ILogger logger, Exception exception, string roomKey);

    [LoggerMessage(Level = LogLevel.Warning, Message = "What room {RoomKey} plays couldn't be saved")]
    private static partial void LogMusicNotSaved(ILogger logger, Exception exception, string roomKey);
}
