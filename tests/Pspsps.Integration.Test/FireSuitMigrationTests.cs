using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Pspsps.Domain.Dojo;
using Pspsps.Infrastructure.Persistence;

namespace Pspsps.Integration.Test;

/// <summary>The fire suit's migration, on a database of its own that had cats with games of Fire Stones won before.</summary>
public sealed class FireSuitMigrationTests
{
    [Test]
    public async Task EveryFireStonesWinBefore_CountsAsAFirstPlace_UpToTheWholeSuit_AndNobodyWearsAnythingNew()
    {
        var connection = new NpgsqlConnectionStringBuilder(PostgresFixture.ConnectionString)
        {
            Database = "fire_suit_migration_" + Guid.NewGuid().ToString("N"),
        }.ConnectionString;
        await using var db = new PspspsDbContext(new DbContextOptionsBuilder<PspspsDbContext>()
            .UseNpgsql(connection)
            .UseSnakeCaseNamingConvention()
            .Options);
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync("20261220120000_SnowWins");
        var (none, some, many) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO players (id, display_name, fur_color, coins, is_guest, created_at, outfit_version, duel_wins, is_ninja, fire_wins, hat)
            VALUES ({none}, 'None', 'Grey', 0, true, now(), 0, 0, true, 0, 'crown'),
                   ({some}, 'Some', 'Grey', 0, true, now(), 0, 0, true, 23, NULL),
                   ({many}, 'Many', 'Grey', 0, true, now(), 0, 0, true, 95, NULL)
            """);

        await migrator.MigrateAsync();
        var players = await db.Players.ToDictionaryAsync(p => p.Id);

        Assert.Multiple(() =>
        {
            Assert.That(players[none].FireSuitPoints, Is.Zero);
            Assert.That(players[some].FireSuitPoints, Is.EqualTo(33), "23 wins: the sandals, and 15% of the robe, as experience (SuitExperience) 25 and 8 of the robe's 50");
            Assert.That(players[some].Owns("fire-sandals") && !players[some].Owns("fire-robe"), Is.True);
            Assert.That(players[many].FireSuitPoints, Is.EqualTo(FireSuit.Full), "the whole suit, no further");
            Assert.That(players[some].FireWins, Is.EqualTo(23), "the wins stay as they were");
            Assert.That(players[none].Hat, Is.EqualTo("crown"));
            Assert.That(players.Values.Select(p => (p.Feet, p.Body, p.Face)), Has.All.EqualTo(((string?)null, (string?)null, (string?)null)));
        });
        await db.Database.EnsureDeletedAsync();
    }
}
