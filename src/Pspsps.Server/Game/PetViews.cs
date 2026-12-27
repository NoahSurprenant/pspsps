using Pspsps.Application.Pets;
using Pspsps.Domain.Pets;
using Pspsps.Domain.Shop;

namespace Pspsps.Server.Game;

// What the hub sends a player about their own pets (only to them: never between pods).

/// <summary>
/// A player's pets as they see them: their coins, each pet (oldest first) with its needs, the one out on a walk, the food
/// and toys they have (by ID) and how many, whether the care just given was a celebration (every need met), the foods the
/// Pet Shop's machine sells, the frogs' colours in the adoption stand's order, and the rules' numbers. Then (added
/// later): the foods only dug up, never sold, and what the walked frog just dug up (none but in answer to a dig); the
/// super toys the machine sells, one per colour, and their price; the frog hats it sells, and their price; the frog
/// furniture it sells, and how many of each piece the player has.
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
    int MaxNameLength,
    IReadOnlyList<PetFoodView> FoundFoods,
    PetDigView? Dug,
    IReadOnlyList<SuperToyView> SuperToys,
    int SuperToyPrice,
    IReadOnlyList<PetHatView> Hats,
    int HatPrice,
    IReadOnlyList<PetFurnitureView>? Furniture = null,
    IReadOnlyDictionary<string, int>? FurnitureOwned = null)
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
            PetCare.MaxNameLength,
            [.. PetCare.FoundFoods.Select(PetFoodView.From)],
            book.Dug is { } dug ? PetDigView.From(dug) : null,
            [.. Enum.GetValues<FrogColour>().Select(SuperToyView.Of)],
            PetCare.SuperToyPrice,
            [.. PetCare.Hats.Select(hat => new PetHatView(hat.Id, hat.Name))],
            PetCare.HatPrice,
            [.. ShopCatalog.All.Where(item => item.ForPets).Select(item => new PetFurnitureView(item.Id, item.Name, item.Price))],
            book.Furniture);
    }
}

/// <summary>A piece of frog furniture the machine sells: its ID (the prop it is drawn as), name and price.</summary>
public sealed record PetFurnitureView(string Id, string Name, int Price);

/// <summary>A frog hat the machine sells: its ID and name.</summary>
public sealed record PetHatView(string Id, string Name);

/// <summary>A colour's super toy ("Green"), sold at the Pet Shop's machine: its ID and name.</summary>
public sealed record SuperToyView(string Colour, string Id, string Name)
{
    public static SuperToyView Of(FrogColour colour)
    {
        var toy = PetCare.SuperToyOf(colour);
        return new(colour.ToString(), toy.Id, toy.Name);
    }
}

/// <summary>What the walked frog dug up: "Coins" (how many) or "Food" (which, by ID and name).</summary>
public sealed record PetDigView(string Find, int Coins, string? FoodId, string? FoodName)
{
    public static PetDigView From(PetDig dig)
    {
        ArgumentNullException.ThrowIfNull(dig);
        return new(dig.Find.ToString(), dig.Coins, dig.FoodId, PetCare.FoodOf(dig.FoodId)?.Name);
    }
}

/// <summary>
/// One of the player's pets: its colour ("Green"), name, four needs (0 to 100), its own toy (ID and name), its
/// favourite food (an ID of <see cref="PetsView.FoundFoods"/>), whether it lives in the backyard, and its hat.
/// </summary>
public sealed record PetStateView(
    Guid Id, string Colour, string Name, int Food, int Play, int Rest, int Clean, string Toy, string ToyName, string FavouriteFood, bool InBackyard,
    string? Hat)
{
    public static PetStateView From(PetState pet)
    {
        ArgumentNullException.ThrowIfNull(pet);
        var toy = PetCare.ToyOf(pet.Colour);
        return new(pet.Id, pet.Colour.ToString(), pet.Name, pet.Needs.Food, pet.Needs.Play, pet.Needs.Rest, pet.Needs.Clean, toy.Id, toy.Name,
            PetCare.FavouriteFoodOf(pet.Colour).Id, pet.InBackyard, pet.Hat);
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
