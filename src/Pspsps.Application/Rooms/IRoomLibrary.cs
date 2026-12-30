using Pspsps.Domain.Rooms;

namespace Pspsps.Application.Rooms;

/// <summary>
/// The world's public rooms as players have them now: each room's published version, with the overlays that are on at
/// this moment laid over it. Kept in memory on every pod and read again from the database every few seconds
/// (<see cref="RefreshAsync"/>), so a room published on one pod reaches the others without a deploy.
/// </summary>
public interface IRoomLibrary
{
    /// <summary>The room as it is now; null when there is no such room.</summary>
    RoomDefinition? Find(string id);

    /// <summary>Every room as it is now, the starting room first.</summary>
    IReadOnlyList<RoomDefinition> All { get; }

    /// <summary>The room cats arrive in.</summary>
    RoomDefinition Start { get; }

    /// <summary>The rooms <paramref name="worldId"/> plays on: the published ones, except in the admin-only preview world, which has each room's newest draft; without winter's overlays where it is always summer.</summary>
    IRoomLibrary OfWorld(string worldId);

    /// <summary>
    /// Which version of the rooms' published looks, and of the prop designs and recipes they are drawn with, goes with these rooms
    /// (<see cref="LooksVersion"/>): a browser that read another reads them again, so it never draws a room newly published, or one
    /// whose overlay has just gone live, with what it had before. Empty where there is none to go by.
    /// </summary>
    string Looks { get; }

    /// <summary>Reads the published rooms and the overlays again. When they can't be read or are not sound, the library keeps what it has.</summary>
    Task RefreshAsync(CancellationToken cancellationToken);
}
