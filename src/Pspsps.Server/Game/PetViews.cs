using Pspsps.Application.Pets;
using Pspsps.Domain.Pets;

namespace Pspsps.Server.Game;

// What the hub sends a player about their own pets (only to them: never between pods).

/// <summary>
/// A player's pets as they see them: their coins, each pet (oldest first) with its needs, the one out on a walk, the food
/// and toys they have (by ID) and how many, whether the care just given was a celebration (every need met), the foods the
/// Pet Shop's machine sells, the frogs' colours in the adoption stand's order, and the rules' numbers.
/// </summary>
public sealed record PetsView(
    int Coins,
    IReadOnlyList<PetStateView> Pets,
    Guid? Walking,
    IReadOnlyDictionary<string, int> Supplies,
    bool Celebrating,
    IReadOnlyList<PetFoodView> Foods,
    IReadOnlyList<string> Colours,
    int AdoptionPrice,
    int MaxPets,
    int MaxOfEachFood,
    int MaxNameLength)
{
    public static PetsView From(PetBook book)
    {
        ArgumentNullException.ThrowIfNull(book);
        return new(
            book.Wardrobe.Coins,
            [.. book.Pets.Select(PetStateView.From)],
            book.Walking,
            book.Supplies,
            book.Celebrating,
            [.. PetCare.Foods.Select(PetFoodView.From)],
            [.. Enum.GetValues<FrogColour>().Select(c => c.ToString())],
            PetCare.AdoptionPrice,
            PetCare.MaxPets,
            PetCare.MaxOfEachFood,
            PetCare.MaxNameLength);
    }
}

/// <summary>One of the player's pets: its colour ("Green"), name, four needs (0 to 100), and its own toy (ID and name).</summary>
public sealed record PetStateView(Guid Id, string Colour, string Name, int Food, int Play, int Rest, int Clean, string Toy, string ToyName)
{
    public static PetStateView From(PetState pet)
    {
        ArgumentNullException.ThrowIfNull(pet);
        var toy = PetCare.ToyOf(pet.Colour);
        return new(pet.Id, pet.Colour.ToString(), pet.Name, pet.Needs.Food, pet.Needs.Play, pet.Needs.Rest, pet.Needs.Clean, toy.Id, toy.Name);
    }
}

/// <summary>A food the machine sells: one's price (0: sold only in tens), ten's, and what one does to each need.</summary>
public sealed record PetFoodView(string Id, string Name, int Price, int PriceOfTen, int Food, int Play, int Rest, int Clean)
{
    public static PetFoodView From(PetFood food)
    {
        ArgumentNullException.ThrowIfNull(food);
        return new(food.Id, food.Name, food.Price, food.PriceOfTen, food.Effect.Food, food.Effect.Play, food.Effect.Rest, food.Effect.Clean);
    }
}
