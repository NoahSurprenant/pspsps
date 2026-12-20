using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Dojo;

/// <summary>
/// The snow track, earned at Summit Siege (never sold): <see cref="TopLevel"/> levels, each reached when the experience
/// earned in all passes what the levels before it and it need (<see cref="NeededFor"/>; what a game adds past a level goes on
/// to the next). Each counted game (<see cref="SummitSiege.Pays"/>) gives every cat still at the table the same experience
/// and coins, for each round its team cleared (<see cref="ExperienceFor"/>, <see cref="CoinsFor"/>), a lost game too. Some
/// levels bring a reward: the snow suit's pieces (<see cref="Pieces"/>, at <see cref="PieceLevels"/>) and the snow gem (at
/// <see cref="GemLevel"/>); the others are steps on the way. A player's progress is one number, the experience earned in all
/// (<see cref="Players.Player.SnowXp"/>), never more than <see cref="Full"/>; the level it reaches is kept beside it
/// (<see cref="Players.Player.SnowRank"/>).
/// </summary>
public static class SnowSuit
{
    /// <summary>The last level.</summary>
    public const int TopLevel = 24;

    /// <summary>The level whose reward is the snow gem, set in the cat's amulet.</summary>
    public const int GemLevel = 13;

    /// <summary>What reaching a level takes, from the one before it: level n needs <c>Needed[n]</c> (the first, unused).</summary>
    private static readonly int[] Needed =
        [600, 600, 600, 1130, 1130, 1130, 1500, 1500, 2000, 2000, 2000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000];

    /// <summary>The experience each round cleared adds, rounds 1 to 3 in order.</summary>
    public static IReadOnlyList<int> RoundExperience { get; } = [100, 200, 300];

    /// <summary>The coins each round cleared pays, rounds 1 to 3 in order.</summary>
    public static IReadOnlyList<int> RoundCoins { get; } = [60, 120, 120];

    /// <summary>The pieces (shop item IDs, in <see cref="ShopCatalog.Earned"/>), in the order they are earned: feet, body, face, head.</summary>
    public static IReadOnlyList<string> Pieces { get; } = ["snow-sandals", "snow-coat", "snow-mask", "snow-helmet"];

    /// <summary>The level each piece of <see cref="Pieces"/> comes with, in the same order.</summary>
    public static IReadOnlyList<int> PieceLevels { get; } = [2, 5, 8, 11];

    /// <summary>The snow gem, as a level's reward names it (<see cref="RewardAt"/>).</summary>
    public const string Gem = "snow-gem";

    /// <summary>What reaching <paramref name="level"/> (1 to <see cref="TopLevel"/>) takes, from the level before it.</summary>
    public static int NeededFor(int level) =>
        level is >= 1 and <= TopLevel ? Needed[level] : throw new ArgumentOutOfRangeException(nameof(level), level, "There's no such level.");

    /// <summary>The experience that reaches <paramref name="level"/> (0 for none), from nothing.</summary>
    public static int ExperienceAt(int level)
    {
        var total = 0;
        for (var each = 1; each <= Math.Min(level, TopLevel); each++)
        {
            total += Needed[each];
        }

        return total;
    }

    /// <summary>The experience that reaches the top level: all there is to earn.</summary>
    public static int Full => ExperienceAt(TopLevel);

    /// <summary>The experience a game whose team cleared <paramref name="rounds"/> rounds gives each of its cats.</summary>
    public static int ExperienceFor(int rounds) => RoundExperience.Take(Math.Max(0, rounds)).Sum();

    /// <summary>The coins a game whose team cleared <paramref name="rounds"/> rounds pays each of its cats.</summary>
    public static int CoinsFor(int rounds) => RoundCoins.Take(Math.Max(0, rounds)).Sum();

    /// <summary>The experience after <paramref name="more"/> is added to <paramref name="experience"/>: never past <see cref="Full"/>.</summary>
    public static int Add(int experience, int more) => Math.Min(Full, Math.Max(0, experience) + Math.Max(0, more));

    /// <summary>
    /// <paramref name="experience"/>, but never less than <paramref name="wins"/> games won with every round cleared are worth
    /// (up to <see cref="Full"/>): the wins counted before the track (and by a server from before it, still running while a new
    /// one starts) are made up the next time the player's experience changes.
    /// </summary>
    public static int AtLeastForWins(int experience, int wins) =>
        Math.Max(experience, Math.Min(Full, Math.Max(0, wins) * ExperienceFor(SummitSiege.Rounds)));

    /// <summary>The level <paramref name="experience"/> reaches, 0 to <see cref="TopLevel"/>.</summary>
    public static int LevelOf(int experience)
    {
        var level = 0;
        while (level < TopLevel && experience >= ExperienceAt(level + 1))
        {
            level++;
        }

        return level;
    }

    /// <summary>What reaching <paramref name="level"/> brings: a piece of the suit (its item ID), the gem (<see cref="Gem"/>), or nothing yet.</summary>
    public static string? RewardAt(int level)
    {
        if (level == GemLevel)
        {
            return Gem;
        }

        var piece = PieceLevels.ToList().IndexOf(level);
        return piece < 0 ? null : Pieces[piece];
    }

    /// <summary>Whether <paramref name="experience"/> has earned the piece <paramref name="itemId"/>.</summary>
    public static bool Owns(int experience, string? itemId)
    {
        var piece = itemId is null ? -1 : Pieces.ToList().IndexOf(itemId);
        return piece >= 0 && LevelOf(experience) >= PieceLevels[piece];
    }

    /// <summary>Where <paramref name="experience"/> stands: the level, the way to the next, the pieces earned, and the next reward.</summary>
    public static SnowProgress Of(int experience)
    {
        var clamped = Math.Clamp(experience, 0, Full);
        var level = LevelOf(clamped);
        var earned = Pieces.Where((_, i) => level >= PieceLevels[i]).ToList();
        if (level >= TopLevel)
        {
            return new SnowProgress(level, 0, 0, 100, earned, null, 0);
        }

        var into = clamped - ExperienceAt(level);
        var needed = Needed[level + 1];
        var next = Enumerable.Range(level + 1, TopLevel - level).FirstOrDefault(l => RewardAt(l) is not null);
        return new SnowProgress(level, into, needed, into * 100 / needed, earned, next == 0 ? null : RewardAt(next), next);
    }
}

/// <summary>
/// A player's progress on the snow track: the level reached (0 to <see cref="SnowSuit.TopLevel"/>), the experience earned into
/// the next and what it needs (both 0 at the top), how far along it is in percent (100 at the top), the suit's pieces earned
/// (item IDs, in order), and the next reward on the way with its level (none, and 0, once there is none left).
/// </summary>
public sealed record SnowProgress(int Level, int Into, int Needed, int Percent, IReadOnlyList<string> Earned, string? NextReward, int NextRewardLevel)
{
    /// <summary>Every level reached.</summary>
    public bool Top => Level >= SnowSuit.TopLevel;
}
