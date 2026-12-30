using Pspsps.Domain.Worlds;

namespace Pspsps.Domain.Test;

public sealed class WorldPopulationTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 16, 12, 0, 0, TimeSpan.Zero);
    private static readonly WorldDefinition World = new("test", "Test World", Capacity: 2);

    private static readonly Guid Tom = Guid.NewGuid();
    private static readonly Guid Felix = Guid.NewGuid();
    private const string TabA = "tom-tab-a";
    private const string TabB = "tom-tab-b";

    // Leases run out once strictly older than their duration.
    private static readonly TimeSpan PastALease = SessionLease.Duration + TimeSpan.FromTicks(1);

    [Test]
    public void TryEnter_CountsPlayersNotTabs()
    {
        var population = new WorldPopulation(World);

        Assert.That(population.TryEnter(Tom, TabA, Now), Is.True);
        Assert.That(population.TryEnter(Tom, TabB, Now), Is.True);

        Assert.That(population.Count, Is.EqualTo(1));
        Assert.That(population.Players, Is.EqualTo(new[] { Tom }));
    }

    [Test]
    public void TryEnter_RefusesANewPlayerWhenFull_ButNotAnotherTabOfOneInside()
    {
        var population = new WorldPopulation(World);
        population.TryEnter(Tom, TabA, Now);
        population.TryEnter(Felix, "felix-tab", Now);

        Assert.That(population.TryEnter(Guid.NewGuid(), "garfield-tab", Now), Is.False);
        Assert.That(population.TryEnter(Tom, TabB, Now), Is.True);
        Assert.That(population.Count, Is.EqualTo(2));
    }

    [Test]
    public void Leave_ThePlayerLeavesWithTheirLastTab()
    {
        var population = new WorldPopulation(World);
        population.TryEnter(Tom, TabA, Now);
        population.TryEnter(Tom, TabB, Now);

        population.Leave(Tom, TabA, Now);
        population.Leave(Tom, TabA, Now);
        Assert.That(population.Count, Is.EqualTo(1));

        population.Leave(Tom, TabB, Now);
        Assert.That(population.Count, Is.Zero);
    }

    [Test]
    public void RemoveExpired_CountsOutTabsThatStoppedRenewing()
    {
        var population = new WorldPopulation(World);
        population.TryEnter(Tom, TabA, Now);
        population.TryEnter(Tom, TabB, Now);
        population.TryEnter(Felix, "felix-tab", Now);
        population.Renew(Tom, TabB, Now + SessionLease.RenewEvery);

        Assert.That(population.RemoveExpired(Now + SessionLease.Duration), Is.Zero);
        Assert.That(population.RemoveExpired(Now + PastALease), Is.EqualTo(2));

        // Tom stays in on his renewed tab; Felix is out, which frees his place.
        Assert.That(population.Count, Is.EqualTo(1));
        Assert.That(population.TryEnter(Guid.NewGuid(), "garfield-tab", Now + PastALease), Is.True);
    }

    [Test]
    public void Renew_FromATabTheWorldForgot_CountsItBackIn_WithinTheCap()
    {
        // The world's actor came back empty on another pod; the live tabs' pods keep renewing them.
        var population = new WorldPopulation(World);

        Assert.That(population.Renew(Tom, TabA, Now), Is.EqualTo(TabRenewal.CountedBackIn));
        Assert.That(population.Renew(Felix, "felix-tab", Now), Is.EqualTo(TabRenewal.CountedBackIn));
        Assert.That(population.Renew(Guid.NewGuid(), "garfield-tab", Now), Is.EqualTo(TabRenewal.Full));
        Assert.That(population.Count, Is.EqualTo(2));
        Assert.That(population.RemoveExpired(Now + SessionLease.Duration), Is.Zero, "counted back in with fresh leases");
    }

    [Test]
    public void Renew_ArrivingAfterTheTabLeft_DoesNotCountItBackIn()
    {
        // The heartbeat read the tab's place just before it left (another world, or the tab closed).
        var population = new WorldPopulation(World);
        population.TryEnter(Tom, TabA, Now);
        population.Leave(Tom, TabA, Now);

        Assert.That(population.Renew(Tom, TabA, Now + TimeSpan.FromSeconds(1)), Is.EqualTo(TabRenewal.Left));

        Assert.That(population.Count, Is.Zero);
    }

    [Test]
    public void Renew_KnownTab_IsRenewed_AndATabThatLeftCanEnterAgain()
    {
        var population = new WorldPopulation(World);
        population.TryEnter(Tom, TabA, Now);
        Assert.That(population.Renew(Tom, TabA, Now + SessionLease.RenewEvery), Is.EqualTo(TabRenewal.Renewed));

        population.Leave(Tom, TabA, Now + SessionLease.RenewEvery);
        Assert.That(population.TryEnter(Tom, TabA, Now + SessionLease.RenewEvery), Is.True);
        Assert.That(population.Renew(Tom, TabA, Now + (SessionLease.RenewEvery * 2)), Is.EqualTo(TabRenewal.Renewed));
    }

    [Test]
    public void ALeftTab_IsForgottenAfterALease_ThenARenewalCountsItBackIn()
    {
        var population = new WorldPopulation(World);
        population.TryEnter(Tom, TabA, Now);
        population.Leave(Tom, TabA, Now);

        population.RemoveExpired(Now + PastALease);

        Assert.That(population.Renew(Tom, TabA, Now + PastALease), Is.EqualTo(TabRenewal.CountedBackIn));
    }
}
