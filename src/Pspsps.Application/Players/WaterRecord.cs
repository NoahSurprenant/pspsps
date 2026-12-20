namespace Pspsps.Application.Players;

/// <summary>
/// A player's standing at the water dojo: races of Cascade Run won, whether they are a ninja (only ninjas play), and their
/// points toward the water suit (<see cref="Domain.Dojo.WaterSuit"/>).
/// </summary>
public sealed record WaterRecord(int Wins, bool IsNinja, int SuitPoints = 0);
