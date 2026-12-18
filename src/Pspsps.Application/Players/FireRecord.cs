namespace Pspsps.Application.Players;

/// <summary>A player's standing at the fire dojo: games of Fire Stones won, and whether they are a ninja (only ninjas play).</summary>
public sealed record FireRecord(int Wins, bool IsNinja);
