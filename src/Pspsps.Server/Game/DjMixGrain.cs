using Pspsps.Domain.Mixing;

namespace Pspsps.Server.Game;

/// <summary>A player's song at the DJ booth's mixer, timed and paid by <see cref="DjMix"/>.</summary>
internal sealed class DjMixGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time, IServiceScopeFactory scopes, ILogger<DjMixGrain> logger)
    : SoloGameGrain<DjMix>(time, scopes, logger), IDjMixGrain
{
    protected override string Kind => "mix";

    protected override double Scored(DjMix song) => song.Counted(Now);

    // With nothing playing: the browser says again what does as it comes back.
    protected override DjMix TakeUp(DateTimeOffset startedAt, double scored) => DjMix.GoOn(startedAt, scored, Now);

    public Task Start() => StartRun(0);

    public Task StartRun(int run) => Begin(run, DjMix.Record(Now));

    public Task Play(int loops)
    {
        Going?.Play(loops, Now);
        return Task.CompletedTask;
    }

    public Task<int> Finish() => EndUnpaid(song => song.Finish(Now));

    public Task<int> FinishPaid(int run) => End(run, song => song.Finish(Now));
}
