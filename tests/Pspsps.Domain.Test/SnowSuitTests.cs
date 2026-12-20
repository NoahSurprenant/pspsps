using Pspsps.Domain.Dojo;
using Pspsps.Domain.Players;
using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Test;

public sealed class SnowSuitTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 20, 12, 0, 0, TimeSpan.Zero);

    [Test]
    public void ThePieces_AreFeetBodyFaceThenHead_EarnedNotSold()
    {
        var pieces = SnowSuit.Pieces.Select(id => ShopCatalog.Find(id)!).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(pieces.Select(p => p.Kind), Is.EqualTo(new[] { ItemKind.Feet, ItemKind.Body, ItemKind.Face, ItemKind.Hat }));
            Assert.That(pieces.Select(p => p.Name), Is.EqualTo(new[] { "Snow sandals", "Snow coat", "Snow mask", "Snow helmet" }));
            Assert.That(pieces, Has.All.Property(nameof(ShopItem.Earned)).True);
            Assert.That(ShopCatalog.All.Select(i => i.Id).Intersect(SnowSuit.Pieces), Is.Empty, "the shop sells none of them");
            Assert.That(ShopCatalog.Everything.Select(i => i.Name), Is.Unique);
        });
    }

    [Test]
    public void EachLevel_NeedsWhatTheTableSays_FromTheLevelBeforeIt()
    {
        int[] table = [600, 600, 1130, 1130, 1130, 1500, 1500, 2000, 2000, 2000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000];

        Assert.Multiple(() =>
        {
            Assert.That(Enumerable.Range(1, SnowSuit.TopLevel).Select(SnowSuit.NeededFor), Is.EqualTo(table));
            Assert.That(SnowSuit.Full, Is.EqualTo(table.Sum()));
            Assert.That(SnowSuit.Full, Is.EqualTo(55_590));
            Assert.That(SnowSuit.ExperienceAt(2), Is.EqualTo(1200));
            Assert.That(() => SnowSuit.NeededFor(0), Throws.InstanceOf<ArgumentOutOfRangeException>());
            Assert.That(() => SnowSuit.NeededFor(25), Throws.InstanceOf<ArgumentOutOfRangeException>());
        });
    }

    [TestCase(0, 0, 0)]
    [TestCase(1, 100, 60)]
    [TestCase(2, 300, 180)]
    [TestCase(3, 600, 300)]
    [TestCase(-1, 0, 0)]
    [TestCase(4, 600, 300)]
    public void EachRoundCleared_AddsItsExperienceAndCoins(int rounds, int experience, int coins)
    {
        Assert.Multiple(() =>
        {
            Assert.That(SnowSuit.ExperienceFor(rounds), Is.EqualTo(experience));
            Assert.That(SnowSuit.CoinsFor(rounds), Is.EqualTo(coins));
        });
    }

    [TestCase(0, 0)]
    [TestCase(599, 0)]
    [TestCase(600, 1)]
    [TestCase(1199, 1)]
    [TestCase(1200, 2)]
    [TestCase(2330, 3)]
    [TestCase(55_589, 23)]
    [TestCase(55_590, 24)]
    [TestCase(900_000, 24)]
    public void TheLevel_IsTheLastWhoseExperienceIsReached(int experience, int level) =>
        Assert.That(SnowSuit.LevelOf(experience), Is.EqualTo(level));

    [Test]
    public void WhatAGamePutsPastALevel_GoesOnToTheNext_AndNothingPastTheTop()
    {
        var progress = SnowSuit.Of(SnowSuit.Add(1100, 600));

        Assert.Multiple(() =>
        {
            Assert.That((progress.Level, progress.Into, progress.Needed, progress.Percent), Is.EqualTo((2, 500, 1130, 44)));
            Assert.That(SnowSuit.Of(SnowSuit.Add(1199, 100)).Level, Is.EqualTo(2), "a single point over");
            Assert.That(SnowSuit.Add(55_500, 600), Is.EqualTo(SnowSuit.Full));
            Assert.That(SnowSuit.Add(-5, 0), Is.Zero);
            Assert.That(Same(SnowSuit.Of(SnowSuit.Full), SnowSuit.Of(900_000)), Is.True);
            Assert.That((SnowSuit.Of(SnowSuit.Full).Top, SnowSuit.Of(SnowSuit.Full).Percent, SnowSuit.Of(SnowSuit.Full).NextReward), Is.EqualTo((true, 100, (string?)null)));
        });
    }

    [Test]
    public void TheRewards_AreTheSuitAtLevels2_5_8_11_TheGemAt13_AndNothingElseYet()
    {
        var rewards = Enumerable.Range(1, SnowSuit.TopLevel).Select(level => (level, SnowSuit.RewardAt(level))).Where(r => r.Item2 is not null).ToList();

        Assert.That(rewards, Is.EqualTo(new (int, string?)[]
        {
            (2, "snow-sandals"), (5, "snow-coat"), (8, "snow-mask"), (11, "snow-helmet"), (13, SnowSuit.Gem),
        }));
    }

    [Test]
    public void Progress_NamesTheNextReward_AndThePiecesEarned()
    {
        var start = SnowSuit.Of(0);
        var two = SnowSuit.Of(SnowSuit.ExperienceAt(2));
        var twelve = SnowSuit.Of(SnowSuit.ExperienceAt(12));
        var thirteen = SnowSuit.Of(SnowSuit.ExperienceAt(13));

        Assert.Multiple(() =>
        {
            Assert.That((start.Level, start.Needed, start.NextReward, start.NextRewardLevel), Is.EqualTo((0, 600, "snow-sandals", 2)));
            Assert.That(start.Earned, Is.Empty);
            Assert.That((two.Earned.Single(), two.NextReward, two.NextRewardLevel), Is.EqualTo(("snow-sandals", "snow-coat", 5)));
            Assert.That((twelve.Earned.Count, twelve.NextReward, twelve.NextRewardLevel), Is.EqualTo((4, SnowSuit.Gem, 13)));
            Assert.That((thirteen.NextReward, thirteen.NextRewardLevel), Is.EqualTo(((string?)null, 0)), "levels 14 to 24 bring nothing yet");
        });
    }

    [Test]
    public void APiece_IsOwned_FromItsLevel()
    {
        Assert.Multiple(() =>
        {
            Assert.That(SnowSuit.Owns(SnowSuit.ExperienceAt(2) - 1, "snow-sandals"), Is.False);
            Assert.That(SnowSuit.Owns(SnowSuit.ExperienceAt(2), "snow-sandals"), Is.True);
            Assert.That(SnowSuit.Owns(SnowSuit.ExperienceAt(10), "snow-helmet"), Is.False);
            Assert.That(SnowSuit.Owns(SnowSuit.ExperienceAt(11), "snow-helmet"), Is.True);
            Assert.That(SnowSuit.Owns(SnowSuit.Full, "water-coat"), Is.False);
            Assert.That(SnowSuit.Owns(SnowSuit.Full, null), Is.False);
        });
    }

    [Test]
    public void APlayer_PlayingSummitSiege_EarnsLevelsAndPieces_ALostGameItsRoundsToo()
    {
        var player = Player.CreateGuest("Frost", FurColor.Grey, Now);
        player.PlayAtSummitSiege(rounds: 3, won: true);
        player.PlayAtSummitSiege(rounds: 1, won: false);
        var afterTwo = (player.SnowWins, player.SnowXp, player.SnowRank, player.Owns("snow-sandals"));
        player.PlayAtSummitSiege(rounds: 2, won: false);
        player.PlayAtSummitSiege(rounds: 3, won: true);

        Assert.Multiple(() =>
        {
            Assert.That(afterTwo, Is.EqualTo((1, 700, 1, false)));
            Assert.That((player.SnowWins, player.SnowXp, player.SnowRank), Is.EqualTo((2, 1600, 2)));
            Assert.That(player.Owns("snow-sandals"), Is.True);
            Assert.That(player.Owns("snow-coat"), Is.False);
            Assert.That(() => player.Wear("snow-sandals"), Throws.Nothing);
            Assert.That(player.Feet, Is.EqualTo("snow-sandals"));
        });
    }

    [Test]
    public void APiece_NotYetEarned_IsNeitherSoldNorWorn_AndSaysWhereItIsEarned()
    {
        var player = Player.CreateGuest("Frost", FurColor.Grey, Now);
        var worn = Assert.Throws<DomainException>(() => player.Wear("snow-coat"));
        var bought = Assert.Throws<DomainException>(() => player.Buy("snow-coat", Rooms.RoomCatalog.Find(Rooms.RoomCatalog.ShopId), Now));

        Assert.Multiple(() =>
        {
            Assert.That(worn!.Message, Is.EqualTo("Earn the Snow coat at Summit Siege first."));
            Assert.That(bought!.Message, Is.EqualTo("The Snow coat isn't sold: it's earned at Summit Siege, in the snow dojo."));
        });
    }

    [Test]
    public void WinsCountedBefore_AreMadeUp_AsGamesWithEveryRoundCleared()
    {
        Assert.Multiple(() =>
        {
            Assert.That(SnowSuit.AtLeastForWins(0, 2), Is.EqualTo(1200));
            Assert.That(SnowSuit.AtLeastForWins(5000, 2), Is.EqualTo(5000));
            Assert.That(SnowSuit.AtLeastForWins(0, 1000), Is.EqualTo(SnowSuit.Full));
        });
    }

    [Test]
    public void TheSnowGem_ComesAtItsLevel_WithTheAmulet_Once()
    {
        var player = Player.CreateGuest("Frost", FurColor.Grey, Now);
        while (player.SnowRank < SnowSuit.GemLevel - 1)
        {
            player.PlayAtSummitSiege(rounds: 3, won: false);
        }

        var early = Assert.Throws<DomainException>(() => player.EarnSnowGem(Now));
        while (player.SnowRank < SnowSuit.GemLevel)
        {
            player.PlayAtSummitSiege(rounds: 3, won: false);
        }

        var outfit = player.OutfitVersion;
        var first = player.EarnSnowGem(Now);
        var again = player.EarnSnowGem(Now);

        Assert.Multiple(() =>
        {
            Assert.That(early!.Message, Does.Contain("level 13"));
            Assert.That((first, again), Is.EqualTo((true, false)));
            Assert.That(player.Gems, Is.EqualTo(Player.SnowGem));
            Assert.That(player.Owns(ShopCatalog.AmuletId), Is.True);
            Assert.That(player.OutfitVersion, Is.EqualTo(outfit + 1));
        });
    }

    private static bool Same(SnowProgress a, SnowProgress b) =>
        (a.Level, a.Into, a.Needed, a.Percent, a.NextReward, a.NextRewardLevel) == (b.Level, b.Into, b.Needed, b.Percent, b.NextReward, b.NextRewardLevel)
        && a.Earned.SequenceEqual(b.Earned);
}
