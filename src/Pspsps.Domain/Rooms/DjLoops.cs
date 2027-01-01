namespace Pspsps.Domain.Rooms;

/// <summary>
/// The DJ mixer's loops, each in one of its three rows (client/src/djMix.ts has the same list): what a cat at the booth may
/// put into the club's music.
/// </summary>
public static class DjLoops
{
    private static readonly Dictionary<string, string[]> ByRow = new(StringComparer.Ordinal)
    {
        ["beat"] = ["beat-steady", "beat-skip", "beat-busy"],
        ["bass"] = ["bass-a", "bass-c", "bass-e"],
        ["melody"] = ["melody-square", "melody-pulse", "melody-triangle"],
    };

    public static IReadOnlyCollection<string> Rows => ByRow.Keys;

    public static bool IsRow(string? row) => row is not null && ByRow.ContainsKey(row);

    public static bool IsInRow(string? loop, string row) => loop is not null && ByRow.TryGetValue(row, out var loops) && loops.Contains(loop);
}
