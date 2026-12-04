namespace Pspsps.Domain.Tube;

/// <summary>
/// What a ride on the tube behind the boat pays. It is ridden in the browser, so its score is only a claim: it is paid up
/// to what could have been scored in the time since the ride was started here, and never more than <see cref="MostScore"/>.
/// </summary>
public static class TubePay
{
    /// <summary>The most a single ride is paid for.</summary>
    public const int MostScore = 3000;

    /// <summary>The most that is paid for each second ridden.</summary>
    public const int ScorePerSecond = 15;

    /// <summary>Ten points make a coin.</summary>
    public const int PointsPerCoin = 10;

    /// <summary>A ride claimed after this long is not paid.</summary>
    public static TimeSpan Longest { get; } = TimeSpan.FromMinutes(30);

    public static int Coins(int score, TimeSpan ridden)
    {
        if (score <= 0 || ridden <= TimeSpan.Zero || ridden > Longest)
        {
            return 0;
        }

        var possible = Math.Min(MostScore, (int)(ridden.TotalSeconds * ScorePerSecond));
        return Math.Min(score, possible) / PointsPerCoin;
    }
}
