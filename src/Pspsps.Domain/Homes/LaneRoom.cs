namespace Pspsps.Domain.Homes;

/// <summary>Who has a plot now: a guest or not, when they were last online, and whether they are.</summary>
public sealed record Neighbour(string PlotId, Guid OwnerId, bool IsGuest, DateTimeOffset LastSeen, bool IsOnline);

/// <summary>The plot a newcomer gets, and who makes room for them, if anyone has to.</summary>
public sealed record PlotFound(string PlotId, Guid? MakesRoom);

/// <summary>
/// Who gets which plot of the lane. A house stays while its owner is away, until every plot is taken and another player needs
/// one: then the guest away longest makes room, and with no guest to go, the player away longest. Never anyone online, or
/// seen in the last few minutes: a page loading again is no leaving.
/// </summary>
public static class LaneRoom
{
    /// <summary>How long an owner is away at least before their plot may go to another.</summary>
    public static readonly TimeSpan AwayAtLeast = TimeSpan.FromMinutes(10);

    /// <summary>
    /// A plot for a newcomer among <paramref name="plots"/>: the one <paramref name="wanted"/> if it is free, else the free one
    /// nearest a house of one of their <paramref name="friends"/> (the plots are in the order they stand), else the first that is
    /// free, else one whose owner makes room; null when everyone there is about.
    /// </summary>
    public static PlotFound? Find(
        IReadOnlyList<string> plots, IReadOnlyCollection<Neighbour> neighbours, string? wanted, DateTimeOffset now,
        IReadOnlySet<Guid>? friends = null)
    {
        ArgumentNullException.ThrowIfNull(plots);
        ArgumentNullException.ThrowIfNull(neighbours);
        var taken = neighbours.Select(neighbour => neighbour.PlotId).ToHashSet(StringComparer.Ordinal);
        var free = plots.Where(plot => !taken.Contains(plot)).ToList();
        if (free.Count > 0)
        {
            return new PlotFound(wanted is not null && free.Contains(wanted) ? wanted : NearestFriends(plots, free, neighbours, friends), null);
        }

        return neighbours
            .Where(neighbour => plots.Contains(neighbour.PlotId) && !neighbour.IsOnline && now - neighbour.LastSeen >= AwayAtLeast)
            .OrderByDescending(neighbour => neighbour.IsGuest)
            .ThenBy(neighbour => neighbour.LastSeen)
            .ThenBy(neighbour => neighbour.PlotId, StringComparer.Ordinal)
            .Select(neighbour => new PlotFound(neighbour.PlotId, neighbour.OwnerId))
            .FirstOrDefault();
    }

    private static string NearestFriends(
        IReadOnlyList<string> plots, List<string> free, IReadOnlyCollection<Neighbour> neighbours, IReadOnlySet<Guid>? friends)
    {
        var order = plots.Select((plot, index) => (plot, index)).ToDictionary(each => each.plot, each => each.index, StringComparer.Ordinal);
        var theirs = neighbours
            .Where(neighbour => friends?.Contains(neighbour.OwnerId) == true && order.ContainsKey(neighbour.PlotId))
            .Select(neighbour => order[neighbour.PlotId]).ToList();
        return theirs.Count == 0 ? free[0] : free.MinBy(plot => theirs.Min(friend => Math.Abs(order[plot] - friend)))!;
    }
}
