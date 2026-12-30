using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// A player's game of unloading the catnip truck, keyed by player ID: when it was started, so what it claims at the end
/// can be held against the time it had, and so one start is paid once. A game forgotten is not paid.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(2)] // A page's run has its number, and its end is paid here and says the same when asked again.
public interface ICatnipHaulGrain : IGrainWithGuidKey
{
    [Obsolete("For pods from before StartRun.")]
    Task Start();

    /// <summary>
    /// Starts a game, in place of any not yet finished. It is the page's <paramref name="run"/>: a start sent again changes nothing.
    /// 0 from a page that numbers none.
    /// </summary>
    Task StartRun(int run);

    /// <summary>Ends the game going: the coins its score is worth, or -1 when none was started.</summary>
    [Obsolete("For pods from before FinishPaid, which pay themselves.")]
    Task<int> Finish(int score);

    /// <summary>
    /// Ends the page's <paramref name="run"/> and pays the player for it: the coins it paid, the same when asked again, or -1 when
    /// it wasn't started or another has taken its place, which goes on.
    /// </summary>
    Task<int> FinishPaid(int run, int score);
}
