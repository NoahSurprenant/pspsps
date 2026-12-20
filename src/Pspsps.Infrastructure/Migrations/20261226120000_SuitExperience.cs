using System.Globalization;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Pspsps.Infrastructure.Persistence;

#nullable disable

namespace Pspsps.Infrastructure.Migrations
{
    /// <summary>
    /// The fire and water suits' progress moves from a percent bar per piece (100 points a piece, 400 the whole suit) to
    /// experience with a threshold per piece (Domain.Dojo.FireSuit.Thresholds, Domain.Dojo.WaterSuit.Thresholds), in new
    /// columns (fire_suit_xp, water_suit_xp) filled from the old ones: every cat keeps the pieces it had, gains none, and keeps
    /// at least the share of the next piece's bar it had filled. The old columns stay as they are, so a pod from before this,
    /// still serving while the new ones start, reads and writes the old scale only; the new pods never read them. Drop them
    /// once no pod from before this runs.
    /// </summary>
    [DbContext(typeof(PspspsDbContext))]
    [Migration("20261226120000_SuitExperience")]
    public partial class SuitExperience : Migration
    {
        // The thresholds as they are now (the suits' own may change later; this migration's never do).
        private static readonly int[] Fire = [25, 75, 175, 325];
        private static readonly int[] Water = [128, 512, 1536, 3584];

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(name: "fire_suit_xp", table: "players", type: "integer", nullable: false, defaultValue: 0);
            migrationBuilder.AddColumn<int>(name: "water_suit_xp", table: "players", type: "integer", nullable: false, defaultValue: 0);
            migrationBuilder.Sql(
                $"UPDATE players SET fire_suit_xp = {FromPercent("fire_suit_points", Fire)}, " +
                $"water_suit_xp = {FromPercent("water_suit_points", Water)} " +
                "WHERE fire_suit_points > 0 OR water_suit_points > 0;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "fire_suit_xp", table: "players");
            migrationBuilder.DropColumn(name: "water_suit_xp", table: "players");
        }

        /// <summary>
        /// The experience for <paramref name="column"/>'s points out of 400 (100 a piece): the threshold of the pieces owned,
        /// and the share of the next piece's span its bar had, rounded up so no bar shows less than it did, but short of
        /// earning the next piece. Nothing for no points.
        /// </summary>
        private static string FromPercent(string column, int[] thresholds)
        {
            var from = SqlArray(thresholds.SkipLast(1).Prepend(0));
            var to = SqlArray(thresholds);
            var piece = $"(LEAST({column}, 399) / 100 + 1)";
            var span = $"({to}[{piece}] - {from}[{piece}])";
            return $"CASE WHEN {column} <= 0 THEN 0 WHEN {column} >= 400 THEN {thresholds[^1]} " +
                $"ELSE {from}[{piece}] + LEAST(CEIL(({column} % 100) * {span} / 100.0)::integer, {span} - 1) END";
        }

        private static string SqlArray(IEnumerable<int> values) =>
            $"(ARRAY[{string.Join(", ", values.Select(v => v.ToString(CultureInfo.InvariantCulture)))}])";
    }
}
