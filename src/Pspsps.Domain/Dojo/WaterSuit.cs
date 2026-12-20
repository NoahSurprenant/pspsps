using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Dojo;

/// <summary>
/// The water suit, earned at Cascade Run (never sold): four pieces, earned one after another in <see cref="Pieces"/>' order,
/// each once the player's experience reaches its threshold (<see cref="Thresholds"/>), as the fire suit's are
/// (<see cref="FireSuit"/>). Each counted race (<see cref="CascadeRun.Counts"/>) adds experience for the place each cat
/// finished in (<see cref="CascadeRun.PlacesOf"/>), by how many cats the race started with, and less for a cat the
/// waterfall swept off (<see cref="PointsFor"/>); nothing for a cat that left the race. A player's progress is one number,
/// the experience earned in all (<see cref="Players.Player.WaterSuitPoints"/>), never more than <see cref="Full"/>.
/// </summary>
public static class WaterSuit
{
    // A row per race size (two, three, four cats), a column per place (first, second, ...).
    private static readonly int[][] Table = [[48, 16], [56, 40, 16], [64, 48, 40, 0]];

    /// <summary>The pieces (shop item IDs, in <see cref="ShopCatalog.Earned"/>), in the order they are earned: feet, body, face, head.</summary>
    public static IReadOnlyList<string> Pieces { get; } = ["water-sandals", "water-coat", "water-mask", "water-helmet"];

    /// <summary>The experience that earns each piece of <see cref="Pieces"/>, in all (not one after the other's).</summary>
    public static IReadOnlyList<int> Thresholds { get; } = [128, 512, 1536, 3584];

    /// <summary>The experience that earns the whole suit.</summary>
    public static int Full => SuitBars.Full(Thresholds);

    /// <summary>What a win is worth at the least, for <see cref="AtLeastForWins"/>: first place in a race of two.</summary>
    public static int PerWin => PointsFor(2, 1, swept: false);

    /// <summary>
    /// What a counted race adds for the cat that finished in <paramref name="place"/> (1 the winner) of a race that started
    /// with <paramref name="cats"/>: two cats 48 and 16, three 56, 40 and 16, four 64, 48, 40 and nothing; a cat the
    /// waterfall swept off (<paramref name="swept"/>) gets five eighths of its place's, rounded down.
    /// </summary>
    public static int PointsFor(int cats, int place, bool swept)
    {
        var points = SuitBars.PointsFor(Table, cats, place);
        return swept ? points * 5 / 8 : points;
    }

    /// <summary>The experience after <paramref name="more"/> is added to <paramref name="points"/>: never past <see cref="Full"/>.</summary>
    public static int Add(int points, int more) => SuitBars.Add(Thresholds, points, more);

    /// <summary>
    /// <paramref name="points"/>, but never less than <paramref name="wins"/> wins are worth at the least (<see cref="PerWin"/>
    /// each, up to <see cref="Full"/>): a win counted without its points (by a server from before the suit, still running
    /// while a new one starts) is made up the next time the player's points change.
    /// </summary>
    public static int AtLeastForWins(int points, int wins) => Math.Max(points, Math.Min(Full, Math.Max(0, wins) * PerWin));

    /// <summary>Whether <paramref name="points"/> have earned the piece <paramref name="itemId"/>.</summary>
    public static bool Owns(int points, string? itemId) => itemId is not null && Of(points).Earned.Contains(itemId);

    /// <summary>Where <paramref name="points"/> stand: the pieces earned, the one being earned and how full its bar is.</summary>
    public static SuitProgress Of(int points) => SuitBars.Of(Pieces, Thresholds, points);
}
