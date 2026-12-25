using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Pspsps.Infrastructure.Migrations;

/// <inheritdoc />
public partial class _20261225124518_PetFrogs : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<TimeSpan>(
            name: "pets_carried",
            table: "players",
            type: "interval",
            nullable: false,
            defaultValue: new TimeSpan(0, 0, 0, 0, 0));

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "pets_counted_from",
            table: "players",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "pets_seen_at",
            table: "players",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<Guid>(
            name: "walking_pet_id",
            table: "players",
            type: "uuid",
            nullable: true);

        migrationBuilder.CreateTable(
            name: "pet_supplies",
            columns: table => new
            {
                item_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                player_id = table.Column<Guid>(type: "uuid", nullable: false),
                count = table.Column<int>(type: "integer", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_pet_supplies", x => new { x.player_id, x.item_id });
                table.CheckConstraint("ck_pet_supplies_count", "count BETWEEN 1 AND 100");
                table.ForeignKey(
                    name: "fk_pet_supplies_players_player_id",
                    column: x => x.player_id,
                    principalTable: "players",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "pets",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                colour = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                name = table.Column<string>(type: "character varying(12)", maxLength: 12, nullable: false),
                adopted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                food = table.Column<int>(type: "integer", nullable: false),
                play = table.Column<int>(type: "integer", nullable: false),
                rest = table.Column<int>(type: "integer", nullable: false),
                clean = table.Column<int>(type: "integer", nullable: false),
                version = table.Column<int>(type: "integer", nullable: false),
                player_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_pets", x => x.id);
                table.CheckConstraint("ck_pets_clean", "clean BETWEEN 0 AND 100");
                table.CheckConstraint("ck_pets_food", "food BETWEEN 0 AND 100");
                table.CheckConstraint("ck_pets_play", "play BETWEEN 0 AND 100");
                table.CheckConstraint("ck_pets_rest", "rest BETWEEN 0 AND 100");
                table.ForeignKey(
                    name: "fk_pets_players_player_id",
                    column: x => x.player_id,
                    principalTable: "players",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "ix_pets_player_id",
            table: "pets",
            column: "player_id");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "pet_supplies");

        migrationBuilder.DropTable(
            name: "pets");

        migrationBuilder.DropColumn(
            name: "pets_carried",
            table: "players");

        migrationBuilder.DropColumn(
            name: "pets_counted_from",
            table: "players");

        migrationBuilder.DropColumn(
            name: "pets_seen_at",
            table: "players");

        migrationBuilder.DropColumn(
            name: "walking_pet_id",
            table: "players");
    }
}
