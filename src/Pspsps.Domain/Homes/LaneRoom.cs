namespace Pspsps.Domain.Homes;

/// <summary>Who has a plot now: a guest or not, when they were last online, whether they are, and whether they keep their lights off.</summary>
public sealed record Neighbour(string PlotId, Guid OwnerId, bool IsGuest, DateTimeOffset LastSeen, bool IsOnline, bool IsDark = false);

/// <summary>The plot a newcomer gets, and who makes room for them, if anyone has to.</summary>
public sealed record PlotFound(string PlotId, Guid? MakesRoom);

/// <summary>
/// Who gets which plot of the lane. A house stays while its owner is away, until every plot is taken and another player needs
/// one: then the guest away longest makes room, and with no guest to go, the player away longest. Never anyone online, or
/// seen in the last two minutes: a page loading again, or the game updated, is no leaving.
/// </summary>
public static class LaneRoom
{
    /// <summary>How long an owner is away at least before their plot may go to another.</summary>
    public static readonly TimeSpan AwayAtLeast = TimeSpan.FromMinutes(2);

    /// <summary>
    /// How long an owner who keeps their lights off is away before their plot may go: at least so long, and up to
    /// <see cref="DarkAwayMore"/> more, by a chance nobody else can work out. Or a dark house going would tell when they left.
    /// </summary>
    public static readonly TimeSpan DarkAwayAtLeast = TimeSpan.FromMinutes(30);

    /// <inheritdoc cref="DarkAwayAtLeast"/>
    public static readonly TimeSpan DarkAwayMore = TimeSpan.FromMinutes(150);

    /// <summary>How soon, and how late, a cat who keeps the lights off gets a plot after coming online without one: a dark house coming up then doesn't tell that they came.</summary>
    public static readonly TimeSpan DarkSoonest = TimeSpan.FromMinutes(5);

    /// <inheritdoc cref="DarkSoonest"/>
    public static readonly TimeSpan DarkLatest = TimeSpan.FromMinutes(60);

    /// <summary>How long after coming online such a cat waits for a plot, at <paramref name="chance"/> (0 to 1).</summary>
    public static TimeSpan DarkWait(double chance) => DarkSoonest + (DarkLatest - DarkSoonest) * Math.Clamp(chance, 0, 1);

    /// <summary>
    /// A plot for a newcomer among <paramref name="plots"/>: the free one
    /// nearest a house of one of their <paramref name="friends"/> (the plots are in the order they stand), else the first that is
    /// free, else one whose owner makes room; null when everyone there is about.
    /// </summary>
    public static PlotFound? Find(
        IReadOnlyList<string> plots, IReadOnlyCollection<Neighbour> neighbours, DateTimeOffset now,
        IReadOnlySet<Guid>? friends = null)
    {
        ArgumentNullException.ThrowIfNull(plots);
        ArgumentNullException.ThrowIfNull(neighbours);
        var taken = neighbours.Select(neighbour => neighbour.PlotId).ToHashSet(StringComparer.Ordinal);
        var free = plots.Where(plot => !taken.Contains(plot)).ToList();
        if (free.Count > 0)
        {
            return new PlotFound(NearestFriends(plots, free, neighbours, friends), null);
        }

        return neighbours
            .Where(neighbour => plots.Contains(neighbour.PlotId) && !neighbour.IsOnline && now - neighbour.LastSeen >= AwayAtLeastOf(neighbour))
            .OrderByDescending(neighbour => neighbour.IsGuest)
            .ThenBy(neighbour => neighbour.LastSeen)
            .ThenBy(neighbour => neighbour.PlotId, StringComparer.Ordinal)
            .Select(neighbour => new PlotFound(neighbour.PlotId, neighbour.OwnerId))
            .FirstOrDefault();
    }

    // The chance is the very second they were last seen, which is told to nobody: the same at every look, and another each time.
    private static TimeSpan AwayAtLeastOf(Neighbour neighbour) => neighbour.IsDark
        ? DarkAwayAtLeast + TimeSpan.FromSeconds(neighbour.LastSeen.ToUnixTimeSeconds() % (long)DarkAwayMore.TotalSeconds)
        : AwayAtLeast;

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
