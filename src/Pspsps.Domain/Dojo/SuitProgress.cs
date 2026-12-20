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
/// The bars of a suit earned piece by piece, the same for every suit: each piece takes a full bar (<see cref="PerPiece"/>),
/// earned one after another in the suit's order; what is added past a full bar goes on to the next piece; a player's
/// progress is one number, the points earned in all, never more than the whole suit.
/// </summary>
internal static class SuitBars
{
    /// <summary>A full bar: what each piece takes, in percent.</summary>
    public const int PerPiece = 100;

    /// <summary>The points that earn every piece of <paramref name="pieces"/>.</summary>
    public static int Full(IReadOnlyList<string> pieces) => PerPiece * pieces.Count;

    /// <summary>The points after <paramref name="more"/> are added to <paramref name="points"/>: never past the whole suit.</summary>
    public static int Add(IReadOnlyList<string> pieces, int points, int more) => Math.Min(Full(pieces), Math.Max(0, points) + Math.Max(0, more));

    /// <summary>Where <paramref name="points"/> stand toward <paramref name="pieces"/>.</summary>
    public static SuitProgress Of(IReadOnlyList<string> pieces, int points)
    {
        var clamped = Math.Clamp(points, 0, Full(pieces));
        var earned = clamped / PerPiece;
        return earned >= pieces.Count
            ? new SuitProgress([.. pieces], null, PerPiece)
            : new SuitProgress([.. pieces.Take(earned)], pieces[earned], clamped % PerPiece);
    }
}
