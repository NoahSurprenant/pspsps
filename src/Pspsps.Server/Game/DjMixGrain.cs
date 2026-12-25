using Pspsps.Domain.Mixing;

namespace Pspsps.Server.Game;

internal sealed class DjMixGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, IDjMixGrain
{
    private DjMix? _song;

    public Task Start()
    {
        _song = DjMix.Record(time.GetUtcNow());
        return Task.CompletedTask;
    }

    public Task Play(int loops)
    {
        _song?.Play(loops, time.GetUtcNow());
        return Task.CompletedTask;
    }

    public Task<int> Finish()
    {
        if (_song is not { } song)
        {
            return Task.FromResult(-1);
        }

        _song = null;
        return Task.FromResult(song.Finish(time.GetUtcNow()));
    }
}
