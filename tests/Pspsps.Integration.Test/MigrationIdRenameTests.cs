using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Pspsps.Infrastructure.Persistence;

namespace Pspsps.Integration.Test;

/// <summary>
/// The renamed migration ids (<see cref="MigrationIdRenames"/>), on a database of its own that applied them under their
/// old ids, the way every database did before the rename. Servers from before and after the rename must both start on it.
/// </summary>
public sealed class MigrationIdRenameTests
{
    private static PspspsDbContext NewDatabase(string name)
    {
        var connection = new NpgsqlConnectionStringBuilder(PostgresFixture.ConnectionString)
        {
            Database = name + "_" + Guid.NewGuid().ToString("N"),
        }.ConnectionString;
        return new PspspsDbContext(new DbContextOptionsBuilder<PspspsDbContext>()
            .UseNpgsql(connection)
            .UseSnakeCaseNamingConvention()
            .Options);
    }

    private static async Task<List<string>> HistoryAsync(PspspsDbContext db) =>
        await db.Database.SqlQuery<string>($"""SELECT migration_id AS "Value" FROM "__EFMigrationsHistory" ORDER BY 1""")
            .ToListAsync();

    [Test]
    public void TheNewIds_AreTheMigrations_InTheOrderTheOldOnesHad()
    {
        using var db = NewDatabase("migration_ids");
        var ids = db.GetService<IMigrationsAssembly>().Migrations.Keys.ToList();
        var renamed = MigrationIdRenames.Renamed;

        Assert.Multiple(() =>
        {
            Assert.That(ids, Is.SupersetOf(renamed.Values), "every new id is a migration");
            Assert.That(ids, Has.None.AnyOf(renamed.Keys.ToArray()), "no old id is left");
            Assert.That(renamed.Values.Select(id => id[15..]), Is.EqualTo(renamed.Keys.Select(id => id[15..])), "same names");
            // Each migration keeps its place among all of them: put the old ids back and sort, and the names come out the same.
            var before = ids.Select(id => renamed.FirstOrDefault(r => r.Value == id).Key ?? id).Order(StringComparer.Ordinal);
            Assert.That(before.Select(id => id[15..]), Is.EqualTo(ids.Select(id => id[15..])));
        });
    }

    [Test]
    public async Task ADatabaseMigratedUnderTheOldIds_GetsTheNewIdsBesideThem_SoOldAndNewServersBothStart_AndKeepsItsData()
    {
        await using var db = NewDatabase("migration_id_rename");
        await db.Database.MigrateAsync();
        var cat = Guid.NewGuid();
        // Values no migration would write: running the snow track's or the suits' migrations again would change them.
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO players (id, display_name, fur_color, coins, is_guest, created_at, outfit_version, duel_wins, is_ninja, fire_wins, fire_suit_points, water_wins, water_suit_points, snow_wins, snow_xp, snow_rank, has_fire_gem)
            VALUES ({cat}, 'Old', 'Grey', 7, true, now(), 0, 90, true, 3, 41, 2, 17, 2, 12345, 9, true)
            """);
        foreach (var (oldId, newId) in MigrationIdRenames.Renamed)
        {
            await db.Database.ExecuteSqlAsync($"""UPDATE "__EFMigrationsHistory" SET migration_id = {oldId} WHERE migration_id = {newId}""");
        }
        var oldHistory = await HistoryAsync(db);
        Assert.That(await db.Database.GetPendingMigrationsAsync(), Is.EquivalentTo(MigrationIdRenames.Renamed.Values),
            "without the rewrite, EF would run these again");

        // Two servers starting at once.
        await using var other = NewDatabase("unused");
        other.Database.SetConnectionString(db.Database.GetConnectionString());
        var added = await Task.WhenAll(
            MigrationIdRenames.ApplyAsync(db, CancellationToken.None), MigrationIdRenames.ApplyAsync(other, CancellationToken.None));
        var pending = await db.Database.GetPendingMigrationsAsync();
        // Throws if a migration ran again: its columns are there already.
        await db.Database.MigrateAsync();
        var history = await HistoryAsync(db);
        var addedAgain = await MigrationIdRenames.ApplyAsync(db, CancellationToken.None);
        var again = await HistoryAsync(db);
        var player = await db.Players.AsNoTracking().SingleAsync(p => p.Id == cat);
        var newIds = db.GetService<IMigrationsAssembly>().Migrations.Keys.ToList();
        // What a server from before the rename knows: the same migrations under their old ids.
        var reversed = MigrationIdRenames.Renamed.ToDictionary(r => r.Value, r => r.Key);
        var oldServerIds = newIds.Select(id => reversed.GetValueOrDefault(id, id));

        Assert.Multiple(() =>
        {
            Assert.That(added.Sum(), Is.EqualTo(MigrationIdRenames.Renamed.Count), "each new id added once");
            Assert.That(pending, Is.Empty, "nothing pending for this server");
            Assert.That(oldServerIds.Except(history), Is.Empty, "nothing pending for a server from before the rename");
            Assert.That(history, Is.EquivalentTo(oldHistory.Concat(MigrationIdRenames.Renamed.Values)), "the old ids stay beside the new");
            Assert.That(addedAgain, Is.Zero, "a later run adds nothing");
            Assert.That(again, Is.EqualTo(history), "a later run changes nothing");
            Assert.That((player.SnowXp, player.SnowRank, player.SnowWins), Is.EqualTo((12345, 9, 2)));
            Assert.That((player.FireWins, player.FireSuitPoints, player.HasFireGem), Is.EqualTo((3, 41, true)));
            Assert.That((player.WaterWins, player.WaterSuitPoints, player.Coins), Is.EqualTo((2, 17, 7)));
        });
        await db.Database.EnsureDeletedAsync();
    }

    [Test]
    public async Task ANewDatabase_HasNothingToRename_AndMigrates()
    {
        await using var db = NewDatabase("migration_id_rename_new");

        var added = await MigrationIdRenames.ApplyAsync(db, CancellationToken.None);
        await db.Database.MigrateAsync();

        Assert.That(added, Is.Zero);
        Assert.That(await db.Database.GetPendingMigrationsAsync(), Is.Empty);
        await db.Database.EnsureDeletedAsync();
    }
}
