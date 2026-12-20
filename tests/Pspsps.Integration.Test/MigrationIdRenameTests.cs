using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Pspsps.Infrastructure.Persistence;

namespace Pspsps.Integration.Test;

/// <summary>
/// The renamed migration ids (<see cref="MigrationIdRenames"/>), on a database of its own that applied them under their
/// old ids, the way every database did before the rename.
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
            // Each migration from before the rename keeps its place among them: put the old ids back and sort, and the names
            // come out the same. Migrations added after the rename (ids after the last renamed one) were never under old ids.
            var last = renamed.Values.Max(StringComparer.Ordinal) ?? "";
            var fromThen = ids.Where(id => string.CompareOrdinal(id, last) <= 0).Order(StringComparer.Ordinal).ToList();
            var before = fromThen.Select(id => renamed.FirstOrDefault(r => r.Value == id).Key ?? id).Order(StringComparer.Ordinal);
            Assert.That(before.Select(id => id[15..]), Is.EqualTo(fromThen.Select(id => id[15..])));
        });
    }

    [Test]
    public async Task ADatabaseMigratedUnderTheOldIds_GetsTheNewIds_RunsNoMigrationAgain_AndKeepsItsData()
    {
        await using var db = NewDatabase("migration_id_rename");
        await db.Database.MigrateAsync();
        var cat = Guid.NewGuid();
        // Values no migration would write: running the snow track's or the suits' migrations again would change them.
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO players (id, display_name, fur_color, coins, is_guest, created_at, outfit_version, duel_wins, is_ninja, fire_wins, fire_suit_points, water_wins, water_suit_points, snow_wins, snow_xp, snow_rank, has_fire_gem)
            VALUES ({cat}, 'Old', 'Grey', 7, true, now(), 0, 90, true, 3, 41, 2, 17, 2, 12345, 9, true)
            """);
        // The history as a server from before the rename left it: the rollback in the docs gives exactly that.
        var renamedRows = await db.Database.ExecuteSqlRawAsync(MigrationIdRenames.RollbackSql);
        var oldHistory = await HistoryAsync(db);
        var reversed = MigrationIdRenames.Renamed.ToDictionary(r => r.Value, r => r.Key);
        var newIds = db.GetService<IMigrationsAssembly>().Migrations.Keys.Order(StringComparer.Ordinal).ToList();
        Assert.That(oldHistory, Is.EquivalentTo(newIds.Select(id => reversed.GetValueOrDefault(id, id))), "the old ids");
        Assert.That(await db.Database.GetPendingMigrationsAsync(), Is.EquivalentTo(MigrationIdRenames.Renamed.Values),
            "without the rename, EF would run these again");

        // Two servers starting at once.
        await using var other = NewDatabase("unused");
        other.Database.SetConnectionString(db.Database.GetConnectionString());
        var renamed = await Task.WhenAll(
            MigrationIdRenames.ApplyAsync(db, CancellationToken.None), MigrationIdRenames.ApplyAsync(other, CancellationToken.None));
        var pending = await db.Database.GetPendingMigrationsAsync();
        // Throws if a migration ran again: its columns are there already.
        await db.Database.MigrateAsync();
        var history = await HistoryAsync(db);
        var renamedAgain = await MigrationIdRenames.ApplyAsync(db, CancellationToken.None);
        var again = await HistoryAsync(db);
        var player = await db.Players.AsNoTracking().SingleAsync(p => p.Id == cat);
        // The suits' points on their old scale, kept for servers from before the experience columns (SuitExperience).
        var oldSuits = await db.Players.Where(p => p.Id == cat)
            .Select(p => new { Fire = EF.Property<int>(p, "FireSuitPoints"), Water = EF.Property<int>(p, "WaterSuitPoints") })
            .SingleAsync();

        Assert.Multiple(() =>
        {
            Assert.That(renamedRows, Is.EqualTo(MigrationIdRenames.Renamed.Count), "the rollback renames every row");
            Assert.That(renamed.Sum(), Is.EqualTo(MigrationIdRenames.Renamed.Count), "each row renamed once");
            Assert.That(pending, Is.Empty);
            Assert.That(history, Is.EqualTo(newIds), "the new ids, and no old one left");
            Assert.That(renamedAgain, Is.Zero, "a later run renames nothing");
            Assert.That(again, Is.EqualTo(history), "a later run changes nothing");
            Assert.That((player.SnowXp, player.SnowRank, player.SnowWins), Is.EqualTo((12345, 9, 2)));
            Assert.That((player.FireWins, oldSuits.Fire, player.HasFireGem), Is.EqualTo((3, 41, true)));
            Assert.That((player.WaterWins, oldSuits.Water, player.Coins), Is.EqualTo((2, 17, 7)));
        });
        await db.Database.EnsureDeletedAsync();
    }

    [Test]
    public void TheDocs_GiveTheRollbackSql()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName, "Pspsps.slnx")))
        {
            root = root.Parent;
        }
        Assert.That(root, Is.Not.Null, "the repository root");
        var docs = File.ReadAllText(Path.Combine(root?.FullName ?? "", "docs", "architecture.md")).ReplaceLineEndings("\n");

        Assert.That(docs, Does.Contain("```sql\n" + MigrationIdRenames.RollbackSql.ReplaceLineEndings("\n") + "\n```"));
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
