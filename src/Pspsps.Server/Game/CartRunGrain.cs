using Pspsps.Domain.CartRun;

namespace Pspsps.Server.Game;

internal sealed class CartRunGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, ICartRunGrain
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
        return Task.FromResult(CartRunPay.Coins(score, time.GetUtcNow() - started));
    }
}
