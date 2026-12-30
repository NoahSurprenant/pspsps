using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;

namespace Pspsps.Infrastructure.Persistence.Configurations;

internal sealed class LanePlotConfiguration : IEntityTypeConfiguration<LanePlot>
{
    public void Configure(EntityTypeBuilder<LanePlot> builder)
    {
        // A plot has one owner, and a player one plot, whatever two pods decide at once.
        builder.ToTable("lane_plots");
        builder.HasKey(p => p.PlotId);
        builder.Property(p => p.PlotId).HasMaxLength(HomePlot.IdLength).ValueGeneratedNever();
        builder.HasIndex(p => p.OwnerId).IsUnique();
        // A player's plot goes with them.
        builder.HasOne<Player>().WithOne().HasForeignKey<LanePlot>(p => p.OwnerId).OnDelete(DeleteBehavior.Cascade);
    }
}
