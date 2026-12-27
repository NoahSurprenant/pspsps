using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Pspsps.Infrastructure.Migrations;

/// <inheritdoc />
public partial class _20261227052314_DropOldSuitPoints : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "fire_suit_points",
            table: "players");

        migrationBuilder.DropColumn(
            name: "water_suit_points",
            table: "players");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<int>(
            name: "fire_suit_points",
            table: "players",
            type: "integer",
            nullable: false,
            defaultValue: 0);

        migrationBuilder.AddColumn<int>(
            name: "water_suit_points",
            table: "players",
            type: "integer",
            nullable: false,
            defaultValue: 0);
    }
}
