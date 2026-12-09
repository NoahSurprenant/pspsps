namespace Pspsps.Domain.CartRun;

/// <summary>
/// What a ride in the mine cart pays. The ride is played in the browser, so its score is only a claim: it is paid up to
/// what could have been scored in the time since the ride was started here, and never more than <see cref="MostScore"/>.
/// </summary>
public static class CartRunPay
{
    /// <summary>The most a single ride is paid for.</summary>
    public const int MostScore = 2500;

    /// <summary>The most that is paid for each second ridden.</summary>
    public const int ScorePerSecond = 60;

    /// <summary>
    /// Twenty-five points make a coin: a flip and a handstand on each straight is some fifty coins a minute, what a good
    /// round of any game pays. (At ten points, it was over twice that.)
    /// </summary>
    public const int PointsPerCoin = 25;

    /// <summary>A ride claimed after this long is not paid: no ride lasts near it.</summary>
    public static TimeSpan Longest { get; } = TimeSpan.FromMinutes(5);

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
