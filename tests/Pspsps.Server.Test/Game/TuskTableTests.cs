using Microsoft.Extensions.Time.Testing;
using Pspsps.Domain;
using Pspsps.Domain.Dojo;
using Pspsps.Server.Game;

namespace Pspsps.Server.Test.Game;

/// <summary>A table of the fight against Tusk as its grain keeps it (SummitTable, "#tusk" keys), on a fake clock.</summary>
public sealed class TuskTableTests
{
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Bo = Guid.NewGuid();

    private readonly FakeTimeProvider _clock = new(new DateTimeOffset(2026, 12, 20, 12, 0, 0, TimeSpan.Zero));

    /// <summary>
    /// Every fight: Tusk stamps first, the fire ninja starts in the corner out of his reach (or on its start tile), and he has
    /// <paramref name="health"/> health whatever the team.
    /// </summary>
    private SummitTable Table(bool corner, int health) =>
        new(0, _clock, () => SummitSiege.AgainstTusk(_ => 0, role => role switch
        {
            Element.Fire => corner ? (0, 0) : (0, 1),
            _ => (0, 3),
        }, _ => health));

    // Ann, the fire ninja on her own, stays put each turn, <each> apart, until the fight is over: the answer that ended it.
    private SnowAnswer PlayAlone(SummitTable table, TimeSpan each)
    {
        table.Sit(Ann, "Ann", "fire");
        var answer = table.Begin(Ann);
        var (x, y) = (answer.View.Ninjas[0].X, answer.View.Ninjas[0].Y);
        for (var turn = 0; turn < 20 && answer.View.State == "playing"; turn++)
        {
            _clock.Advance(each);
            answer = table.Plan(Ann, x, y, "none", 0, 0, ready: true, answer.View.Turns);
        }

        return answer;
    }

    [TestCase("tabby/tusk-cave#tusk0", 0, true)]
    [TestCase("tabby/tusk-cave#tusk2", 2, true)]
    [TestCase("tabby/snow-dojo#snow1", 1, false)]
    public void ATablesNumber_AndWhetherItIsTusks_AreTheEndOfItsGrainsKey(string key, int number, bool tusk) =>
        Assert.That((SummitTable.NumberOf(key), SummitTable.IsTusk(key)), Is.EqualTo((number, tusk)));

    [TestCase("tabby/tusk-cave")]
    [TestCase("")]
    [TestCase("tusk0")]
    public void AKeyWithNoTablePart_IsNoTableOfTusks(string key) =>
        Assert.That(SummitTable.IsTusk(key), Is.False);

    [Test]
    public void ATuskKey_SetsUpTheFightAgainstTusk_AndASnowKey_SummitSiege()
    {
        var tusk = SummitSiegeGrain.NewTable("tabby/tusk-cave#tusk0", _clock);
        var snow = SummitSiegeGrain.NewTable("tabby/snow-dojo#snow0", _clock);
        tusk.Sit(Ann, "Ann", "water");
        var fight = tusk.Begin(Ann).View;
        snow.Sit(Ann, "Ann", "water");

        Assert.Multiple(() =>
        {
            Assert.That((fight.Boss, fight.State, fight.Team), Is.EqualTo((true, "playing", 1)));
            Assert.That(fight.Snowmen.Select(s => (s.Kind, s.X, s.Y, s.Health, s.MaxHealth)), Is.EqualTo(new[] { ("tusk", 8, 2, 300, 300) }));
            Assert.That((fight.SenseiElement, fight.SenseiPower), Is.EqualTo(("snow", 0)));
            Assert.Throws<DomainException>(() => snow.Begin(Ann), "Summit Siege waits for all three");
            Assert.That(snow.Look(Ann).View.Boss, Is.False);
        });
    }

    [Test]
    public void TheFight_WaitsForThree_UntilACatSeatedStartsIt()
    {
        var table = Table(corner: false, 300);
        table.Sit(Ann, "Ann", "fire");
        var waiting = table.Sit(Bo, "Bo", "snow").View.State;
        var watcher = Assert.Throws<DomainException>(() => table.Begin(Guid.NewGuid()));
        var started = table.Begin(Bo).View;

        Assert.Multiple(() =>
        {
            Assert.That(waiting, Is.EqualTo("waiting"));
            Assert.That(watcher?.Message, Is.EqualTo("Take a role first."));
            Assert.That((started.State, started.Team, started.Ninjas.Count), Is.EqualTo(("playing", 2, 2)));
        });
    }

    [Test]
    public void AFightLost_AfterAMinute_PaysItsNinjasForTheHealthTakenOnce_AndWinsNothing()
    {
        var table = Table(corner: false, 300);
        var ended = PlayAlone(table, TimeSpan.FromSeconds(20));
        var again = table.Look(Ann);

        Assert.Multiple(() =>
        {
            Assert.That((ended.View.State, ended.View.Won, ended.View.Pays), Is.EqualTo(("over", false, true)));
            Assert.That(ended.Paid, Is.EqualTo(new[] { Ann }));
            Assert.That((ended.Boss, ended.Experience, ended.Coins), Is.EqualTo((true, 90, 60)));
            Assert.That(ended.WonBy, Is.Empty);
            Assert.That(again.Paid, Is.Empty, "paid once");
            Assert.That((again.Experience, again.Coins), Is.EqualTo((0, 0)));
        });
    }

    [Test]
    public void BeatingTusk_PaysTheMost_AndCountsTheWin()
    {
        var table = Table(corner: true, 10);
        var ended = PlayAlone(table, TimeSpan.FromSeconds(25));

        Assert.Multiple(() =>
        {
            Assert.That((ended.View.State, ended.View.Won), Is.EqualTo(("over", true)));
            Assert.That(ended.WonBy, Is.EqualTo(new[] { Ann }));
            Assert.That(ended.Paid, Is.EqualTo(new[] { Ann }));
            Assert.That((ended.Experience, ended.Coins), Is.EqualTo((2100, 660)));
            Assert.That((ended.View.Experience, ended.View.Coins), Is.EqualTo((2100, 660)), "the win screen shows it");
        });
    }

    [Test]
    public void AFightOverWithinAMinute_PaysNothing()
    {
        var ended = PlayAlone(Table(corner: false, 300), TimeSpan.FromSeconds(1));

        Assert.Multiple(() =>
        {
            Assert.That((ended.View.State, ended.View.Pays), Is.EqualTo(("over", false)));
            Assert.That(ended.Paid, Is.Empty);
            Assert.That((ended.Experience, ended.Coins), Is.EqualTo((0, 0)));
        });
    }
}
