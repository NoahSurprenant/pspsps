namespace Pspsps.Application.Players;

/// <summary>A player's standing at the snow dojo: games of Summit Siege won, and whether they are a ninja (only ninjas play).</summary>
public sealed record SnowRecord(int Wins, bool IsNinja);
