using Pspsps.Domain.Homes;

namespace Pspsps.Application.Homes;

/// <summary>
/// A house on the lane: its plot, whose it is, how it looks, whether its owner keeps the lights off, and whether the home is
/// open to anyone (never a banned cat's): one that no longer is goes.
/// </summary>
public sealed record LaneHouse(
    string PlotId, Guid OwnerId, string OwnerName, bool IsGuest, DateTimeOffset LastSeen, HouseLook Look, bool LightsOff, bool IsOpen);

/// <summary>
/// Who has which plot of Cat Homes Lane, kept in the database. Only the lane's one grain gives plots, one at a time; the
/// database's keys hold the rule all the same (a plot has one owner, a player one plot).
/// </summary>
public interface ILaneService
{
    /// <summary>Every house on the lane, by plot.</summary>
    Task<IReadOnlyList<LaneHouse>> ListAsync(CancellationToken cancellationToken);

    /// <summary>
    /// Which of these players have a home open to anyone, and so a house to put on the lane, each with whether they keep its
    /// lights off; none who is banned.
    /// </summary>
    Task<IReadOnlyDictionary<Guid, bool>> OpenAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken cancellationToken);

    /// <summary>
    /// Gives these <paramref name="newcomers"/> a plot each among <paramref name="plots"/> (the ones the lane has now), the first
    /// first, as <see cref="LaneRoom.Find"/> says, until there is no room; one who has a plot keeps it. <paramref name="online"/>
    /// are the owners who are about, whose plots are never given away; null when that isn't known for sure: then nobody makes
    /// room. Whether any was given.
    /// </summary>
    Task<bool> GiveAsync(
        IReadOnlyList<Guid> newcomers, IReadOnlyList<string> plots, IReadOnlySet<Guid>? online, CancellationToken cancellationToken);

    /// <summary>Takes every house off the lane whose home is no longer open to anyone, or whose owner is banned; how it looks stays.</summary>
    Task ClearClosedAsync(CancellationToken cancellationToken);

    /// <summary>Notes that these owners were online <paramref name="ago"/>, unless they were seen since: what says who was away longest.</summary>
    Task SeenAsync(IReadOnlyCollection<Guid> ownerIds, TimeSpan ago, CancellationToken cancellationToken);

    /// <summary>Takes the player off the lane; their home, and how its house looks, stay.</summary>
    Task FreeAsync(Guid ownerId, CancellationToken cancellationToken);
}
