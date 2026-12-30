using Pspsps.Domain.Mixing;

namespace Pspsps.Server.Game;

/// <summary>A player's song at the DJ booth's mixer, timed and paid by <see cref="DjMix"/>.</summary>
internal sealed class DjMixGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time, IServiceScopeFactory scopes, ILogger<DjMixGrain> logger)
    : SoloGameGrain<DjMix>(time, scopes, logger), IDjMixGrain
{
    public Task Start() => Begin(DjMix.Record(Now));

    public Task Play(int loops)
    {
        Going?.Play(loops, Now);
        return Task.CompletedTask;
    }

    public Task<int> Finish() => EndUnpaid(song => song.Finish(Now));

    public Task<int> FinishPaid() => End(song => song.Finish(Now));
}
