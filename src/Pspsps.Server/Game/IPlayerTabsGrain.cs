using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// The hub connections a player has open on any pod, keyed by player ID, in a world or not: a player with one isn't deleted.
/// Held in memory: each pod renews its own (<see cref="Moderation.OpenTabs"/>), and one no pod renews runs out.
/// </summary>
[Version(1)]
public interface IPlayerTabsGrain : IGrainWithGuidKey
{
    /// <summary>The tab <paramref name="connectionId"/> is connected: said as it connects, and again to keep it counted.</summary>
    Task Open(string connectionId);

    /// <summary>The tab <paramref name="connectionId"/> closed.</summary>
    Task Close(string connectionId);

    /// <summary>Whether any tab is connected.</summary>
    Task<bool> AnyOpen();
}
