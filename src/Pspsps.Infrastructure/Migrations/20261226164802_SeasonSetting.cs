using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Pspsps.Infrastructure.Migrations;

/// <inheritdoc />
public partial class _20261226164802_SeasonSetting : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "season_settings",
            columns: table => new
            {
                id = table.Column<int>(type: "integer", nullable: false),
                @override = table.Column<string>(name: "override", type: "character varying(16)", maxLength: 16, nullable: false),
                changed_by = table.Column<Guid>(type: "uuid", nullable: true),
                changed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_season_settings", x => x.id);
                table.CheckConstraint("ck_season_settings_one_row", "id = 1");
            });

        migrationBuilder.InsertData(
            table: "season_settings",
            columns: new[] { "id", "changed_at", "changed_by", "override" },
            values: new object[] { 1, null, null, "Automatic" });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "season_settings");
    }
}
