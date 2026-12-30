using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Pspsps.Application.Players;
using Pspsps.Domain.Runs;
using Pspsps.Infrastructure.Persistence;

namespace Pspsps.Integration.Test;

/// <summary>Games carried over from one server to the next (<see cref="KeptGame"/>), against PostgreSQL.</summary>
public sealed class KeptGameTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 30, 12, 0, 0, TimeSpan.Zero);

    private static GameFactory Game => PostgresFixture.Game;

    private static async Task<T> With<T>(Func<IKeptGameService, Task<T>> work)
    {
        await using var scope = Game.Services.CreateAsyncScope();
        return await work(scope.ServiceProvider.GetRequiredService<IKeptGameService>());
    }

    private static Task<bool> Keep(KeptGame game, DateTimeOffset now) => With(async games =>
    {
        await games.KeepAsync(game, now, CancellationToken.None);
        return true;
    });

    private static Task<KeptGame?> Take(Guid player) => With(games => games.TakeAsync(player, "cart", CancellationToken.None));

    [Test]
    public async Task AGame_IsGivenOnce_HoweverManyAskAtTheSameMoment()
    {
        var (player, _) = await Game.SignInGuestAsync();
        await Keep(KeptGame.Of(player.Id, "cart", 1, Now, 0, null), Now);

        var taken = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Take(player.Id)));

        Assert.That(taken.Count(game => game is not null), Is.EqualTo(1));
        Assert.That(taken.Single(game => game is not null)!.StartedAt, Is.EqualTo(Now));
        Assert.That(await Take(player.Id), Is.Null);
    }

    [Test]
    public async Task AGameKeptAgain_IsTheNewerOne()
    {
        var (player, _) = await Game.SignInGuestAsync();
        await Keep(KeptGame.Of(player.Id, "cart", 1, Now, 0, null), Now);
        await Keep(KeptGame.Of(player.Id, "cart", 2, Now.AddMinutes(1), 0, 12), Now.AddMinutes(1));

        var taken = await Take(player.Id);

        Assert.That((taken!.Run, taken.StartedAt, taken.Paid), Is.EqualTo((2, Now.AddMinutes(1), (int?)12)));
        Assert.That(await Take(player.Id), Is.Null);
    }

    [Test]
    public async Task AGameNobodyTookUp_GoesAsTheNextIsKept()
    {
        var (gone, _) = await Game.SignInGuestAsync();
        var (tom, _) = await Game.SignInGuestAsync();
        await Keep(KeptGame.Of(gone.Id, "cart", 1, Now, 0, null), Now);

        var later = Now + KeptGame.Longest + TimeSpan.FromSeconds(1);
        await Keep(KeptGame.Of(tom.Id, "cart", 1, later, 0, null), later);

        await using var scope = Game.Services.CreateAsyncScope();
        var left = await scope.ServiceProvider.GetRequiredService<PspspsDbContext>().KeptGames
            .Where(game => game.PlayerId == gone.Id || game.PlayerId == tom.Id).Select(game => game.PlayerId).ToListAsync();
        Assert.That(left, Is.EqualTo(new[] { tom.Id }));
    }
}
