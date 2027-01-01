using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Pspsps.Domain.Rooms;

namespace Pspsps.Infrastructure.Persistence.Configurations;

internal sealed class ClubMusicConfiguration : IEntityTypeConfiguration<ClubMusic>
{
    public void Configure(EntityTypeBuilder<ClubMusic> builder)
    {
        builder.ToTable("club_music");
        builder.HasKey(m => m.RoomKey);
        builder.Property(m => m.RoomKey).HasMaxLength(128);
        builder.Property(m => m.Track).HasMaxLength(32);
        builder.Property(m => m.Beat).HasMaxLength(32);
        builder.Property(m => m.Bass).HasMaxLength(32);
        builder.Property(m => m.Melody).HasMaxLength(32);
        builder.Ignore(m => m.IsMix);
    }
}
