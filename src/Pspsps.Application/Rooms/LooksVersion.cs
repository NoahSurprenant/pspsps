using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Abstractions;

namespace Pspsps.Application.Rooms;

/// <summary>A short name for a set of kept content as it is (all that rooms are drawn from): another whenever one of it is added, changed or taken away.</summary>
public static class LooksVersion
{
    /// <summary>
    /// When each thing the browser draws rooms from last changed, by what it is and its ID: the rooms' looks, the looks overlays name,
    /// the painter and wildlife recipes, and the prop designs. (An overlay itself comes to the browser with its room.) All of it is
    /// from the database, so every pod gives it the same name, however often it reads it.
    /// </summary>
    public static async Task<IReadOnlyList<(string Id, DateTimeOffset UpdatedAt)>> KeptAsync(IApplicationDbContext db, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(db);
        var looks = await db.RoomLooks.AsNoTracking().Select(l => new { l.Id, l.UpdatedAt }).ToListAsync(cancellationToken);
        var variants = await db.LookVariants.AsNoTracking().Select(v => new { v.Id, v.UpdatedAt }).ToListAsync(cancellationToken);
        var painters = await db.PainterRecipes.AsNoTracking().Select(r => new { r.Id, r.UpdatedAt }).ToListAsync(cancellationToken);
        var wildlife = await db.WildlifeRecipes.AsNoTracking().Select(r => new { r.Id, r.UpdatedAt }).ToListAsync(cancellationToken);
        var designs = await db.PropDesigns.AsNoTracking().Select(d => new { d.Kind, d.UpdatedAt }).ToListAsync(cancellationToken);
        return
        [
            .. looks.Select(l => ($"look {l.Id}", l.UpdatedAt)), .. variants.Select(v => ($"variant {v.Id}", v.UpdatedAt)),
            .. painters.Select(r => ($"painter {r.Id}", r.UpdatedAt)), .. wildlife.Select(r => ($"wildlife {r.Id}", r.UpdatedAt)),
            .. designs.Select(d => ($"design {d.Kind}", d.UpdatedAt)),
        ];
    }

    public static string Of(IEnumerable<(string Id, DateTimeOffset UpdatedAt)> kept)
    {
        ArgumentNullException.ThrowIfNull(kept);
        // Every one's time, not the latest: another pod's clock may be a little behind.
        var lines = kept.OrderBy(one => one.Id, StringComparer.Ordinal).Select(one => string.Create(CultureInfo.InvariantCulture, $"{one.Id} {one.UpdatedAt.UtcTicks}")).ToList();
        return lines.Count == 0 ? string.Empty : Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\n', lines))).AsSpan(0, 8));
    }
}
