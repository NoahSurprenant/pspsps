using Pspsps.Domain.Tube;

namespace Pspsps.Server.Game;

internal sealed class TubeRideGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, ITubeRideGrain
{
    private DateTimeOffset? _started;

    public Task Start()
    {
        _started = time.GetUtcNow();
        return Task.CompletedTask;
    }

    public Task<int> Finish(int score)
    {
        if (_started is not { } started)
        {
            return Task.FromResult(-1);
        }

        _started = null;
        return Task.FromResult(TubePay.Coins(score, time.GetUtcNow() - started));
    }
}
