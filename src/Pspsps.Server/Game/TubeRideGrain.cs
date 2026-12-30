using Pspsps.Domain.Tube;

namespace Pspsps.Server.Game;

/// <summary>A player's ride on the tube, paid by <see cref="TubePay"/>.</summary>
internal sealed class TubeRideGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time, IServiceScopeFactory scopes, ILogger<TubeRideGrain> logger)
    : ClaimedGameGrain(time, scopes, logger), ITubeRideGrain
{
    protected override string Kind => "tube";

    public Task<int> Finish(int score) => EndUnpaid(game => TubePay.Coins(score, Since(game)));

    public Task<int> FinishPaid(int run, int score) => End(run, game => TubePay.Coins(score, Since(game)));
}
