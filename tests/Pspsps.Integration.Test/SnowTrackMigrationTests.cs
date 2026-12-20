using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Pspsps.Domain.Dojo;
using Pspsps.Infrastructure.Persistence;

namespace Pspsps.Integration.Test;

/// <summary>The snow track's migration, on a database of its own that had cats with games of Summit Siege won before.</summary>
public sealed class SnowTrackMigrationTests
{
    [Test]
    public async Task EverySummitSiegeWinBefore_CountsAsAGameWithEveryRoundCleared_UpToTheTop_AtTheLevelItReaches()
    {
        var connection = new NpgsqlConnectionStringBuilder(PostgresFixture.ConnectionString)
        {
            Database = "snow_track_migration_" + Guid.NewGuid().ToString("N"),
        }.ConnectionString;
        await using var db = new PspspsDbContext(new DbContextOptionsBuilder<PspspsDbContext>()
            .UseNpgsql(connection)
            .UseSnakeCaseNamingConvention()
            .Options);
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync("20261224120000_WaterGem");
        var (none, one, two, many, most) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO players (id, display_name, fur_color, coins, is_guest, created_at, outfit_version, duel_wins, is_ninja, fire_wins, fire_suit_points, water_wins, water_suit_points, snow_wins)
            VALUES ({none}, 'None', 'Grey', 0, true, now(), 0, 0, true, 0, 0, 7, 35, 0),
                   ({one}, 'One', 'Grey', 0, true, now(), 0, 0, true, 0, 0, 0, 0, 1),
                   ({two}, 'Two', 'Grey', 0, true, now(), 0, 0, true, 0, 0, 0, 0, 2),
                   ({many}, 'Many', 'Grey', 0, true, now(), 0, 0, true, 0, 0, 0, 0, 38),
                   ({most}, 'Most', 'Grey', 0, true, now(), 0, 0, true, 0, 0, 0, 0, 500)
            """);

        await migrator.MigrateAsync();
        var players = await db.Players.ToDictionaryAsync(p => p.Id);

        Assert.Multiple(() =>
        {
            Assert.That((players[none].SnowXp, players[none].SnowRank, players[none].HasSnowGem), Is.EqualTo((0, 0, false)));
            Assert.That((players[one].SnowXp, players[one].SnowRank), Is.EqualTo((600, 1)));
            Assert.That((players[two].SnowXp, players[two].SnowRank), Is.EqualTo((1200, 2)), "two wins: the sandals' level");
            Assert.That(players[two].Owns("snow-sandals") && !players[two].Owns("snow-coat"), Is.True);
            Assert.That((players[many].SnowXp, players[many].SnowRank, players[many].HasSnowGem), Is.EqualTo((22_800, 13, false)), "the gem's level; the gem comes on its next look");
            Assert.That((players[most].SnowXp, players[most].SnowRank), Is.EqualTo((SnowSuit.Full, SnowSuit.TopLevel)), "the top, no further");
            Assert.That(players.Values.Select(p => p.SnowRank), Is.EqualTo(players.Values.Select(p => SnowSuit.LevelOf(p.SnowXp))), "the level the domain gives");
            Assert.That(players[two].SnowWins, Is.EqualTo(2), "the wins stay as they were");
            Assert.That((players[none].WaterWins, players[none].WaterSuitXp), Is.EqualTo((7, 45)), "the water suit as it was: 35% of the sandals, 45 of their 128 (SuitExperience)");
        });
        await db.Database.EnsureDeletedAsync();
    }
}
