using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// The song a player records at the DJ booth's mixer, keyed by player ID: scored on this grain's clock from the loops the
/// browser says play (<see cref="Domain.Mixing.DjMix"/>), so one song is paid once and never for more than it played.
/// A song forgotten is not paid.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(2)] // FinishPaid: the grain pays, and says the same when asked again.
public interface IDjMixGrain : IGrainWithGuidKey
{
    /// <summary>Starts recording a song, with nothing playing, in place of any not yet finished.</summary>
    Task Start();

    /// <summary>From now, <paramref name="loops"/> of the mixer's loops play; nothing when no song is recording.</summary>
    Task Play(int loops);

    /// <summary>Ends the song recording: the coins it is worth, or -1 when none was started.</summary>
    [Obsolete("For pods from before FinishPaid, which pay themselves.")]
    Task<int> Finish();

    /// <summary>
    /// Ends the song recording and pays the player for it: the coins it paid, the same when asked again, or -1 when none was started.
    /// </summary>
    Task<int> FinishPaid();
}
