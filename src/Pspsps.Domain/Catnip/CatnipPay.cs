namespace Pspsps.Domain.Catnip;

/// <summary>
/// What a game of unloading the catnip truck pays. It is played in the browser, so its score is only a claim: it is paid
/// up to what could have been scored in the time since the game was started here, and never more than <see cref="MostScore"/>.
/// </summary>
public static class CatnipPay
{
    /// <summary>The most a single game is paid for: every truck emptied, with its bonus.</summary>
    public const int MostScore = 1500;

    /// <summary>The most that is paid for each second played.</summary>
    public const int ScorePerSecond = 8;

    public const int PointsPerCoin = 5;

    /// <summary>A game claimed after this long is not paid.</summary>
    public static TimeSpan Longest { get; } = TimeSpan.FromMinutes(20);

    public static int Coins(int score, TimeSpan played)
    {
        if (score <= 0 || played <= TimeSpan.Zero || played > Longest)
        {
            return 0;
        }

        var possible = Math.Min(MostScore, (int)(played.TotalSeconds * ScorePerSecond));
        return Math.Min(score, possible) / PointsPerCoin;
    }
}
