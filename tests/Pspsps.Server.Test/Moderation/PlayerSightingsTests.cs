using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using NSubstitute;
using Pspsps.Application.Moderation;
using Pspsps.Application.Players;
using Pspsps.Domain.Players;
using Pspsps.Server.Auth;
using Pspsps.Server.Moderation;

namespace Pspsps.Server.Test.Moderation;

/// <summary>When a player was last seen: as a tab opens and closes, and now and then between, never on a move.</summary>
public sealed class PlayerSightingsTests
{
    private static readonly PlayerProfile Felix = new(Guid.NewGuid(), "Felix", FurColor.Black, 0, IsGuest: true);
    private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 12, 30, 12, 0, 0, TimeSpan.Zero));
    private IPlayerService _players = null!;
    private ServiceProvider _services = null!;
    private PlayerConnections _connections = null!;
    private PlayerSightings _sightings = null!;

    [SetUp]
    public void Create()
    {
        _players = Substitute.For<IPlayerService>();
        var moderation = Substitute.For<IModerationService>();
        moderation.StandingAsync(default, default).ReturnsForAnyArgs(Standing.None);
        _services = new ServiceCollection().AddScoped(_ => _players).AddScoped(_ => moderation).BuildServiceProvider();
        _connections = new PlayerConnections();
        _sightings = new PlayerSightings(
            _services.GetRequiredService<IServiceScopeFactory>(), _connections, Guard(), _time, NullLogger<PlayerSightings>.Instance);
    }

    // With network bans off: no address is kept (NetworkGuardTests has those).
    private AddressGuard Guard()
    {
        var scopes = _services.GetRequiredService<IServiceScopeFactory>();
        return new AddressGuard(
            ClientAddresses.Off, new AddressBanCache(scopes, _time), Substitute.For<IAdmins>(), scopes, _time,
            NullLogger<AddressGuard>.Instance);
    }

    [TearDown]
    public void Dispose()
    {
        _sightings.Dispose();
        _services.Dispose();
    }

    [Test]
    public async Task ATab_IsSeenAsItOpensAndCloses_NotOnItsCalls()
    {
        var filter = new ModerationHubFilter(
            new StandingCache(_services.GetRequiredService<IServiceScopeFactory>(), _time), _connections, sightings: _sightings);
        var tab = Tab();
        var hub = Substitute.For<Hub>();
        var lifetime = new HubLifetimeContext(tab, _services, hub);

        await filter.OnConnectedAsync(lifetime, _ => Task.CompletedTask);
        Assert.That(TimesSeen(), Is.EqualTo(1));

        await filter.InvokeMethodAsync(
            new HubInvocationContext(tab, _services, hub, typeof(Hub).GetMethod(nameof(Hub.OnConnectedAsync))!, []),
            _ => ValueTask.FromResult<object?>(null));
        Assert.That(TimesSeen(), Is.EqualTo(1), "never on a call");

        await filter.OnDisconnectedAsync(lifetime, null, (_, _) => Task.CompletedTask);
        await filter.OnConnectedAsync(lifetime, _ => Task.CompletedTask);
        Assert.That(TimesSeen(), Is.EqualTo(1), "within the minute, the database isn't even asked");

        _time.Advance(Player.SeenEvery);
        await filter.OnDisconnectedAsync(lifetime, null, (_, _) => Task.CompletedTask);
        Assert.That(TimesSeen(), Is.EqualTo(2));
    }

    [Test]
    public async Task NobodyConnecting_WaitsForASlowDatabase()
    {
        var saving = new TaskCompletionSource();
        _players.SeenAsync(default!, default).ReturnsForAnyArgs(saving.Task);
        var filter = new ModerationHubFilter(
            new StandingCache(_services.GetRequiredService<IServiceScopeFactory>(), _time), _connections, sightings: _sightings);
        var opened = false;

        await filter.OnConnectedAsync(new HubLifetimeContext(Tab(), _services, Substitute.For<Hub>()), _ =>
        {
            opened = true;
            return Task.CompletedTask;
        }).WaitAsync(TimeSpan.FromSeconds(10));

        Assert.That((opened, TimesSeen()), Is.EqualTo((true, 1)));
        saving.SetResult();
    }

    [Test]
    public async Task WhoeverHasATabOpen_IsSeenEvery10Minutes_OnceHoweverManyTabs()
    {
        _connections.Add(Felix.Id, Tab("one"));
        _connections.Add(Felix.Id, Tab("two"));
        using var stop = new CancellationTokenSource();
        await _sightings.StartAsync(stop.Token);

        // The timer starts with the service, on another thread: move the clock until it has ticked.
        for (var tries = 0; tries < 200 && TimesSeen() == 0; tries++)
        {
            _time.Advance(PlayerSightings.Every);
            await Task.Delay(10);
        }

        await _sightings.StopAsync(CancellationToken.None);
        await _players.Received().SeenAsync(
            Arg.Is<IReadOnlyCollection<Guid>>(ids => ids.SequenceEqual(new[] { Felix.Id })), Arg.Any<CancellationToken>());
    }

    [Test]
    public async Task ATimeThatCantBeSaved_CostsThePlayerNothing()
    {
        _players.SeenAsync(default!, default).ReturnsForAnyArgs(Task.FromException(new TimeoutException()));

        await Assert.DoesNotThrowAsync(() => _sightings.SeenAsync(Felix.Id));
    }

    private int TimesSeen() => _players.ReceivedCalls().Count(call => call.GetMethodInfo().Name == nameof(IPlayerService.SeenAsync));

    private static HubCallerContext Tab(string id = "felix-tab")
    {
        var tab = Substitute.For<HubCallerContext>();
        tab.ConnectionId.Returns(id);
        tab.User.Returns(PlayerClaims.For(Felix));
        tab.Items.Returns(new Dictionary<object, object?>());
        return tab;
    }
}
