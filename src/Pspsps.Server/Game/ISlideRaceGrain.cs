using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// One run of the Alpine Slide, keyed by its room's key, the room and the run ("{room key}#slide:{room}:{run}"): the sleds
/// at its start waiting for cats, and the races it started, the same for cats on any pod. A run forgotten (its pod gone)
/// is empty again.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(1)]
public interface ISlideRaceGrain : IGrainWithStringKey
{
    /// <summary>
    /// Sits on a free sled of the run's <paramref name="seats"/>, from the tab <paramref name="session"/> (its connection):
    /// the last one taken starts the race. A cat still racing on the run is shown its race.
    /// </summary>
    Task<SlideAnswer> Sit(Guid playerId, string name, int seats, string session);

    /// <summary>The player's race (or the sleds at the start), and the places that became final (paid by the grain).</summary>
    Task<SlideAnswer> Look(Guid playerId);

    /// <summary>The player's cat holds <paramref name="steer"/> keys (−2 to 2, left negative) from tick <paramref name="tick"/> on.</summary>
    Task<SlideAnswer> Steer(Guid playerId, int steer, int tick);

    /// <summary>
    /// Gets up, if <paramref name="session"/> is the tab that sat down: a sled at the start is free again; a cat leaving a
    /// race going is out of it. Another tab's (an old connection closing late) leaves the seat be.
    /// </summary>
    Task<SlideAnswer> Leave(Guid playerId, string session);
}
