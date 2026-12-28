using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Pspsps.Domain.Rooms;

namespace Pspsps.Infrastructure.Persistence;

/// <summary>How a room's layout, and an overlay's props, are written into a <c>jsonb</c> column.</summary>
internal static class RoomJson
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public static ValueConverter<T?, string> NullableConverter<T>() where T : class =>
        new(value => JsonSerializer.Serialize(value, Options), json => JsonSerializer.Deserialize<T>(json, Options));

    public static ValueComparer<T?> NullableComparer<T>() where T : class =>
        new(
            (a, b) => JsonSerializer.Serialize(a, Options) == JsonSerializer.Serialize(b, Options),
            value => JsonSerializer.Serialize(value, Options).GetHashCode(StringComparison.Ordinal),
            value => value);

    public static ValueConverter<T, string> Converter<T>() where T : class =>
        new(value => JsonSerializer.Serialize(value, Options), json => JsonSerializer.Deserialize<T>(json, Options)!);

    /// <summary>Equal when written the same: a value is replaced, never changed in place.</summary>
    public static ValueComparer<T> Comparer<T>() where T : class =>
        new(
            (a, b) => JsonSerializer.Serialize(a, Options) == JsonSerializer.Serialize(b, Options),
            value => JsonSerializer.Serialize(value, Options).GetHashCode(StringComparison.Ordinal),
            value => value);

    private const string Place = "place";
    private const string Taken = "taken";
    private const string WasLive = "live";

    /// <summary>
    /// A version's overlays are one list, as they were when a draft could only bring them: an overlay with no place is one the draft
    /// brings, one that is "taken" goes when the draft is published, and one that was "live" went with the version. An empty list is a
    /// version that was live with none. (A pod from before reads any of it as a list of overlays, so a roll-out never stumbles on it.)
    /// </summary>
    public static ValueConverter<VersionOverlays?, string> OverlaysConverter() =>
        new(value => WriteOverlays(value!), json => ReadOverlays(json));

    private static string WriteOverlays(VersionOverlays overlays)
    {
        var list = new JsonArray();
        foreach (var (overlay, place) in overlays.Brings.Select(o => (o, (string?)null))
            .Concat(overlays.Takes.Select(o => (o, (string?)Taken))).Concat((overlays.Live ?? []).Select(o => (o, (string?)WasLive))))
        {
            var written = JsonSerializer.SerializeToNode(overlay, Options)!.AsObject();
            if (place is not null)
            {
                written[Place] = place;
            }

            list.Add(written);
        }

        return list.ToJsonString(Options);
    }

    private static VersionOverlays ReadOverlays(string json)
    {
        var list = JsonNode.Parse(json)!.AsArray().Select(node => (Place: node![Place]?.GetValue<string>(), Overlay: node.Deserialize<RoomOverlay>(Options)!)).ToList();
        IReadOnlyList<RoomOverlay> At(string? place) => [.. list.Where(entry => entry.Place == place).Select(entry => entry.Overlay)];
        return new VersionOverlays { Brings = At(null), Takes = At(Taken), Live = list.Count == 0 || At(WasLive).Count > 0 ? At(WasLive) : null };
    }
}
