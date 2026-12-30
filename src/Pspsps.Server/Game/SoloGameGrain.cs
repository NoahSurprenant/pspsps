using Pspsps.Application.Players;
using Pspsps.Domain.Runs;

namespace Pspsps.Server.Game;

/// <summary>
/// A game a player plays on their own screen, one at a time, ended once and paid here once. What it paid is kept until the next
/// starts, so an end asked for again (its answer was lost with the connection) gets the same answer, as
/// <see cref="CountedRunGrain{TRun, TPaid}"/> does. A server that stops keeps the game, or what it paid, for the next
/// (<see cref="KeptGame"/>): the browser plays on meanwhile, and ends it there.
/// </summary>
/// <typeparam name="TGame">What is known of a game going.</typeparam>
internal abstract partial class SoloGameGrain<TGame>(TimeProvider time, IServiceScopeFactory scopes, ILogger logger) : Grain
    where TGame : class
{
    private int? _paid;
    private DateTimeOffset _startedAt;

    /// <summary>What the game is kept as.</summary>
    protected abstract string Kind { get; }

    /// <summary>What the server itself has counted of <paramref name="game"/>, to keep with it.</summary>
    protected abstract double Scored(TGame game);

    /// <summary>The game another server started at <paramref name="startedAt"/>, and had counted <paramref name="scored"/> of.</summary>
    protected abstract TGame TakeUp(DateTimeOffset startedAt, double scored);

    public override async Task OnActivateAsync(CancellationToken cancellationToken)
    {
        await base.OnActivateAsync(cancellationToken);
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var kept = await scope.ServiceProvider.GetRequiredService<IKeptGameService>().TakeAsync(this.GetPrimaryKey(), Kind, cancellationToken);
            if (kept is null || kept.IsOver(Now))
            {
                return;
            }

            _startedAt = kept.StartedAt;
            _paid = kept.Paid;
            Going = kept.Paid is null ? TakeUp(kept.StartedAt, kept.Scored) : null;
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // The next game can be played all the same.
            LogNotCarriedOver(logger, e, this.GetPrimaryKey(), Kind);
        }
    }

    public override async Task OnDeactivateAsync(DeactivationReason reason, CancellationToken cancellationToken)
    {
        if (Going is not null || _paid is not null)
        {
            await Keep(KeptGame.Of(this.GetPrimaryKey(), Kind, _startedAt, Going is { } game ? Scored(game) : 0, _paid));
        }

        await base.OnDeactivateAsync(reason, cancellationToken);
    }

    // Not a grain merely put away, long after its last game.
    private async Task Keep(KeptGame game)
    {
        if (game.IsOver(Now))
        {
            return;
        }

        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<IKeptGameService>().KeepAsync(game, Now, CancellationToken.None);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogNotCarriedOver(logger, e, game.PlayerId, Kind);
        }
    }

    protected DateTimeOffset Now => time.GetUtcNow();

    /// <summary>The game going, if one is.</summary>
    protected TGame? Going { get; private set; }

    /// <summary>Starts <paramref name="game"/>, in place of any not yet finished.</summary>
    protected Task Begin(TGame game)
    {
        Going = game;
        _paid = null;
        _startedAt = Now;
        return Task.CompletedTask;
    }

    /// <summary>
    /// Ends the game going and pays the player the <paramref name="coins"/> it is worth, or says again what the last one paid; -1
    /// when none was started. When the coins can't be saved the game is still there, to be ended again.
    /// </summary>
    protected async Task<int> End(Func<TGame, int> coins)
    {
        if (Going is not { } game)
        {
            return _paid ?? -1;
        }

        var worth = coins(game);
        try
        {
            await Earn(worth);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogNotPaid(logger, e, this.GetPrimaryKey(), worth);
            throw new GameRuleException("Your coins couldn't be saved.");
        }

        Going = null;
        _paid = worth;
        return worth;
    }

    /// <summary>As <see cref="End"/>, but the caller pays, so it is told only once: for a pod from before the grain did.</summary>
    protected Task<int> EndUnpaid(Func<TGame, int> coins)
    {
        if (Going is not { } game)
        {
            return Task.FromResult(-1);
        }

        var worth = coins(game);
        Going = null;
        _paid = worth;
        return Task.FromResult(worth);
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

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId} couldn't be paid {Coins} coins for a game")]
    private static partial void LogNotPaid(ILogger logger, Exception exception, Guid playerId, int coins);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId}'s game ({Kind}) couldn't be carried over from one server to the next")]
    private static partial void LogNotCarriedOver(ILogger logger, Exception exception, Guid playerId, string kind);
}

/// <summary>A game known by when it was started: its score is a claim, held against the time since.</summary>
internal sealed record StartedGame(DateTimeOffset At);

/// <summary>A game whose score the browser claims (<see cref="StartedGame"/>).</summary>
internal abstract class ClaimedGameGrain(TimeProvider time, IServiceScopeFactory scopes, ILogger logger)
    : SoloGameGrain<StartedGame>(time, scopes, logger)
{
    public Task Start() => Begin(new StartedGame(Now));

    // The score is the browser's to claim: only the start is kept.
    protected override double Scored(StartedGame game) => 0;

    protected override StartedGame TakeUp(DateTimeOffset startedAt, double scored) => new(startedAt);

    /// <summary>The time the game had.</summary>
    protected TimeSpan Since(StartedGame game) => Now - game.At;
}
