using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// A player's run at Sunny Cove's surf spot, keyed by player ID: its mode, its seed and the moves the browser sent, timed
/// on this grain's clock (<see cref="Domain.Surf.SurfRun"/>). The score is worked out here by riding those moves, never
/// taken from the browser, and a run is paid once. Each run has its own number (its seed), so a second tab's run is
/// never ended by the first's. A connection that drops leaves the run going: moves the browser kept still count when it
/// comes back, and a run no move is heard of for <see cref="SurfRideGrain.Abandoned"/> is ended and paid by the grain.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(2)] // 2: FinishPaid.
public interface ISurfRideGrain : IGrainWithGuidKey
{
    /// <summary>
    /// Starts a run of <paramref name="mode"/> (<see cref="Domain.Surf.SurfMode"/>): its number, the seed of its dice. A run
    /// still going is ended first and paid for what it rode.
    /// </summary>
    Task<int> Start(int mode);

    /// <summary>More of run <paramref name="run"/>'s moves, four numbers each (tick, pointer x, pointer y, buttons): whether that run is still going.</summary>
    Task<bool> Move(int run, IReadOnlyList<int> moves);

    /// <summary>
    /// Ends run <paramref name="run"/>, ridden through <paramref name="ticks"/> ticks: its score and what it pays. A run the
    /// grain ended already comes back as it was paid (<see cref="SurfPaid.AlreadyPaid"/>); one it never had is null.
    /// </summary>
    [Obsolete("The caller pays, so a lost answer is a lost payment: FinishPaid. Kept for pods from before version 2.")]
    Task<SurfPaid?> Finish(int run, int ticks);

    /// <summary>
    /// Ends run <paramref name="run"/>, ridden through <paramref name="ticks"/> ticks, and pays it: its score and what it
    /// paid. One that ended already comes back as it was paid, however often it is asked for; one the grain doesn't have is null.
    /// </summary>
    Task<SurfPaid?> FinishPaid(int run, int ticks);
}
