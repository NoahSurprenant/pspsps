using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Pspsps.Domain.Pets;
using Pspsps.Domain.Players;

namespace Pspsps.Infrastructure.Persistence.Configurations;

internal sealed class PlayerConfiguration : IEntityTypeConfiguration<Player>
{
    /// <summary>The longest shop item ID the database keeps.</summary>
    private const int ItemIdLength = 32;

    private const string LastKnown = Application.Abstractions.PlayerColumns.LastKnown;

    public void Configure(EntityTypeBuilder<Player> builder)
    {
        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).ValueGeneratedNever();
        builder.Property(p => p.DisplayName).HasMaxLength(DisplayNameRules.MaxLength);
        builder.Property(p => p.FurColor).HasConversion<string>().HasMaxLength(16);
        // A concurrency token: a purchase decided on the coins it read is refused (and tried again) when they changed
        // meanwhile (another purchase, a catch), never saved over them. Catches add in one statement and don't check it.
        builder.Property(p => p.Coins).IsConcurrencyToken();
        builder.Property(p => p.Hat).HasMaxLength(ItemIdLength);
        builder.Property(p => p.Collar).HasMaxLength(ItemIdLength);
        builder.Property(p => p.Feet).HasMaxLength(ItemIdLength);
        builder.Property(p => p.Body).HasMaxLength(ItemIdLength);
        builder.Property(p => p.Face).HasMaxLength(ItemIdLength);
        builder.Property(p => p.Hand).HasMaxLength(ItemIdLength);
        // A concurrency token too: two changes of outfit at once are counted one after the other, never both as the same
        // version (a room keeps the newer of two by it).
        builder.Property(p => p.OutfitVersion).IsConcurrencyToken();
        // And when the walked frog last dug: two tabs digging at once find one thing, the other tab told to wait.
        builder.Property(p => p.PetDugAt).IsConcurrencyToken();
        // The fire and water suits' old points columns (fire_suit_points, water_suit_points) are no longer mapped: nothing reads
        // or writes them (the columns keep their default of 0). The next change drops them, once no server maps them.
        // The admins' list of players, newest seen first: a cat not seen since that was kept counts from when it was made. A
        // column of the database's own, so the list is read in order from its index whichever server wrote the row.
        builder.Property<DateTimeOffset>(LastKnown).HasComputedColumnSql("COALESCE(last_seen, created_at)", stored: true);
        builder.HasIndex(LastKnown, nameof(Player.Id));
        // The list's other orders, each read from its index too.
        builder.HasIndex(nameof(Player.CreatedAt), nameof(Player.Id));
        builder.HasIndex(nameof(Player.DisplayName), nameof(Player.Id));
        builder.HasIndex(nameof(Player.Coins), nameof(Player.Id));
        // Whatever the code above does, coins never go below zero.
        builder.ToTable(t => t.HasCheckConstraint("ck_players_coins_not_negative", "coins >= 0"));

        builder.OwnsMany(p => p.Logins, login =>
        {
            login.ToTable("player_logins");
            login.WithOwner().HasForeignKey("PlayerId");
            login.HasKey(l => new { l.Provider, l.ProviderKey });
            login.Property(l => l.Provider).HasConversion<string>().HasMaxLength(16);
            login.Property(l => l.ProviderKey).HasMaxLength(128);
            login.Property(l => l.Name).HasMaxLength(PlayerLogin.MaxNameLength);
            login.Property(l => l.Email).HasMaxLength(PlayerLogin.MaxNameLength);
            // One login per provider per cat, also when two links race past the rule on Player.LinkLogin.
            login.HasIndex("PlayerId", nameof(PlayerLogin.Provider)).IsUnique();
        });
        builder.Navigation(p => p.Logins).HasField("_logins").UsePropertyAccessMode(PropertyAccessMode.Field);

        builder.OwnsMany(p => p.Items, item =>
        {
            // Something a player has, they have at least one of.
            item.ToTable("player_items", t => t.HasCheckConstraint("ck_player_items_count_positive", "count >= 1"));
            item.WithOwner().HasForeignKey("PlayerId");
            // One row of each per cat (furniture counts how many), also when two tabs buy the same thing at once.
            item.HasKey("PlayerId", nameof(OwnedItem.ItemId));
            item.Property(i => i.ItemId).HasMaxLength(ItemIdLength);
        });
        builder.Navigation(p => p.Items).HasField("_items").UsePropertyAccessMode(PropertyAccessMode.Field);

        // The pet out on a walk, the pets the home shows: worked out from the pets.
        builder.Ignore(p => p.WalkedPet);
        builder.Ignore(p => p.PetsShownAtHome);
        builder.OwnsMany(p => p.Pets, pet =>
        {
            // Every need between 0 and 100, whatever the code does.
            pet.ToTable("pets", t =>
            {
                t.HasCheckConstraint("ck_pets_food", "food BETWEEN 0 AND 100");
                t.HasCheckConstraint("ck_pets_play", "play BETWEEN 0 AND 100");
                t.HasCheckConstraint("ck_pets_rest", "rest BETWEEN 0 AND 100");
                t.HasCheckConstraint("ck_pets_clean", "clean BETWEEN 0 AND 100");
            });
            pet.WithOwner().HasForeignKey("PlayerId");
            pet.HasKey(x => x.Id);
            pet.Property(x => x.Id).ValueGeneratedNever();
            pet.Property(x => x.Colour).HasConversion<string>().HasMaxLength(16);
            pet.Property(x => x.Name).HasMaxLength(PetCare.MaxNameLength);
            pet.Property(x => x.Hat).HasMaxLength(32);
            pet.Ignore(x => x.Needs);
            // A concurrency token: care, food and the clock changing a frog at once are made one after the other.
            pet.Property(x => x.Version).IsConcurrencyToken();
        });
        builder.Navigation(p => p.Pets).HasField("_pets").UsePropertyAccessMode(PropertyAccessMode.Field);

        builder.OwnsMany(p => p.PetSupplies, supply =>
        {
            // Something a cat has for its pets, it has at least one of, and at most as many as it may keep.
            supply.ToTable("pet_supplies", t => t.HasCheckConstraint("ck_pet_supplies_count", "count BETWEEN 1 AND 100"));
            supply.WithOwner().HasForeignKey("PlayerId");
            supply.HasKey("PlayerId", nameof(PetSupply.ItemId));
            supply.Property(x => x.ItemId).HasMaxLength(ItemIdLength);
            // A concurrency token: two tabs feeding the last apple at once feed it once; the other is decided again.
            supply.Property(x => x.Count).IsConcurrencyToken();
        });
        builder.Navigation(p => p.PetSupplies).HasField("_petSupplies").UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}
