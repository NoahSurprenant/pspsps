using Pspsps.Domain.Homes;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

/// <summary>Who gets which plot of the lane, who makes room, and where the plots may be.</summary>
public sealed class LaneRoomTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 30, 12, 0, 0, TimeSpan.Zero);
    private static readonly string[] Plots = ["lane-1", "lane-2", "lane-3"];

    private static Neighbour Of(string plot, int hoursAway, bool guest = false, bool online = false) =>
        new(plot, Guid.NewGuid(), guest, Now - TimeSpan.FromHours(hoursAway), online);

    [Test]
    public void AFreePlot_IsTheFirst_AsLongAsThereIsOne()
    {
        Neighbour[] there = [Of("lane-1", 900, guest: true)];

        Assert.Multiple(() =>
        {
            Assert.That(LaneRoom.Find(Plots, there, Now), Is.EqualTo(new PlotFound("lane-2", null)), "nobody has to go");
            Assert.That(LaneRoom.Find([], [], Now), Is.Null);
        });
    }

    [Test]
    public void AFreePlot_IsTheOneNearestAFriendsHouse()
    {
        string[] plots = ["lane-1", "lane-2", "lane-3", "lane-4", "lane-5"];
        Neighbour[] there = [Of("lane-4", 0), Of("lane-2", 0)];

        Assert.Multiple(() =>
        {
            Assert.That(LaneRoom.Find(plots, there, Now, new HashSet<Guid> { there[0].OwnerId }), Is.EqualTo(new PlotFound("lane-3", null)));
            Assert.That(LaneRoom.Find(plots, there, Now, new HashSet<Guid> { Guid.NewGuid() }), Is.EqualTo(new PlotFound("lane-1", null)), "no friend there");
        });
    }

    [Test]
    public void OnAFullLane_TheGuestAwayLongest_MakesRoom_BeforeAnySavedCat()
    {
        Neighbour[] there = [Of("lane-1", 900), Of("lane-2", 2, guest: true), Of("lane-3", 5, guest: true)];

        Assert.That(LaneRoom.Find(Plots, there, Now), Is.EqualTo(new PlotFound("lane-3", there[2].OwnerId)));
    }

    [Test]
    public void WithNoGuestToGo_ThePlayerAwayLongest_MakesRoom()
    {
        Neighbour[] there = [Of("lane-1", 30), Of("lane-2", 90), Of("lane-3", 900, guest: true, online: true)];

        Assert.That(LaneRoom.Find(Plots, there, Now), Is.EqualTo(new PlotFound("lane-2", there[1].OwnerId)));
    }

    [Test]
    public void NobodyOnline_OrGoneForAMoment_EverMakesRoom()
    {
        Neighbour[] there =
        [
            Of("lane-1", 500, guest: true, online: true), Of("lane-2", 500, online: true),
            new("lane-3", Guid.NewGuid(), true, Now - LaneRoom.AwayAtLeast + TimeSpan.FromSeconds(1), false),
        ];

        Assert.That(LaneRoom.Find(Plots, there, Now), Is.Null);
    }

    /// <summary>Long enough for a page to load again or the game to be updated, no longer: others wait.</summary>
    [Test]
    public void AnOwnerGoneForTwoMinutes_MakesRoom()
    {
        Neighbour[] there =
        [
            Of("lane-1", 500, online: true), Of("lane-2", 500, online: true),
            new("lane-3", Guid.NewGuid(), false, Now - TimeSpan.FromMinutes(2), false),
        ];

        Assert.That(LaneRoom.Find(Plots, there, Now)?.MakesRoom, Is.EqualTo(there[2].OwnerId));
    }

    /// <summary>However long ago exactly: a dark house that goes tells no more than that its owner was away for some of the last hours.</summary>
    [Test]
    public void ADarkHouse_StaysLonger_ByAChance_AndGoesWithinThreeHours()
    {
        var hidden = Guid.NewGuid();
        List<TimeSpan> stays = [];
        for (var second = 0; second < 9000; second += 450)
        {
            var left = Now + TimeSpan.FromSeconds(second);
            Neighbour[] there = [new("lane-1", hidden, true, left, false, IsDark: true)];
            var minutes = Enumerable.Range(0, 200).First(minute => LaneRoom.Find(["lane-1"], there, left + TimeSpan.FromMinutes(minute)) is not null);
            stays.Add(TimeSpan.FromMinutes(minutes));
        }

        Assert.That(stays, Is.All.InRange(LaneRoom.DarkAwayAtLeast, LaneRoom.DarkAwayAtLeast + LaneRoom.DarkAwayMore));
        Assert.That(stays.Max() - stays.Min(), Is.GreaterThan(TimeSpan.FromHours(1)));
        Assert.That((LaneRoom.DarkWait(0), LaneRoom.DarkWait(1)), Is.EqualTo((LaneRoom.DarkSoonest, LaneRoom.DarkLatest)));
    }

    private static readonly RoomDefinition Lane = new("lane", "Lane", 20, 20, new Position(0, -8), 20)
    {
        Place = new WorldPlace(0, 0),
        Plots = [new HomePlot("lane-1", new Position(-4, 4)), new HomePlot("lane-2", new Position(4, 4))],
        Blocked = [Box(-4, 4), Box(4, 4)],
    };

    private static Position[] Box(double x, double z) =>
        [new(x - 2, z - 1.75), new(x + 2, z - 1.75), new(x + 2, z + 1.75), new(x - 2, z + 1.75)];

    [Test]
    public void APlot_HasGroundBeforeItsDoor_AndNoneUnderItsHouse()
    {
        Assert.Multiple(() =>
        {
            Assert.That(HomePlot.Problems([Lane]), Is.Empty);
            Assert.That(HomePlot.Problems([Lane with { Blocked = [Box(4, 4)] }]), Has.One.Contains("walk through the house on lane-1"));
            Assert.That(HomePlot.Problems([Lane with { Plots = [new HomePlot("lane-1", new Position(-4, -8.5))] }]), Has.Some.Contains("no ground to stand on"));
            Assert.That(HomePlot.Problems([Lane with { Plots = [Lane.Plots[0], Lane.Plots[0] with { Id = "lane-2" }] }]), Has.Some.Contains("overlap"));
            Assert.That(HomePlot.Problems([Lane with { Plots = [Lane.Plots[0], Lane.Plots[1] with { Id = "lane-1" }] }]), Has.Some.Contains("no ID of its own"));
            Assert.That(HomePlot.Problems([Lane with { Place = null }]), Has.One.Contains("not outdoors"));
            Assert.That(Enumerable.Range(0, 4).Select(Lane.Plots[0].Step), Is.Unique);
        });
    }

    [Test]
    public void ThePlots_ArePartOfTheRoom_AndKeptWithItsLayout()
    {
        var again = RoomLayout.Of(Lane).ToDefinition(Lane.Id);

        Assert.Multiple(() =>
        {
            Assert.That(again.Plots, Is.EqualTo(Lane.Plots));
            Assert.That(again.SameAs(Lane), Is.True);
            Assert.That(again.SameAs(Lane with { Plots = [] }), Is.False);
        });
    }
}
