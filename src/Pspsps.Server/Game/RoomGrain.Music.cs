using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Game;

// What a DJ booth's room plays: held with the room, told to everyone in it, and kept in the database, so it stays when the
// room empties, moves to another pod or the server starts again.
internal sealed partial class RoomGrain
{
    private async Task RestoreMusic(CancellationToken cancellationToken)
    {
        if (_state.Track is null)
        {
            return;
        }

        try
        {
            await using var scope = scopes.CreateAsyncScope();
            if (await scope.ServiceProvider.GetRequiredService<IClubMusicService>().FindAsync(_key, cancellationToken) is { } kept)
            {
                _state.Restore(kept);
            }
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // The room opens with its own track rather than not at all.
            LogMusicNotRead(logger, e, _key);
        }
    }

    private ClubMusicView? MusicView() => _state.Track is { } track
        ? new ClubMusicView(_state.MusicChangedBy, track, _state.Beat, _state.Bass, _state.Melody, ClubMusicView.AtOf(time.GetUtcNow()))
        : null;

    private async Task MusicChanged()
    {
        var view = MusicView()!;
        await broadcaster.ClubMusicChanged(_key, view);
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<IClubMusicService>().SaveAsync(
                new ClubMusic { RoomKey = _key, Track = view.Track, Beat = view.Beat, Bass = view.Bass, Melody = view.Melody, ChangedBy = view.PlayerId },
                CancellationToken.None);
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
