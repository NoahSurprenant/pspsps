using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Pspsps.Domain.Players;
using Pspsps.Infrastructure.Persistence;

namespace Pspsps.Integration.Test;

/// <summary>The migration that drops the suits' old points columns (the experience columns replaced them).</summary>
public sealed class DropOldSuitPointsMigrationTests
{
    private const string Before = "20261227000738_PetDigOnce";
    private const string Name = "DropOldSuitPoints";

    private static PspspsDbContext NewDatabase()
    {
        var connection = new NpgsqlConnectionStringBuilder(PostgresFixture.ConnectionString)
        {
            Database = "drop_old_suit_points_" + Guid.NewGuid().ToString("N"),
        }.ConnectionString;
        return new PspspsDbContext(new DbContextOptionsBuilder<PspspsDbContext>()
            .UseNpgsql(connection)
            .UseSnakeCaseNamingConvention()
            .Options);
    }

    private static async Task<List<string>> SuitColumns(PspspsDbContext db) =>
        await db.Database
            .SqlQuery<string>($"SELECT column_name AS \"Value\" FROM information_schema.columns WHERE table_name = 'players' AND column_name LIKE '%suit%' ORDER BY 1")
            .ToListAsync();

    [Test]
    public void ThePlayerModel_HasNoOldSuitPoints()
    {
        using var db = NewDatabase();
        var player = db.Model.FindEntityType(typeof(Player)) ?? throw new InvalidOperationException("no player");

        Assert.Multiple(() =>
        {
            Assert.That(player.FindProperty("FireSuitPoints"), Is.Null);
            Assert.That(player.FindProperty("WaterSuitPoints"), Is.Null);
            Assert.That(player.FindProperty(nameof(Player.FireSuitXp)), Is.Not.Null);
            Assert.That(player.FindProperty(nameof(Player.WaterSuitXp)), Is.Not.Null);
        });
    }

    [Test]
    public async Task Up_DropsTheOldColumns_AndKeepsTheExperience_AndDownBringsThemBackAtZero()
    {
        await using var db = NewDatabase();
        var migrator = db.GetService<IMigrator>();
        var assembly = db.GetService<IMigrationsAssembly>();
        var id = assembly.Migrations.Keys.Single(k => k.EndsWith("_" + Name, StringComparison.Ordinal));
        await migrator.MigrateAsync(Before);
        var cat = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO players (id, display_name, fur_color, coins, is_guest, created_at, outfit_version, duel_wins, is_ninja, fire_wins, fire_suit_points, water_wins, water_suit_points, fire_suit_xp, water_suit_xp)
            VALUES ({cat}, 'Cat', 'Grey', 0, true, now(), 0, 0, true, 3, 115, 7, 250, 33, 600)
            """);
        var before = await SuitColumns(db);

        await migrator.MigrateAsync(id);
        var up = await SuitColumns(db);
        var xp = await db.Database
            .SqlQuery<int>($"SELECT fire_suit_xp * 10000 + water_suit_xp AS \"Value\" FROM players WHERE id = {cat}")
            .SingleAsync();
        await migrator.MigrateAsync(Before);
        var down = await SuitColumns(db);
        var points = await db.Database
            .SqlQuery<int>($"SELECT fire_suit_points + water_suit_points AS \"Value\" FROM players WHERE id = {cat}")
            .SingleAsync();

        Assert.Multiple(() =>
        {
            Assert.That(before, Is.EquivalentTo(new[] { "fire_suit_points", "fire_suit_xp", "water_suit_points", "water_suit_xp" }));
            Assert.That(up, Is.EquivalentTo(new[] { "fire_suit_xp", "water_suit_xp" }), "the old columns are gone");
            Assert.That(xp, Is.EqualTo(33 * 10000 + 600), "the experience stays");
            Assert.That(down, Is.EquivalentTo(before), "Down puts the columns back");
            Assert.That(points, Is.Zero, "at their old default");
        });
        await db.Database.EnsureDeletedAsync();
    }
}
