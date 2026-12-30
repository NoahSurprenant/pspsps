using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Homes;

/// <summary>Where in a front yard a thing may stand: what is tall goes by the house, where it hides nothing.</summary>
public enum YardFit
{
    /// <summary>By the house only.</summary>
    Tall,

    /// <summary>By the house or by the fence.</summary>
    Low,

    /// <summary>Anywhere, the little spot by the gate too.</summary>
    Small,
}

/// <summary>
/// What the outside of a house on the lane is made of: its style, its fence and the things in its front yard, each a shop
/// item. The free ones (<see cref="IsFree"/>) every cat has; the others are bought once, in the front yard
/// (<see cref="Players.Player.BuyForTheYard"/>), and used as often as the player likes. The browser draws each by its ID
/// (client/src/houses.ts).
/// </summary>
public static class HouseCatalog
{
    public const string Cottage = "house-cottage";
    public const string CardboardCastle = "house-cardboard";
    public const string PicketFence = "fence-picket";

    public static IReadOnlyList<ShopItem> Styles { get; } =
    [
        new(Cottage, "Cottage", ItemKind.HouseStyle, 0),
        new(CardboardCastle, "Cardboard castle", ItemKind.HouseStyle, 0),
        new("house-town", "Town house", ItemKind.HouseStyle, 500),
        new("house-mushroom", "Mushroom house", ItemKind.HouseStyle, 700),
        new("house-tree", "Treehouse", ItemKind.HouseStyle, 900),
        new("house-lantern", "Lantern house", ItemKind.HouseStyle, 1200),
    ];

    public static IReadOnlyList<ShopItem> Fences { get; } =
    [
        new(PicketFence, "Picket fence", ItemKind.Fence, 0),
        new("fence-logs", "Log fence", ItemKind.Fence, 0),
        new("fence-hedge", "Hedge", ItemKind.Fence, 120),
        new("fence-stones", "Row of stones", ItemKind.Fence, 120),
        new("fence-bunting", "Bunting", ItemKind.Fence, 150),
    ];

    private static readonly Dictionary<string, YardFit> Fits = new(StringComparer.Ordinal)
    {
        ["yard-flower-bed"] = YardFit.Low,
        ["yard-yarn-ball"] = YardFit.Low,
        ["yard-gnome"] = YardFit.Small,
        ["yard-bench"] = YardFit.Tall,
        ["yard-lantern"] = YardFit.Small,
        ["yard-bird-bath"] = YardFit.Low,
        ["yard-topiary"] = YardFit.Tall,
        ["yard-scratcher"] = YardFit.Tall,
        ["yard-windmill"] = YardFit.Tall,
        ["yard-blossom-tree"] = YardFit.Tall,
        ["yard-pond"] = YardFit.Low,
        ["yard-cat-statue"] = YardFit.Tall,
    };

    public static IReadOnlyList<ShopItem> YardThings { get; } =
    [
        new("yard-flower-bed", "Flower bed", ItemKind.YardThing, 0),
        new("yard-yarn-ball", "Ball of yarn", ItemKind.YardThing, 0),
        new("yard-gnome", "Cat gnome", ItemKind.YardThing, 60),
        new("yard-bench", "Garden bench", ItemKind.YardThing, 80),
        new("yard-lantern", "Stone lantern", ItemKind.YardThing, 100),
        new("yard-bird-bath", "Bird bath", ItemKind.YardThing, 120),
        new("yard-topiary", "Clipped bush", ItemKind.YardThing, 120),
        new("yard-scratcher", "Scratching post", ItemKind.YardThing, 150),
        new("yard-windmill", "Little windmill", ItemKind.YardThing, 180),
        new("yard-blossom-tree", "Blossom tree", ItemKind.YardThing, 200),
        new("yard-pond", "Fish pond", ItemKind.YardThing, 250),
        new("yard-cat-statue", "Cat statue", ItemKind.YardThing, 300),
    ];

    /// <summary>Everything the outside of a house can be made of, in the order it is offered.</summary>
    public static IReadOnlyList<ShopItem> All { get; } = [.. Styles, .. Fences, .. YardThings];

    /// <summary>The style, fence or yard thing <paramref name="id"/>; null for none.</summary>
    public static ShopItem? Find(string? id) => All.FirstOrDefault(item => item.Id == id);

    /// <summary>Whether <paramref name="id"/> is one every cat has from the start.</summary>
    public static bool IsFree(string? id) => Find(id) is { Price: 0 };

    /// <summary>Where the yard thing <paramref name="id"/> may stand; null for what is none.</summary>
    public static YardFit? FitOf(string? id) => id is not null && Fits.TryGetValue(id, out var fit) ? fit : null;
}
