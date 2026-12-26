namespace Pspsps.Domain.Surf;

/// <summary>
/// What a run at the surf spot pays. Its score is kept as the reference keeps it, and so is how the reference turned a
/// score into coins: a coin for every <see cref="PointsPerCoin"/> style points, rounded, with a prize for a competition's
/// place (<see cref="PlacePrizes"/>) and, in survival, coins for the distance and for riding it to the end. But no run pays
/// more than <see cref="CoinsPerMinute"/> for each minute ridden, which keeps surfing under what fishing pays a minute,
/// as every other game here is.
/// </summary>
public static class SurfPay
{
    public const int PointsPerCoin = 10;

    /// <summary>The most a run pays for each minute ridden (waiting before the judges is not riding).</summary>
    public const int CoinsPerMinute = 40;

    /// <summary>What a competition's first, second and third places add.</summary>
    public static IReadOnlyList<int> PlacePrizes { get; } = [500, 300, 100];

    /// <summary>What riding survival to its end adds.</summary>
    public const int SurvivalPrize = 500;

    /// <summary>The coins the reference would pay for <paramref name="ride"/>, before the cap.</summary>
    public static int Earned(SurfRide ride)
    {
        ArgumentNullException.ThrowIfNull(ride);
        return Earned(ride.Mode, ride.Style, ride.Place, ride.Distance, ride.Completed);
    }

    /// <summary>
    /// The coins the reference would pay for a run of <paramref name="mode"/> that scored <paramref name="style"/>, came
    /// <paramref name="place"/> (a competition: 1 to 3, 0 for none) and went <paramref name="distance"/> (survival), before the cap.
    /// </summary>
    public static int Earned(SurfMode mode, int style, int place, int distance, bool completed)
    {
        var coins = SurfRide.RoundDiv(Math.Max(0, style), PointsPerCoin);
        if (mode == SurfMode.Competition && place is >= 1 and <= 3)
        {
            coins += PlacePrizes[place - 1];
        }

        if (mode == SurfMode.Survival)
        {
            coins += SurfRide.RoundDiv(SurfRide.RoundDiv(Math.Max(0, distance), 100) * 200, PointsPerCoin);
            coins += completed ? SurvivalPrize : 0;
        }

        return coins;
    }

    /// <summary>The most <paramref name="riddenTicks"/> ticks of riding may pay.</summary>
    public static int Cap(int riddenTicks) => Math.Max(0, riddenTicks) * CoinsPerMinute / (SurfRide.TicksPerSecond * 60);

    /// <summary>What <paramref name="ride"/> pays: what it earned, up to the cap for the time it was ridden.</summary>
    public static int Coins(SurfRide ride)
    {
        ArgumentNullException.ThrowIfNull(ride);
        return Math.Min(Earned(ride), Cap(ride.Ridden));
    }
}
