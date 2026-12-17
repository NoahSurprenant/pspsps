namespace Pspsps.Domain.Dojo;

/// <summary>
/// The belts: white to brown earned by duels won (they need not be in a row), and black only by beating the Sensei, who
/// takes on brown belts alone. Beating him makes a cat a ninja (<see cref="Players.Player.IsNinja"/>), which is the black
/// belt.
/// </summary>
public static class Belt
{
    public const string Black = "Black";

    private static readonly (string Name, int Wins)[] Belts =
    [
        ("White", 5), ("Yellow", 13), ("Orange", 21), ("Green", 30), ("Blue", 40), ("Red", 52), ("Purple", 64), ("Brown", 76),
    ];

    /// <summary>The belt of a cat with <paramref name="wins"/>, black for a ninja, or null before the first.</summary>
    public static string? Of(int wins, bool ninja) => ninja ? Black : Belts.LastOrDefault(b => wins >= b.Wins).Name;

    /// <summary>The next belt won by wins and the wins it takes, or null from brown on (black is the Sensei's to give).</summary>
    public static (string Name, int Wins)? Next(int wins) =>
        Array.FindIndex(Belts, b => wins < b.Wins) is var i && i >= 0 ? Belts[i] : null;

    /// <summary>Whether the Sensei will duel the cat: a brown belt, or a ninja for another go.</summary>
    public static bool MayChallengeSensei(int wins, bool ninja) => ninja || wins >= Belts[^1].Wins;
}
