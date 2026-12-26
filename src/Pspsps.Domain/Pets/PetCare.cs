using System.Diagnostics.CodeAnalysis;

namespace Pspsps.Domain.Pets;

/// <summary>
/// An act of care: a brush, a bath, a nap, or a game with the pet's own toy (<see cref="PetCare.ToyOf"/>), all free; or a
/// game with its colour's super toy, once bought (<see cref="PetCare.SuperToyOf"/>).
/// </summary>
public enum CareAction
{
    Brush,
    Bath,
    Sleep,
    Play,
    SuperPlay,
}

/// <summary>
/// Something a pet eats, sold at the Pet Shop's food machine: what one does to its needs, what one costs (zero when it is
/// sold only in tens), and what ten cost.
/// </summary>
public sealed record PetFood(string Id, string Name, PetEffect Effect, int Price, int PriceOfTen)
{
    /// <summary>Whether it is sold one at a time too, not only in tens.</summary>
    public bool SoldSingly => Price > 0;
}

/// <summary>A frog's own toy: each colour plays with its own, and has one from the day it is adopted.</summary>
public sealed record PetToy(string Id, string Name);

/// <summary>
/// The rules of keeping pets: what adopting costs, how many a cat may have, what each act of care and each food does, and
/// how fast needs fall. Needs fall only while the owner is online and away from their own home, a tick every half hour.
/// </summary>
public static class PetCare
{
    /// <summary>What adopting a frog costs.</summary>
    public const int AdoptionPrice = 400;

    /// <summary>
    /// How many pets a cat may have: up to <see cref="ShownAtHome"/> at home, the rest in its backyard
    /// (<see cref="Pet.InBackyard"/>), every one of them listed on the player's own card.
    /// </summary>
    public const int MaxPets = 75;

    /// <summary>How many of a cat's pets its home holds; the rest are in its backyard.</summary>
    public const int ShownAtHome = 10;

    /// <summary>The most of one food a cat may keep.</summary>
    public const int MaxOfEachFood = 100;

    /// <summary>How many of a food a pack holds.</summary>
    public const int PackSize = 10;

    /// <summary>The longest a pet's name may be; the shortest is one letter.</summary>
    public const int MaxNameLength = 12;

    /// <summary>How much online time away from home makes one tick of needs falling.</summary>
    public static TimeSpan Tick { get; } = TimeSpan.FromMinutes(30);

    /// <summary>How much each need of a pet at home falls each tick.</summary>
    public const int HomeDecay = 4;

    /// <summary>How much food, rest and clean of a pet out on a walk fall each tick (play doesn't).</summary>
    public const int WalkDecay = 8;

    /// <summary>The lowest a walked pet's food, rest and clean fall to: a pet on a walk is never let go hungry.</summary>
    public const int WalkFloor = 10;

    /// <summary>The ID of the food every frog comes home with (five of it, and an apple).</summary>
    public const string StarterFood = "fly-crisps";

    /// <summary>How many of <see cref="StarterFood"/> a frog comes home with.</summary>
    public const int StarterFoodCount = 5;

    /// <summary>The apple every frog comes home with too.</summary>
    public const string StarterTreat = "apple";

    /// <summary>
    /// The foods sold, in the order the machine shows them. Ten never cost more than ten singly: where the reference
    /// server's packs did (apples and carrots, 50 for ten at 4 each), the shop's own price, 40, is used.
    /// </summary>
    public static IReadOnlyList<PetFood> Foods { get; } =
    [
        new(StarterFood, "Fly crisps", new PetEffect(Food: 50, Play: -5, Rest: -5, Clean: -1), Price: 0, PriceOfTen: 50),
        new(StarterTreat, "Apple", new PetEffect(Food: 50, Play: -5, Rest: -5, Clean: 0), Price: 4, PriceOfTen: 40),
        new("carrot", "Carrot", new PetEffect(Food: 50, Play: -5, Rest: -5, Clean: 0), Price: 4, PriceOfTen: 40),
        new("cookie", "Cookie", new PetEffect(Food: 15, Play: -20, Rest: -7, Clean: -1), Price: 10, PriceOfTen: 30),
        new("pizza", "Pizza slice", new PetEffect(Food: 30, Play: -10, Rest: -8, Clean: -1), Price: 5, PriceOfTen: 40),
        new("cake", "Slice of cake", new PetEffect(Food: 30, Play: -20, Rest: -9, Clean: -1), Price: 8, PriceOfTen: 40),
        new("cheese", "Cheese wedge", new PetEffect(Food: 30, Play: -8, Rest: -5, Clean: -1), Price: 8, PriceOfTen: 40),
    ];

    /// <summary>
    /// The foods only a frog digs up (<see cref="Players.Player.DigWithPet"/>), never sold: each colour's favourite
    /// (<see cref="FavouriteFoodOf"/>), and two that are no colour's. Fed to a frog whose favourite it isn't, one does what
    /// it says here.
    /// </summary>
    public static IReadOnlyList<PetFood> FoundFoods { get; } =
    [
        new("pretzel", "Pretzel", new PetEffect(Food: 30, Play: -5, Rest: -3, Clean: -3), Price: 0, PriceOfTen: 0),
        new("stinky-cheese", "Stinky cheese", new PetEffect(Food: 20, Play: -10, Rest: -2, Clean: -5), Price: 0, PriceOfTen: 0),
        new("watermelon", "Watermelon", new PetEffect(Food: 50, Play: -1, Rest: -1, Clean: -10), Price: 0, PriceOfTen: 0),
        new("sock", "Sock", new PetEffect(Food: 40, Play: -10, Rest: -1, Clean: -10), Price: 0, PriceOfTen: 0),
        new("tacos", "Tacos", new PetEffect(Food: 40, Play: -5, Rest: -3, Clean: -5), Price: 0, PriceOfTen: 0),
        new("hummus", "Hummus and pita", new PetEffect(Food: 20, Play: -1, Rest: -5, Clean: -1), Price: 0, PriceOfTen: 0),
        new("yogurt-parfait", "Yogurt parfait", new PetEffect(Food: 10, Play: -2, Rest: -3, Clean: -2), Price: 0, PriceOfTen: 0),
        new("fish-burger", "Fish burger", new PetEffect(Food: 50, Play: -5, Rest: -5, Clean: -10), Price: 0, PriceOfTen: 0),
        new("ice-cream-sandwich", "Ice cream sandwich", new PetEffect(Food: 20, Play: -5, Rest: -3, Clean: -1), Price: 0, PriceOfTen: 0),
        new("popcorn", "Popcorn", new PetEffect(Food: 10, Play: -3, Rest: -1, Clean: -1), Price: 0, PriceOfTen: 0),
        new("rainbow-lollipop", "Rainbow lollipop", new PetEffect(Food: 20, Play: 5, Rest: -10, Clean: -1), Price: 0, PriceOfTen: 0),
        new("chocolate-coin", "Chocolate coin", new PetEffect(Food: 30, Play: -20, Rest: -9, Clean: -1), Price: 0, PriceOfTen: 0),
    ];

    private static readonly Dictionary<FrogColour, string> Favourites = new()
    {
        [FrogColour.Blue] = "pretzel",
        [FrogColour.Pink] = "watermelon",
        [FrogColour.Black] = "fish-burger",
        [FrogColour.Green] = "tacos",
        [FrogColour.Purple] = "hummus",
        [FrogColour.Red] = "stinky-cheese",
        [FrogColour.Yellow] = "popcorn",
        [FrogColour.White] = "yogurt-parfait",
        [FrogColour.Orange] = "sock",
        [FrogColour.Brown] = "ice-cream-sandwich",
    };

    /// <summary>What a frog's favourite food does: every need met, whatever the food does to other frogs.</summary>
    public static PetEffect FavouriteEffect { get; } = new(PetNeeds.Full, PetNeeds.Full, PetNeeds.Full, PetNeeds.Full);

    /// <summary>How long a walked frog rests between digs (<see cref="Players.Player.DigWithPet"/>): two minutes, give or take a second.</summary>
    public static TimeSpan DigCooldown { get; } = TimeSpan.FromSeconds(119);

    /// <summary>The fewest coins a dig finds.</summary>
    public const int DigCoinsLeast = 10;

    /// <summary>The most coins a dig finds.</summary>
    public const int DigCoinsMost = 249;

    /// <summary>The dice a dig's luck is rolled with: a number below this, against <see cref="DigLuck"/>.</summary>
    public const int DigLuckOutOf = 1_000_000;

    /// <summary>
    /// The odds, 0 to 1 (more for a frog a year old or older), that a dig is lucky (anything may be found, food too, not
    /// only coins): a third its age in years, and two thirds how well its needs are met (<paramref name="needs"/>: the four
    /// added up, of 400).
    /// </summary>
    public static double DigLuck(TimeSpan age, int needs) => ((age.Days / 365.0) + (needs / 400.0 * 2)) / 3;

    /// <summary>The food a frog of <paramref name="colour"/> likes best: one of <see cref="FoundFoods"/>.</summary>
    public static PetFood FavouriteFoodOf(FrogColour colour) =>
        Favourites.TryGetValue(colour, out var id) && FoundFoods.FirstOrDefault(f => f.Id == id) is { } food
            ? food
            : throw new DomainException("There is no frog of that colour.");

    /// <summary>Each colour's own toy.</summary>
    public static IReadOnlyDictionary<FrogColour, PetToy> Toys { get; } = new Dictionary<FrogColour, PetToy>
    {
        [FrogColour.Blue] = new("toy-ball", "Bouncy ball"),
        [FrogColour.Pink] = new("toy-rope", "Jump rope"),
        [FrogColour.Black] = new("toy-skateboard", "Skateboard"),
        [FrogColour.Green] = new("toy-unicycle", "Unicycle"),
        [FrogColour.Purple] = new("toy-bubbles", "Bubble wand"),
        [FrogColour.Red] = new("toy-skittles", "Skittles"),
        [FrogColour.Yellow] = new("toy-paintbrush", "Paintbrush"),
        [FrogColour.White] = new("toy-snowflake", "Snowflake"),
        [FrogColour.Orange] = new("toy-hoop", "Hula hoop"),
        [FrogColour.Brown] = new("toy-spark-globe", "Spark globe"),
    };

    /// <summary>What a super toy costs, at the Pet Shop's machine: one of each colour's, kept for good.</summary>
    public const int SuperToyPrice = 200;

    /// <summary>Each colour's super toy: a bigger game than its own toy, which costs more of the other needs.</summary>
    public static IReadOnlyDictionary<FrogColour, PetToy> SuperToys { get; } = new Dictionary<FrogColour, PetToy>
    {
        [FrogColour.Blue] = new("super-giant-ball", "Giant bouncy ball"),
        [FrogColour.Pink] = new("super-trampoline", "Trampoline"),
        [FrogColour.Black] = new("super-hot-sauce", "Hot sauce"),
        [FrogColour.Green] = new("super-propeller-cap", "Propeller cap"),
        [FrogColour.Purple] = new("super-disco-ball", "Disco ball"),
        [FrogColour.Red] = new("super-cannon", "Toy cannon"),
        [FrogColour.Yellow] = new("super-film-set", "Film camera and chair"),
        [FrogColour.White] = new("super-skates", "Ice skates"),
        [FrogColour.Orange] = new("super-wagon", "Wagon"),
        [FrogColour.Brown] = new("super-rocket", "Toy rocket"),
    };

    /// <summary>The super toy a frog of <paramref name="colour"/> plays with.</summary>
    public static PetToy SuperToyOf(FrogColour colour) =>
        SuperToys.TryGetValue(colour, out var toy) ? toy : throw new DomainException("There is no frog of that colour.");

    /// <summary>What a frog hat costs, at the Pet Shop's machine: each bought once, worn by any of the cat's frogs.</summary>
    public const int HatPrice = 200;

    /// <summary>The hats a frog may wear, in the machine's order.</summary>
    public static IReadOnlyList<PetHat> Hats { get; } =
    [
        new("frog-hat-party", "Party hat"),
        new("frog-hat-top", "Top hat"),
        new("frog-hat-crown", "Crown"),
        new("frog-hat-flower", "Flower"),
        new("frog-hat-beanie", "Beanie"),
        new("frog-hat-cowboy", "Cowboy hat"),
        new("frog-hat-pirate", "Pirate hat"),
        new("frog-hat-headphones", "Headphones"),
    ];

    /// <summary>The frog hat <paramref name="hatId"/>, if it is one.</summary>
    public static PetHat? HatOf(string? hatId) => Hats.FirstOrDefault(h => h.Id == hatId);

    /// <summary>What an act of care does.</summary>
    public static PetEffect EffectOf(CareAction action) => action switch
    {
        CareAction.Brush => new PetEffect(Food: -2, Play: 5, Rest: -2, Clean: 5),
        CareAction.Bath => new PetEffect(Food: -5, Play: 10, Rest: -5, Clean: 100),
        CareAction.Sleep => new PetEffect(Food: -5, Play: -10, Rest: 80, Clean: 0),
        CareAction.Play => new PetEffect(Food: -2, Play: 30, Rest: -2, Clean: -5),
        CareAction.SuperPlay => new PetEffect(Food: -5, Play: 40, Rest: -5, Clean: -10),
        _ => throw new DomainException("That isn't a way to look after a pet."),
    };

    /// <summary>The food with the ID <paramref name="foodId"/>, sold or found, if it is one.</summary>
    public static PetFood? FoodOf(string? foodId) => Foods.Concat(FoundFoods).FirstOrDefault(f => f.Id == foodId);

    /// <summary>Whether <paramref name="food"/> is one only dug up, never sold.</summary>
    public static bool IsFound(PetFood food) => FoundFoods.Contains(food);

    /// <summary>The toy a frog of <paramref name="colour"/> plays with.</summary>
    public static PetToy ToyOf(FrogColour colour) =>
        Toys.TryGetValue(colour, out var toy) ? toy : throw new DomainException("There is no frog of that colour.");

    /// <summary>What a care station does: one need up, none down, nothing paid.</summary>
    public static PetEffect EffectOf(CareStation station) => station switch
    {
        CareStation.Eat => new PetEffect(Food: 15, Play: 0, Rest: 0, Clean: 0),
        CareStation.Play => new PetEffect(Food: 0, Play: 20, Rest: 0, Clean: 0),
        CareStation.Rest => new PetEffect(Food: 0, Play: 0, Rest: 50, Clean: 0),
        CareStation.Clean => new PetEffect(Food: 0, Play: 0, Rest: 0, Clean: 50),
        _ => throw new DomainException(Players.Player.NoSuchStationHere),
    };

    /// <summary>
    /// Whether <paramref name="name"/> is a pet's name: 1 to <see cref="MaxNameLength"/> letters, nothing else (no spaces,
    /// digits or marks), as typed.
    /// </summary>
    public static bool IsNameShaped([NotNullWhen(true)] string? name) =>
        name is { Length: > 0 and <= MaxNameLength } && name.All(char.IsAsciiLetter);

    /// <summary>A name as a pet keeps it: its first letter capital, the rest small ("rIBBIT" is "Ribbit").</summary>
    public static string TitleCased(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        return name.Length == 0 ? name : char.ToUpperInvariant(name[0]) + name[1..].ToLowerInvariant();
    }

    /// <summary>
    /// How many whole ticks <paramref name="counted"/> of online time away from home makes, with <paramref name="carried"/>
    /// left over from before, and what is left over after them.
    /// </summary>
    public static (int Ticks, TimeSpan Left) TicksIn(TimeSpan carried, TimeSpan counted)
    {
        var total = carried + (counted > TimeSpan.Zero ? counted : TimeSpan.Zero);
        var ticks = (int)Math.Min(int.MaxValue / WalkDecay, Math.Floor(total / Tick));
        return (ticks, total - Tick * ticks);
    }
}

/// <summary>A hat a frog may wear (<see cref="PetCare.Hats"/>): its ID and name.</summary>
public sealed record PetHat(string Id, string Name);
