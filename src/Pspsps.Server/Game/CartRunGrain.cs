using Pspsps.Domain.CartRun;

namespace Pspsps.Server.Game;

/// <summary>A player's ride in the mine cart, paid by <see cref="CartRunPay"/>.</summary>
internal sealed class CartRunGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time, IServiceScopeFactory scopes, ILogger<CartRunGrain> logger)
    : ClaimedGameGrain(time, scopes, logger), ICartRunGrain
{
    protected override string Kind => "cart";

    public Task<int> Finish(int score) => EndUnpaid(game => CartRunPay.Coins(score, Since(game)));

    public Task<int> FinishPaid(int run, int score) => End(run, game => CartRunPay.Coins(score, Since(game)));
}
