using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

public sealed class EmotesTests
{
    [Test]
    public void All_AreTheFiveEmotes() =>
        Assert.That(Emotes.All, Is.EqualTo(new[] { "sit", "meow", "wave", "sleep", "dance" }));

    [TestCase("sit", CatPose.Sitting)]
    [TestCase("sleep", CatPose.Sleeping)]
    [TestCase("dance", CatPose.Dancing)]
    public void SitSleepAndDance_AreHeldPoses(string emote, CatPose pose)
    {
        Assert.That(Emotes.IsPose(emote), Is.True);
        Assert.That(Emotes.PoseOf(emote), Is.EqualTo(pose));
        Assert.That(Emotes.NameOf(pose), Is.EqualTo(emote));
    }

    [TestCase("meow")]
    [TestCase("wave")]
    [TestCase("jump")]
    public void OtherEmotes_AreNotPoses(string emote)
    {
        Assert.That(Emotes.IsPose(emote), Is.False);
        Assert.That(Emotes.PoseOf(emote), Is.Null);
    }

    [Test]
    public void Standing_HasNoName() => Assert.That(Emotes.NameOf(CatPose.Standing), Is.Null);

    [TestCase("sit", true)]
    [TestCase("wave", true)]
    [TestCase("dance", true)]
    [TestCase("Sit", false)]
    [TestCase("", false)]
    [TestCase(null, false)]
    public void IsKnown_OnlyTheFiveByTheirExactNames(string? emote, bool known) =>
        Assert.That(Emotes.IsKnown(emote), Is.EqualTo(known));

    [Test]
    public void FrogTricks_AreTheSixTricksAWalkedFrogDoes_KnownButNeverPoses()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Emotes.FrogTricks, Is.EqualTo(new[] { "frog-jump", "frog-nuzzle", "frog-headstand", "frog-roll", "frog-spin", "frog-speak" }));
            Assert.That(Emotes.FrogTricks.All(Emotes.IsKnown), Is.True);
            Assert.That(Emotes.FrogTricks.All(Emotes.IsFrogTrick), Is.True);
            Assert.That(Emotes.FrogTricks.Any(Emotes.IsPose), Is.False);
            Assert.That(Emotes.All.Any(Emotes.IsFrogTrick), Is.False);
            Assert.That(Emotes.IsFrogTrick("frog-dance"), Is.False);
        });
    }
}
