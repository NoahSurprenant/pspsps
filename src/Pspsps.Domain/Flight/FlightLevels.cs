using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Pspsps.Domain.Flight;

/// <summary>How something in the way goes: out and back, across and away, or up and over.</summary>
public enum FlightMotion
{
    Sway,
    Pass,
    Hop,
}

/// <summary>
/// Something in the way: from (<paramref name="X"/>, <paramref name="Y"/>) it goes by (<paramref name="Dx"/>, <paramref name="Dy"/>)
/// in <paramref name="Every"/> ticks, then is away <paramref name="Rest"/> ticks; <paramref name="From"/> is how far into
/// that it starts. Its <paramref name="Kind"/> is only what the browser draws.
/// </summary>
public sealed record FlightThing(string Kind, int X, int Y, int R, int Dx, int Dy, FlightMotion Move, int Every, int Rest, int From);

/// <summary>
/// One level of Island Flight, in tenths of a metre, x to the right and y up: where it starts, its landing pad (from, to,
/// top), the ground's height from place to place, where that is the sea, its roofs and walls (from, to, top), rows of coins
/// (from x, y to x, y, how many, how far the row bends up), and the coins worth five, the fuel cans, the spare jetpacks and
/// the things in the way.
/// </summary>
public sealed record FlightLevel(
    string Id,
    int Length,
    IReadOnlyList<int> Start,
    IReadOnlyList<int> Pad,
    IReadOnlyList<IReadOnlyList<int>> Ground,
    IReadOnlyList<IReadOnlyList<int>> Water,
    IReadOnlyList<IReadOnlyList<int>> Solids,
    IReadOnlyList<IReadOnlyList<int>> Coins,
    IReadOnlyList<IReadOnlyList<int>> Gems,
    IReadOnlyList<IReadOnlyList<int>> Cans,
    IReadOnlyList<IReadOnlyList<int>> Spares,
    IReadOnlyList<FlightThing> Things);

/// <summary>The five levels, once round the island from the Beacon and back: FlightLevels.json, the same as the browser's (client/src/flightLevels.ts).</summary>
public static class FlightLevels
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) } };

    public static IReadOnlyList<FlightLevel> All { get; } = Load();

    private static FlightLevel[] Load()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("FlightLevels.json")
            ?? throw new InvalidOperationException("FlightLevels.json is not embedded.");
        return JsonSerializer.Deserialize<FlightLevel[]>(stream, Json) ?? [];
    }
}
