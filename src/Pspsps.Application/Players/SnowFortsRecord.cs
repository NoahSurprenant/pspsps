namespace Pspsps.Application.Players;

/// <summary>A player's standing at Snow Forts: games won, whether they are a ninja (only ninjas play), and their coins.</summary>
public sealed record SnowFortsRecord(int Wins, bool IsNinja, int Coins);
