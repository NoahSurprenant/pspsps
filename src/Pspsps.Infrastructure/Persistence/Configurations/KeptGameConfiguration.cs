using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Pspsps.Domain.Players;
using Pspsps.Domain.Runs;

namespace Pspsps.Infrastructure.Persistence.Configurations;

internal sealed class KeptGameConfiguration : IEntityTypeConfiguration<KeptGame>
{
    public void Configure(EntityTypeBuilder<KeptGame> builder)
    {
        // One of each kind of game a player.
        builder.HasKey(g => new { g.PlayerId, g.Kind });
        builder.Property(g => g.Kind).HasMaxLength(KeptGame.KindLength);

        // A player's games go with them.
        builder.HasOne<Player>().WithMany().HasForeignKey(g => g.PlayerId).OnDelete(DeleteBehavior.Cascade);
    }
}
