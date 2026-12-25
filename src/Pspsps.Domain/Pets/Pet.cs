namespace Pspsps.Domain.Pets;

/// <summary>
/// A cat's pet frog: its colour, its name and its four needs (<see cref="PetNeeds"/>). Part of the
/// <see cref="Players.Player"/> aggregate, which adopts, feeds, cares for and walks it.
/// </summary>
public sealed class Pet
{
    private Pet()
    {
        Name = null!;
    }

    internal Pet(FrogColour colour, string name, DateTimeOffset at)
    {
        Id = Guid.CreateVersion7(at);
        Colour = colour;
        Name = name;
        AdoptedAt = at;
        Needs = PetNeeds.AllFull;
    }

    public Guid Id { get; private set; }

    public FrogColour Colour { get; private set; }

    public string Name { get; private set; }

    public DateTimeOffset AdoptedAt { get; private set; }

    public int Food { get; private set; }

    public int Play { get; private set; }

    public int Rest { get; private set; }

    public int Clean { get; private set; }

    /// <summary>Its four needs together.</summary>
    public PetNeeds Needs
    {
        get => new(Food, Play, Rest, Clean);
        private set => (Food, Play, Rest, Clean) = (value.Food, value.Play, value.Rest, value.Clean);
    }

    /// <summary>Its needs after <paramref name="effect"/>; whether that met every one of them (a celebration).</summary>
    internal bool Take(PetEffect effect)
    {
        Needs = Needs.After(effect);
        return Needs.IsFull;
    }

    internal void Decay(int ticks, bool walked) => Needs = Needs.Decayed(ticks, walked);
}

/// <summary>
/// Food or a toy a cat has for its pets, and how many (a toy: one). Part of the <see cref="Players.Player"/> aggregate.
/// </summary>
public sealed class PetSupply
{
    private PetSupply()
    {
        ItemId = null!;
    }

    internal PetSupply(string itemId, int count)
    {
        ItemId = itemId;
        Count = count;
    }

    /// <summary>A food's ID (<see cref="PetCare.Foods"/>) or a toy's (<see cref="PetCare.Toys"/>).</summary>
    public string ItemId { get; private set; }

    public int Count { get; private set; }

    internal void Add(int count) => Count += count;

    internal void TakeOne() => Count--;
}
