using Microsoft.Extensions.DependencyInjection;
using NSubstitute;
using Pspsps.Application.Players;
using Pspsps.Domain.Runs;
using Pspsps.Server.Game;

namespace Pspsps.Server.Test.Game;

/// <summary>A server that stops keeps its games, but never waits on a database that doesn't answer.</summary>
public sealed class KeptGamesTests
{
    private static readonly KeptGame Ride = KeptGame.Of(Guid.NewGuid(), "cart", 1, DateTimeOffset.UnixEpoch, 0, null);

    private static IServiceScopeFactory WithoutADatabase()
    {
        var games = Substitute.For<IKeptGameService>();
        games.KeepAsync(default!, default, default).ReturnsForAnyArgs(call => Task.Delay(Timeout.Infinite, call.ArgAt<CancellationToken>(2)));
        var scopes = Substitute.For<IServiceScopeFactory>();
        scopes.CreateScope().ServiceProvider.GetService(typeof(IKeptGameService)).Returns(games);
        return scopes;
    }

    [Test]
    [CancelAfter(20_000)]
    public async Task Keeping_EndsAtItsLimit(CancellationToken patience)
    {
        await Assert.ThrowsAsync(Is.InstanceOf<OperationCanceledException>(), () =>
            KeptGames.KeepAsync(WithoutADatabase(), Ride, DateTimeOffset.UnixEpoch, TimeSpan.FromMilliseconds(50), CancellationToken.None).WaitAsync(patience));
        Assert.That(patience.IsCancellationRequested, Is.False);
    }

    [Test]
    [CancelAfter(20_000)]
    public async Task Keeping_EndsWhenTheServersTimeIsUp(CancellationToken patience)
    {
        using var stopping = new CancellationTokenSource(TimeSpan.FromMilliseconds(50));

        await Assert.ThrowsAsync(Is.InstanceOf<OperationCanceledException>(), () =>
            KeptGames.KeepAsync(WithoutADatabase(), Ride, DateTimeOffset.UnixEpoch, TimeSpan.FromHours(1), stopping.Token).WaitAsync(patience));
        Assert.That(patience.IsCancellationRequested, Is.False);
    }
}
