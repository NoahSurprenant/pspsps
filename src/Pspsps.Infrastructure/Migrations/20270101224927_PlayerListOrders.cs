using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Pspsps.Infrastructure.Migrations;

/// <inheritdoc />
public partial class _20270101224927_PlayerListOrders : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateIndex(
            name: "ix_players_coins_id",
            table: "players",
            columns: new[] { "coins", "id" });

        migrationBuilder.CreateIndex(
            name: "ix_players_created_at_id",
            table: "players",
            columns: new[] { "created_at", "id" });

        migrationBuilder.CreateIndex(
            name: "ix_players_display_name_id",
            table: "players",
            columns: new[] { "display_name", "id" });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "ix_players_coins_id",
            table: "players");

        migrationBuilder.DropIndex(
            name: "ix_players_created_at_id",
            table: "players");

        migrationBuilder.DropIndex(
            name: "ix_players_display_name_id",
            table: "players");
    }
}
