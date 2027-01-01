namespace Pspsps.Domain.Rooms;

/// <summary>
/// What a DJ booth's room plays, as it is kept in the database so it stays when the room empties or the server starts again:
/// the track, and the loops a cat mixed live over it (none: the track plays), with who changed it last.
/// </summary>
public sealed class ClubMusic
{
    private ClubMusic()
    {
        RoomKey = "";
        Track = "";
    }

    public ClubMusic(string roomKey, string track, string? beat, string? bass, string? melody, Guid? changedBy)
    {
        RoomKey = roomKey;
        (Track, Beat, Bass, Melody, ChangedBy) = (track, beat, bass, melody, changedBy);
    }

    /// <summary>The room it plays in: its world and room ("tabby/night-club").</summary>
    public string RoomKey { get; private set; }

    public string Track { get; private set; }

    public string? Beat { get; private set; }

    public string? Bass { get; private set; }

    public string? Melody { get; private set; }

    public Guid? ChangedBy { get; private set; }

    /// <summary>Takes on what <paramref name="playing"/> plays.</summary>
    public void Play(ClubMusic playing)
    {
        ArgumentNullException.ThrowIfNull(playing);
        (Track, Beat, Bass, Melody, ChangedBy) = (playing.Track, playing.Beat, playing.Bass, playing.Melody, playing.ChangedBy);
    }
}
