using Pspsps.Domain.Herding;

namespace Pspsps.Server.Game;

internal sealed class HerdingGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, IHerdingGrain
{
    private DateTimeOffset? _started;

    public Task Start()
    {
        _started = time.GetUtcNow();
        return Task.CompletedTask;
    }

    public Task<int> Finish(int caught, int halfSecondsLeft)
    {
        if (_started is not { } started)
        {
            return Task.FromResult(-1);
        }

        _started = null;
        return Task.FromResult(HerdPay.Coins(caught, halfSecondsLeft, time.GetUtcNow() - started));
    }
}
