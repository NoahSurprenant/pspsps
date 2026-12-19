using Microsoft.Extensions.DependencyInjection;
using Pspsps.Server.Game;

namespace Pspsps.Integration.Test;

/// <summary>
/// A player's own game against the fire dojo's Sensei, on the real grain (FireStonesGrain.SitWithSensei): each tab its own
/// table (-1), a game going is gone on with, and a new one is begun after one ends or once the cat's suit is complete.
/// </summary>
public sealed class FireSenseiGrainTests
{
    private static GameFactory Game => PostgresFixture.Game;

    private static IFireStonesGrain GrainOf(Guid player) =>
        Game.Services.GetRequiredService<IGrainFactory>().GetGrain<IFireStonesGrain>(FireStonesGrain.SenseiKeyOf(player, "tab"));

    [Test]
    public void TheKeys_AreTheTablesNumber_OrMinusOneForTheSensei()
    {
        Assert.Multiple(() =>
        {
            Assert.That(FireStonesGrain.TableOf("tabby/fire-dojo#fire2"), Is.EqualTo(2));
            Assert.That(FireStonesGrain.TableOf(FireStonesGrain.SenseiKeyOf(Guid.NewGuid(), "tab")), Is.EqualTo(-1));
            Assert.That(FireStonesGrain.SenseiKeyOf(Guid.Empty, "a"), Is.Not.EqualTo(FireStonesGrain.SenseiKeyOf(Guid.Empty, "b")), "a tab each");
        });
    }

    [Test]
    public async Task SittingDown_StartsAGameForTwo_TheCatFirst_OnTableMinusOne()
    {
        var ann = Guid.NewGuid();

        var answer = await GrainOf(ann).SitWithSensei(ann, "Ann", suitComplete: false);

        Assert.Multiple(() =>
        {
            Assert.That((answer.View.Table, answer.View.Seats, answer.View.State, answer.View.Phase), Is.EqualTo((-1, 2, "playing", "stone")));
            Assert.That(answer.View.Cats.Select(c => c.Name), Is.EqualTo(new[] { "Ann", "Sensei" }));
            Assert.That((answer.View.YourSeat, answer.View.Turn), Is.EqualTo((0, 0)));
            Assert.That(answer.WonBy, Is.Null);
        });
    }

    [Test]
    public async Task AGameGoing_IsGoneOnWith_WhenTheCatSitsAgain()
    {
        var ann = Guid.NewGuid();
        var grain = GrainOf(ann);
        await grain.SitWithSensei(ann, "Ann", suitComplete: false);
        var picked = await grain.PickStone(ann, 0);

        var again = await grain.SitWithSensei(ann, "Ann", suitComplete: false);

        Assert.Multiple(() =>
        {
            Assert.That(picked.View.Phase, Is.EqualTo("move"));
            Assert.That((again.View.Phase, again.View.Drawn?.Number), Is.EqualTo(("move", (int?)1)), "the same game, its stone picked");
        });
    }

    [Test]
    public async Task ARiggedGameGoing_IsReplacedByAFairOne_OnceTheSuitIsComplete()
    {
        var ann = Guid.NewGuid();
        var grain = GrainOf(ann);
        await grain.SitWithSensei(ann, "Ann", suitComplete: false);
        await grain.PickStone(ann, 0);

        var fair = await grain.SitWithSensei(ann, "Ann", suitComplete: true);
        var still = await grain.SitWithSensei(ann, "Ann", suitComplete: true);

        Assert.Multiple(() =>
        {
            Assert.That((fair.View.Phase, fair.View.Drawn), Is.EqualTo(("stone", (FireDrawView?)null)), "a new game");
            Assert.That(still.View.Version, Is.EqualTo(fair.View.Version), "the fair game goes on");
        });
    }

    [Test]
    public async Task AGameOver_IsFollowedByANewOne_AndHisWinIsNeverHandedOut()
    {
        var ann = Guid.NewGuid();
        var grain = GrainOf(ann);
        await grain.SitWithSensei(ann, "Ann", suitComplete: true);

        var left = await grain.Leave(ann);
        var next = await grain.SitWithSensei(ann, "Ann", suitComplete: true);

        Assert.Multiple(() =>
        {
            Assert.That(left.View.State, Is.EqualTo("over"));
            Assert.That(left.WonBy, Is.Null, "the Sensei's win counts for nobody");
            Assert.That(left.Seconds, Is.Empty);
            Assert.That((next.View.State, next.View.Phase), Is.EqualTo(("playing", "stone")));
        });
    }
}
