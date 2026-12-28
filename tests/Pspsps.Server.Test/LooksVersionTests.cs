using Pspsps.Application.Rooms;

namespace Pspsps.Server.Test;

public sealed class LooksVersionTests
{
    private static readonly DateTimeOffset Then = new(2026, 12, 28, 9, 0, 0, TimeSpan.Zero);

    [Test]
    public void TheVersion_IsAnotherWheneverOneChanges_EvenByAClockBehindTheLatest()
    {
        var before = LooksVersion.Of([("cafe", Then), ("shop", Then.AddDays(1))]);

        Assert.Multiple(() =>
        {
            Assert.That(LooksVersion.Of([("shop", Then.AddDays(1)), ("cafe", Then)]), Is.EqualTo(before), "in any order");
            Assert.That(LooksVersion.Of([("cafe", Then.AddHours(1)), ("shop", Then.AddDays(1))]), Is.Not.EqualTo(before), "one changed, not the latest");
            Assert.That(LooksVersion.Of([("shop", Then.AddDays(1))]), Is.Not.EqualTo(before), "one taken away");
            Assert.That(LooksVersion.Of([("cave", Then), ("shop", Then.AddDays(1))]), Is.Not.EqualTo(before), "one for another");
            Assert.That(LooksVersion.Of([]), Is.Empty);
        });
    }
}
