using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Pspsps.Domain.Weather;

namespace Pspsps.Infrastructure.Persistence.Configurations;

internal sealed class SeasonSettingConfiguration : IEntityTypeConfiguration<SeasonSetting>
{
    public void Configure(EntityTypeBuilder<SeasonSetting> builder)
    {
        // One row for the whole game, there from the start: the calendar's season until an admin changes it.
        builder.ToTable("season_settings", t => t.HasCheckConstraint("ck_season_settings_one_row", "id = 1"));
        builder.HasKey(s => s.Id);
        builder.Property(s => s.Id).ValueGeneratedNever();
        builder.Property(s => s.Override).HasConversion<string>().HasMaxLength(16);
        builder.HasData(new { Id = SeasonSetting.Key, Override = SeasonOverride.Automatic });
    }
}
