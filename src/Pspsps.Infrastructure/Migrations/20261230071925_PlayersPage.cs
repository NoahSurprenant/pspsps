using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Pspsps.Infrastructure.Migrations;

/// <inheritdoc />
public partial class _20261230071925_PlayersPage : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "last_seen",
            table: "players",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "email",
            table: "player_logins",
            type: "character varying(254)",
            maxLength: 254,
            nullable: true);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "last_used",
            table: "player_logins",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "linked_at",
            table: "player_logins",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "name",
            table: "player_logins",
            type: "character varying(254)",
            maxLength: 254,
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "address",
            table: "player_addresses",
            type: "character varying(45)",
            maxLength: 45,
            nullable: true);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "first_seen",
            table: "player_addresses",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "is_local",
            table: "player_addresses",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "last_known",
            table: "players",
            type: "timestamp with time zone",
            nullable: false,
            computedColumnSql: "COALESCE(last_seen, created_at)",
            stored: true);

        migrationBuilder.CreateIndex(
            name: "ix_players_last_known_id",
            table: "players",
            columns: new[] { "last_known", "id" });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "ix_players_last_known_id",
            table: "players");

        migrationBuilder.DropColumn(
            name: "last_known",
            table: "players");

        migrationBuilder.DropColumn(
            name: "last_seen",
            table: "players");

        migrationBuilder.DropColumn(
            name: "email",
            table: "player_logins");

        migrationBuilder.DropColumn(
            name: "last_used",
            table: "player_logins");

        migrationBuilder.DropColumn(
            name: "linked_at",
            table: "player_logins");

        migrationBuilder.DropColumn(
            name: "name",
            table: "player_logins");

        migrationBuilder.DropColumn(
            name: "address",
            table: "player_addresses");

        migrationBuilder.DropColumn(
            name: "first_seen",
            table: "player_addresses");

        migrationBuilder.DropColumn(
            name: "is_local",
            table: "player_addresses");
    }
}
