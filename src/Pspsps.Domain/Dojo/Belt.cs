namespace Pspsps.Domain.Dojo;

/// <summary>The belts, earned by duels won (they need not be in a row).</summary>
public static class Belt
{
    private static readonly (string Name, int Wins)[] Belts =
    [
        ("White", 5), ("Yellow", 13), ("Orange", 21), ("Green", 30), ("Blue", 40), ("Red", 52), ("Purple", 64), ("Brown", 76), ("Black", 88),
    ];

    /// <summary>The belt <paramref name="wins"/> have earned, or null before the first.</summary>
    public static string? Of(int wins) => Belts.LastOrDefault(b => wins >= b.Wins).Name;

    /// <summary>The next belt and the wins it takes, or null at black.</summary>
    public static (string Name, int Wins)? Next(int wins) =>
        Array.FindIndex(Belts, b => wins < b.Wins) is var i && i >= 0 ? Belts[i] : null;

    public static bool IsBlack(int wins) => wins >= Belts[^1].Wins;
}
