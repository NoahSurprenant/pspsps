using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Pspsps.Infrastructure.Persistence;

#nullable disable

namespace Pspsps.Infrastructure.Migrations
{
    /// <summary>
    /// A cat's way along the snow track at Summit Siege: its experience in all and the level that reaches, and whether it has
    /// the snow gem. Every game a cat won there before counts as one with every round cleared, so nobody loses what they played
    /// for; nobody has the gem yet (it is set the next time a cat past its level looks at a table).
    /// </summary>
    [DbContext(typeof(PspspsDbContext))]
    [Migration("20261225120000_SnowTrack")]
    public partial class SnowTrack : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "snow_xp",
                table: "players",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "snow_rank",
                table: "players",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "has_snow_gem",
                table: "players",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            // A win was a game with every round cleared: 600 experience each (Domain.Dojo.SnowSuit.ExperienceFor(3)), up to the
            // whole track (55590, SnowSuit.Full), never lowering experience already there; the level is what that reaches
            // (SnowSuit.LevelOf, the table's sums). A win a pod from before this counts while the new ones start is made up the
            // next time that cat plays (SnowSuit.AtLeastForWins).
            migrationBuilder.Sql("UPDATE players SET snow_xp = GREATEST(snow_xp, LEAST(snow_wins * 600, 55590)) WHERE snow_wins > 0;");
            migrationBuilder.Sql(
                "UPDATE players SET snow_rank = CASE WHEN snow_xp >= 55590 THEN 24 WHEN snow_xp >= 52590 THEN 23 WHEN snow_xp >= 49590 THEN 22 "
                + "WHEN snow_xp >= 46590 THEN 21 WHEN snow_xp >= 43590 THEN 20 WHEN snow_xp >= 40590 THEN 19 WHEN snow_xp >= 37590 THEN 18 "
                + "WHEN snow_xp >= 34590 THEN 17 WHEN snow_xp >= 31590 THEN 16 WHEN snow_xp >= 28590 THEN 15 WHEN snow_xp >= 25590 THEN 14 "
                + "WHEN snow_xp >= 22590 THEN 13 WHEN snow_xp >= 19590 THEN 12 WHEN snow_xp >= 16590 THEN 11 WHEN snow_xp >= 13590 THEN 10 "
                + "WHEN snow_xp >= 11590 THEN 9 WHEN snow_xp >= 9590 THEN 8 WHEN snow_xp >= 7590 THEN 7 WHEN snow_xp >= 6090 THEN 6 "
                + "WHEN snow_xp >= 4590 THEN 5 WHEN snow_xp >= 3460 THEN 4 WHEN snow_xp >= 2330 THEN 3 WHEN snow_xp >= 1200 THEN 2 "
                + "WHEN snow_xp >= 600 THEN 1 ELSE 0 END WHERE snow_xp > 0;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "snow_xp",
                table: "players");

            migrationBuilder.DropColumn(
                name: "snow_rank",
                table: "players");

            migrationBuilder.DropColumn(
                name: "has_snow_gem",
                table: "players");
        }
    }
}
