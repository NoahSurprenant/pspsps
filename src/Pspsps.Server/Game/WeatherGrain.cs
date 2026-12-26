using Orleans.Runtime;
using Pspsps.Domain;
using Pspsps.Domain.Weather;

namespace Pspsps.Server.Game;

/// <summary>
/// Holds a world's weather in memory and moves it on by its schedule, looking every <see cref="LookEvery"/>; a change (the
/// next spell, or the season turning) is told to every tab. Kept alive: the weather would start over clear if it slept.
/// A world whose grain is lost (its pod gone) starts over clear on another.
/// </summary>
[KeepAlive]
internal sealed partial class WeatherGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time,
    SeasonClock seasons,
    IWeatherBroadcaster broadcaster,
    Random random,
    ILogger<WeatherGrain> logger) : Grain, IWeatherGrain
{
    /// <summary>How often the grain looks whether its spell ended or the season turned.</summary>
    internal static readonly TimeSpan LookEvery = TimeSpan.FromSeconds(5);

    private WeatherSpell _spell = null!;
    private bool _winter;

    private string WorldId => this.GetPrimaryKeyString();

    private WeatherView View => WeatherView.From(_spell, _winter);

    public override async Task OnActivateAsync(CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        _winter = await seasons.IsWinterAsync(now);
        _spell = WeatherSchedule.First(now, random);
        this.RegisterGrainTimer(
            static (grain, _) => grain.Look(),
            this,
            new GrainTimerCreationOptions { DueTime = LookEvery, Period = LookEvery });
    }

    public Task<WeatherView> Current() => Task.FromResult(View);

    public async Task<WeatherView> Begin(string kind)
    {
        var now = time.GetUtcNow();
        var winter = await seasons.IsWinterAsync(now);
        try
        {
            _spell = WeatherSchedule.Begin(WeatherSchedule.KindNamed(kind), now, winter, random);
        }
        catch (DomainException e)
        {
            throw new GameRuleException(e.Message);
        }

        _winter = winter;
        await Tell();
        return View;
    }

    public async Task<WeatherView> Recheck()
    {
        await Look();
        return View;
    }

    private async Task Look()
    {
        var now = time.GetUtcNow();
        var winter = await seasons.IsWinterAsync(now);
        var next = WeatherSchedule.Next(_spell, now, winter, random);
        if (next == _spell && winter == _winter)
        {
            return;
        }

        (_spell, _winter) = (next, winter);
        await Tell();
    }

    // Every tab hears it, and those in this world draw it; one that misses it is given the weather with its next room.
    private async Task Tell()
    {
        try
        {
            await broadcaster.WeatherChanged(WorldId, View);
        }
        catch (Exception e)
        {
            LogNotTold(logger, e, WorldId);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "The weather of world {WorldId} changed but couldn't be told; tabs see it with their next room")]
    private static partial void LogNotTold(ILogger logger, Exception exception, string worldId);
}
