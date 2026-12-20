namespace Pspsps.Application.Players;

/// <summary>
/// A player's standing at the snow dojo: games of Summit Siege won, whether they are a ninja (only ninjas play), their
/// experience on the snow track in all and the level it reaches (<see cref="Domain.Dojo.SnowSuit"/>), and whether they have
/// the snow gem, and their coins.
/// </summary>
public sealed record SnowRecord(int Wins, bool IsNinja, int Xp = 0, int Rank = 0, bool HasSnowGem = false, int Coins = 0)
{
    /// <summary>Whether the snow gem is theirs to have: its level reached, the gem not yet set.</summary>
    public bool GemDue => Rank >= Domain.Dojo.SnowSuit.GemLevel && !HasSnowGem;
}
