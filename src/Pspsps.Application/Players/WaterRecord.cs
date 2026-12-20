namespace Pspsps.Application.Players;

/// <summary>
/// A player's standing at the water dojo: races of Cascade Run won, whether they are a ninja (only ninjas play), their
/// experience toward the water suit (<see cref="Domain.Dojo.WaterSuit"/>), and whether they beat the Sensei for the water gem.
/// </summary>
public sealed record WaterRecord(int Wins, bool IsNinja, int SuitPoints = 0, bool HasWaterGem = false)
{
    /// <summary>Whether they own the whole water suit: only then can they beat the Sensei.</summary>
    public bool SuitComplete => Domain.Dojo.WaterSuit.Of(SuitPoints).Complete;
}
