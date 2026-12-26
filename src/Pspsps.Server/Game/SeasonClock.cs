using Pspsps.Application.Weather;
using Pspsps.Domain.Weather;

namespace Pspsps.Server.Game;

/// <summary>
/// The season on this pod: the calendar's (<see cref="Seasons"/>), unless the admins hold it at winter or not winter
/// (<see cref="ISeasonService"/>), which is read from the database at most every <see cref="ReadEvery"/>; a change made on
/// this pod counts at once. When the database can't answer, the last word read holds.
/// </summary>
internal sealed partial class SeasonClock(IServiceScopeFactory scopes, TimeProvider time, ILogger<SeasonClock> logger)
{
    /// <summary>How long a read of the admins' word is used before it is read again.</summary>
    internal static readonly TimeSpan ReadEvery = TimeSpan.FromSeconds(10);

    private readonly Lock _lock = new();
    private SeasonOverride _holding = SeasonOverride.Automatic;
    private DateTimeOffset _readAt = DateTimeOffset.MinValue;

    /// <summary>Whether it is winter at <paramref name="now"/>.</summary>
    public async Task<bool> IsWinterAsync(DateTimeOffset now) => Seasons.IsWinter(now, await HoldingAsync());

    /// <summary>What the admins say of the season.</summary>
    public async Task<SeasonOverride> HoldingAsync()
    {
        lock (_lock)
        {
            if (time.GetUtcNow() - _readAt < ReadEvery)
            {
                return _holding;
            }
        }

        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var holding = await scope.ServiceProvider.GetRequiredService<ISeasonService>().GetAsync(CancellationToken.None);
            Held(holding);
            return holding;
        }
        catch (Exception e)
        {
            LogNotRead(logger, e);
            lock (_lock)
            {
                // Not asked again at once: the next look is the next read's time.
                _readAt = time.GetUtcNow();
                return _holding;
            }
        }
    }

    /// <summary>The admins' word as just saved on this pod.</summary>
    public void Held(SeasonOverride holding)
    {
        lock (_lock)
        {
            _holding = holding;
            _readAt = time.GetUtcNow();
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "The season setting couldn't be read; the last one read holds")]
    private static partial void LogNotRead(ILogger logger, Exception exception);
}
