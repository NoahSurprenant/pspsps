using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// The song a player records at the DJ booth's mixer, keyed by player ID: scored on this grain's clock from the loops the
/// browser says play (<see cref="Domain.Mixing.DjMix"/>), so one song is paid once and never for more than it played.
/// A song forgotten is not paid.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(2)] // A page's run has its number, and its end is paid here and says the same when asked again.
public interface IDjMixGrain : IGrainWithGuidKey
{
    [Obsolete("For pods from before StartRun.")]
    Task Start();

    /// <summary>
    /// Starts recording a song, with nothing playing, in place of any not yet finished. It is the page's <paramref name="run"/>: a start sent again changes nothing.
    /// 0 from a page that numbers none.
    /// </summary>
    Task StartRun(int run);

    /// <summary>From now, <paramref name="loops"/> of the mixer's loops play; nothing when no song is recording.</summary>
    Task Play(int loops);

    /// <summary>Ends the song recording: the coins it is worth, or -1 when none was started.</summary>
    [Obsolete("For pods from before FinishPaid, which pay themselves.")]
    Task<int> Finish();

    /// <summary>
    /// Ends the page's <paramref name="run"/> and pays the player for it: the coins it paid, the same when asked again, or -1 when
    /// it wasn't started or another has taken its place, which goes on.
    /// </summary>
    Task<int> FinishPaid(int run);
}
