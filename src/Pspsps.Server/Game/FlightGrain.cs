using Pspsps.Application.Players;
using Pspsps.Domain;
using Pspsps.Domain.Flight;

namespace Pspsps.Server.Game;

/// <summary>
/// A player's jetpack flight. While one goes, a timer looks for one abandoned (not heard of for <see cref="Abandoned"/>): it
/// is flown up to its last move and paid here for the levels it finished, and kept, so the tab that comes back is told.
/// </summary>
internal sealed partial class FlightGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time, IServiceScopeFactory scopes, ILogger<FlightGrain> logger) : Grain, IFlightGrain
{
    /// <summary>How long a flight goes unheard of before the grain ends it. A page left open is heard every few seconds; a hidden one isn't, and may come back.</summary>
    internal static readonly TimeSpan Abandoned = TimeSpan.FromMinutes(2);

    /// <summary>How often the timer looks.</summary>
    internal static readonly TimeSpan LookEvery = TimeSpan.FromSeconds(15);

    private FlightRun? _run;
    private (int Flight, FlightPaid Paid)? _ended;
    private IGrainTimer? _timer;

    public async Task<int> Start()
    {
        await EndUnheard(force: true);
        var number = System.Security.Cryptography.RandomNumberGenerator.GetInt32(1, int.MaxValue);
        _run = FlightRun.Start(number, time.GetUtcNow());
        _timer ??= this.RegisterGrainTimer(
            static (grain, _) => grain.EndUnheard(force: false),
            this,
            new GrainTimerCreationOptions { DueTime = LookEvery, Period = LookEvery, KeepAlive = true });
        return number;
    }

    public async Task<bool> Move(int flight, IReadOnlyList<int> moves)
    {
        // A flight left unheard too long has ended, timer or no timer: what comes after is too late for it.
        await EndUnheard(force: false);
        if (_run is not { } going || going.Number != flight)
        {
            return false;
        }

        try
        {
            going.Take(moves, time.GetUtcNow());
            return true;
        }
        catch (DomainException e)
        {
            throw new GameRuleException(e.Message);
        }
    }

    public async Task<FlightPaid?> Finish(int flight, int ticks)
    {
        await EndUnheard(force: false);
        if (_run is { } going && going.Number == flight)
        {
            // A negative count is the grain's own way of ending one: from a browser it is a flight that never began.
            return End(going, Math.Max(0, ticks));
        }

        return _ended is { } ended && ended.Flight == flight ? ended.Paid with { AlreadyPaid = true } : null;
    }

    private FlightPaid End(FlightRun run, int ticks)
    {
        var flown = run.Fly(ticks, time.GetUtcNow());
        _run = null;
        _timer?.Dispose();
        _timer = null;
        return new FlightPaid(flown.PaidPoints, FlightPay.Coins(flown), flown.Finished, flown.Completed);
    }

    // Ends the flight going if it went unheard too long (or always, for a new one in its place), and pays it here.
    private async Task EndUnheard(bool force)
    {
        if (_run is not { } going || (!force && time.GetUtcNow() - going.LastHeard < Abandoned))
        {
            return;
        }

        var paid = End(going, -1);
        _ended = (going.Number, paid);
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

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId} couldn't be paid {Coins} coins for a jetpack flight it left")]
    private static partial void LogNotPaid(ILogger logger, Exception exception, Guid playerId, int coins);
}
