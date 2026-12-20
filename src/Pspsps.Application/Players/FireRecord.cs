namespace Pspsps.Application.Players;

/// <summary>
/// A player's standing at the fire dojo: games of Fire Stones won, whether they are a ninja (only ninjas play), their
/// experience toward the fire suit (<see cref="Domain.Dojo.FireSuit"/>), and whether they beat the Sensei for the fire gem.
/// </summary>
public sealed record FireRecord(int Wins, bool IsNinja, int SuitPoints = 0, bool HasFireGem = false)
{
    /// <summary>Whether they own the whole fire suit: only then can they beat the Sensei.</summary>
    public bool SuitComplete => Domain.Dojo.FireSuit.Of(SuitPoints).Complete;
}
