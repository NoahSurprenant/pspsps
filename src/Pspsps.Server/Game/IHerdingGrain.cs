using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// A player's round of herding frogs into the Pet Park's pen, keyed by player ID: when it was started, so what it claims
/// at the end can be held against the time it had, and so one start is paid once. A round forgotten is not paid.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(2)] // FinishPaid: the grain pays, and says the same when asked again.
public interface IHerdingGrain : IGrainWithGuidKey
{
    /// <summary>Starts a round, in place of any not yet finished.</summary>
    Task Start();

    /// <summary>
    /// Ends the round going, with <paramref name="caught"/> frogs in the pen and <paramref name="halfSecondsLeft"/> on its
    /// clock: the coins it is worth, or -1 when none was started.
    /// </summary>
    [Obsolete("For pods from before FinishPaid, which pay themselves.")]
    Task<int> Finish(int caught, int halfSecondsLeft);

    /// <summary>
    /// Ends the game going and pays the player for it: the coins it paid, the same when asked again, or -1 when none was started.
    /// </summary>
    Task<int> FinishPaid(int caught, int halfSecondsLeft);
}
