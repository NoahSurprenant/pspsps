using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Pspsps.Domain.Foraging;
using Pspsps.Domain.Players;

namespace Pspsps.Infrastructure.Persistence.Configurations;

internal sealed class MushroomPickConfiguration : IEntityTypeConfiguration<MushroomPick>
{
    public void Configure(EntityTypeBuilder<MushroomPick> builder)
    {
        // The player and the patch are the key: one record per patch a player picked, also when two tabs pick at once.
        builder.HasKey(p => new { p.PlayerId, p.RoomId, p.SpotX, p.SpotZ });
        builder.Property(p => p.RoomId).HasMaxLength(RoomOverlayConfiguration.IdLength);
        builder.Ignore(p => p.Patch);

        // A player's picks go with them.
        builder.HasOne<Player>().WithMany().HasForeignKey(p => p.PlayerId).OnDelete(DeleteBehavior.Cascade);
    }
}
