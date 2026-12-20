using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Pspsps.Infrastructure.Persistence;

#nullable disable

namespace Pspsps.Infrastructure.Migrations
{
    /// <summary>
    /// A cat's points toward the water suit, earned at Cascade Run: every race a cat won there before counts as a first
    /// place, so nobody loses what they played for.
    /// </summary>
    [DbContext(typeof(PspspsDbContext))]
    [Migration("20261223120000_WaterSuit")]
    public partial class WaterSuit : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "water_suit_points",
                table: "players",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            // A win was a first place: 5 points of a piece each (Domain.Dojo.WaterSuit.FirstPlace), up to the whole suit (400).
            migrationBuilder.Sql("UPDATE players SET water_suit_points = LEAST(water_wins * 5, 400) WHERE water_wins > 0;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "water_suit_points",
                table: "players");
        }
    }
}
