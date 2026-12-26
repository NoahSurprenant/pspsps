using Pspsps.Domain.Weather;

namespace Pspsps.Domain.Test;

/// <summary>
/// Winter is December 1 to the end of February on the calendar in New York (<see cref="Seasons.TimeZone"/>), unless an
/// admin says otherwise (<see cref="SeasonOverride"/>).
/// </summary>
public sealed class SeasonsTests
{
    // Midnight in New York in winter is 05:00 UTC (both edges fall in standard time).
    private static DateTimeOffset NewYork(int year, int month, int day, int hour = 0, int minute = 0) =>
        new DateTimeOffset(year, month, day, hour, minute, 0, TimeSpan.FromHours(-5)).ToUniversalTime();

    [Test]
    public void WinterStarts_AtMidnightOnDecemberFirst_InNewYork()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Seasons.IsWinter(NewYork(2026, 11, 30, 23, 59), SeasonOverride.Automatic), Is.False);
            Assert.That(Seasons.IsWinter(NewYork(2026, 12, 1), SeasonOverride.Automatic), Is.True);
            Assert.That(Seasons.IsWinter(new DateTimeOffset(2026, 12, 1, 3, 0, 0, TimeSpan.Zero), SeasonOverride.Automatic), Is.False,
                "still November 30 in New York");
        });
    }

    [Test]
    public void WinterEnds_AtMidnightOnMarchFirst_InNewYork()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Seasons.IsWinter(NewYork(2027, 2, 28, 23, 59), SeasonOverride.Automatic), Is.True);
            Assert.That(Seasons.IsWinter(NewYork(2027, 3, 1), SeasonOverride.Automatic), Is.False);
            Assert.That(Seasons.IsWinter(new DateTimeOffset(2027, 3, 1, 4, 30, 0, TimeSpan.Zero), SeasonOverride.Automatic), Is.True,
                "still February 28 in New York");
        });
    }

    [Test]
    public void ALeapDay_IsWinter_AndTheDayAfterIsNot()
    {
        Assert.Multiple(() =>
        {
            Assert.That(Seasons.IsWinter(NewYork(2028, 2, 29, 12), SeasonOverride.Automatic), Is.True);
            Assert.That(Seasons.IsWinter(NewYork(2028, 2, 29, 23, 59), SeasonOverride.Automatic), Is.True);
            Assert.That(Seasons.IsWinter(NewYork(2028, 3, 1), SeasonOverride.Automatic), Is.False);
        });
    }

    [Test]
    public void TheRestOfTheYear_IsNotWinter()
    {
        foreach (var month in new[] { 3, 4, 5, 6, 7, 8, 9, 10, 11 })
        {
            Assert.That(Seasons.IsWinter(NewYork(2027, month, 15), SeasonOverride.Automatic), Is.False, $"month {month}");
        }

        foreach (var month in new[] { 1, 2, 12 })
        {
            Assert.That(Seasons.IsWinter(NewYork(2027, month, 15), SeasonOverride.Automatic), Is.True, $"month {month}");
        }
    }

    [Test]
    public void AnAdminsOverride_WinsOverTheCalendar()
    {
        var july = NewYork(2027, 7, 4);
        var january = NewYork(2027, 1, 10);

        Assert.Multiple(() =>
        {
            Assert.That(Seasons.IsWinter(july, SeasonOverride.Winter), Is.True);
            Assert.That(Seasons.IsWinter(january, SeasonOverride.NotWinter), Is.False);
            Assert.That(Seasons.IsWinter(january, SeasonOverride.Winter), Is.True);
            Assert.That(Seasons.IsWinter(july, SeasonOverride.NotWinter), Is.False);
        });
    }

    [Test]
    public void TheFixedOffset_IsNewYorksOwn_AtBothEdges()
    {
        // Where the system has the zone, the rule's offset is New York's at both edges of winter.
        TimeZoneInfo zone;
        try
        {
            zone = TimeZoneInfo.FindSystemTimeZoneById(Seasons.TimeZone);
        }
        catch (TimeZoneNotFoundException)
        {
            Assert.Ignore("no time zone data here");
            return;
        }

        for (var year = 2000; year <= 2100; year++)
        {
            foreach (var edge in new[] { new DateTime(year, 12, 1), new DateTime(year, 3, 1) })
            {
                Assert.That(zone.GetUtcOffset(edge), Is.EqualTo(Seasons.WinterOffset), edge.ToString("O", System.Globalization.CultureInfo.InvariantCulture));
            }
        }
    }

    [Test]
    public void SeasonSetting_StartsAutomatic_AndOnlyAnAdminChangesIt()
    {
        var admin = Guid.NewGuid();
        var admins = new HashSet<Guid> { admin };
        var setting = SeasonSetting.CreateDefault();
        var at = new DateTimeOffset(2026, 12, 26, 10, 0, 0, TimeSpan.Zero);

        setting.Change(Moderation.Moderator.Of(admin, admins), SeasonOverride.NotWinter, at);

        Assert.Multiple(() =>
        {
            Assert.That(SeasonSetting.CreateDefault().Override, Is.EqualTo(SeasonOverride.Automatic));
            Assert.That((setting.Override, setting.ChangedBy, setting.ChangedAt), Is.EqualTo((SeasonOverride.NotWinter, (Guid?)admin, (DateTimeOffset?)at)));
            Assert.That(() => Moderation.Moderator.Of(Guid.NewGuid(), admins), Throws.TypeOf<DomainException>());
            Assert.That(() => setting.Change(Moderation.Moderator.Of(admin, admins), (SeasonOverride)7, at), Throws.TypeOf<DomainException>());
        });
    }
}
