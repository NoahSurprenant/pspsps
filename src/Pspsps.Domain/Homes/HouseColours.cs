namespace Pspsps.Domain.Homes;

/// <summary>Colours that go together: a house's walls, roof, door and trim.</summary>
public sealed record HousePaint(string Walls, string Roof, string Door, string Trim);

/// <summary>
/// The colours a house may be painted, by name: free to all, and few enough that any mix is pleasant. What each name looks like
/// is the browser's (client/src/housePaint.ts), which has the same names (HouseNamesTests holds the two equal).
/// </summary>
public static class HouseColours
{
    public static IReadOnlyList<string> Walls { get; } =
        ["honey", "mint", "rose", "sky", "lilac", "cocoa", "cream", "kraft", "ivory", "sand"];

    public static IReadOnlyList<string> Roofs { get; } =
        ["brick", "teal", "berry", "blue", "purple", "brown", "tomato", "pink", "slate", "moss"];

    public static IReadOnlyList<string> Doors { get; } =
        ["teal", "orange", "violet", "gold", "pink", "green", "brown", "blue", "red", "rust"];

    public static IReadOnlyList<string> Trims { get; } = ["cream", "white", "sand", "gold"];

    /// <summary>The ready sets, by name: one tap paints the whole house. A house never painted wears one of them.</summary>
    public static IReadOnlyDictionary<string, HousePaint> Sets { get; } = new Dictionary<string, HousePaint>(StringComparer.Ordinal)
    {
        ["honey"] = new("honey", "brick", "teal", "cream"),
        ["mint"] = new("mint", "teal", "orange", "cream"),
        ["berry"] = new("rose", "berry", "violet", "cream"),
        ["sky"] = new("sky", "blue", "gold", "white"),
        ["plum"] = new("lilac", "purple", "pink", "cream"),
        ["cocoa"] = new("cocoa", "brown", "green", "sand"),
        ["tomato"] = new("cream", "tomato", "brown", "cream"),
        ["kraft"] = new("kraft", "pink", "blue", "sand"),
        ["slate"] = new("ivory", "slate", "red", "gold"),
        ["moss"] = new("sand", "moss", "rust", "cream"),
    };
}
