using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Pspsps.Infrastructure.Persistence;

/// <summary>
/// Migrations whose ids changed after databases had applied them: their first ids were written by hand and dated after the
/// commits that added them, so a migration made by the tool sorted before them. Each now carries the time its file was
/// first committed (same name, same order). EF Core knows an applied migration only by the id in
/// <c>"__EFMigrationsHistory"</c>, so <see cref="ApplyAsync"/> adds a row with the new id beside each old one before
/// migrating; otherwise EF would see the new ids as pending and run those migrations a second time. The old rows stay: a
/// server from before the rename (a rollback, or an old pod restarting during a rollout) still finds its ids applied, and
/// EF ignores applied ids it doesn't know.
/// </summary>
/// <remarks>
/// Keep this while any database, or any backup that may be restored, can still have only the old ids: after it is removed,
/// such a database would run the eight migrations again and fail. Then delete the old rows and remove this class and its
/// call (docs/architecture.md, Renamed migration ids).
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
    /// Adds the new id of every old id in the migrations history, in one statement (so all or none), when the history table
    /// exists (a new database has none yet). Running it again, or on two servers at once, adds nothing more.
    /// </summary>
    /// <returns>How many rows it added.</returns>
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
            // ON CONFLICT: a server starting at the same moment added the row first.
            return await db.Database.ExecuteSqlAsync($"""
                INSERT INTO "__EFMigrationsHistory" (migration_id, product_version)
                SELECT r.new_id, h.product_version
                FROM unnest({oldIds}, {newIds}) AS r(old_id, new_id)
                JOIN "__EFMigrationsHistory" AS h ON h.migration_id = r.old_id
                ON CONFLICT (migration_id) DO NOTHING
                """, ct);
        }, cancellationToken);
}
