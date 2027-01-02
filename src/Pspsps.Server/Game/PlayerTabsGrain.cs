using Orleans.Runtime;
using Pspsps.Domain;

namespace Pspsps.Server.Game;

internal sealed class PlayerTabsGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, IPlayerTabsGrain
{
    private readonly Dictionary<string, SessionLease> _open = [];

    public Task Open(string connectionId)
    {
        _open[connectionId] = SessionLease.Start(connectionId, time.GetUtcNow());
        return Task.CompletedTask;
    }

    public Task Close(string connectionId)
    {
        _open.Remove(connectionId);
        return Task.CompletedTask;
    }

    public Task<bool> AnyOpen()
    {
        var now = time.GetUtcNow();
        foreach (var gone in _open.Values.Where(lease => lease.HasExpired(now)).ToList())
        {
            _open.Remove(gone.Session);
        }

        if (_open.Count == 0)
        {
            DeactivateOnIdle();
        }

        return Task.FromResult(_open.Count > 0);
    }
}
