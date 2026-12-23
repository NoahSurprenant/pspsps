using Pspsps.Domain.Dojo;
using Pspsps.Domain.Players;
using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Test;

/// <summary>What a fight against Tusk gives a cat: experience on the snow track, a win when won, and Tusk's cloak.</summary>
public sealed class TuskRewardTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 23, 12, 0, 0, TimeSpan.Zero);

    // A cat that reached the snow gem's level and holds the gem.
    private static Player HoldingTheSnowGem()
    {
        var player = Player.CreateGuest("Frost", FurColor.Grey, Now);
        while (player.SnowRank < SnowSuit.GemLevel)
        {
            player.PlayAtSummitSiege(rounds: 3, won: false);
        }

        player.EarnSnowGem(Now);
        return player;
    }

    [Test]
    public void AFightAgainstTusk_AddsItsExperience_AndAWinWhenWon_TheLevelInStep()
    {
        var player = Player.CreateGuest("Frost", FurColor.Grey, Now);
        player.FightTusk(2100, won: true);
        var won = (player.SnowWins, player.SnowXp, player.SnowRank);
        player.FightTusk(90, won: false);

        Assert.Multiple(() =>
        {
            Assert.That(won, Is.EqualTo((1, 2100, SnowSuit.LevelOf(2100))));
            Assert.That((player.SnowWins, player.SnowXp, player.SnowRank), Is.EqualTo((1, 2190, SnowSuit.LevelOf(2190))));
        });
    }

    [Test]
    public void TusksCloak_IsGivenOnce_ToACatHoldingTheSnowGem_AndWornRoundTheNeck()
    {
        var player = HoldingTheSnowGem();
        var before = player.Owns(ShopCatalog.TuskCloakId);
        var first = player.EarnTuskCloak(Now);
        var again = player.EarnTuskCloak(Now);
        player.Wear(ShopCatalog.TuskCloakId);

        Assert.Multiple(() =>
        {
            Assert.That(before, Is.False);
            Assert.That((first, again), Is.EqualTo((true, false)));
            Assert.That(player.CountOf(ShopCatalog.TuskCloakId), Is.EqualTo(1), "once");
            Assert.That(player.Collar, Is.EqualTo(ShopCatalog.TuskCloakId));
            Assert.That(ShopCatalog.Find(ShopCatalog.TuskCloakId)?.Kind, Is.EqualTo(ItemKind.Collar));
        });
    }

    [Test]
    public void TusksCloak_IsRefused_ToACatWithoutTheSnowGem_AndNeverSold()
    {
        var player = Player.CreateGuest("Frost", FurColor.Grey, Now);
        var refused = Assert.Throws<DomainException>(() => player.EarnTuskCloak(Now));

        Assert.Multiple(() =>
        {
            Assert.That(refused!.Message, Does.Contain("snow gem"));
            Assert.That(player.Owns(ShopCatalog.TuskCloakId), Is.False);
            Assert.That(() => player.Wear(ShopCatalog.TuskCloakId), Throws.TypeOf<DomainException>());
            Assert.That(ShopCatalog.All.Select(i => i.Id), Does.Not.Contain(ShopCatalog.TuskCloakId));
        });
    }
}
