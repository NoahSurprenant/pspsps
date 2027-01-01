namespace Pspsps.Domain.Rooms;

/// <summary>
/// What a DJ booth's room plays, as it is kept in the database so it stays when the room empties or the server starts again:
/// the track, and the loops a cat mixed live over it (none: the track plays), with who changed it last.
/// </summary>
public sealed class ClubMusic
{
    /// <summary>The room it plays in: its world and room ("tabby/night-club").</summary>
    public required string RoomKey { get; init; }

    public required string Track { get; set; }

    public string? Beat { get; set; }

    public string? Bass { get; set; }

    public string? Melody { get; set; }

    public Guid? ChangedBy { get; set; }

    /// <summary>Whether a cat's loops play instead of the track.</summary>
    public bool IsMix => Beat is not null || Bass is not null || Melody is not null;
}
