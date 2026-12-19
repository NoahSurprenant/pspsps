namespace Pspsps.Application.Players;

/// <summary>
/// A player's standing at the fire dojo: games of Fire Stones won, whether they are a ninja (only ninjas play), and their
/// points toward the fire suit (<see cref="Domain.Dojo.FireSuit"/>).
/// </summary>
public sealed record FireRecord(int Wins, bool IsNinja, int SuitPoints = 0);
