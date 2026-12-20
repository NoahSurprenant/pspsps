using System.Globalization;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Pspsps.Infrastructure.Persistence;

#nullable disable

namespace Pspsps.Infrastructure.Migrations
{
    /// <summary>
    /// The fire and water suits' progress moves from a percent bar per piece (100 points a piece, 400 the whole suit) to
    /// experience with a threshold per piece (Domain.Dojo.FireSuit.Thresholds, Domain.Dojo.WaterSuit.Thresholds). Every cat
    /// keeps the pieces it had, and at least the share of the next piece's bar it had filled; a cat that had the whole suit
    /// has it still. The water suit's experience is also never less than the cat's wins are worth (48 each, a first place in a
    /// race of two, Domain.Dojo.WaterSuit.AtLeastForWins), which would otherwise only be made up at its next race.
    /// </summary>
    [DbContext(typeof(PspspsDbContext))]
    [Migration("20261225120000_SuitExperience")]
    public partial class SuitExperience : Migration
    {
        // The thresholds as they are now (the suits' own may change later; this migration's never do).
        private static readonly int[] Fire = [25, 75, 175, 325];
        private static readonly int[] Water = [128, 512, 1536, 3584];

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql($"UPDATE players SET fire_suit_points = {FromPercent("fire_suit_points", Fire)} WHERE fire_suit_points > 0;");
            migrationBuilder.Sql(
                $"UPDATE players SET water_suit_points = GREATEST({FromPercent("water_suit_points", Water)}, LEAST(water_wins * 48, {Water[^1]})) " +
                "WHERE water_suit_points > 0 OR water_wins > 0;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql($"UPDATE players SET fire_suit_points = {ToPercent("fire_suit_points", Fire)} WHERE fire_suit_points > 0;");
            migrationBuilder.Sql($"UPDATE players SET water_suit_points = {ToPercent("water_suit_points", Water)} WHERE water_suit_points > 0;");
        }

        /// <summary>
        /// The experience for <paramref name="column"/>'s points out of 400 (100 a piece): the threshold of the pieces owned,
        /// and the share of the next piece's span its bar had, rounded up so no bar shows less than it did, but short of
        /// earning the next piece.
        /// </summary>
        private static string FromPercent(string column, int[] thresholds)
        {
            var from = SqlArray(thresholds.SkipLast(1).Prepend(0));
            var to = SqlArray(thresholds);
            var piece = $"(LEAST({column}, 399) / 100 + 1)";
            var span = $"({to}[{piece}] - {from}[{piece}])";
            return $"CASE WHEN {column} >= 400 THEN {thresholds[^1]} " +
                $"ELSE {from}[{piece}] + LEAST(CEIL(({column} % 100) * {span} / 100.0)::integer, {span} - 1) END";
        }

        /// <summary>Back to points out of 400: 100 for each piece owned, and the next piece's bar in percent, rounded down.</summary>
        private static string ToPercent(string column, int[] thresholds)
        {
            var from = SqlArray(thresholds.SkipLast(1).Prepend(0));
            var to = SqlArray(thresholds);
            var piece = string.Join(" + ", thresholds.SkipLast(1).Select(t => $"(CASE WHEN {column} >= {t} THEN 1 ELSE 0 END)"));
            var at = $"({piece} + 1)";
            return $"CASE WHEN {column} >= {thresholds[^1]} THEN 400 " +
                $"ELSE ({at} - 1) * 100 + ({column} - {from}[{at}]) * 100 / ({to}[{at}] - {from}[{at}]) END";
        }

        private static string SqlArray(IEnumerable<int> values) =>
            $"(ARRAY[{string.Join(", ", values.Select(v => v.ToString(CultureInfo.InvariantCulture)))}])";
    }
}
