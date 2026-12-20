using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Dojo;

/// <summary>
/// The fire suit, earned at Fire Stones (never sold): four pieces, earned one after another in <see cref="Pieces"/>' order,
/// each once the player's experience reaches its threshold (<see cref="Thresholds"/>: each piece takes more than the last).
/// Each counted game (<see cref="FireStones.Counts"/>) adds experience for the place the cat finished in, by how many cats
/// the table started with (<see cref="PointsFor"/>): its winner and the cats second (<see cref="FireStones.Seconds"/>). A
/// player's progress is one number, the experience earned in all (<see cref="Players.Player.FireSuitPoints"/>), never more
/// than <see cref="Full"/>: once the suit is complete, games add nothing.
/// </summary>
public static class FireSuit
{
    // A row per table size (two, three, four cats), a column per place (first, second, ...).
    private static readonly int[][] Table = [[9, 3], [12, 6, 3], [15, 9, 6, 3]];

    /// <summary>The pieces (shop item IDs, in <see cref="ShopCatalog.Earned"/>), in the order they are earned: feet, body, face, head.</summary>
    public static IReadOnlyList<string> Pieces { get; } = ["fire-sandals", "fire-robe", "fire-mask", "fire-helmet"];

    /// <summary>The experience that earns each piece of <see cref="Pieces"/>, in all (not one after the other's).</summary>
    public static IReadOnlyList<int> Thresholds { get; } = [25, 75, 175, 325];

    /// <summary>The experience that earns the whole suit.</summary>
    public static int Full => SuitBars.Full(Thresholds);

    /// <summary>
    /// What a counted game adds for the cat that finished in <paramref name="place"/> (1 the winner, 2 second) at a table that
    /// started with <paramref name="cats"/>: two cats 9 and 3, three 12, 6 and 3, four 15, 9, 6 and 3.
    /// </summary>
    public static int PointsFor(int cats, int place) => SuitBars.PointsFor(Table, cats, place);

    /// <summary>The experience after <paramref name="more"/> is added to <paramref name="points"/>: never past <see cref="Full"/>.</summary>
    public static int Add(int points, int more) => SuitBars.Add(Thresholds, points, more);

    /// <summary>Whether <paramref name="points"/> have earned the piece <paramref name="itemId"/>.</summary>
    public static bool Owns(int points, string? itemId) => itemId is not null && Of(points).Earned.Contains(itemId);

    /// <summary>Where <paramref name="points"/> stand: the pieces earned, the one being earned and how full its bar is.</summary>
    public static SuitProgress Of(int points) => SuitBars.Of(Pieces, Thresholds, points);
}
