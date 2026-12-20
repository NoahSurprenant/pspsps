using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Pspsps.Domain.Dojo;
using Pspsps.Infrastructure.Persistence;

namespace Pspsps.Integration.Test;

/// <summary>The water suit's migration, on a database of its own that had cats with races of Cascade Run won before.</summary>
public sealed class WaterSuitMigrationTests
{
    [Test]
    public async Task EveryCascadeRunWinBefore_CountsAsAFirstPlace_UpToTheWholeSuit_AndTheFireSuitStaysAsItWas()
    {
        var connection = new NpgsqlConnectionStringBuilder(PostgresFixture.ConnectionString)
        {
            Database = "water_suit_migration_" + Guid.NewGuid().ToString("N"),
        }.ConnectionString;
        await using var db = new PspspsDbContext(new DbContextOptionsBuilder<PspspsDbContext>()
            .UseNpgsql(connection)
            .UseSnakeCaseNamingConvention()
            .Options);
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync("20261222120000_FireGem");
        var (none, some, many) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO players (id, display_name, fur_color, coins, is_guest, created_at, outfit_version, duel_wins, is_ninja, fire_wins, fire_suit_points, water_wins, feet)
            VALUES ({none}, 'None', 'Grey', 0, true, now(), 0, 0, true, 3, 15, 0, 'fire-sandals'),
                   ({some}, 'Some', 'Grey', 0, true, now(), 0, 0, true, 0, 0, 23, NULL),
                   ({many}, 'Many', 'Grey', 0, true, now(), 0, 0, true, 0, 0, 95, NULL)
            """);

        await migrator.MigrateAsync();
        var players = await db.Players.ToDictionaryAsync(p => p.Id);

        Assert.Multiple(() =>
        {
            Assert.That(players[none].WaterSuitPoints, Is.Zero);
            Assert.That(players[some].WaterSuitPoints, Is.EqualTo(1104), "23 wins: 115 points, then (SuitExperience) what 23 wins are worth at 48 each");
            Assert.That(players[some].Owns("water-coat") && !players[some].Owns("water-mask"), Is.True);
            Assert.That(players[many].WaterSuitPoints, Is.EqualTo(WaterSuit.Full), "the whole suit, no further");
            Assert.That(players[some].WaterWins, Is.EqualTo(23), "the wins stay as they were");
            Assert.That((players[none].FireSuitPoints, players[none].Feet), Is.EqualTo((4, "fire-sandals")), "the fire suit as it was: 15% of the sandals, 4 of their 25 (SuitExperience)");
        });
        await db.Database.EnsureDeletedAsync();
    }
}
