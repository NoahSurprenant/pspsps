using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Pspsps.Application.Rooms;

/// <summary>A short name for a set of kept content as it is (the published looks): another whenever one is added, changed or taken away.</summary>
public static class LooksVersion
{
    public static string Of(IEnumerable<(string Id, DateTimeOffset UpdatedAt)> kept)
    {
        ArgumentNullException.ThrowIfNull(kept);
        // Every one's time, not the latest: another pod's clock may be a little behind.
        var lines = kept.OrderBy(one => one.Id, StringComparer.Ordinal).Select(one => string.Create(CultureInfo.InvariantCulture, $"{one.Id} {one.UpdatedAt.UtcTicks}")).ToList();
        return lines.Count == 0 ? string.Empty : Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\n', lines))).AsSpan(0, 8));
    }
}
