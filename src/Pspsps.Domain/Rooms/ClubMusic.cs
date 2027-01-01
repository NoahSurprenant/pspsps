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

    public ClubMusic(string roomKey, string track, string? beat, string? bass, string? melody)
    {
        RoomKey = roomKey;
        (Track, Beat, Bass, Melody) = (track, beat, bass, melody);
    }

    /// <summary>The room it plays in: its world and room ("tabby/night-club").</summary>
    public string RoomKey { get; private set; }

    public string Track { get; private set; }

    public string? Beat { get; private set; }

    public string? Bass { get; private set; }

    public string? Melody { get; private set; }

    /// <summary>Who put the track on, and each loop: a muted cat's are not played (or paid) to others as theirs.</summary>
    public Guid? TrackBy { get; private set; }

    public Guid? BeatBy { get; private set; }

    public Guid? BassBy { get; private set; }

    public Guid? MelodyBy { get; private set; }

    /// <summary>Says who put each on.</summary>
    public ClubMusic PutOnBy(Guid? track, Guid? beat, Guid? bass, Guid? melody)
    {
        (TrackBy, BeatBy, BassBy, MelodyBy) = (track, beat, bass, melody);
        return this;
    }

    /// <summary>Takes on what <paramref name="playing"/> plays.</summary>
    public void Play(ClubMusic playing)
    {
        ArgumentNullException.ThrowIfNull(playing);
        (Track, Beat, Bass, Melody) = (playing.Track, playing.Beat, playing.Bass, playing.Melody);
        PutOnBy(playing.TrackBy, playing.BeatBy, playing.BassBy, playing.MelodyBy);
    }
}
