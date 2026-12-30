using Pspsps.Application.Homes;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Rooms;
using Pspsps.Server.Game;

namespace Pspsps.Server.Test.Game;

/// <summary>The lane as the browsers get it.</summary>
public sealed class LaneViewsTests
{
    private static LaneHouse House(bool lightsOff = false)
    {
        var owner = Guid.NewGuid();
        return new LaneHouse("lane-1", owner, "Tom", true, DateTimeOffset.UnixEpoch, HouseLook.DefaultFor(owner), lightsOff, IsOpen: true);
    }

    [Test]
    public void AHouse_IsLit_WhileItsOwnerIsOnline_UnlessTheyKeepTheLightsOff()
    {
        Assert.Multiple(() =>
        {
            Assert.That(PlotView.From(House(), online: true, 1).Lit, Is.True);
            Assert.That(PlotView.From(House(), online: false, 1).Lit, Is.False);
            Assert.That(PlotView.From(House(lightsOff: true), online: true, 1).Lit, Is.False);
        });
    }

    [Test]
    public void APlotThatShowsTheSame_IsNoChange_ButAnythingSeenThereIs()
    {
        var house = House();
        var plot = PlotView.From(house, online: true, 1);
        var again = PlotView.From(house with { Look = house.Look with { Yard = [.. house.Look.Yard] } }, online: true, 2);

        Assert.Multiple(() =>
        {
            Assert.That(again.ShowsAs(plot), Is.True, "read anew, a moment later");
            Assert.That(plot.ShowsAs(null), Is.False);
            Assert.That((plot with { Lit = false }).ShowsAs(plot), Is.False);
            Assert.That((plot with { OwnerName = "Tim" }).ShowsAs(plot), Is.False);
            Assert.That((plot with { Look = plot.Look! with { Yard = [null, null, null, null, "yard-gnome"] } }).ShowsAs(plot), Is.False);
            Assert.That(PlotView.Empty("lane-1", 3).ShowsAs(plot), Is.False);
            Assert.That(PlotView.Empty("lane-1", 3).ShowsAs(PlotView.Empty("lane-1", 1)), Is.True);
        });
    }

    [Test]
    public void TheMadeUpNeighbours_AreHousesAPlayerCouldHave_OneOnEveryPlot()
    {
        var room = RoomCatalog.Default with { Plots = [.. Enumerable.Range(0, 15).Select(i => new HomePlot($"lane-{i}", new Position(i, 0)))] };

        var plots = LaneExamples.On([room, RoomCatalog.Default]);

        Assert.Multiple(() =>
        {
            Assert.That(plots.Select(plot => plot.Plot), Is.EqualTo(room.Plots.Select(plot => plot.Id)));
            Assert.That(plots.Select(plot => plot.OwnerId), Is.Unique);
            Assert.That(LaneExamples.Looks.Select(look => look.Style).Distinct(), Is.EquivalentTo(HouseCatalog.Styles.Select(style => style.Id)));
            foreach (var look in LaneExamples.Looks)
            {
                Assert.DoesNotThrow(() => look.Check(_ => true), look.ToString());
            }
        });
    }

    [Test]
    public void TheOutside_SaysWhatThePlayerHas_AndWhereAThingFits()
    {
        var view = OutsideView.From(HouseLook.DefaultFor(Guid.NewGuid()), 40, ["yard-bench"]);
        OutsideItemView Item(string id) => view.Items.Single(item => item.Id == id);

        Assert.Multiple(() =>
        {
            Assert.That(Item(HouseCatalog.Cottage).Owned, Is.True, "free");
            Assert.That(Item("house-tree").Owned, Is.False);
            Assert.That(Item("yard-bench").Owned, Is.True);
            Assert.That(Item("yard-bench").Spots, Is.EqualTo(new[] { 0, 1 }));
            Assert.That(Item("fence-hedge").Spots, Is.Null);
        });
    }
}
