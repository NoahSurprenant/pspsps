using System.Reflection;
using System.Text.Json;

namespace Pspsps.Domain.Rooms;

/// <summary>
/// A landmark on the island map. A place with no room yet is shown but cannot be entered, and only such a place has a
/// <see cref="Name"/> of its own: a place with a room is called what the room is called, so there is one list of names.
/// </summary>
public sealed record MapPlace(string Id, string? Name, string Category, string Landmark, double X, double Z, string? Room, string Blurb)
{
    /// <summary>What the map calls the place: what <paramref name="nameOfRoom"/> says its room is called, or its own name when it has no room.</summary>
    public string NameBy(Func<string, string?> nameOfRoom)
    {
        ArgumentNullException.ThrowIfNull(nameOfRoom);
        return (Room is null ? null : nameOfRoom(Room)) ?? Name ?? Id;
    }
}

/// <summary>The island the cats live on, read from IslandMap.json: the outdoor places only, never a building's inside.</summary>
public static class IslandMap
{
    public static readonly IReadOnlyList<string> Categories = ["places", "games", "shops", "pets"];

    /// <summary>Metres from the island's centre to its shore, east-west and north-south.</summary>
    public const double HalfWidth = 46;
    public const double HalfDepth = 42;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static IReadOnlyList<MapPlace> Places { get; } = Load();

    private static MapPlace[] Load()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("IslandMap.json")
            ?? throw new InvalidOperationException("IslandMap.json is not embedded.");
        return JsonSerializer.Deserialize<MapPlace[]>(stream, Json) ?? [];
    }
}
