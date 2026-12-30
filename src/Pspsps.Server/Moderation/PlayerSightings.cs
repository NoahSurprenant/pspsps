using System.Collections.Concurrent;
using Pspsps.Application.Players;
using Pspsps.Domain.Moderation;
using Pspsps.Domain.Players;

namespace Pspsps.Server.Moderation;

/// <summary>
/// Keeps when each player was last in the game, for the admins (<see cref="Player.LastSeen"/>): saved as a tab of theirs
/// connects and closes, and for everyone with one open here every <see cref="Every"/>, in one statement; at most once every
/// <see cref="Player.SeenEvery"/> each, and never on a move. Every <see cref="Every"/> too, where they are playing from
/// (<see cref="AddressGuard"/>, which saves it hourly): a tab open for days keeps its address from being forgotten. Never
/// throws: what isn't saved is saved at the next.
/// </summary>
public sealed partial class PlayerSightings(
    IServiceScopeFactory scopes, PlayerConnections connections, AddressGuard networks, TimeProvider time,
    ILogger<PlayerSightings> logger) : BackgroundService
{
    // When this pod last saved each player: within Player.SeenEvery, a tab opening or closing asks the database nothing.
    private readonly ConcurrentDictionary<Guid, DateTimeOffset> _saved = new();

    /// <summary>How often the players with a tab open are seen again.</summary>
    public static readonly TimeSpan Every = TimeSpan.FromMinutes(10);

    /// <summary>The player is here now, playing from <paramref name="from"/> (null: not known).</summary>
    public Task SeenAsync(Guid playerId, AddressSighting? from) =>
        Task.WhenAll(SeenAsync(playerId), from is null ? Task.CompletedTask : networks.SeenAsync(from, playerId));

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
                foreach (var (playerId, from) in connections.Sightings)
                {
                    await networks.SeenAsync(from, playerId);
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Stopping.
        }
    }

    private async Task SaveAsync(IReadOnlyCollection<Guid> seen)
    {
        var now = time.GetUtcNow();
        foreach (var old in _saved.Where(entry => now - entry.Value >= Player.SeenEvery))
        {
            _saved.TryRemove(old);
        }

        List<Guid> playerIds = [.. seen.Where(playerId => !_saved.ContainsKey(playerId))];
        if (playerIds.Count == 0)
        {
            return;
        }

        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<IPlayerService>().SeenAsync(playerIds, CancellationToken.None);
            playerIds.ForEach(playerId => _saved[playerId] = now);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogNotSaved(logger, e, playerIds.Count);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't save when {Count} players were last seen; trying again later")]
    private static partial void LogNotSaved(ILogger logger, Exception exception, int count);
}
