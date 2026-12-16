using Pspsps.Application.Foraging;
using Pspsps.Application.Players;
using Pspsps.Domain.Foraging;
using Pspsps.Domain.Rooms;

namespace Pspsps.Integration.Test;

/// <summary>
/// Picking mushrooms against the database: what a player picked is kept with the player, not in a room or a world, so a
/// world switch or a room grain gone doesn't make a patch pickable again, and picks at the same moment pay once.
/// </summary>
public sealed class ForagingTests
{
    private static readonly MushroomPatch Stump = new("forest", new Position(-5.2, -0.2));
    private static readonly MushroomPatch Bridge = new("forest", new Position(9.4, -1.4));

    private static GameFactory Game => PostgresFixture.Game;

    // Each call its own scope and database context, as each hub call (from any world, on any pod) has.
    private static Task<ForageOutcome> Pick(Guid playerId, params MushroomPatch[] inReach) =>
        Game.Get<IForagingService>().PickAsync(playerId, inReach, CancellationToken.None);

    private static async Task<int> CoinsOf(Guid playerId) =>
        (await Game.Get<IPlayerService>().FindAsync(playerId, CancellationToken.None))!.Coins;

    [Test]
    public async Task APick_IsPaid_AndTheSamePatchPicked_FromAnotherWorldOrAfterTheRoomForgot_PaysNothing()
    {
        var (tom, _) = await Game.SignInGuestAsync();

        var first = await Pick(tom.Id, Stump);
        var again = await Pick(tom.Id, Stump);

        Assert.Multiple(() =>
        {
            Assert.That(first.Forage.Coins, Is.EqualTo(MushroomPatches.Coins));
            Assert.That(first.TotalCoins, Is.EqualTo(MushroomPatches.Coins), "a new guest starts with no coins");
            Assert.That(again.Forage.Coins, Is.Zero);
            Assert.That(again.TotalCoins, Is.Null);
            Assert.That(again.Forage.GrowsBackIn, Is.GreaterThan(TimeSpan.Zero).And.LessThanOrEqualTo(MushroomPatches.GrowBack));
        });
        Assert.That(await CoinsOf(tom.Id), Is.EqualTo(MushroomPatches.Coins));
    }

    [Test]
    public async Task APatchPickedAlready_LeavesTheNextInReach_ToBePicked()
    {
        var (tom, _) = await Game.SignInGuestAsync();
        await Pick(tom.Id, Stump);

        var next = await Pick(tom.Id, Stump, Bridge);

        Assert.That(next.Forage, Is.EqualTo(new Forage(Bridge, MushroomPatches.Coins, MushroomPatches.GrowBack)));
    }

    [Test]
    public async Task EachPlayer_PicksEachPatchForThemself()
    {
        var (tom, _) = await Game.SignInGuestAsync();
        var (felix, _) = await Game.SignInGuestAsync();
        await Pick(tom.Id, Stump);

        Assert.That((await Pick(felix.Id, Stump)).Forage.Coins, Is.EqualTo(MushroomPatches.Coins));
    }

    [Test]
    public async Task PicksOfOnePatchAtTheSameMoment_FromSeveralTabsOrWorlds_PayOnce()
    {
        var (tom, _) = await Game.SignInGuestAsync();

        var picks = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Task.Run(() => Pick(tom.Id, Stump))));

        var coins = await CoinsOf(tom.Id);
        Assert.Multiple(() =>
        {
            Assert.That(picks.Count(p => p.Forage.Coins > 0), Is.EqualTo(1));
            Assert.That(coins, Is.EqualTo(MushroomPatches.Coins));
        });
    }

    [Test]
    public async Task ThePatchesGrowingBack_AreListed_WithTheTimeEachHasLeft()
    {
        var (tom, _) = await Game.SignInGuestAsync();
        await Pick(tom.Id, Stump);

        var growing = await Game.Get<IForagingService>().GrowingAsync(tom.Id, CancellationToken.None);

        Assert.That(growing.Select(g => g.Patch), Is.EqualTo(new[] { Stump }));
        Assert.That(growing[0].GrowsBackIn, Is.GreaterThan(TimeSpan.Zero).And.LessThanOrEqualTo(MushroomPatches.GrowBack));
    }
}
