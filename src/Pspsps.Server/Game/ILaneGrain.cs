using Orleans.CodeGeneration;
using Orleans.Concurrency;

namespace Pspsps.Server.Game;

/// <summary>
/// Cat Homes Lane: who has which plot, how each house looks, and whose lights are on. One for the whole game (<see cref="Key"/>),
/// since a home is its player's and not a world's: the same houses stand in every world. The database is the truth; this is the
/// only one that gives plots, so two players never get the same. A change goes to every tab outdoors (<see cref="ILaneBroadcaster"/>); a
/// cat coming in is given the lane with the room.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(2)] // A plot is given by the lane itself, to whoever is about with a home open to anyone.
public interface ILaneGrain : IGrainWithStringKey
{
    /// <summary>The key of the one lane.</summary>
    const string Key = "lane";

    /// <summary>Every plot as it is now, the empty ones too. Never waits behind the lane's other work.</summary>
    [AlwaysInterleave]
    Task<IReadOnlyList<PlotView>> Current();

    /// <summary>The plot the player has, or null.</summary>
    [Obsolete("For pods from before the lane gave plots by itself.")]
    Task<PlotView?> Give(Guid ownerId, string? wanted);

    /// <summary>The player came online: their lights go on, or they get a plot, in a moment, with whatever else changes then.</summary>
    Task Came(Guid ownerId);

    /// <summary>The player's house, name or lights changed (saved by now): the lane shows it as it is.</summary>
    Task Changed(Guid ownerId);

    /// <summary>
    /// The player let others visit their home, or other cats than before (saved by now): a home no longer open to anyone has no
    /// house here from this moment, one opened to anyone gets a plot as soon as there is one.
    /// </summary>
    Task VisitorsChanged(Guid ownerId);

    /// <summary>Takes the player's house off the lane (a banned player's).</summary>
    Task Free(Guid ownerId);
}

/// <summary>Tells browsers the lane changed, on whichever pod each is connected to.</summary>
public interface ILaneBroadcaster
{
    /// <summary>Every tab outdoors is told: a few small messages a minute, cheaper than keeping who sees which house.</summary>
    Task LaneChanged(IReadOnlyList<PlotView> plots);
}
