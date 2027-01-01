using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Pspsps.Infrastructure.Migrations;

/// <inheritdoc />
public partial class _20270101140710_ClubMusicTable : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "club_music",
            columns: table => new
            {
                room_key = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                track = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                beat = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true),
                bass = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true),
                melody = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true),
                track_by = table.Column<Guid>(type: "uuid", nullable: true),
                beat_by = table.Column<Guid>(type: "uuid", nullable: true),
                bass_by = table.Column<Guid>(type: "uuid", nullable: true),
                melody_by = table.Column<Guid>(type: "uuid", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_club_music", x => x.room_key);
            });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "club_music");
    }
}
