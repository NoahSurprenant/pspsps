using Pspsps.Domain.Surf;

namespace Pspsps.Server.Game;

/// <summary>A player's run at the surf spot (<see cref="SurfRun"/>): one left part-way is paid for what it rode up to its last move.</summary>
internal sealed class SurfRideGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time, IServiceScopeFactory scopes, ILogger<SurfRideGrain> logger)
    : CountedRunGrain<SurfRun, SurfPaid>(time, scopes, logger, Abandoned), ISurfRideGrain
{
    /// <summary>How long a run goes unheard of before the grain ends it: longer than a dropped connection takes to come back.</summary>
    internal static readonly TimeSpan Abandoned = TimeSpan.FromSeconds(45);

    public Task<int> Start(int mode) => Begin((number, now) => SurfRun.Start((SurfMode)mode, number, now));

    public Task<bool> Move(int run, IReadOnlyList<int> moves) => Hear(run, (going, now) => going.Take(moves, now));

    public Task<SurfPaid?> Finish(int run, int ticks) => EndUnpaid(run, ticks);

    public Task<SurfPaid?> FinishPaid(int run, int ticks) => End(run, ticks);

    protected override (SurfPaid Paid, int Coins) Count(SurfRun run, int ticks, DateTimeOffset now)
    {
        var ride = run.Ride(ticks, now);
        var coins = SurfPay.Coins(ride);
        return (new SurfPaid(ride.Style, coins, ride.Place, ride.Completed, ride.Distance), coins);
    }

    protected override SurfPaid WhileAway(SurfPaid paid) => paid with { AlreadyPaid = true };
}
