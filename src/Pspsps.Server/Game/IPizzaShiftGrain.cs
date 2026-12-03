using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// A player's shift at the pizza belt, keyed by player ID: when it was started, so what it claims at the end can be held
/// against the time it had, and so one start is paid once. A shift forgotten is not paid.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(1)]
public interface IPizzaShiftGrain : IGrainWithGuidKey
{
    /// <summary>Starts a shift, in place of any not yet finished.</summary>
    Task Start();

    /// <summary>Ends the shift going: the coins its score is worth, or -1 when none was started.</summary>
    Task<int> Finish(int score);
}
