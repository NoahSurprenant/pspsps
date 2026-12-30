namespace Pspsps.Domain.Worlds;

/// <summary>
/// A world: its own copy of every room, with its own population cap. An admin-only world is neither listed nor entered by
/// anyone else. In a world where it is <paramref name="AlwaysSummer"/> it is never winter, always full day and always clear,
/// whatever the date, the hour and the admins say of the season; everything that differs there asks this one word.
/// </summary>
public sealed record WorldDefinition(string Id, string Name, int Capacity, bool AdminOnly = false, bool AlwaysSummer = false);
