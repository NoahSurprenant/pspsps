using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Dojo;

/// <summary>
/// The water suit, earned at Cascade Run (never sold): four pieces, earned one after another in <see cref="Pieces"/>' order,
/// each when its bar is full, as the fire suit's are (<see cref="FireSuit"/>). Each counted race (<see cref="CascadeRun.Counts"/>)
/// fills the bar of the piece being earned by <see cref="PointsFor"/> the place each cat finished in
/// (<see cref="CascadeRun.PlacesOf"/>): <see cref="FirstPlace"/> for the winner, <see cref="SecondPlace"/> second,
/// <see cref="ThirdPlace"/> third, nothing fourth or for a cat that left the race. A player's progress is one number, the
/// points earned in all (<see cref="Players.Player.WaterSuitPoints"/>), never more than <see cref="Full"/>.
/// </summary>
public static class WaterSuit
{
    /// <summary>What a counted race's winner adds to the bar, in percent of a piece.</summary>
    public const int FirstPlace = 5;

    /// <summary>What the cat second in a counted race adds to the bar, in percent of a piece.</summary>
    public const int SecondPlace = 2;

    /// <summary>What the cat third in a counted race adds to the bar, in percent of a piece.</summary>
    public const int ThirdPlace = 1;

    /// <summary>A full bar: what each piece takes, in percent.</summary>
    public const int PerPiece = SuitBars.PerPiece;

    /// <summary>The pieces (shop item IDs, in <see cref="ShopCatalog.Earned"/>), in the order they are earned: feet, body, face, head.</summary>
    public static IReadOnlyList<string> Pieces { get; } = ["water-sandals", "water-coat", "water-mask", "water-helmet"];

    /// <summary>The points that earn the whole suit.</summary>
    public static int Full => SuitBars.Full(Pieces);

    /// <summary>What a counted race adds for the cat that finished in <paramref name="place"/> (1 the winner): fourth and after add nothing.</summary>
    public static int PointsFor(int place) => place switch
    {
        1 => FirstPlace,
        2 => SecondPlace,
        3 => ThirdPlace,
        _ => 0,
    };

    /// <summary>The points after <paramref name="more"/> are added to <paramref name="points"/>: never past <see cref="Full"/>.</summary>
    public static int Add(int points, int more) => SuitBars.Add(Pieces, points, more);

    /// <summary>
    /// <paramref name="points"/>, but never less than <paramref name="wins"/> first places are worth (up to <see cref="Full"/>):
    /// every win adds a first place's points, so a win counted without them (by a server from before the suit, still running
    /// while a new one starts) is made up the next time the player's points change.
    /// </summary>
    public static int AtLeastForWins(int points, int wins) => Math.Max(points, Math.Min(Full, Math.Max(0, wins) * FirstPlace));

    /// <summary>Whether <paramref name="points"/> have earned the piece <paramref name="itemId"/>.</summary>
    public static bool Owns(int points, string? itemId) => itemId is not null && Of(points).Earned.Contains(itemId);

    /// <summary>Where <paramref name="points"/> stand: the pieces earned, the one being earned and how full its bar is.</summary>
    public static SuitProgress Of(int points) => SuitBars.Of(Pieces, points);
}
