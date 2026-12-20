using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Pspsps.Domain.Dojo;
using Pspsps.Infrastructure.Persistence;

namespace Pspsps.Integration.Test;

/// <summary>
/// The migration from suit points out of 400 (100 a piece) to experience with a threshold per piece, on a database of its
/// own with cats part way along both suits.
/// </summary>
public sealed class SuitExperienceMigrationTests
{
    // Old points (out of 400) and wins at Cascade Run, and the experience each suit has after.
    private static readonly (int Old, int WaterWins, int Fire, int Water)[] Cases =
    [
        (0, 0, 0, 0),
        (5, 0, 2, 7),
        (99, 0, 24, 127),
        (100, 0, 25, 128),
        (115, 0, 33, 186),
        (250, 0, 125, 1024),
        (399, 0, 324, 3564),
        (400, 0, 325, 3584),
        (115, 2, 33, 186),
        (115, 23, 33, 1104),
        (400, 95, 325, 3584),
    ];

    [Test]
    public async Task EveryCatKeepsItsPieces_AndAtLeastItsShareOfTheNextPiecesBar_AndTheWaterSuitWhatItsWinsAreWorth()
    {
        var connection = new NpgsqlConnectionStringBuilder(PostgresFixture.ConnectionString)
        {
            Database = "suit_experience_migration_" + Guid.NewGuid().ToString("N"),
        }.ConnectionString;
        await using var db = new PspspsDbContext(new DbContextOptionsBuilder<PspspsDbContext>()
            .UseNpgsql(connection)
            .UseSnakeCaseNamingConvention()
            .Options);
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync("20261224120000_WaterGem");
        var ids = Cases.Select(_ => Guid.NewGuid()).ToList();
        for (var i = 0; i < Cases.Length; i++)
        {
            var (id, old, wins) = (ids[i], Cases[i].Old, Cases[i].WaterWins);
            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO players (id, display_name, fur_color, coins, is_guest, created_at, outfit_version, duel_wins, is_ninja, fire_wins, fire_suit_points, water_wins, water_suit_points)
                VALUES ({id}, 'Cat', 'Grey', 0, true, now(), 0, 0, true, 1, {old}, {wins}, {old})
                """);
        }

        await migrator.MigrateAsync();
        var players = await db.Players.ToDictionaryAsync(p => p.Id);

        Assert.Multiple(() =>
        {
            for (var i = 0; i < Cases.Length; i++)
            {
                var (old, wins, fire, water) = Cases[i];
                var player = players[ids[i]];
                Assert.That((player.FireSuitPoints, player.WaterSuitPoints), Is.EqualTo((fire, water)), $"{old} points, {wins} wins");
                Assert.That(FireSuit.Of(player.FireSuitPoints).Earned, Has.Count.EqualTo(old / 100), $"{old}: the fire pieces it had");
                Assert.That(FireSuit.Of(player.FireSuitPoints).Percent, Is.GreaterThanOrEqualTo(old % 100 - 3), $"{old}: about the fire bar it had");
                Assert.That(player.WaterWins, Is.EqualTo(wins), "the wins stay as they were");
                Assert.That(WaterSuit.Of(player.WaterSuitPoints).Earned, Has.Count.AtLeast(old / 100), $"{old}: at least the water pieces it had");
            }

            Assert.That(WaterSuit.Of(players[ids[2]].WaterSuitPoints).Percent, Is.EqualTo(99), "99% of the water sandals' bar stays 99%");
            Assert.That(FireSuit.Of(players[ids[2]].FireSuitPoints).Percent, Is.EqualTo(96), "the fire sandals' bar is 25 long: 24 is as near as it gets");
            Assert.That(WaterSuit.Of(players[ids[9]].WaterSuitPoints).Earned, Has.Count.EqualTo(2), "23 wins at 48: the sandals and the coat");
        });
        await db.Database.EnsureDeletedAsync();
    }
}
