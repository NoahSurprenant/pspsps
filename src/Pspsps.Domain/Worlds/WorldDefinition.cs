namespace Pspsps.Domain.Worlds;

/// <summary>
/// A world: its own copy of every room, with its own population cap. An admin-only world is neither listed nor entered by
/// anyone else. Its <paramref name="Climate"/> is what its season, daylight and weather go by: in any but the calendar's they
/// never change, whatever the date and the admins say, and everything that differs there asks this one word.
/// </summary>
public sealed record WorldDefinition(string Id, string Name, int Capacity, bool AdminOnly = false, WorldClimate Climate = WorldClimate.Calendar)
{
    /// <summary>Whether it is always summer there: in every climate but the calendar's.</summary>
    public bool AlwaysSummer => Climate != WorldClimate.Calendar;
}
