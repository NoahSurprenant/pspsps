using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Pspsps.Domain.Dojo;
using Pspsps.Infrastructure.Persistence;

namespace Pspsps.Integration.Test;

/// <summary>
/// The migration from suit points out of 400 (100 a piece) to experience with a threshold per piece, in new columns, on a
/// database of its own with cats part way along both suits.
/// </summary>
public sealed class SuitExperienceMigrationTests
{
    private const string Before = "20261220053429_SnowTrack";
    // The migrations after it drop the old columns, so these tests stop here to read them.
    private const string After = "20261220100206_SuitExperience";

    // Old points (out of 400) and wins at Cascade Run, and the experience each suit has after.
    private static readonly (int Old, int WaterWins, int Fire, int Water)[] Cases =
    [
        (0, 0, 0, 0),
        (5, 0, 2, 7),
        (99, 0, 24, 127),
        (100, 0, 25, 128),
        (115, 0, 33, 186),
        (250, 0, 125, 1024),
        (399, 0, 324, 3564),
        (400, 0, 325, 3584),
        (115, 23, 33, 186),
        (400, 95, 325, 3584),
    ];

    [Test]
    public async Task EveryCatKeepsItsPieces_AndAtLeastItsShareOfTheNextPiecesBar_WhateverItsWins()
    {
        await using var db = Database("suit_experience_cases_");
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(Before);
        var ids = Cases.Select(_ => Guid.NewGuid()).ToList();
        for (var i = 0; i < Cases.Length; i++)
        {
            var (id, old, wins) = (ids[i], Cases[i].Old, Cases[i].WaterWins);
            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO players (id, display_name, fur_color, coins, is_guest, created_at, outfit_version, duel_wins, is_ninja, fire_wins, fire_suit_points, water_wins, water_suit_points)
                VALUES ({id}, 'Cat', 'Grey', 0, true, now(), 0, 0, true, 1, {old}, {wins}, {old})
                """);
        }

        await migrator.MigrateAsync(After);
        var players = await Rows(db);

        Assert.Multiple(() =>
        {
            for (var i = 0; i < Cases.Length; i++)
            {
                var (old, wins, fire, water) = Cases[i];
                var player = players[ids[i]];
                Assert.That((player.FireXp, player.WaterXp), Is.EqualTo((fire, water)), $"{old} points, {wins} wins");
                Assert.That((player.Fire, player.Water), Is.EqualTo((old, old)), "the old columns stay as they were, for pods from before");
            }

            Assert.That(WaterSuit.Of(players[ids[2]].WaterXp).Percent, Is.EqualTo(99), "99% of the water sandals' bar stays 99%");
            Assert.That(FireSuit.Of(players[ids[2]].FireXp).Percent, Is.EqualTo(96), "the fire sandals' bar is 25 long: 24 is as near as it gets");
        });
        await db.Database.EnsureDeletedAsync();
    }

    [Test]
    public async Task ForEveryOldValue_NoCatGainsOrLosesAPiece_NorMoreThanABitOfItsBar()
    {
        await using var db = Database("suit_experience_every_");
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(Before);

        // One cat for each old value 0 to 400, its value kept in its coins to compare after.
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO players (id, display_name, fur_color, coins, is_guest, created_at, outfit_version, duel_wins, is_ninja, fire_wins, fire_suit_points, water_wins, water_suit_points)
            SELECT gen_random_uuid(), 'Cat', 'Grey', old, true, now(), 0, 0, true, 0, old, old, old FROM generate_series(0, 400) AS old
            """);

        await migrator.MigrateAsync(After);
        var players = (await Rows(db)).Values.Select(r => new { Old = r.Coins, Fire = r.FireXp, Water = r.WaterXp }).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(players, Has.Count.EqualTo(401));
            foreach (var cat in players)
            {
                var (pieces, bar) = (Math.Min(4, cat.Old / 100), cat.Old >= 400 ? 100 : cat.Old % 100);
                var (fire, water) = (FireSuit.Of(cat.Fire), WaterSuit.Of(cat.Water));
                Assert.That((fire.Earned.Count, water.Earned.Count), Is.EqualTo((pieces, pieces)), $"{cat.Old}: the same pieces, none gained");
                Assert.That(water.Percent, Is.GreaterThanOrEqualTo(bar), $"{cat.Old}: no less of the water bar");
                Assert.That(fire.Percent, Is.InRange(bar - 3, bar + 4), $"{cat.Old}: about the fire bar (its pieces are 25 to 150 long)");
            }
        });
        await db.Database.EnsureDeletedAsync();
    }

    [Test]
    public async Task Down_DropsTheExperience_AndLeavesTheOldPointsAsTheyWere()
    {
        await using var db = Database("suit_experience_down_");
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(Before);
        var cat = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO players (id, display_name, fur_color, coins, is_guest, created_at, outfit_version, duel_wins, is_ninja, fire_wins, fire_suit_points, water_wins, water_suit_points)
            VALUES ({cat}, 'Cat', 'Grey', 0, true, now(), 0, 0, true, 3, 115, 7, 250)
            """);

        await migrator.MigrateAsync(After);
        await migrator.MigrateAsync(Before);
        var columns = await db.Database
            .SqlQuery<string>($"SELECT column_name AS \"Value\" FROM information_schema.columns WHERE table_name = 'players' AND column_name LIKE '%suit%'")
            .ToListAsync();
        var old = await db.Database
            .SqlQuery<int>($"SELECT fire_suit_points * 1000 + water_suit_points AS \"Value\" FROM players WHERE id = {cat}")
            .SingleAsync();

        Assert.Multiple(() =>
        {
            Assert.That(old, Is.EqualTo(115 * 1000 + 250), "the old points as they were");
            Assert.That(columns, Is.EquivalentTo(new[] { "fire_suit_points", "water_suit_points" }), "the experience columns are gone");
        });
        await db.Database.EnsureDeletedAsync();
    }

    private static PspspsDbContext Database(string prefix)
    {
        var connection = new NpgsqlConnectionStringBuilder(PostgresFixture.ConnectionString)
        {
            Database = prefix + Guid.NewGuid().ToString("N"),
        }.ConnectionString;
        return new PspspsDbContext(new DbContextOptionsBuilder<PspspsDbContext>()
            .UseNpgsql(connection)
            .UseSnakeCaseNamingConvention()
            .Options);
    }

    // The rows as the migration left them, by raw SQL: the model has no old columns any more.
    private static async Task<Dictionary<Guid, Row>> Rows(PspspsDbContext db)
    {
        var rows = await db.Database
            .SqlQuery<Row>($"SELECT id AS \"Id\", coins AS \"Coins\", fire_suit_points AS \"Fire\", water_suit_points AS \"Water\", fire_suit_xp AS \"FireXp\", water_suit_xp AS \"WaterXp\" FROM players")
            .ToListAsync();
        return rows.ToDictionary(r => r.Id);
    }

    private sealed record Row(Guid Id, int Coins, int Fire, int Water, int FireXp, int WaterXp);
}
