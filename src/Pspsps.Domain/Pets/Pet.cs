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

    internal Pet(Guid id, FrogColour colour, string name, DateTimeOffset at)
    {
        Id = id;
        Colour = colour;
        Name = name;
        AdoptedAt = at;
        Needs = PetNeeds.AllFull;
    }

    public Guid Id { get; private set; }

    public FrogColour Colour { get; private set; }

    public string Name { get; private set; }

    public DateTimeOffset AdoptedAt { get; private set; }

    /// <summary>
    /// Whether it lives in the backyard rather than the home: it isn't shown at home, and its needs don't change while
    /// it is there (out on a walk they do).
    /// </summary>
    public bool InBackyard { get; private set; }

    /// <summary>The hat it wears (one of <see cref="PetCare.Hats"/>), if any: on a walk, every cat there sees it.</summary>
    public string? Hat { get; private set; }

    public int Food { get; private set; }

    public int Play { get; private set; }

    public int Rest { get; private set; }

    public int Clean { get; private set; }

    /// <summary>
    /// Counts each change of its needs: a concurrency token, so two changes at once (care in two tabs, care and the clock)
    /// are made one after the other, never one over the other.
    /// </summary>
    public int Version { get; private set; }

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
        Version++;
        return Needs.IsFull;
    }

    internal void LiveInBackyard(bool inBackyard) => InBackyard = inBackyard;

    internal void Wear(string? hat) => Hat = hat;

    internal void Decay(int ticks, bool walked)
    {
        if (ticks > 0 && (walked || !InBackyard))
        {
            Needs = Needs.Decayed(ticks, walked);
            Version++;
        }
    }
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
