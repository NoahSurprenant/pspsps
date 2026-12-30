using Pspsps.Domain.Rooms;
using Pspsps.Domain.Worlds;

namespace Pspsps.Domain.Test;

/// <summary>The worlds where it is always summer: which they are, and which overlays their rooms never have.</summary>
public sealed class AlwaysSummerTests
{
    private static DateTimeOffset On(int year, int month, int day) => new(year, month, day, 12, 0, 0, TimeSpan.Zero);

    [Test]
    public void OnlySunnyAndRainy_HaveAClimateOfTheirOwn_AndAreAlwaysSummer()
    {
        var summery = WorldCatalog.All.Append(WorldCatalog.Preview).Where(world => world.AlwaysSummer).Select(world => world.Id);

        Assert.Multiple(() =>
        {
            Assert.That(summery, Is.EqualTo(new[] { "sunny", "rainy" }));
            Assert.That(WorldCatalog.ClimateOf("sunny"), Is.EqualTo(WorldClimate.Sunny));
            Assert.That(WorldCatalog.ClimateOf("rainy"), Is.EqualTo(WorldClimate.Rainy));
            Assert.That(WorldCatalog.ClimateOf("tabby"), Is.EqualTo(WorldClimate.Calendar));
            Assert.That(WorldCatalog.ClimateOf("atlantis"), Is.EqualTo(WorldClimate.Calendar));
            Assert.That(WorldCatalog.IsAlwaysSummer("sunny"), Is.True);
            Assert.That(WorldCatalog.IsAlwaysSummer("siamese"), Is.False);
            Assert.That(WorldCatalog.IsAlwaysSummer("atlantis"), Is.False);
        });
    }

    [TestCase("2000-12-01", "2000-03-01", true, true, TestName = "TheWholeWinterEveryYear_IsWinters")]
    [TestCase("2000-12-15", "2000-02-20", true, true, TestName = "TwoMonthsOfWinter_IsWinters")]
    [TestCase("2000-11-15", "2000-03-15", true, true, TestName = "WinterAndALittleRoundIt_IsWinters")]
    [TestCase("2026-12-01", "2027-03-01", false, true, TestName = "OneWinterOnce_IsWinters")]
    [TestCase("2000-12-01", "2000-01-06", true, false, TestName = "AHolidayInWinter_IsNot")]
    [TestCase("2027-02-10", "2027-02-17", false, false, TestName = "AWeeksPartyInWinter_IsNot")]
    [TestCase("2000-06-01", "2000-09-01", true, false, TestName = "Summer_IsNot")]
    [TestCase("2000-10-01", "2000-06-01", true, false, TestName = "MostOfTheYear_IsNot")]
    [TestCase("2000-01-01", "2090-01-01", false, false, TestName = "Always_IsNot")]
    public void AWindow_IsWinters_WhenItIsTheSeasonItself(string starts, string ends, bool yearly, bool winters)
    {
        static DateTimeOffset Day(string day) => DateTimeOffset.Parse(day, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeUniversal);

        Assert.That(new OverlayWindow(Day(starts), Day(ends), yearly).IsWinters, Is.EqualTo(winters));
    }

    [Test]
    public void ABookOfAlwaysSummer_HasNoWintersOverlay_AndKeepsAHolidays()
    {
        var square = RoomCatalog.Find("town-square")!;
        var winter = new RoomOverlay("winter", square.Id, "Winter", new OverlayWindow(On(2000, 12, 1), On(2000, 3, 1), Yearly: true)) { Look = "snow" };
        var holiday = new RoomOverlay("holiday", square.Id, "Holiday", new OverlayWindow(On(2000, 12, 20), On(2000, 1, 2), Yearly: true)) { RoomName = "Holiday Square" };
        var book = RoomBook.Create(RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of), [winter, holiday]);

        var summer = book.AlwaysSummer();

        Assert.Multiple(() =>
        {
            Assert.That(book.Find(square.Id, On(2026, 12, 25))!.Look, Is.EqualTo("snow"));
            Assert.That(summer.Find(square.Id, On(2026, 12, 25))!.Look, Is.Null);
            Assert.That(summer.Find(square.Id, On(2026, 12, 25))!.Name, Is.EqualTo("Holiday Square"));
            Assert.That(summer.Rooms, Is.EqualTo(book.Rooms));
        });
    }
}
