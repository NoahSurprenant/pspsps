using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Pspsps.Infrastructure.Persistence;

/// <summary>
/// Migrations whose ids changed after databases had applied them: their first ids were written by hand and dated after the
/// commits that added them, so a migration made by the tool sorted before them. Each now carries the time its file was
/// first committed (same name, same order). EF Core knows an applied migration only by the id in
/// <c>"__EFMigrationsHistory"</c>, so <see cref="ApplyAsync"/> renames those rows before migrating; otherwise EF would see
/// the new ids as pending and run those migrations a second time. A server from before the rename then sees its old ids as
/// pending and fails to start: docs/architecture.md (Renamed migration ids) has the SQL that undoes the rename for a
/// rollback.
/// </summary>
/// <remarks>
/// Keep this while any database, or any backup that may be restored, can still have the old ids: after it is removed, such
/// a database would run the eight migrations again and fail. Then remove this class and its call.
/// </remarks>
public static class MigrationIdRenames
{
    /// <summary>Old id to new id.</summary>
    public static readonly IReadOnlyDictionary<string, string> Renamed = new Dictionary<string, string>
    {
        ["20261218120000_FireWins"] = "20261218060216_FireWins",
        ["20261219120000_WaterWins"] = "20261218093558_WaterWins",
        ["20261220120000_SnowWins"] = "20261218180003_SnowWins",
        ["20261221120000_ClothesAndFireSuit"] = "20261219042624_ClothesAndFireSuit",
        ["20261222120000_FireGem"] = "20261219201513_FireGem",
        ["20261223120000_WaterSuit"] = "20261220011331_WaterSuit",
        ["20261224120000_WaterGem"] = "20261220023002_WaterGem",
        ["20261225120000_SnowTrack"] = "20261220053429_SnowTrack",
    };

    /// <summary>
    /// The SQL that undoes the rename, for rolling a database back to a server from before it (docs/architecture.md has
    /// the same text, which a test checks).
    /// </summary>
    public const string RollbackSql = """
        UPDATE "__EFMigrationsHistory" AS h
        SET migration_id = r.old_id
        FROM (VALUES
            ('20261218060216_FireWins', '20261218120000_FireWins'),
            ('20261218093558_WaterWins', '20261219120000_WaterWins'),
            ('20261218180003_SnowWins', '20261220120000_SnowWins'),
            ('20261219042624_ClothesAndFireSuit', '20261221120000_ClothesAndFireSuit'),
            ('20261219201513_FireGem', '20261222120000_FireGem'),
            ('20261220011331_WaterSuit', '20261223120000_WaterSuit'),
            ('20261220023002_WaterGem', '20261224120000_WaterGem'),
            ('20261220053429_SnowTrack', '20261225120000_SnowTrack')
        ) AS r(new_id, old_id)
        WHERE h.migration_id = r.new_id;
        """;

    /// <summary>
    /// Renames the old ids in the migrations history to the new ones, in one statement (so all or none), when the history
    /// table exists (a new database has none yet). Running it again, or on two servers at once, renames nothing more.
    /// </summary>
    /// <returns>How many rows it renamed.</returns>
    public static Task<int> ApplyAsync(DbContext db, CancellationToken cancellationToken) =>
        // Retried on transient failures like the migration after it.
        db.Database.CreateExecutionStrategy().ExecuteAsync(async ct =>
        {
            if (!await db.GetService<IHistoryRepository>().ExistsAsync(ct))
            {
                return 0;
            }

            var oldIds = Renamed.Keys.ToArray();
            var newIds = oldIds.Select(id => Renamed[id]).ToArray();
            // The snake case naming convention names the history's id column migration_id, as everywhere else.
            // A server starting at the same moment waits on the rows this one renames, then finds no old id left.
            return await db.Database.ExecuteSqlAsync($"""
                UPDATE "__EFMigrationsHistory" AS h
                SET migration_id = r.new_id
                FROM unnest({oldIds}, {newIds}) AS r(old_id, new_id)
                WHERE h.migration_id = r.old_id
                  AND NOT EXISTS (SELECT 1 FROM "__EFMigrationsHistory" WHERE migration_id = r.new_id)
                """, ct);
        }, cancellationToken);
}
