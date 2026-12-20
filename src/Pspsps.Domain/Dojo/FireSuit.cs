using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Dojo;

/// <summary>
/// The fire suit, earned at Fire Stones (never sold): four pieces, earned one after another in <see cref="Pieces"/>' order,
/// each when its bar is full (<see cref="PerPiece"/>). Each counted game (<see cref="FireStones.Counts"/>) fills the bar of
/// the piece being earned by <see cref="FirstPlace"/> for its winner and <see cref="SecondPlace"/> for the cats second
/// (<see cref="FireStones.Seconds"/>), nothing for the rest; what a game adds past a full bar goes on to the next piece. A
/// player's progress is one number, the points earned in all (<see cref="Players.Player.FireSuitPoints"/>), never more than
/// <see cref="Full"/>.
/// </summary>
public static class FireSuit
{
    /// <summary>What a counted game's winner adds to the bar, in percent of a piece.</summary>
    public const int FirstPlace = 5;

    /// <summary>What a counted game's second adds to the bar, in percent of a piece.</summary>
    public const int SecondPlace = 2;

    /// <summary>A full bar: what each piece takes, in percent.</summary>
    public const int PerPiece = SuitBars.PerPiece;

    /// <summary>The pieces (shop item IDs, in <see cref="ShopCatalog.Earned"/>), in the order they are earned: feet, body, face, head.</summary>
    public static IReadOnlyList<string> Pieces { get; } = ["fire-sandals", "fire-robe", "fire-mask", "fire-helmet"];

    /// <summary>The points that earn the whole suit.</summary>
    public static int Full => SuitBars.Full(Pieces);

    /// <summary>What a counted game adds for the cat that finished in <paramref name="place"/> (1 the winner, 2 second): third and after add nothing.</summary>
    public static int PointsFor(int place) => place switch
    {
        1 => FirstPlace,
        2 => SecondPlace,
        _ => 0,
    };

    /// <summary>The points after <paramref name="more"/> are added to <paramref name="points"/>: never past <see cref="Full"/>.</summary>
    public static int Add(int points, int more) => SuitBars.Add(Pieces, points, more);

    /// <summary>Whether <paramref name="points"/> have earned the piece <paramref name="itemId"/>.</summary>
    public static bool Owns(int points, string? itemId) => itemId is not null && Of(points).Earned.Contains(itemId);

    /// <summary>Where <paramref name="points"/> stand: the pieces earned, the one being earned and how full its bar is.</summary>
    public static SuitProgress Of(int points) => SuitBars.Of(Pieces, points);
}
