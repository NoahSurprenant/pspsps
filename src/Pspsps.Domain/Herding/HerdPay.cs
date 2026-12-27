namespace Pspsps.Domain.Herding;

/// <summary>
/// What a round of herding frogs into the Pet Park's pen pays. A round has <see cref="Frogs"/> frogs and a clock of
/// <see cref="HalfSeconds"/> half-seconds; it ends when every frog is caught or has got away, or the clock runs out. Its
/// score is the half-seconds left times the frogs caught (<see cref="Score"/>), and every <see cref="PointsPerCoin"/>
/// points are a coin, so a round that runs out of time pays nothing. It is played in the browser, so what it claims is
/// held against the time since it was started here: never more time left than the round could have had, and never more
/// than <see cref="MostScorePerSecond"/> for each second played (no ten frogs are herded faster than that allows).
/// </summary>
public static class HerdPay
{
    /// <summary>The frogs of a round.</summary>
    public const int Frogs = 10;

    /// <summary>A round's clock, in half-seconds.</summary>
    public const int HalfSeconds = 120;

    public const int PointsPerCoin = 10;

    /// <summary>The most a round is paid for each second played: a round claimed faster than frogs can be herded.</summary>
    public const int MostScorePerSecond = 100;

    /// <summary>What the browser's clock may run ahead of this one: the time a round's start takes to get here.</summary>
    public static TimeSpan Slack { get; } = TimeSpan.FromSeconds(1);

    /// <summary>A round's score: <paramref name="halfSecondsLeft"/> times <paramref name="caught"/>.</summary>
    public static int Score(int caught, int halfSecondsLeft) => halfSecondsLeft * caught;

    /// <summary>
    /// The coins for a round that ended with <paramref name="caught"/> frogs in the pen and <paramref name="halfSecondsLeft"/>
    /// on the clock, <paramref name="played"/> after it was started here.
    /// </summary>
    public static int Coins(int caught, int halfSecondsLeft, TimeSpan played)
    {
        if (caught is <= 0 or > Frogs || halfSecondsLeft <= 0 || played < TimeSpan.Zero)
        {
            return 0;
        }

        var counted = played > Slack ? played - Slack : TimeSpan.Zero;
        var couldBeLeft = HalfSeconds - (int)Math.Floor(counted.TotalMilliseconds / 500);
        var left = Math.Min(Math.Min(halfSecondsLeft, HalfSeconds), couldBeLeft);
        if (left <= 0)
        {
            return 0;
        }

        var score = Math.Min(Score(caught, left), (int)(played.TotalSeconds * MostScorePerSecond));
        return score / PointsPerCoin;
    }
}
