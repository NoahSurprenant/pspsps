using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Pspsps.Infrastructure.Migrations;

/// <inheritdoc />
public partial class _20261230072123_HousesOnTheLane : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "lights_off",
            table: "homes",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<string>(
            name: "look",
            table: "homes",
            type: "jsonb",
            nullable: true);

        migrationBuilder.CreateTable(
            name: "lane_plots",
            columns: table => new
            {
                plot_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                owner_id = table.Column<Guid>(type: "uuid", nullable: false),
                given_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                last_seen = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_lane_plots", x => x.plot_id);
                table.ForeignKey(
                    name: "fk_lane_plots_players_owner_id",
                    column: x => x.owner_id,
                    principalTable: "players",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "ix_lane_plots_owner_id",
            table: "lane_plots",
            column: "owner_id",
            unique: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "lane_plots");

        migrationBuilder.DropColumn(
            name: "lights_off",
            table: "homes");

        migrationBuilder.DropColumn(
            name: "look",
            table: "homes");
    }
}
