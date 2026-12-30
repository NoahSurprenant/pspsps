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

    /// <summary>Named for ice, but there in any season: a picnic's cool box.</summary>
    private static readonly string[] IceInAnySeason = [PropKinds.LodgeIceChest];

    [Test]
    public void EveryKindNamedForIceOrSnow_IsWintry()
    {
        string[] words = ["snow", "ice", "icicle", "frost", "frozen", "puck", "hockey", "rink", "rink2"];
        var named = PropKinds.All.Where(kind => kind.Split('-').Intersect(words).Any()).Except(IceInAnySeason);

        Assert.Multiple(() =>
        {
            Assert.That(named.Except(PropKinds.Wintry), Is.Empty, "a new kind of ice or snow goes on PropKinds.Wintry");
            Assert.That(PropKinds.Wintry.Except(PropKinds.All), Is.Empty);
        });
    }

    [TestCase(PropKinds.IcePatch, true)]
    [TestCase(PropKinds.Puck, true)]
    [TestCase(PropKinds.SnowPine, true)]
    [TestCase(PropKinds.Lamp, false)]
    public void AnOverlay_BringsWinter_ByWhatItAdds_HoweverLongItIsOn(string kind, bool winter)
    {
        foreach (var days in new[] { 1, 59, 61, 90 })
        {
            var overlay = new RoomOverlay("o", "town-square", "O", new OverlayWindow(On(2026, 12, 1), On(2026, 12, 1).AddDays(days)))
            {
                Adds = [new Prop(PropKinds.Bench, new Position(0, 0), 0.5), new Prop(kind, new Position(1, 0), 0.5)],
            };

            Assert.That(overlay.BringsWinter(), Is.EqualTo(winter), $"{days} days");
        }
    }

    [Test]
    public void AnOverlay_ThatOnlyTakesAway_OrIsWrittenDown_SaysNothingOfWinter()
    {
        var overlay = new RoomOverlay("o", "town-square", "O", new OverlayWindow(On(2026, 12, 1), On(2027, 3, 1)))
        {
            Removes = [new Prop(PropKinds.SnowCat, new Position(0, 0), 0.5)],
        };

        Assert.Multiple(() =>
        {
            Assert.That(overlay.BringsWinter(), Is.False);
            Assert.That(System.Text.Json.JsonSerializer.Serialize(overlay), Does.Not.Contain("Winter"));
        });
    }

    [Test]
    public void ABookOfAlwaysSummer_HasNoOverlayThatBringsSnow_AndKeepsAHolidays()
    {
        var square = RoomCatalog.Find("town-square")!;
        var winter = new RoomOverlay("winter", square.Id, "Winter", new OverlayWindow(On(2000, 12, 1), On(2000, 3, 1), Yearly: true)) { Look = "snow", Adds = [new Prop(PropKinds.SnowCat, new Position(-10.5, 0), 0.35)] };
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
