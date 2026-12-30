using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;
using Pspsps.Domain.Moderation;

namespace Pspsps.Server.Moderation;

/// <summary>
/// The hub connections open on this pod, by player and by network (its keyed hash; none for an admin's): the ones to
/// close when a player, or a network, is banned; and where each came from, to keep that fresh while it is open.
/// </summary>
public sealed class PlayerConnections
{
    private readonly ConcurrentDictionary<string, Open> _open = new();

    public void Add(Guid playerId, HubCallerContext connection, string? addressHash = null, AddressSighting? from = null)
    {
        ArgumentNullException.ThrowIfNull(connection);
        _open[connection.ConnectionId] = new Open(playerId, connection, addressHash, from);
    }

    public void Remove(string connectionId) => _open.TryRemove(connectionId, out _);

    /// <summary>The players with a connection open on this pod.</summary>
    public IReadOnlyCollection<Guid> Players => [.. _open.Values.Select(open => open.PlayerId).Distinct()];

    /// <summary>Where the players with a connection open on this pod are playing from, each once.</summary>
    public IReadOnlyCollection<(Guid PlayerId, AddressSighting From)> Sightings =>
        [.. _open.Values.Where(open => open.From is not null).Select(open => (open.PlayerId, open.From!)).Distinct()];

    /// <summary>The player's connections open on this pod.</summary>
    public IReadOnlyList<HubCallerContext> Of(Guid playerId) =>
        [.. _open.Values.Where(open => open.PlayerId == playerId).Select(open => open.Connection)];

    /// <summary>The connections open on this pod from the network <paramref name="addressHash"/>, with their players.</summary>
    public IReadOnlyList<(Guid PlayerId, HubCallerContext Connection)> OnNetwork(string addressHash) =>
        [.. _open.Values.Where(open => open.AddressHash == addressHash).Select(open => (open.PlayerId, open.Connection))];

    private sealed record Open(Guid PlayerId, HubCallerContext Connection, string? AddressHash, AddressSighting? From);
}
