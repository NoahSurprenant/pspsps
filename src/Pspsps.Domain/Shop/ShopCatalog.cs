using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Shop;

/// <summary>
/// Everything the shop sells. Priced against fishing, which pays about 14 coins a catch on average (FishCatalog): a
/// collar or a party hat after two or three catches, a new coat after five or so, and a crown after an afternoon at the
/// pond. Furniture for a cat's home goes from a potted plant (three catches) to a sofa (a long sit at the pond). Every
/// price is more than zero.
/// </summary>
public static class ShopCatalog
{
    /// <summary>
    /// What a plain coat is priced at. Every cat has the plain coats (<see cref="IsPlainFur"/>): a new cat chooses its
    /// colour, and changes it, without buying one, so nothing is ever paid for these.
    /// </summary>
    public const int FurPrice = 75;

    /// <summary>What a two-coloured coat (calico, tuxedo) costs.</summary>
    public const int PatternedFurPrice = 150;

    /// <summary>How many of one piece of furniture a player can have: a home holds a few of each, not a warehouse.</summary>
    public const int MaxOfEachFurniture = 5;

    /// <summary>The furniture every cat is born with, as it is born with its coat: its own bed, for its home.</summary>
    public const string StarterFurniture = PropKinds.CatBed;

    public static IReadOnlyList<ShopItem> All { get; } =
    [
        new("party-hat", "Party hat", ItemKind.Hat, 30),
        new("bow", "Bow", ItemKind.Hat, 45),
        new("beanie", "Beanie", ItemKind.Hat, 60),
        new("top-hat", "Top hat", ItemKind.Hat, 250),
        new("crown", "Crown", ItemKind.Hat, 1000),
        new("red-collar", "Red collar", ItemKind.Collar, 20),
        new("blue-collar", "Blue collar", ItemKind.Collar, 20),
        new("green-collar", "Green collar", ItemKind.Collar, 20),
        new("bell-collar", "Bell collar", ItemKind.Collar, 80),
        new("fur-orange", "Orange fur", ItemKind.Fur, FurPrice, FurColor.Orange),
        new("fur-black", "Black fur", ItemKind.Fur, FurPrice, FurColor.Black),
        new("fur-white", "White fur", ItemKind.Fur, FurPrice, FurColor.White),
        new("fur-grey", "Grey fur", ItemKind.Fur, FurPrice, FurColor.Grey),
        new("fur-cream", "Cream fur", ItemKind.Fur, FurPrice, FurColor.Cream),
        new("fur-brown", "Brown fur", ItemKind.Fur, FurPrice, FurColor.Brown),
        new("fur-calico", "Calico fur", ItemKind.Fur, PatternedFurPrice, FurColor.Calico),
        new("fur-tuxedo", "Tuxedo fur", ItemKind.Fur, PatternedFurPrice, FurColor.Tuxedo),
        // Furniture: each ID is the prop it's drawn as, each radius the size that prop is drawn at. What is for a home is
        // sold at the Mall; the cat's own things (its bed, its tree) stay with the hats at the Cat Shop.
        new(PropKinds.Plant, "Potted plant", ItemKind.Furniture, 35, Radius: 0.5, AtTheMall: true),
        new(PropKinds.FloorLamp, "Floor lamp", ItemKind.Furniture, 60, Radius: 0.4, AtTheMall: true),
        new(PropKinds.CatBed, "Cat bed", ItemKind.Furniture, 70, Radius: 0.6),
        new(PropKinds.Rug, "Rug", ItemKind.Furniture, 90, Radius: 1.3, AtTheMall: true),
        new(PropKinds.CafeTable, "Table and chairs", ItemKind.Furniture, 120, Radius: 1.2, AtTheMall: true),
        new(PropKinds.Armchair, "Armchair", ItemKind.Furniture, 150, Radius: 0.7, AtTheMall: true),
        new(PropKinds.Bookshelf, "Bookshelf", ItemKind.Furniture, 200, Radius: 0.9, AtTheMall: true),
        new(PropKinds.CatTree, "Cat tree", ItemKind.Furniture, 300, Radius: 0.8),
        new(PropKinds.Sofa, "Sofa", ItemKind.Furniture, 350, Radius: 1.2, AtTheMall: true),
    ];

    /// <summary>
    /// The amulet, worn as a collar: the Sensei of the fire dojo or of the water dojo gives every cat one, the first time it comes to either
    /// (<see cref="Players.Player.ReceiveAmulet"/>), with sockets for the elements' gems (<see cref="Players.Player.Gems"/>).
    /// </summary>
    public const string AmuletId = "amulet";

    /// <summary>
    /// Tusk's cloak, worn round the neck as a collar is: the team that beats Tusk in his ice cave each get one
    /// (<see cref="Players.Player.EarnTuskCloak"/>).
    /// </summary>
    public const string TuskCloakId = "tusk-cloak";

    /// <summary>
    /// The tour guide hat: a cat that passes the tour guide quiz at Peakside Village's tour booth gets it
    /// (<see cref="Players.Player.TakeTourQuiz"/>), and gives tours while wearing it (<see cref="Players.Player.TourLineFor"/>).
    /// </summary>
    public const string TourGuideHatId = "tour-guide-hat";

    /// <summary>What a player asking to buy the tour guide hat, or to wear it before having it, is told.</summary>
    public const string TourGuideHatFromTheBooth = "The Tour guide hat is earned by passing the quiz at the tour booth in Peakside Village.";

    /// <summary>
    /// What a cat wears that the shop never sells, earned instead (<see cref="ShopItem.Earned"/>, costing nothing): the
    /// fire suit's pieces, in the order they are earned (<see cref="Dojo.FireSuit"/>), the amulet the Sensei gives, the
    /// water suit's pieces in their order (<see cref="Dojo.WaterSuit"/>), the snow track's things in theirs, its suit first (<see cref="Dojo.SnowSuit.Items"/>),
    /// Tusk's cloak, and the tour guide hat.
    /// </summary>
    public static IReadOnlyList<ShopItem> Earned { get; } =
    [
        new("fire-sandals", "Fire sandals", ItemKind.Feet, 0, Earned: true),
        new("fire-robe", "Fire robe", ItemKind.Body, 0, Earned: true),
        new("fire-mask", "Fire mask", ItemKind.Face, 0, Earned: true),
        new("fire-helmet", "Fire helmet", ItemKind.Hat, 0, Earned: true),
        new(AmuletId, "Amulet", ItemKind.Collar, 0, Earned: true),
        new("water-sandals", "Water sandals", ItemKind.Feet, 0, Earned: true),
        new("water-coat", "Water coat", ItemKind.Body, 0, Earned: true),
        new("water-mask", "Water mask", ItemKind.Face, 0, Earned: true),
        new("water-helmet", "Water helmet", ItemKind.Hat, 0, Earned: true),
        new("snow-sandals", "Snow sandals", ItemKind.Feet, 0, Earned: true),
        new("snow-coat", "Snow coat", ItemKind.Body, 0, Earned: true),
        new("snow-mask", "Snow mask", ItemKind.Face, 0, Earned: true),
        new("snow-helmet", "Snow helmet", ItemKind.Hat, 0, Earned: true),
        new("snowflake-headband", "Snowflake headband", ItemKind.Hat, 0, Earned: true),
        new("glacier-guard", "Glacier guard", ItemKind.Body, 0, Earned: true),
        new("floe-cuffs", "Floe cuffs", ItemKind.Hand, 0, Earned: true),
        new("frost-plates", "Frost training plates", ItemKind.Body, 0, Earned: true),
        new("squall-hair", "Squall hair", ItemKind.Hat, 0, Earned: true),
        new("frostbite-sandals", "Frostbite sandals", ItemKind.Feet, 0, Earned: true),
        new("blizzard-gi", "Blizzard gi", ItemKind.Body, 0, Earned: true),
        new("thundercloud-bracers", "Thundercloud bracers", ItemKind.Hand, 0, Earned: true),
        new("ice-shuriken", "Ice shuriken", ItemKind.Hand, 0, Earned: true),
        new("flame-nunchaku", "Flame nunchaku", ItemKind.Hand, 0, Earned: true),
        new("tide-hammer", "Tide hammer", ItemKind.Hand, 0, Earned: true),
        new(TuskCloakId, "Tusk's Cloak", ItemKind.Collar, 0, Earned: true),
        new(TourGuideHatId, "Tour guide hat", ItemKind.Hat, 0, Earned: true),
    ];

    /// <summary>What a player asking to buy the amulet, or to wear it before having it, is told.</summary>
    public const string AmuletFromTheSensei = "The Sensei of the fire dojo, or of the water dojo, gives every cat its Amulet: go and see him.";

    /// <summary>Everything a cat can have, sold (<see cref="All"/>) or earned (<see cref="Earned"/>), in that order.</summary>
    public static IReadOnlyList<ShopItem> Everything { get; } = [.. All, .. Earned];

    /// <summary>The item <paramref name="id"/>, sold or earned; null for none.</summary>
    public static ShopItem? Find(string? id) => Everything.FirstOrDefault(item => item.Id == id);

    /// <summary>
    /// Whether the catalogue in the room <paramref name="roomId"/> sells <paramref name="item"/>: the Mall its own
    /// things, any other catalogue the rest. While there is no Mall (<paramref name="mallOpen"/> false), the shop sells
    /// everything, so nothing is out of reach.
    /// </summary>
    public static bool SoldIn(ShopItem item, string roomId, bool mallOpen)
    {
        ArgumentNullException.ThrowIfNull(item);
        return !mallOpen || item.AtTheMall == (roomId == RoomCatalog.MallId);
    }

    /// <summary>
    /// The colours of the plain coats: what a new cat is born in. A two-coloured coat is bought, so a cat is never born
    /// in one (it would not be its own: changed for another, it could not be put back on).
    /// </summary>
    public static IReadOnlyList<FurColor> PlainFurs { get; } =
        [.. All.Where(item => item is { Kind: ItemKind.Fur, Price: FurPrice, Fur: not null }).Select(item => item.Fur!.Value)];

    /// <summary>Whether <paramref name="id"/> is a plain coat (one colour): every cat has those from the start.</summary>
    public static bool IsPlainFur(string? id) => Find(id) is { Kind: ItemKind.Fur, Price: FurPrice };

    /// <summary>The shop's item for a fur colour: the coat a cat is born with, or a new one.</summary>
    public static ShopItem FurOf(FurColor fur) =>
        All.FirstOrDefault(item => item.Kind == ItemKind.Fur && item.Fur == fur)
        ?? throw new DomainException("That fur color doesn't exist.");
}
