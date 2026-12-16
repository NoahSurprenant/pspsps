using System;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Pspsps.Infrastructure.Persistence;

#nullable disable

namespace Pspsps.Infrastructure.Migrations
{
    /// <summary>The mushroom patches each player picked, while they grow back for them: one row per player and patch.</summary>
    [DbContext(typeof(PspspsDbContext))]
    [Migration("20261216100000_MushroomPicks")]
    public partial class MushroomPicks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "mushroom_picks",
                columns: table => new
                {
                    player_id = table.Column<Guid>(type: "uuid", nullable: false),
                    room_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    spot_x = table.Column<double>(type: "double precision", nullable: false),
                    spot_z = table.Column<double>(type: "double precision", nullable: false),
                    grows_back_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_mushroom_picks", x => new { x.player_id, x.room_id, x.spot_x, x.spot_z });
                    table.ForeignKey(
                        name: "fk_mushroom_picks_players_player_id",
                        column: x => x.player_id,
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "mushroom_picks");
        }
    }
}
