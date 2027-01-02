using Microsoft.EntityFrameworkCore;
using Pspsps.Domain.Foraging;
using Pspsps.Domain.Friends;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Moderation;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Runs;
using Pspsps.Domain.Safety;
using Pspsps.Domain.Weather;

namespace Pspsps.Application.Abstractions;

/// <summary>The columns the database works out itself, which the Domain doesn't have.</summary>
public static class PlayerColumns
{
    /// <summary>When a player was last seen, or made when that isn't known: what the admins' list of players is ordered by.</summary>
    public const string LastKnown = "LastKnown";
}

/// <summary>The database as the Application sees it; Infrastructure implements it with EF Core.</summary>
public interface IApplicationDbContext
{
    DbSet<Player> Players { get; }

    DbSet<Friendship> Friendships { get; }

    DbSet<Home> Homes { get; }

    /// <summary>Whose house stands on which plot of Cat Homes Lane.</summary>
    DbSet<LanePlot> LanePlots { get; }

    /// <summary>Players' bans, mutes and warnings (one row per player an admin has acted on).</summary>
    DbSet<PlayerModeration> Moderation { get; }

    /// <summary>The audit trail of what admins did.</summary>
    DbSet<ModerationEntry> ModerationEntries { get; }

    /// <summary>The networks (their keyed hash, and the address for the admins) each player played from in the last 7 days.</summary>
    DbSet<PlayerAddress> PlayerAddresses { get; }

    /// <summary>Banned networks, by keyed hash.</summary>
    DbSet<AddressBan> AddressBans { get; }

    DbSet<Mute> Mutes { get; }

    /// <summary>What each DJ booth's room plays.</summary>
    DbSet<ClubMusic> ClubMusic { get; }

    DbSet<Report> Reports { get; }

    /// <summary>The mushroom patches each player picked, while they grow back for them.</summary>
    DbSet<MushroomPick> MushroomPicks { get; }

    /// <summary>Players' games under way as the server that timed them stopped, until the next takes them up.</summary>
    DbSet<KeptGame> KeptGames { get; }

    /// <summary>Every version of every room: a room is what its published version says.</summary>
    DbSet<RoomVersion> RoomVersions { get; }

    /// <summary>The seasonal and event changes to rooms.</summary>
    DbSet<RoomOverlayEntry> RoomOverlays { get; }

    DbSet<PropDesign> PropDesigns { get; }

    DbSet<RoomLookEntry> RoomLooks { get; }

    DbSet<RoomAuditEntry> RoomAudit { get; }

    DbSet<LookVariantEntry> LookVariants { get; }

    DbSet<PainterRecipeEntry> PainterRecipes { get; }

    DbSet<WildlifeRecipeEntry> WildlifeRecipes { get; }

    /// <summary>The admins' word on the season: one row.</summary>
    DbSet<SeasonSetting> SeasonSettings { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Runs <paramref name="work"/> in a transaction: its saves are kept together, or all dropped when it throws. The
    /// database may run it again after a dropped connection, so it must load what it changes itself, each time.
    /// </summary>
    Task InTransactionAsync(Func<CancellationToken, Task> work, CancellationToken cancellationToken = default);

    /// <summary>
    /// Holds these players' rows, and their moderation's, until the transaction ends: others can neither change them nor add
    /// what points at them.
    /// </summary>
    Task LockPlayersAsync(IReadOnlyList<Guid> playerIds, CancellationToken cancellationToken);

    /// <summary>Whether a save failed because a row with the same unique key is already there (another request won).</summary>
    bool IsUniqueViolation(DbUpdateException exception);

    /// <summary>
    /// Stops tracking the player, their logins and items, so their unsaved changes (refused by the database) aren't
    /// saved by the next save. Nothing else in the scope is touched.
    /// </summary>
    void Forget(Player player);

    /// <summary>Stops tracking the friendship, so its unsaved change (refused by the database) isn't saved by the next save.</summary>
    void Forget(Friendship friendship);

    /// <summary>Stops tracking the home and its furniture, so its unsaved changes (refused by the database) aren't saved.</summary>
    void Forget(Home home);

    /// <summary>Stops tracking the player's moderation and its new audit lines, so a refused change isn't saved.</summary>
    void Forget(PlayerModeration moderation);

    /// <summary>Stops tracking the network's ban and its new audit lines, so a refused change isn't saved.</summary>
    void Forget(AddressBan ban);

    /// <summary>Stops tracking the player's network, so a refused save of it isn't tried again.</summary>
    void Forget(PlayerAddress address);

    /// <summary>Stops tracking the mute, so its unsaved change (refused by the database) isn't saved by the next save.</summary>
    void Forget(Mute mute);

    /// <summary>Stops tracking the report and its lines, so its unsaved decision (refused by the database) isn't saved.</summary>
    void Forget(Report report);
}

