using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Pspsps.Infrastructure.Persistence;

namespace Pspsps.Integration.Test;

/// <summary>The black belt's migration, on a database of its own that had cats with belts from before.</summary>
public sealed class BlackBeltMigrationTests
{
    [Test]
    public async Task CatsWithTheBlackBeltByWins_KeepItAsNinjas_AndNobodyElseBecomesOne()
    {
        var connection = new NpgsqlConnectionStringBuilder(PostgresFixture.ConnectionString)
        {
            Database = "black_belt_migration_" + Guid.NewGuid().ToString("N"),
        }.ConnectionString;
        await using var db = new PspspsDbContext(new DbContextOptionsBuilder<PspspsDbContext>()
            .UseNpgsql(connection)
            .UseSnakeCaseNamingConvention()
            .Options);
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync("20261216100000_MushroomPicks");
        var (black, brown, ninja) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO players (id, display_name, fur_color, coins, is_guest, created_at, outfit_version, duel_wins, is_ninja)
            VALUES ({black}, 'Black', 'Grey', 0, true, now(), 0, 88, false),
                   ({brown}, 'Brown', 'Grey', 0, true, now(), 0, 87, false),
                   ({ninja}, 'Ninja', 'Grey', 0, true, now(), 0, 95, true)
            """);

        await migrator.MigrateAsync("20261217100000_BlackBeltsAreNinjas");
        // A cat who reached 88 wins on a pod of the old rules while the new ones rolled out: the second pass makes it a ninja.
        var late = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO players (id, display_name, fur_color, coins, is_guest, created_at, outfit_version, duel_wins, is_ninja)
            VALUES ({late}, 'Late', 'Grey', 0, true, now(), 0, 90, false)
            """);
        await migrator.MigrateAsync();
        var ninjas = await db.Players.Where(p => p.IsNinja).Select(p => p.Id).ToListAsync();

        Assert.That(ninjas, Is.EquivalentTo(new[] { black, ninja, late }));
        await db.Database.EnsureDeletedAsync();
    }
}
