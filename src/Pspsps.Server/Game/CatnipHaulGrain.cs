using Pspsps.Domain.Catnip;

namespace Pspsps.Server.Game;

/// <summary>A player's game of unloading the catnip truck, paid by <see cref="CatnipPay"/>.</summary>
internal sealed class CatnipHaulGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time, IServiceScopeFactory scopes, ILogger<CatnipHaulGrain> logger)
    : ClaimedGameGrain(time, scopes, logger), ICatnipHaulGrain
{
    protected override string Kind => "haul";

    public Task<int> Finish(int score) => EndUnpaid(game => CatnipPay.Coins(score, Since(game)));

    public Task<int> FinishPaid(int run, int score) => End(run, game => CatnipPay.Coins(score, Since(game)));
}
