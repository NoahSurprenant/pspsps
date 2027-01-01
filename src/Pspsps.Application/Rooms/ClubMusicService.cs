using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Abstractions;
using Pspsps.Domain.Rooms;

namespace Pspsps.Application.Rooms;

/// <summary>What each DJ booth's room plays (<see cref="ClubMusic"/>), kept in the database.</summary>
public interface IClubMusicService
{
    /// <summary>What the room played last; null when no cat has put anything on there.</summary>
    Task<ClubMusic?> FindAsync(string roomKey, CancellationToken cancellationToken);

    /// <summary>Keeps what the room plays now. Called by the room's grain alone, one call at a time.</summary>
    Task SaveAsync(ClubMusic playing, CancellationToken cancellationToken);
}

internal sealed class ClubMusicService(IApplicationDbContext db) : IClubMusicService
{
    public Task<ClubMusic?> FindAsync(string roomKey, CancellationToken cancellationToken) =>
        db.ClubMusic.AsNoTracking().FirstOrDefaultAsync(m => m.RoomKey == roomKey, cancellationToken);

    public async Task SaveAsync(ClubMusic playing, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(playing);
        var kept = await db.ClubMusic.FirstOrDefaultAsync(m => m.RoomKey == playing.RoomKey, cancellationToken);
        if (kept is null)
        {
            db.ClubMusic.Add(playing);
        }
        else
        {
            (kept.Track, kept.Beat, kept.Bass, kept.Melody, kept.ChangedBy) =
                (playing.Track, playing.Beat, playing.Bass, playing.Melody, playing.ChangedBy);
        }

        await db.SaveChangesAsync(cancellationToken);
    }
}
