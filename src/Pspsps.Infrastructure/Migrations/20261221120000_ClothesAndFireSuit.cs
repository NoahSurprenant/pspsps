using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Pspsps.Infrastructure.Persistence;

#nullable disable

namespace Pspsps.Infrastructure.Migrations
{
    /// <summary>
    /// What a cat wears on its feet, body and face (new columns, nothing for everyone), and its points toward the fire suit,
    /// earned at Fire Stones: every game a cat won there before counts as a first place, so nobody loses what they played for.
    /// </summary>
    [DbContext(typeof(PspspsDbContext))]
    [Migration("20261221120000_ClothesAndFireSuit")]
    public partial class ClothesAndFireSuit : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "feet",
                table: "players",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "body",
                table: "players",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "face",
                table: "players",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "fire_suit_points",
                table: "players",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            // A win was a first place: 5 points of a piece each (Domain.Dojo.FireSuit.FirstPlace), up to the whole suit (400).
            migrationBuilder.Sql("UPDATE players SET fire_suit_points = LEAST(fire_wins * 5, 400) WHERE fire_wins > 0;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "fire_suit_points",
                table: "players");

            migrationBuilder.DropColumn(
                name: "face",
                table: "players");

            migrationBuilder.DropColumn(
                name: "body",
                table: "players");

            migrationBuilder.DropColumn(
                name: "feet",
                table: "players");
        }
    }
}
