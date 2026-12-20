using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Pspsps.Infrastructure.Migrations;

/// <inheritdoc />
public partial class _20261220100206_SuitExperience : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<int>(
            name: "fire_suit_xp",
            table: "players",
            type: "integer",
            nullable: false,
            defaultValue: 0);

        migrationBuilder.AddColumn<int>(
            name: "water_suit_xp",
            table: "players",
            type: "integer",
            nullable: false,
            defaultValue: 0);

        // The suits' points out of 400 (100 a piece) as experience with a threshold per piece (fire 25, 75, 175, 325;
        // water 128, 512, 1536, 3584): the threshold of the pieces owned, and the share of the next piece's span its bar
        // had, rounded up so no bar shows less than it did, but short of the next piece: no cat gains or loses a piece.
        // fire_suit_points and water_suit_points stay as they were, for servers from before this while they still run.
        migrationBuilder.Sql("""
            UPDATE players SET
                fire_suit_xp = CASE
                    WHEN fire_suit_points >= 400 THEN 325
                    WHEN fire_suit_points >= 300 THEN 175 + LEAST(CEIL((fire_suit_points - 300) * 150 / 100.0)::integer, 149)
                    WHEN fire_suit_points >= 200 THEN 75 + LEAST(CEIL((fire_suit_points - 200) * 100 / 100.0)::integer, 99)
                    WHEN fire_suit_points >= 100 THEN 25 + LEAST(CEIL((fire_suit_points - 100) * 50 / 100.0)::integer, 49)
                    WHEN fire_suit_points > 0 THEN LEAST(CEIL(fire_suit_points * 25 / 100.0)::integer, 24)
                    ELSE 0
                END,
                water_suit_xp = CASE
                    WHEN water_suit_points >= 400 THEN 3584
                    WHEN water_suit_points >= 300 THEN 1536 + LEAST(CEIL((water_suit_points - 300) * 2048 / 100.0)::integer, 2047)
                    WHEN water_suit_points >= 200 THEN 512 + LEAST(CEIL((water_suit_points - 200) * 1024 / 100.0)::integer, 1023)
                    WHEN water_suit_points >= 100 THEN 128 + LEAST(CEIL((water_suit_points - 100) * 384 / 100.0)::integer, 383)
                    WHEN water_suit_points > 0 THEN LEAST(CEIL(water_suit_points * 128 / 100.0)::integer, 127)
                    ELSE 0
                END
            WHERE fire_suit_points > 0 OR water_suit_points > 0;
            """);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "fire_suit_xp",
            table: "players");

        migrationBuilder.DropColumn(
            name: "water_suit_xp",
            table: "players");
    }
}
