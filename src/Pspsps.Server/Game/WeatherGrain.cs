using Orleans.Runtime;
using Pspsps.Domain;
using Pspsps.Domain.Weather;
using Pspsps.Domain.Worlds;

namespace Pspsps.Server.Game;

/// <summary>
/// Holds a world's weather in memory and moves it on by its schedule, looking every <see cref="LookEvery"/>; a change (the
/// next spell, or the season turning) is told to every tab. Kept alive: the weather would start over clear if it slept.
/// A grain that moves to another pod takes its weather with it (<see cref="IGrainMigrationParticipant"/>); one whose pod
/// died starts over clear on another. Either way it tells every tab its weather as it comes up, so none keeps an old one.
/// The preview world, the admins' alone, tells nobody: its cats see its weather when they come into a room.
/// In a climate of one weather for good nothing ever changes: it says so once as it comes up, whatever a grain from before carried.
/// </summary>
[KeepAlive]
internal sealed partial class WeatherGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time,
    SeasonClock seasons,
    IWeatherBroadcaster broadcaster,
    Random random,
    ILogger<WeatherGrain> logger) : Grain, IWeatherGrain, IGrainMigrationParticipant
{
    private const string CarriedKey = "weather";

    private WeatherCarried? _carried;
    /// <summary>How often the grain looks whether its spell ended or the season turned.</summary>
    internal static readonly TimeSpan LookEvery = TimeSpan.FromSeconds(5);

    // Neither is used where the weather never changes.
    private WeatherSpell? _spell;
    private bool _winter;

    private string WorldId => this.GetPrimaryKeyString();

    // The world's one weather, where it never changes.
    private WeatherView? Lasting => WeatherView.For(WorldCatalog.ClimateOf(WorldId));

    private WeatherView View => Lasting ?? WeatherView.From(_spell!, _winter);

    public override async Task OnActivateAsync(CancellationToken cancellationToken)
    {
        if (Lasting is not null)
        {
            await Tell();
            return;
        }

        var now = time.GetUtcNow();
        if (_carried is { } carried)
        {
            (_spell, _winter) = (carried.Spell, carried.Winter);
        }
        else
        {
            _winter = await seasons.IsWinterAsync(now);
            _spell = WeatherSchedule.First(now, random);
        }

        this.RegisterGrainTimer(
            static (grain, _) => grain.Look(),
            this,
            new GrainTimerCreationOptions { DueTime = LookEvery, Period = LookEvery });
        await Tell();
    }

    public void OnDehydrate(IDehydrationContext dehydrationContext)
    {
        ArgumentNullException.ThrowIfNull(dehydrationContext);
        if (_spell is not null)
        {
            dehydrationContext.TryAddValue(CarriedKey, WeatherCarried.From(_spell, _winter));
        }
    }

    public void OnRehydrate(IRehydrationContext rehydrationContext)
    {
        ArgumentNullException.ThrowIfNull(rehydrationContext);
        if (rehydrationContext.TryGetValue(CarriedKey, out WeatherCarried? carried))
        {
            _carried = carried;
        }
    }

    public Task<WeatherView> Current() => Task.FromResult(View);

    public async Task<WeatherView> Begin(string kind)
    {
        if (Lasting is not null)
        {
            throw new GameRuleException(WeatherSchedule.NeverChangesHere);
        }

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

    public async Task<WeatherView> Recheck(SeasonOverride holding)
    {
        seasons.Held(holding);
        if (Lasting is null)
        {
            await Look();
        }

        return View;
    }

    private async Task Look()
    {
        var now = time.GetUtcNow();
        var winter = await seasons.IsWinterAsync(now);
        var next = WeatherSchedule.Next(_spell!, now, winter, random);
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
        if (WorldId == WorldCatalog.PreviewId)
        {
            return;
        }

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

/// <summary>A world's weather as its grain carries it to another pod (<see cref="WeatherGrain"/>, migration).</summary>
[GenerateSerializer, Immutable]
public sealed record WeatherCarried(
    [property: Id(0)] WeatherKind Kind,
    [property: Id(1)] DateTimeOffset Since,
    [property: Id(2)] DateTimeOffset Until,
    [property: Id(3)] int Seed,
    [property: Id(4)] bool Winter)
{
    /// <summary>The spell carried.</summary>
    public WeatherSpell Spell => new(Kind, Since, Until, Seed);

    public static WeatherCarried From(WeatherSpell spell, bool winter)
    {
        ArgumentNullException.ThrowIfNull(spell);
        return new(spell.Kind, spell.Since, spell.Until, spell.Seed, winter);
    }
}
