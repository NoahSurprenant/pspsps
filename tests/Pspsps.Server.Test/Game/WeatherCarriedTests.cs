using Pspsps.Domain.Weather;
using Pspsps.Server.Game;

namespace Pspsps.Server.Test.Game;

/// <summary>A world's weather carried from a pod to the next when its grain moves (WeatherGrain, a rolling update): the same spell and season.</summary>
public sealed class WeatherCarriedTests
{
    [Test]
    public void ASpell_ComesBackAsItWent()
    {
        var spell = new WeatherSpell(WeatherKind.Storm, new DateTimeOffset(2027, 6, 1, 12, 0, 0, TimeSpan.Zero), new DateTimeOffset(2027, 6, 1, 12, 5, 0, TimeSpan.Zero), 1234);

        var carried = WeatherCarried.From(spell, winter: true);

        Assert.Multiple(() =>
        {
            Assert.That(carried.Spell, Is.EqualTo(spell));
            Assert.That(carried.Winter, Is.True);
        });
    }
}
