namespace Pspsps.Domain.Pizza;

/// <summary>
/// What a shift at the pizza belt pays. It is played in the browser, so its score is only a claim: it is paid up to what
/// could have been scored in the time since the shift was started here, and never more than <see cref="MostScore"/>.
/// </summary>
public static class PizzaPay
{
    /// <summary>The most a single shift is paid for: forty pizzas in a row, with every tip.</summary>
    public const int MostScore = 1050;

    /// <summary>The most that is paid for each second worked.</summary>
    public const int ScorePerSecond = 12;

    public const int PointsPerCoin = 4;

    /// <summary>A shift claimed after this long is not paid.</summary>
    public static TimeSpan Longest { get; } = TimeSpan.FromMinutes(20);

    public static int Coins(int score, TimeSpan worked)
    {
        if (score <= 0 || worked <= TimeSpan.Zero || worked > Longest)
        {
            return 0;
        }

        var possible = Math.Min(MostScore, (int)(worked.TotalSeconds * ScorePerSecond));
        return Math.Min(score, possible) / PointsPerCoin;
    }
}
