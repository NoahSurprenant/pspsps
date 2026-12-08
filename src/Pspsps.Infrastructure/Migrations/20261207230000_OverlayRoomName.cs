using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Pspsps.Infrastructure.Persistence;

#nullable disable

namespace Pspsps.Infrastructure.Migrations
{
    /// <summary>An overlay may rename its room while it is on: a pitch that is the Ice Rink while it is frozen.</summary>
    [DbContext(typeof(PspspsDbContext))]
    [Migration("20261207230000_OverlayRoomName")]
    public partial class OverlayRoomName : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "room_name",
                table: "room_overlays",
                type: "character varying(40)",
                maxLength: 40,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "room_name",
                table: "room_overlays");
        }
    }
}
