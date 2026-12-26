using Pspsps.Domain.Weather;

namespace Pspsps.Domain.Test;

/// <summary>
/// A world's weather (<see cref="WeatherSchedule"/>): mostly clear, a shower now and then and a storm more rarely, or in
/// winter snowfall now and then; snow only in winter, rain and storms only outside it.
/// </summary>
public sealed class WeatherScheduleTests
{
    private static readonly DateTimeOffset Start = new(2027, 6, 1, 12, 0, 0, TimeSpan.Zero);

    // Walks the schedule from a first spell through <spells> spells, each asked at the moment the last one ends.
    private static List<WeatherSpell> Walk(bool winter, int spells, int seed = 42)
    {
        var random = new Random(seed);
        var spell = WeatherSchedule.First(Start, random);
        var all = new List<WeatherSpell> { spell };
        while (all.Count < spells)
        {
            spell = WeatherSchedule.Next(spell, spell.Until, winter, random);
            all.Add(spell);
        }

        return all;
    }

    [Test]
    public void AWorld_StartsClear()
    {
        var first = WeatherSchedule.First(Start, new Random(1));

        Assert.Multiple(() =>
        {
            Assert.That(first.Kind, Is.EqualTo(WeatherKind.Clear));
            Assert.That(first.Since, Is.EqualTo(Start));
            Assert.That(first.Until - first.Since, Is.InRange(TimeSpan.FromMinutes(1), WeatherSchedule.ClearLongest));
        });
    }

    [Test]
    public void ASpell_LastsUntilItsEnd_AndThenTheNextBegins()
    {
        var random = new Random(3);
        var clear = WeatherSchedule.First(Start, random);

        var midway = WeatherSchedule.Next(clear, clear.Until - TimeSpan.FromSeconds(1), winter: false, random);
        var after = WeatherSchedule.Next(clear, clear.Until, winter: false, random);

        Assert.Multiple(() =>
        {
            Assert.That(midway, Is.SameAs(clear));
            Assert.That(after.Kind, Is.AnyOf(WeatherKind.Rain, WeatherKind.Storm));
            Assert.That(after.Since, Is.EqualTo(clear.Until));
        });
    }

    [Test]
    public void OutsideWinter_ClearSpellsAlternateWithShowers_AndOneInFourIsAStorm()
    {
        var spells = Walk(winter: false, 4001);
        var wet = spells.Where(s => s.Kind != WeatherKind.Clear).ToList();
        var storms = wet.Count(s => s.Kind == WeatherKind.Storm);

        Assert.Multiple(() =>
        {
            Assert.That(spells.Zip(spells.Skip(1)).All(p => (p.First.Kind == WeatherKind.Clear) != (p.Second.Kind == WeatherKind.Clear)), Is.True,
                "clear, then wet, then clear");
            Assert.That(spells.Any(s => s.Kind == WeatherKind.Snow), Is.False, "never snow outside winter");
            Assert.That(storms / (double)wet.Count, Is.EqualTo(1.0 / WeatherSchedule.StormOneIn).Within(0.03));
        });
    }

    [Test]
    public void EachKindOfSpell_LastsWithinItsRange()
    {
        var spells = Walk(winter: false, 2000).Skip(1).Concat(Walk(winter: true, 2000).Skip(1)).ToList();

        foreach (var kind in new[] { WeatherKind.Clear, WeatherKind.Rain, WeatherKind.Storm, WeatherKind.Snow })
        {
            var (shortest, longest) = WeatherSchedule.Lasts(kind);
            var lengths = spells.Where(s => s.Kind == kind).Select(s => s.Until - s.Since).ToList();
            Assert.That(lengths, Is.Not.Empty, kind.ToString());
            Assert.That(lengths, Is.All.InRange(shortest, longest), kind.ToString());
            Assert.That(lengths.Min() - shortest, Is.LessThan(TimeSpan.FromSeconds(30)), $"{kind}: the whole range is used");
            Assert.That(longest - lengths.Max(), Is.LessThan(TimeSpan.FromSeconds(30)), $"{kind}: the whole range is used");
        }
    }

    [Test]
    public void ShowersAreAFewMinutes_StormsRarer_AndTheWorldIsMostlyClear()
    {
        Assert.Multiple(() =>
        {
            Assert.That(WeatherSchedule.Lasts(WeatherKind.Rain), Is.EqualTo((TimeSpan.FromMinutes(3), TimeSpan.FromMinutes(6))));
            Assert.That(WeatherSchedule.Lasts(WeatherKind.Storm), Is.EqualTo((TimeSpan.FromMinutes(4), TimeSpan.FromMinutes(7))));
            Assert.That(WeatherSchedule.Lasts(WeatherKind.Snow), Is.EqualTo((TimeSpan.FromMinutes(4), TimeSpan.FromMinutes(8))));
            Assert.That(WeatherSchedule.Lasts(WeatherKind.Clear), Is.EqualTo((TimeSpan.FromMinutes(10), TimeSpan.FromMinutes(25))));
        });

        foreach (var winter in new[] { false, true })
        {
            var spells = Walk(winter, 2001);
            var clear = spells.Where(s => s.Kind == WeatherKind.Clear).Sum(s => (s.Until - s.Since).TotalMinutes);
            var all = spells.Sum(s => (s.Until - s.Since).TotalMinutes);
            Assert.That(clear / all, Is.InRange(0.7, 0.85), winter ? "winter" : "the rest of the year");
        }
    }

    [Test]
    public void InWinter_ItSnowsNowAndThen_AndNeverRains()
    {
        var spells = Walk(winter: true, 1001);

        Assert.Multiple(() =>
        {
            Assert.That(spells.Select(s => s.Kind).Distinct(), Is.EquivalentTo(new[] { WeatherKind.Clear, WeatherKind.Snow }));
            Assert.That(spells.Zip(spells.Skip(1)).All(p => (p.First.Kind == WeatherKind.Clear) != (p.Second.Kind == WeatherKind.Clear)), Is.True);
        });
    }

    [Test]
    public void TheSameSeed_GivesTheSameWeather()
    {
        var first = Walk(winter: false, 50, seed: 7);
        var again = Walk(winter: false, 50, seed: 7);

        Assert.That(again, Is.EqualTo(first));
    }

    [Test]
    public void WhenTheSeasonTurns_WeatherOfTheOtherSeason_StopsAtOnce()
    {
        var random = new Random(5);
        var snow = WeatherSchedule.Begin(WeatherKind.Snow, Start, winter: true, random);
        var storm = WeatherSchedule.Begin(WeatherKind.Storm, Start, winter: false, random);
        var later = Start + TimeSpan.FromMinutes(1);

        var afterSnow = WeatherSchedule.Next(snow, later, winter: false, random);
        var afterStorm = WeatherSchedule.Next(storm, later, winter: true, random);
        var clearStays = WeatherSchedule.First(Start, random);

        Assert.Multiple(() =>
        {
            Assert.That((afterSnow.Kind, afterSnow.Since), Is.EqualTo((WeatherKind.Clear, later)));
            Assert.That((afterStorm.Kind, afterStorm.Since), Is.EqualTo((WeatherKind.Clear, later)));
            Assert.That(WeatherSchedule.Next(clearStays, later, winter: true, random), Is.SameAs(clearStays), "clear is clear in any season");
        });
    }

    [Test]
    public void AnAdmin_StartsWeatherNow_OnlyWhatTheSeasonHas()
    {
        var random = new Random(9);

        var shower = WeatherSchedule.Begin(WeatherKind.Rain, Start, winter: false, random);
        var snow = WeatherSchedule.Begin(WeatherKind.Snow, Start, winter: true, random);
        var clear = WeatherSchedule.Begin(WeatherKind.Clear, Start, winter: true, random);

        Assert.Multiple(() =>
        {
            Assert.That((shower.Kind, shower.Since), Is.EqualTo((WeatherKind.Rain, Start)));
            Assert.That(shower.Until - shower.Since, Is.InRange(TimeSpan.FromMinutes(3), TimeSpan.FromMinutes(6)));
            Assert.That(snow.Kind, Is.EqualTo(WeatherKind.Snow));
            Assert.That(clear.Kind, Is.EqualTo(WeatherKind.Clear));
            Assert.That(() => WeatherSchedule.Begin(WeatherKind.Snow, Start, winter: false, random),
                Throws.TypeOf<DomainException>().With.Message.EqualTo(WeatherSchedule.SnowOnlyInWinter));
            Assert.That(() => WeatherSchedule.Begin(WeatherKind.Storm, Start, winter: true, random),
                Throws.TypeOf<DomainException>().With.Message.EqualTo(WeatherSchedule.NoRainInWinter));
        });
    }

    [Test]
    public void WeatherKinds_ReadFromTheirNames()
    {
        Assert.Multiple(() =>
        {
            Assert.That(WeatherSchedule.KindNamed("storm"), Is.EqualTo(WeatherKind.Storm));
            Assert.That(WeatherSchedule.NameOf(WeatherKind.Rain), Is.EqualTo("rain"));
            Assert.That(() => WeatherSchedule.KindNamed("hail"), Throws.TypeOf<DomainException>());
        });
    }
}
