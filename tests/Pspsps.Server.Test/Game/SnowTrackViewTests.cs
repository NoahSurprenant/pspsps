using Pspsps.Domain.Dojo;
using Pspsps.Domain.Shop;
using Pspsps.Server.Game;

namespace Pspsps.Server.Test.Game;

/// <summary>The snow track as the browser is told it (client/src/types.ts, SnowTrackView).</summary>
public sealed class SnowTrackViewTests
{
    [Test]
    public void EveryThingToWearOnTheTrack_IsSentWithItsNameAndLevel_TheSuitFirst()
    {
        var view = SnowTrackView.Of(0);

        Assert.Multiple(() =>
        {
            Assert.That(view.Pieces, Is.EqualTo(SnowSuit.Items));
            Assert.That(view.Names, Is.EqualTo(SnowSuit.Items.Select(id => ShopCatalog.Find(id)!.Name)));
            Assert.That(view.PieceLevels, Is.EqualTo(new[] { 2, 5, 8, 11, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24 }));
        });
    }

    [Test]
    public void PastTheGem_TheNextThingToWear_IsNamed_AndNothingPastTheTop()
    {
        var gem = SnowTrackView.Of(SnowSuit.ExperienceAt(SnowSuit.GemLevel));
        var fifteen = SnowTrackView.Of(SnowSuit.ExperienceAt(15));
        var twenty = SnowTrackView.Of(SnowSuit.ExperienceAt(20));
        var top = SnowTrackView.Of(SnowSuit.Full);

        Assert.Multiple(() =>
        {
            Assert.That((gem.NextReward, gem.NextRewardName, gem.NextRewardLevel), Is.EqualTo(("snowflake-headband", "Snowflake headband", 14)));
            Assert.That((fifteen.NextReward, fifteen.NextRewardName, fifteen.NextRewardLevel), Is.EqualTo(("floe-cuffs", "Floe cuffs", 16)));
            Assert.That(fifteen.Earned, Has.Count.EqualTo(6));
            Assert.That((twenty.NextReward, twenty.NextRewardName, twenty.NextRewardLevel), Is.EqualTo(("thundercloud-bracers", "Thundercloud bracers", 21)));
            Assert.That((top.NextReward, top.NextRewardName, top.NextRewardLevel), Is.EqualTo(((string?)null, (string?)null, 0)));
            Assert.That(top.Earned, Is.EqualTo(SnowSuit.Items));
        });
    }
}
