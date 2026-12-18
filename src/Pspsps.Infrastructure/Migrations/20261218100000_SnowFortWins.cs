using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Pspsps.Infrastructure.Persistence;

#nullable disable

namespace Pspsps.Infrastructure.Migrations
{
    /// <summary>Each player's games won at Snow Forts, which raise the computer's level there: a new column, 0 for everyone.</summary>
    [DbContext(typeof(PspspsDbContext))]
    [Migration("20261218100000_SnowFortWins")]
    public partial class SnowFortWins : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "snow_fort_wins",
                table: "players",
                type: "integer",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "snow_fort_wins",
                table: "players");
        }
    }
}
