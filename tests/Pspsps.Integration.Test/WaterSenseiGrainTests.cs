using Microsoft.Extensions.DependencyInjection;
using Pspsps.Server.Game;

namespace Pspsps.Integration.Test;

/// <summary>
/// A player's own race against the water dojo's Sensei, on the real grain (CascadeRunGrain.SitWithSensei): each tab its own
/// table (-1), the Sensei in the second seat, and a race his win hands out nothing.
/// </summary>
public sealed class WaterSenseiGrainTests
{
    private static GameFactory Game => PostgresFixture.Game;

    private static ICascadeRunGrain GrainOf(Guid player, string tab = "tab") =>
        Game.Services.GetRequiredService<IGrainFactory>().GetGrain<ICascadeRunGrain>(CascadeRunGrain.SenseiKeyOf(player, tab));

    [Test]
    public void TheKeys_AreATabEach_AndTableMinusOne() =>
        Assert.Multiple(() =>
        {
            Assert.That(CascadeTable.NumberOf(CascadeRunGrain.SenseiKeyOf(Guid.NewGuid(), "tab")), Is.EqualTo(-1));
            Assert.That(CascadeRunGrain.SenseiKeyOf(Guid.Empty, "a"), Is.Not.EqualTo(CascadeRunGrain.SenseiKeyOf(Guid.Empty, "b")));
        });

    [Test]
    public async Task SittingDown_StartsARaceForTwo_TheCatFirst_AndHisWinHandsOutNothing()
    {
        var ann = Guid.NewGuid();
        var grain = GrainOf(ann);

        var sat = await grain.SitWithSensei(ann, "Ann", suitComplete: false);
        var left = await grain.Leave(ann);

        Assert.Multiple(() =>
        {
            Assert.That((sat.View.Table, sat.View.Seats, sat.View.State, sat.View.YourSeat), Is.EqualTo((-1, 2, "playing", 0)));
            Assert.That(sat.View.Cats.Select(c => c.Name), Is.EqualTo(new[] { "Ann", "Sensei" }));
            Assert.That((left.View.State, left.View.WinnerId), Is.EqualTo(("over", (Guid?)CascadeTable.Sensei)));
            Assert.That(left.WonBy, Is.Null);
            Assert.That(left.Places, Is.Empty);
        });
    }
}
