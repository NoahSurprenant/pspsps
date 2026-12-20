namespace Pspsps.Domain.Dojo;

/// <summary>
/// A player's progress to a suit earned piece by piece (<see cref="FireSuit"/>, <see cref="WaterSuit"/>): the pieces earned
/// (item IDs, in order), the piece being earned now (null once all are) and how full its bar is, in percent.
/// </summary>
public sealed record SuitProgress(IReadOnlyList<string> Earned, string? Working, int Percent)
{
    /// <summary>Every piece earned: the suit is complete.</summary>
    public bool Complete => Working is null;
}

/// <summary>
/// The bars of a suit earned piece by piece, the same for every suit: a player's progress is one number, the experience
/// earned in all, never more than the whole suit; each piece is earned once the experience reaches its threshold (the
/// suit's thresholds, one per piece in the suit's order, each higher than the last: later pieces take more), and the bar
/// shows how far the experience is from the last piece's threshold to the next one's.
/// </summary>
internal static class SuitBars
{
    /// <summary>A full bar, in percent.</summary>
    public const int FullBar = 100;

    /// <summary>The experience that earns every piece: the last threshold.</summary>
    public static int Full(IReadOnlyList<int> thresholds) => thresholds[^1];

    /// <summary>The experience after <paramref name="more"/> is added to <paramref name="points"/>: never past the whole suit.</summary>
    public static int Add(IReadOnlyList<int> thresholds, int points, int more) =>
        Math.Min(Full(thresholds), Math.Max(0, points) + Math.Max(0, more));

    /// <summary>
    /// What a finished game adds for the cat in <paramref name="place"/> (1 the winner) at a table of <paramref name="cats"/>,
    /// from <paramref name="table"/> (a row per table size, from two cats up, each a column per place): nothing for a place
    /// past the table's; a table smaller or bigger than the rows have counts as the nearest.
    /// </summary>
    public static int PointsFor(int[][] table, int cats, int place)
    {
        var row = table[Math.Clamp(cats, 2, table.Length + 1) - 2];
        return place >= 1 && place <= row.Length ? row[place - 1] : 0;
    }

    /// <summary>Where <paramref name="points"/> stand toward <paramref name="pieces"/>, each earned at its threshold in <paramref name="thresholds"/>.</summary>
    public static SuitProgress Of(IReadOnlyList<string> pieces, IReadOnlyList<int> thresholds, int points)
    {
        var clamped = Math.Clamp(points, 0, Full(thresholds));
        var earned = thresholds.Count(threshold => clamped >= threshold);
        if (earned >= pieces.Count)
        {
            return new SuitProgress([.. pieces], null, FullBar);
        }

        var from = earned == 0 ? 0 : thresholds[earned - 1];
        return new SuitProgress([.. pieces.Take(earned)], pieces[earned], (clamped - from) * FullBar / (thresholds[earned] - from));
    }
}
