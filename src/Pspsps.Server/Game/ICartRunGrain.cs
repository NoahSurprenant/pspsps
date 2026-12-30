using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// A player's ride in the mine cart, keyed by player ID: when it was started, so what it claims at the end can be held
/// against the time it had, and so one start is paid once, whichever pod the tab is on. A ride forgotten (this grain
/// collected, or its pod gone) is not paid.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(2)] // FinishPaid: the grain pays, and says the same when asked again.
public interface ICartRunGrain : IGrainWithGuidKey
{
    /// <summary>Starts a ride, in place of any not yet finished.</summary>
    Task Start();

    /// <summary>Ends the ride going: the coins its score is worth, or -1 when no ride was started.</summary>
    [Obsolete("For pods from before FinishPaid, which pay themselves.")]
    Task<int> Finish(int score);

    /// <summary>
    /// Ends the game going and pays the player for it: the coins it paid, the same when asked again, or -1 when none was started.
    /// </summary>
    Task<int> FinishPaid(int score);
}
