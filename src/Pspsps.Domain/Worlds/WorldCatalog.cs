namespace Pspsps.Domain.Worlds;

public static class WorldCatalog
{
    /// <summary>The admin-only world that plays each room's newest draft, published or not.</summary>
    public const string PreviewId = "preview";

    /// <summary>The worlds every player can join.</summary>
    public static IReadOnlyList<WorldDefinition> All { get; } =
    [
        new("tabby", "Tabby", Capacity: 300),
        new("calico", "Calico", Capacity: 300),
        new("siamese", "Siamese", Capacity: 300),
        new("sunny", "Sunny", Capacity: 300, Climate: WorldClimate.Sunny),
        new("rainy", "Rainy", Capacity: 300, Climate: WorldClimate.Rainy),
    ];

    public static WorldDefinition Preview { get; } = new(PreviewId, "Preview", Capacity: 30, AdminOnly: true);

    /// <summary>The climate of the world <paramref name="id"/>; the calendar's for one there isn't.</summary>
    public static WorldClimate ClimateOf(string id) => Find(id)?.Climate ?? WorldClimate.Calendar;

    /// <summary>Whether it is always summer in the world <paramref name="id"/> (<see cref="WorldDefinition"/>).</summary>
    public static bool IsAlwaysSummer(string id) => Find(id) is { AlwaysSummer: true };

    /// <summary>The world, an admin-only one included.</summary>
    public static WorldDefinition? Find(string id) => id == PreviewId ? Preview : All.FirstOrDefault(w => w.Id == id);
}
