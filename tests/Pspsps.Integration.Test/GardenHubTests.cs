using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Worlds;
using Pspsps.Infrastructure.Persistence;
using Pspsps.Server.Game;

namespace Pspsps.Integration.Test;

/// <summary>
/// A community garden through the hub and the room's grain. A new database has no Mine Shack, so the garden is put in a
/// draft of the Café, which the admins' preview world plays: a throw into its tank is told to the room as the garden's new
/// look, and a cat coming in afterwards finds the garden as it is in the room's snapshot.
/// </summary>
public sealed class GardenHubTests
{
    private static GameFactory Game => PostgresFixture.Game;

    private static PspspsDbContext Db() => new(new DbContextOptionsBuilder<PspspsDbContext>()
        .UseNpgsql(PostgresFixture.ConnectionString)
        .UseSnakeCaseNamingConvention()
        .Options);

    [Test]
    public async Task AThrowIntoTheTank_IsToldToTheRoom_AndACatComingInFindsTheGardenAsItIs()
    {
        var ct = CancellationToken.None;
        var (tom, tomCookie) = await Game.SignInGuestAsync();
        var (felix, felixCookie) = await Game.SignInGuestAsync();
        Game.Admins.Add(tom.Id);
        Game.Admins.Add(felix.Id);
        await using var db = Db();
        var editor = new RoomEditor(db, Game.Services.GetRequiredService<IRoomLibrary>(), TimeProvider.System);
        var cafe = (await editor.GetAsync("cafe", ct))!.Published!;
        var tank = new Prop(PropKinds.GardenTank, new Position(1.5, 0.5), 0.6, Block: 0.3);
        var bed = new Prop(PropKinds.GardenBed, new Position(-1.5, 0), 1.0);

        try
        {
            Assert.That(await editor.SaveDraftAsync("cafe", cafe with { Props = [.. cafe.Props, bed, tank] }, tom.Id, null, ct), Is.Empty);
            var tomHub = await Game.ConnectAsync(tomCookie);
            var felixHub = await Game.ConnectAsync(felixCookie);
            await using var _ = tomHub;
            await using var __ = felixHub;
            var tomSees = new Recorder(tomHub);
            await tomHub.InvokeAsync<RoomSnapshot>("EnterWorld", WorldCatalog.PreviewId);
            var arrived = await tomHub.InvokeAsync<RoomSnapshot>("GoToRoom", "cafe");
            Assert.That(arrived.Gardens, Is.EqualTo(new[] { new GardenView("cafe", 0, false, false, 0, false, 0) }), "sown, the tank empty");

            await tomHub.InvokeAsync("Throw", tank.Spot.X, tank.Spot.Z);
            var told = await tomSees.Next<GardenView>("GardenChanged", g => g.RoomId == "cafe");
            Assert.That(told.Level, Is.EqualTo(1), "a step of water");

            await felixHub.InvokeAsync<RoomSnapshot>("EnterWorld", WorldCatalog.PreviewId);
            var later = await felixHub.InvokeAsync<RoomSnapshot>("GoToRoom", "cafe");
            Assert.That(later.Gardens?.Single().Level, Is.EqualTo(1), "the same garden, as it is");
        }
        finally
        {
            await editor.DiscardDraftAsync("cafe", tom.Id, ct);
        }
    }
}
