using Pspsps.Domain.Pizza;

namespace Pspsps.Server.Game;

internal sealed class PizzaShiftGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, IPizzaShiftGrain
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
        return Task.FromResult(PizzaPay.Coins(score, time.GetUtcNow() - started));
    }
}
