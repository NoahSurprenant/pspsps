using Pspsps.Application.Players;
using Pspsps.Domain;
using Pspsps.Domain.Surf;

namespace Pspsps.Server.Game;

/// <summary>
/// A player's run at the surf spot. While a run goes, a timer looks for one abandoned (no move heard for
/// <see cref="Abandoned"/>): it is ridden up to its last move and paid here, and kept, so the tab that comes back to it is
/// told what it was paid.
/// </summary>
internal sealed partial class SurfRideGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time, IServiceScopeFactory scopes, ILogger<SurfRideGrain> logger) : Grain, ISurfRideGrain
{
    /// <summary>How long a run goes unheard of before the grain ends it: longer than a dropped connection takes to come back.</summary>
    internal static readonly TimeSpan Abandoned = TimeSpan.FromSeconds(45);

    /// <summary>How often the timer looks.</summary>
    internal static readonly TimeSpan LookEvery = TimeSpan.FromSeconds(5);

    private SurfRun? _run;
    private (int Run, SurfPaid Paid)? _ended;
    private IGrainTimer? _timer;

    public async Task<int> Start(int mode)
    {
        var seed = System.Security.Cryptography.RandomNumberGenerator.GetInt32(1, int.MaxValue);
        SurfRun started;
        try
        {
            started = SurfRun.Start((SurfMode)mode, seed, time.GetUtcNow());
        }
        catch (DomainException e)
        {
            throw new GameRuleException(e.Message);
        }

        await EndUnheard(force: true);
        _run = started;
        _timer ??= this.RegisterGrainTimer(
            static (grain, _) => grain.EndUnheard(force: false),
            this,
            new GrainTimerCreationOptions { DueTime = LookEvery, Period = LookEvery, KeepAlive = true });
        return seed;
    }

    public async Task<bool> Move(int run, IReadOnlyList<int> moves)
    {
        // A run left unheard too long has ended, timer or no timer: what comes after is too late for it.
        await EndUnheard(force: false);
        if (_run is not { } going || going.Seed != run)
        {
            return false;
        }

        try
        {
            going.Take(moves, time.GetUtcNow());
        }
        catch (DomainException e)
        {
            throw new GameRuleException(e.Message);
        }

        return true;
    }

    public async Task<SurfPaid?> Finish(int run, int ticks)
    {
        await EndUnheard(force: false);
        if (_run is { } going && going.Seed == run)
        {
            Stop();
            return PaidFor(going.Ride(ticks, time.GetUtcNow()));
        }

        return _ended is { } ended && ended.Run == run ? ended.Paid with { AlreadyPaid = true } : null;
    }

    private static SurfPaid PaidFor(SurfRide ride) => new(ride.Style, SurfPay.Coins(ride), ride.Place, ride.Completed, ride.Distance);

    private void Stop()
    {
        _run = null;
        _timer?.Dispose();
        _timer = null;
    }

    // Ends the run going if it went unheard too long (or always, for a new run in its place), and pays it here.
    private async Task EndUnheard(bool force)
    {
        if (_run is not { } going || (!force && time.GetUtcNow() - going.LastHeard < Abandoned))
        {
            return;
        }

        var paid = PaidFor(going.Ride(-1, time.GetUtcNow()));
        Stop();
        _ended = (going.Seed, paid);
        if (paid.Coins <= 0)
        {
            return;
        }

        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<IPlayerService>().EarnCoinsAsync(this.GetPrimaryKey(), paid.Coins, CancellationToken.None);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogNotPaid(logger, e, this.GetPrimaryKey(), paid.Coins);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId} couldn't be paid {Coins} coins for a run at the surf spot it left")]
    private static partial void LogNotPaid(ILogger logger, Exception exception, Guid playerId, int coins);
}
