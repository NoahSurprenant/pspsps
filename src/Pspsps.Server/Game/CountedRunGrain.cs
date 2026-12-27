using Pspsps.Application.Players;
using Pspsps.Domain;
using Pspsps.Domain.Runs;

namespace Pspsps.Server.Game;

/// <summary>
/// A player's run of a game the server plays again from its moves: one at a time, ended once and paid here once, whoever
/// ends it. What it paid is kept, so an end asked for again (its answer was lost) gets the same answer. While a run goes, a
/// timer looks for one abandoned (not heard of for <c>abandoned</c>), or one that has stood still for longer than it may
/// (<see cref="ICountedRun.IsSpent"/>), which is ended and paid as a run left part-way is.
/// </summary>
/// <typeparam name="TRun">The run.</typeparam>
/// <typeparam name="TPaid">What a run ended as, for the browser.</typeparam>
internal abstract partial class CountedRunGrain<TRun, TPaid>(TimeProvider time, IServiceScopeFactory scopes, ILogger logger, TimeSpan abandoned) : Grain
    where TRun : class, ICountedRun
    where TPaid : class
{
    /// <summary>How often the timer looks.</summary>
    internal static readonly TimeSpan LookEvery = TimeSpan.FromSeconds(5);

    private TRun? _run;
    private (int Run, TPaid Paid)? _ended;
    private IGrainTimer? _timer;

    /// <summary>What <paramref name="run"/> comes to through <paramref name="ticks"/> ticks (negative: up to its last move), and its coins.</summary>
    protected abstract (TPaid Paid, int Coins) Count(TRun run, int ticks, DateTimeOffset now);

    /// <summary><paramref name="paid"/>, marked as paid by the grain while the tab was away.</summary>
    protected abstract TPaid WhileAway(TPaid paid);

    /// <summary>Its pod stops (an update), or Orleans replaces it: the run, which lives only here, is ended and paid as one left part-way.</summary>
    public override async Task OnDeactivateAsync(DeactivationReason reason, CancellationToken cancellationToken)
    {
        await EndLeft(force: true);
        await base.OnDeactivateAsync(reason, cancellationToken);
    }

    /// <summary>Starts the run <paramref name="start"/> makes of a new number and the time; one still going is ended first, and paid.</summary>
    protected async Task<int> Begin(Func<int, DateTimeOffset, TRun> start)
    {
        TRun started;
        try
        {
            started = start(System.Security.Cryptography.RandomNumberGenerator.GetInt32(1, int.MaxValue), time.GetUtcNow());
        }
        catch (DomainException e)
        {
            throw new GameRuleException(e.Message);
        }

        await EndLeft(force: true);
        _run = started;
        _timer ??= this.RegisterGrainTimer(
            static (grain, _) => grain.EndLeft(force: false),
            this,
            new GrainTimerCreationOptions { DueTime = LookEvery, Period = LookEvery, KeepAlive = true });
        return started.Number;
    }

    /// <summary>Lets <paramref name="take"/> give run <paramref name="number"/> its moves: whether that run is still going.</summary>
    protected async Task<bool> Hear(int number, Action<TRun, DateTimeOffset> take)
    {
        // A run left unheard too long has ended, timer or no timer: what comes after is too late for it.
        await EndLeft(force: false);
        if (_run is not { } going || going.Number != number)
        {
            return false;
        }

        try
        {
            take(going, time.GetUtcNow());
            return true;
        }
        catch (DomainException e)
        {
            throw new GameRuleException(e.Message);
        }
    }

    /// <summary>
    /// Ends run <paramref name="number"/> through <paramref name="ticks"/> ticks and pays it, or says again how it ended; null
    /// for one this grain doesn't know. When the coins can't be saved the run is still there, to be ended again.
    /// </summary>
    protected async Task<TPaid?> End(int number, int ticks)
    {
        await EndLeft(force: false);
        if (_run is { } going && going.Number == number)
        {
            // A negative count is the grain's own way of ending one: from a browser it is a run that never began.
            var (paid, coins) = Count(going, Math.Max(0, ticks), time.GetUtcNow());
            try
            {
                await Earn(coins);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                LogNotPaid(logger, e, this.GetPrimaryKey(), coins);
                throw new GameRuleException("Your coins couldn't be saved just now.");
            }

            Close(number, paid);
            return paid;
        }

        return _ended is { } ended && ended.Run == number ? ended.Paid : null;
    }

    /// <summary>
    /// As <see cref="End"/>, but the caller pays: for a pod from before the grain did. It is told to only once: asked again,
    /// the run comes back as paid already.
    /// </summary>
    protected async Task<TPaid?> EndUnpaid(int number, int ticks)
    {
        await EndLeft(force: false);
        if (_run is { } going && going.Number == number)
        {
            var (paid, _) = Count(going, Math.Max(0, ticks), time.GetUtcNow());
            Close(number, WhileAway(paid));
            return paid;
        }

        return _ended is { } ended && ended.Run == number ? WhileAway(ended.Paid) : null;
    }

    private void Close(int number, TPaid paid)
    {
        _run = null;
        _ended = (number, paid);
        _timer?.Dispose();
        _timer = null;
    }

    private async Task Earn(int coins)
    {
        if (coins <= 0)
        {
            return;
        }

        // Not the connection's token: a tab that closes right after a game must not cancel the payment.
        await using var scope = scopes.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<IPlayerService>().EarnCoinsAsync(this.GetPrimaryKey(), coins, CancellationToken.None);
    }

    // Ends the run going if it went unheard too long, at once or all told (or always, for a new run in its place), and pays it.
    private async Task EndLeft(bool force)
    {
        var now = time.GetUtcNow();
        if (_run is not { } going || (!force && now - going.LastHeard < abandoned && !going.IsSpent(now)))
        {
            return;
        }

        var (paid, coins) = Count(going, -1, now);
        Close(going.Number, WhileAway(paid));
        try
        {
            await Earn(coins);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogNotPaid(logger, e, this.GetPrimaryKey(), coins);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId} couldn't be paid {Coins} coins for a run")]
    private static partial void LogNotPaid(ILogger logger, Exception exception, Guid playerId, int coins);
}
