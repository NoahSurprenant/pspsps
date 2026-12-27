using Pspsps.Domain.Flight;

namespace Pspsps.Server.Game;

/// <summary>A player's jetpack flight (<see cref="FlightRun"/>): one left part-way is paid for the levels it finished.</summary>
internal sealed class FlightGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time, IServiceScopeFactory scopes, ILogger<FlightGrain> logger)
    : CountedRunGrain<FlightRun, FlightPaid>(time, scopes, logger, Abandoned), IFlightGrain
{
    /// <summary>How long a flight goes unheard of before the grain ends it: a hidden page isn't heard, and may come back.</summary>
    internal static readonly TimeSpan Abandoned = TimeSpan.FromMinutes(2);

    public Task<int> Start() => Begin(FlightRun.Start);

    public Task<bool> Move(int flight, IReadOnlyList<int> moves) => Hear(flight, (run, now) => run.Take(moves, now));

    public Task<FlightPaid?> Finish(int flight, int ticks) => End(flight, ticks);

    protected override (FlightPaid Paid, int Coins) Count(FlightRun run, int ticks, DateTimeOffset now)
    {
        var flown = run.Fly(ticks, now);
        var coins = FlightPay.Coins(flown);
        return (new FlightPaid(flown.PaidPoints, coins, flown.Finished, flown.Completed), coins);
    }

    protected override FlightPaid WhileAway(FlightPaid paid) => paid with { AlreadyPaid = true };
}
