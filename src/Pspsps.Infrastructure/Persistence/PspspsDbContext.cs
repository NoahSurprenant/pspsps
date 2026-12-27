using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Npgsql;
using Pspsps.Application.Abstractions;
using Pspsps.Domain.Foraging;
using Pspsps.Domain.Friends;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Moderation;
using Pspsps.Domain.Pets;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Safety;
using Pspsps.Domain.Weather;

namespace Pspsps.Infrastructure.Persistence;

public sealed class PspspsDbContext(DbContextOptions<PspspsDbContext> options)
    : DbContext(options), IApplicationDbContext, IDataProtectionKeyContext
{
    public DbSet<Player> Players => Set<Player>();

    public DbSet<Friendship> Friendships => Set<Friendship>();

    public DbSet<Home> Homes => Set<Home>();

    public DbSet<PlayerModeration> Moderation => Set<PlayerModeration>();

    public DbSet<ModerationEntry> ModerationEntries => Set<ModerationEntry>();

    public DbSet<PlayerAddress> PlayerAddresses => Set<PlayerAddress>();

    public DbSet<AddressBan> AddressBans => Set<AddressBan>();

    public DbSet<Mute> Mutes => Set<Mute>();

    public DbSet<Report> Reports => Set<Report>();

    public DbSet<MushroomPick> MushroomPicks => Set<MushroomPick>();

    public DbSet<RoomVersion> RoomVersions => Set<RoomVersion>();

    public DbSet<RoomOverlayEntry> RoomOverlays => Set<RoomOverlayEntry>();

    public DbSet<PropDesign> PropDesigns => Set<PropDesign>();

    public DbSet<RoomLookEntry> RoomLooks => Set<RoomLookEntry>();

    public DbSet<RoomAuditEntry> RoomAudit => Set<RoomAuditEntry>();

    public DbSet<LookVariantEntry> LookVariants => Set<LookVariantEntry>();

    public DbSet<PainterRecipeEntry> PainterRecipes => Set<PainterRecipeEntry>();

    public DbSet<WildlifeRecipeEntry> WildlifeRecipes => Set<WildlifeRecipeEntry>();

    public DbSet<SeasonSetting> SeasonSettings => Set<SeasonSetting>();

    /// <summary>The ASP.NET Core key ring, shared by every server pod so a sign-in cookie works on all of them.</summary>
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    public Task InTransactionAsync(Func<CancellationToken, Task> work, CancellationToken cancellationToken = default) =>
        Database.CreateExecutionStrategy().ExecuteAsync(async ct =>
        {
            ChangeTracker.Clear();
            await using var transaction = await Database.BeginTransactionAsync(ct);
            await work(ct);
            await transaction.CommitAsync(ct);
        }, cancellationToken);

    public bool IsUniqueViolation(DbUpdateException exception) =>
        exception?.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };

    public void Forget(Player player)
    {
        ArgumentNullException.ThrowIfNull(player);
        // Copies: detaching an added login or item takes it out of the player's list.
        foreach (var login in player.Logins.ToList())
        {
            Entry(login).State = EntityState.Detached;
        }

        foreach (var item in player.Items.ToList())
        {
            Entry(item).State = EntityState.Detached;
        }

        // Its pets and their food, and any food eaten up (no longer in its list, but still tracked to be deleted).
        foreach (var entry in ChangeTracker.Entries().Where(e => e.Entity is Pet or PetSupply).ToList())
        {
            entry.State = EntityState.Detached;
        }

        Entry(player).State = EntityState.Detached;
    }

    public void Forget(Friendship friendship)
    {
        ArgumentNullException.ThrowIfNull(friendship);
        Entry(friendship).State = EntityState.Detached;
    }

    public void Forget(Home home)
    {
        ArgumentNullException.ThrowIfNull(home);
        // A copy, as for a player's items. A piece put away (deleted) isn't in the list: detached with the rest below.
        foreach (var piece in home.Furniture.ToList())
        {
            Entry(piece).State = EntityState.Detached;
        }

        foreach (var removed in ChangeTracker.Entries<PlacedFurniture>().Where(e => e.State == EntityState.Deleted).ToList())
        {
            removed.State = EntityState.Detached;
        }

        Entry(home).State = EntityState.Detached;
    }

    public void Forget(PlayerModeration moderation)
    {
        ArgumentNullException.ThrowIfNull(moderation);
        // A copy: the lines it added are in its list, and nothing else of it is loaded.
        foreach (var entry in moderation.Entries.ToList())
        {
            Entry(entry).State = EntityState.Detached;
        }

        Entry(moderation).State = EntityState.Detached;
    }

    public void Forget(AddressBan ban)
    {
        ArgumentNullException.ThrowIfNull(ban);
        // Its new audit lines are tracked apart (added to ModerationEntries), not through it.
        foreach (var entry in ban.Entries)
        {
            Entry(entry).State = EntityState.Detached;
        }

        Entry(ban).State = EntityState.Detached;
    }

    public void Forget(PlayerAddress address)
    {
        ArgumentNullException.ThrowIfNull(address);
        Entry(address).State = EntityState.Detached;
    }

    public void Forget(Mute mute)
    {
        ArgumentNullException.ThrowIfNull(mute);
        Entry(mute).State = EntityState.Detached;
    }

    public void Forget(Report report)
    {
        ArgumentNullException.ThrowIfNull(report);
        foreach (var line in report.Context.ToList())
        {
            Entry(line).State = EntityState.Detached;
        }

        Entry(report).State = EntityState.Detached;
    }

    // The model stops mapping fire_suit_points and water_suit_points one release before a migration drops them (servers still
    // running the old model need the columns), so for now the snapshot has two columns the model has not. Delete this with
    // that migration; MigrationTargetModelTests keeps every other difference an error.
    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder) =>
        optionsBuilder.ConfigureWarnings(w => w.Ignore(RelationalEventId.PendingModelChangesWarning));

    protected override void OnModelCreating(ModelBuilder modelBuilder) =>
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(PspspsDbContext).Assembly);
}
