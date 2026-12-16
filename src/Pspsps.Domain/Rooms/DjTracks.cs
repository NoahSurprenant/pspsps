namespace Pspsps.Domain.Rooms;

/// <summary>
/// The tracks a cat can put on at a DJ booth (<see cref="PropKinds.ClubDjStage"/>): each is a style the dance floor's
/// lights show (client/src/djTracks.ts, which has the same list). The first is the room's own lights.
/// </summary>
public static class DjTracks
{
    private static readonly (string Id, string Name)[] Tracks =
    [
        ("disco", "Disco"),
        ("techno", "Techno"),
        ("lofi", "Lo-fi"),
        ("funk", "Funk"),
    ];

    public static IReadOnlyList<string> All { get; } = [.. Tracks.Select(t => t.Id)];

    /// <summary>What a room with a booth plays until a cat picks something else.</summary>
    public static string Default => All[0];

    public static bool IsKnown(string? track) => track is not null && All.Contains(track);

    /// <summary>The name a track is shown by.</summary>
    public static string NameOf(string track) =>
        Tracks.FirstOrDefault(t => t.Id == track).Name ?? throw new ArgumentOutOfRangeException(nameof(track), track, "Not a track.");
}
