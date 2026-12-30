using Pspsps.Domain.Pizza;

namespace Pspsps.Server.Game;

/// <summary>A player's shift at the pizza belt, paid by <see cref="PizzaPay"/>.</summary>
internal sealed class PizzaShiftGrain(
    [FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time, IServiceScopeFactory scopes, ILogger<PizzaShiftGrain> logger)
    : ClaimedGameGrain(time, scopes, logger), IPizzaShiftGrain
{
    protected override string Kind => "pizza";

    public Task<int> Finish(int score) => EndUnpaid(game => PizzaPay.Coins(score, Since(game)));

    public Task<int> FinishPaid(int run, int score) => End(run, game => PizzaPay.Coins(score, Since(game)));
}
