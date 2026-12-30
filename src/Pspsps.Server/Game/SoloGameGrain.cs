using Pspsps.Application.Players;

namespace Pspsps.Server.Game;

/// <summary>
/// A game a player plays on their own screen, one at a time, ended once and paid here once. What it paid is kept until the next
/// starts, so an end asked for again (its answer was lost with the connection) gets the same answer, as
/// <see cref="CountedRunGrain{TRun, TPaid}"/> does.
/// </summary>
/// <typeparam name="TGame">What is known of a game going.</typeparam>
internal abstract partial class SoloGameGrain<TGame>(TimeProvider time, IServiceScopeFactory scopes, ILogger logger) : Grain
    where TGame : class
{
    private int? _paid;

    protected DateTimeOffset Now => time.GetUtcNow();

    /// <summary>The game going, if one is.</summary>
    protected TGame? Going { get; private set; }

    /// <summary>Starts <paramref name="game"/>, in place of any not yet finished.</summary>
    protected Task Begin(TGame game)
    {
        Going = game;
        _paid = null;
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
}

/// <summary>A game known by when it was started: its score is a claim, held against the time since.</summary>
internal sealed record StartedGame(DateTimeOffset At);

/// <summary>A game whose score the browser claims (<see cref="StartedGame"/>).</summary>
internal abstract class ClaimedGameGrain(TimeProvider time, IServiceScopeFactory scopes, ILogger logger)
    : SoloGameGrain<StartedGame>(time, scopes, logger)
{
    public Task Start() => Begin(new StartedGame(Now));

    /// <summary>The time the game had.</summary>
    protected TimeSpan Since(StartedGame game) => Now - game.At;
}
