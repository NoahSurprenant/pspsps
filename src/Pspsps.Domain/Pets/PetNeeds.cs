namespace Pspsps.Domain.Pets;

/// <summary>
/// A pet's four needs, each 0 (none met) to 100 (all met): how fed, played with, rested and clean it is.
/// </summary>
public readonly record struct PetNeeds(int Food, int Play, int Rest, int Clean)
{
    /// <summary>The most a need can be, and where every need of a pet just adopted starts.</summary>
    public const int Full = 100;

    /// <summary>Every need met: what a pet just adopted has.</summary>
    public static PetNeeds AllFull { get; } = new(Full, Full, Full, Full);

    /// <summary>Whether every need is met (a celebration, when care brings it there).</summary>
    public bool IsFull => Food == Full && Play == Full && Rest == Full && Clean == Full;

    /// <summary>These needs after <paramref name="effect"/>, each kept between 0 and 100.</summary>
    public PetNeeds After(PetEffect effect) => new(
        Clamp(Food + effect.Food), Clamp(Play + effect.Play), Clamp(Rest + effect.Rest), Clamp(Clean + effect.Clean));

    /// <summary>
    /// These needs after <paramref name="ticks"/> half hours of its owner being online away from home: at home every need
    /// drops by <see cref="PetCare.HomeDecay"/> a tick, down to 0; walked (<paramref name="walked"/>), food, rest and
    /// clean drop by <see cref="PetCare.WalkDecay"/> a tick and play not at all, and none of the three is ever below
    /// <see cref="PetCare.WalkFloor"/> after a tick: one already below it is brought up to it, as the rules copied do (each of the three becomes the larger of 10 and itself less 8).
    /// </summary>
    public PetNeeds Decayed(int ticks, bool walked)
    {
        if (ticks <= 0)
        {
            return this;
        }

        if (walked)
        {
            var drop = PetCare.WalkDecay * ticks;
            return this with
            {
                Food = Math.Max(PetCare.WalkFloor, Food - drop),
                Rest = Math.Max(PetCare.WalkFloor, Rest - drop),
                Clean = Math.Max(PetCare.WalkFloor, Clean - drop),
            };
        }

        var fall = PetCare.HomeDecay * ticks;
        return new(Math.Max(0, Food - fall), Math.Max(0, Play - fall), Math.Max(0, Rest - fall), Math.Max(0, Clean - fall));
    }

    private static int Clamp(int need) => Math.Clamp(need, 0, Full);
}

/// <summary>What one act of care does to each need: added, or taken away when negative.</summary>
public readonly record struct PetEffect(int Food, int Play, int Rest, int Clean);
