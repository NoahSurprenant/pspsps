using Pspsps.Domain.Homes;

namespace Pspsps.Application.Homes;

/// <summary>A house on the lane: its plot, whose it is, how it looks, and whether its owner keeps the lights off.</summary>
public sealed record LaneHouse(string PlotId, Guid OwnerId, string OwnerName, bool IsGuest, DateTimeOffset LastSeen, HouseLook Look, bool LightsOff);

/// <summary>
/// Who has which plot of Cat Homes Lane, kept in the database. Only the lane's one grain gives plots, one at a time; the
/// database's keys hold the rule all the same (a plot has one owner, a player one plot).
/// </summary>
public interface ILaneService
{
    /// <summary>Every house on the lane, by plot.</summary>
    Task<IReadOnlyList<LaneHouse>> ListAsync(CancellationToken cancellationToken);

    /// <summary>
    /// The player's plot among <paramref name="plots"/> (the ones the lane has now): the one they have, else a new one
    /// (<see cref="LaneRoom.Find"/>), <paramref name="wanted"/> if it is free, else one near a friend's; <paramref name="online"/> are the owners who are
    /// about, whose plots are never given away. Null when there is no room.
    /// </summary>
    Task<string?> GiveAsync(
        Guid ownerId, IReadOnlyList<string> plots, string? wanted, IReadOnlySet<Guid> online, CancellationToken cancellationToken);

    /// <summary>Notes that these owners were online <paramref name="ago"/>, unless they were seen since: what says who was away longest.</summary>
    Task SeenAsync(IReadOnlyCollection<Guid> ownerIds, TimeSpan ago, CancellationToken cancellationToken);

    /// <summary>Takes the player off the lane; their home, and how its house looks, stay.</summary>
    Task FreeAsync(Guid ownerId, CancellationToken cancellationToken);
}
