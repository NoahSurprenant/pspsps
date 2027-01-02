using Pspsps.Application.Moderation;
using Pspsps.Domain;
using Pspsps.Server.Game;

namespace Pspsps.Server.Moderation;

/// <summary>
/// Tells every pod's open hub connections to their players' <see cref="IPlayerTabsGrain"/>, and asks it for the deleting of
/// players. Renews this pod's every <see cref="SessionLease.RenewEvery"/>.
/// </summary>
public sealed partial class OpenTabs(IGrainFactory grains, PlayerConnections connections, TimeProvider time, ILogger<OpenTabs> logger)
    : BackgroundService, IOpenTabs
{
    /// <summary>A tab of <paramref name="playerId"/> connected. Never throws: it is said again at the next renewal.</summary>
    public Task OpenedAsync(Guid playerId, string connectionId) => SayAsync(playerId, tabs => tabs.Open(connectionId));

    /// <summary>The tab closed. Never throws: unrenewed, it runs out.</summary>
    public Task ClosedAsync(Guid playerId, string connectionId) => SayAsync(playerId, tabs => tabs.Close(connectionId));

    public async Task<IReadOnlyCollection<Guid>> AmongAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(playerIds);
        var open = await Task.WhenAll(playerIds.Select(async id =>
            (Id: id, Open: await grains.GetGrain<IPlayerTabsGrain>(id).AnyOpen().WaitAsync(cancellationToken))));
        return [.. open.Where(player => player.Open).Select(player => player.Id)];
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(SessionLease.RenewEvery, time);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                foreach (var playerId in connections.Players)
                {
                    foreach (var connection in connections.Of(playerId))
                    {
                        await OpenedAsync(playerId, connection.ConnectionId);
                    }
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Stopping.
        }
    }

    private async Task SayAsync(Guid playerId, Func<IPlayerTabsGrain, Task> say)
    {
        try
        {
            await say(grains.GetGrain<IPlayerTabsGrain>(playerId));
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogNotSaid(logger, e, playerId);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't keep count of player {PlayerId}'s open tabs")]
    private static partial void LogNotSaid(ILogger logger, Exception exception, Guid playerId);
}
