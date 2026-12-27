namespace Pspsps.Domain.Flight;

/// <summary>
/// What a flight pays: a coin for every <see cref="PointsPerCoin"/> points, but no more than <see cref="CoinsPerMinute"/> for
/// each minute flown, the other games' level. A flight left part-way is paid for the levels it finished.
/// </summary>
public static class FlightPay
{
    public const int PointsPerCoin = 2;

    /// <summary>The most a flight pays for each minute flown (standing on a pad between levels, or paused, is not flying).</summary>
    public const int CoinsPerMinute = 40;

    /// <summary>The most <paramref name="ticks"/> ticks of flying may pay.</summary>
    public static int Cap(int ticks) => (int)((long)Math.Max(0, ticks) * CoinsPerMinute / (IslandFlight.TicksPerSecond * 60));

    /// <summary>What <paramref name="flight"/> pays.</summary>
    public static int Coins(IslandFlight flight)
    {
        ArgumentNullException.ThrowIfNull(flight);
        return Math.Min(Math.Max(0, flight.PaidPoints) / PointsPerCoin, Cap(flight.PaidTicks));
    }
}
