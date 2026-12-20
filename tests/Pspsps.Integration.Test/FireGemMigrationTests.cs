using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Pspsps.Domain.Dojo;
using Pspsps.Infrastructure.Persistence;

namespace Pspsps.Integration.Test;

/// <summary>The fire gem's migration, on a database of its own with cats from before it: none has the gem, all else stays.</summary>
public sealed class FireGemMigrationTests
{
    [Test]
    public async Task CatsFromBefore_HaveNoFireGem_AndKeepTheirSuit()
    {
        var connection = new NpgsqlConnectionStringBuilder(PostgresFixture.ConnectionString)
        {
            Database = "fire_gem_migration_" + Guid.NewGuid().ToString("N"),
        }.ConnectionString;
        await using var db = new PspspsDbContext(new DbContextOptionsBuilder<PspspsDbContext>()
            .UseNpgsql(connection)
            .UseSnakeCaseNamingConvention()
            .Options);
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync("20261221120000_ClothesAndFireSuit");
        var suited = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO players (id, display_name, fur_color, coins, is_guest, created_at, outfit_version, duel_wins, is_ninja, fire_wins, fire_suit_points, collar)
            VALUES ({suited}, 'Suited', 'Grey', 0, true, now(), 3, 0, true, 80, 400, 'red-collar')
            """);

        await migrator.MigrateAsync();
        var player = await db.Players.SingleAsync(p => p.Id == suited);

        Assert.Multiple(() =>
        {
            Assert.That(player.HasFireGem, Is.False);
            Assert.That(player.Gems, Is.Null);
            Assert.That((player.FireSuitPoints, player.Collar, player.OutfitVersion), Is.EqualTo((FireSuit.Full, "red-collar", 3)), "the whole suit, as experience since SuitExperience");
        });
        await db.Database.EnsureDeletedAsync();
    }
}
