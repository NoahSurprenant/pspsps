using Pspsps.Application.Players;
using Pspsps.Domain;

namespace Pspsps.Server.Game;

/// <summary>
/// One run of the Alpine Slide. It pays the places itself, the moment each is final, whichever call (or tick of its timer)
/// saw it: a race whose cats all stopped calling (closed the panel, lost the connection) is still settled and paid. The
/// answer tells each paid cat's coins after, for the hub to show the player its own.
/// </summary>
internal sealed partial class SlideRaceGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time, IServiceScopeFactory scopes, ILogger<SlideRaceGrain> logger) : Grain, ISlideRaceGrain
{
    /// <summary>How often the timer settles the run while a race is going or a cat waits at the start.</summary>
    internal static readonly TimeSpan SettleEvery = TimeSpan.FromMilliseconds(500);

    private SlideTable? _table;
    private IGrainTimer? _timer;

    /// <summary>The key of run <paramref name="run"/> of the room <paramref name="roomId"/>, seen from the room key <paramref name="roomKey"/>.</summary>
    internal static string KeyOf(string roomKey, string roomId, int run) => $"{roomKey}#slide:{roomId}:{run}";

    private SlideTable Table => _table ??= new SlideTable(SlideTable.RunOf(this.GetPrimaryKeyString()), time);

    public Task<SlideAnswer> Sit(Guid playerId, string name, int seats, string session) => Answer(() => Table.Sit(playerId, name, seats, session));

    public Task<SlideAnswer> Look(Guid playerId) => Answer(() => Table.Look(playerId));

    public Task<SlideAnswer> Steer(Guid playerId, int steer, int tick) => Answer(() => Table.Steer(playerId, steer, tick));

    public Task<SlideAnswer> Leave(Guid playerId, string session) => Answer(() => Table.Leave(playerId, session));

    private async Task<SlideAnswer> Answer(Func<SlideAnswer> act)
    {
        SlideAnswer answer;
        try
        {
            answer = act();
        }
        catch (DomainException e)
        {
            throw new GameRuleException(e.Message);
        }

        var paid = await Pay(answer.Paid);
        Watch();
        return answer with { Paid = paid };
    }

    // The timer runs while there is anything to settle, and stops after.
    private void Watch()
    {
        if (Table.Busy)
        {
            _timer ??= this.RegisterGrainTimer(
                static (grain, _) => grain.Settle(),
                this,
                new GrainTimerCreationOptions { DueTime = SettleEvery, Period = SettleEvery, KeepAlive = true });
            return;
        }

        _timer?.Dispose();
        _timer = null;
    }

    private async Task Settle()
    {
        await Pay(Table.Tick());
        Watch();
    }

    // Pays each place handed out, with the cat's coins after; one that can't be saved is logged, never lost to the others.
    private async Task<IReadOnlyList<SlidePaid>> Pay(IReadOnlyList<SlidePaid> places)
    {
        if (places.Count == 0)
        {
            return places;
        }

        await using var scope = scopes.CreateAsyncScope();
        var players = scope.ServiceProvider.GetRequiredService<IPlayerService>();
        var paid = new List<SlidePaid>();
        foreach (var place in places)
        {
            try
            {
                var after = await players.EarnCoinsAsync(place.PlayerId, place.Coins, CancellationToken.None);
                paid.Add(place with { TotalCoins = after.Coins });
            }
            catch (Exception e)
            {
                LogNotPaid(logger, e, place.PlayerId, place.Coins);
                paid.Add(place);
            }
        }

        return paid;
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Player {PlayerId} couldn't be paid {Coins} coins for a place on the Alpine Slide")]
    private static partial void LogNotPaid(ILogger logger, Exception exception, Guid playerId, int coins);
}
