using System.Globalization;

namespace Pspsps.Application.Rooms;

/// <summary>A short name for the published looks as they are: another whenever one is added, changed or taken away.</summary>
public static class LooksVersion
{
    public static string Of(IReadOnlyCollection<DateTimeOffset> updated)
    {
        ArgumentNullException.ThrowIfNull(updated);
        return updated.Count == 0 ? string.Empty : string.Create(CultureInfo.InvariantCulture, $"{updated.Count}-{updated.Max().UtcTicks:x}");
    }
}
