using Pspsps.Application.Players;
using Pspsps.Domain.Players;

namespace Pspsps.Server.Moderation;

/// <summary>
/// Keeps when each player was last in the game, for the admins (<see cref="Player.LastSeen"/>): saved as a tab of theirs
/// connects and closes, and for everyone with one open here every <see cref="Every"/>, in one statement. Never on a move.
/// Never throws: a time not saved is saved at the next.
/// </summary>
public sealed partial class PlayerSightings(
    IServiceScopeFactory scopes, PlayerConnections connections, TimeProvider time, ILogger<PlayerSightings> logger) : BackgroundService
{
    /// <summary>How often the players with a tab open are seen again.</summary>
    public static readonly TimeSpan Every = TimeSpan.FromMinutes(10);

    /// <summary>The player is here now.</summary>
    public Task SeenAsync(Guid playerId) => SaveAsync([playerId]);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Every, time);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                await SaveAsync(connections.Players);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Stopping.
        }
    }

    private async Task SaveAsync(IReadOnlyCollection<Guid> playerIds)
    {
        if (playerIds.Count == 0)
        {
            return;
        }

        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<IPlayerService>().SeenAsync(playerIds, CancellationToken.None);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogNotSaved(logger, e, playerIds.Count);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't save when {Count} players were last seen; trying again later")]
    private static partial void LogNotSaved(ILogger logger, Exception exception, int count);
}
