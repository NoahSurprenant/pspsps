namespace Pspsps.Application.Players;

/// <summary>A player's standing at the water dojo: races of Cascade Run won, and whether they are a ninja (only ninjas play).</summary>
public sealed record WaterRecord(int Wins, bool IsNinja);
