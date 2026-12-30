using Pspsps.Domain.Herding;

namespace Pspsps.Server.Game;

/// <summary>A player's round of herding frogs, paid by <see cref="HerdPay"/>.</summary>
internal sealed class HerdingGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time, IServiceScopeFactory scopes, ILogger<HerdingGrain> logger)
    : ClaimedGameGrain(time, scopes, logger), IHerdingGrain
{
    protected override string Kind => "herding";

    public Task<int> Finish(int caught, int halfSecondsLeft) => EndUnpaid(game => HerdPay.Coins(caught, halfSecondsLeft, Since(game)));

    public Task<int> FinishPaid(int run, int caught, int halfSecondsLeft) => End(run, game => HerdPay.Coins(caught, halfSecondsLeft, Since(game)));
}
