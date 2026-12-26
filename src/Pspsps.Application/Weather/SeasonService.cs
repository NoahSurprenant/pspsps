using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Abstractions;
using Pspsps.Application.Moderation;
using Pspsps.Domain.Moderation;
using Pspsps.Domain.Weather;

namespace Pspsps.Application.Weather;

/// <summary>The admins' word on the season (<see cref="SeasonSetting"/>), kept in the database for every pod.</summary>
public interface ISeasonService
{
    /// <summary>What the admins say of the season now: automatic until one changes it.</summary>
    Task<SeasonOverride> GetAsync(CancellationToken cancellationToken);

    /// <summary>Holds the season at <paramref name="holding"/>, or gives it back to the calendar; admins only.</summary>
    Task SetAsync(Guid adminId, SeasonOverride holding, CancellationToken cancellationToken);
}

internal sealed class SeasonService(IApplicationDbContext db, IAdmins admins, TimeProvider time) : ISeasonService
{
    public async Task<SeasonOverride> GetAsync(CancellationToken cancellationToken) =>
        await db.SeasonSettings.AsNoTracking()
            .Where(s => s.Id == SeasonSetting.Key)
            .Select(s => (SeasonOverride?)s.Override)
            .FirstOrDefaultAsync(cancellationToken) ?? SeasonOverride.Automatic;

    public async Task SetAsync(Guid adminId, SeasonOverride holding, CancellationToken cancellationToken)
    {
        var by = Moderator.Of(adminId, admins.Current);
        var setting = await db.SeasonSettings.FirstOrDefaultAsync(s => s.Id == SeasonSetting.Key, cancellationToken);
        if (setting is null)
        {
            setting = SeasonSetting.CreateDefault();
            db.SeasonSettings.Add(setting);
        }

        setting.Change(by, holding, time.GetUtcNow());
        await db.SaveChangesAsync(cancellationToken);
    }
}
