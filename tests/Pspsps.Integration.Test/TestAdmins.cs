using Microsoft.Extensions.Configuration;

namespace Pspsps.Integration.Test;

/// <summary>
/// The server's admin list (Moderation:AdminPlayerIds) as configuration a test adds to: as a reloaded configuration file
/// would, it tells the server it changed, and the server reads the list again.
/// </summary>
public sealed class TestAdmins : IConfigurationSource
{
    private readonly Provider _provider = new();

    public IConfigurationProvider Build(IConfigurationBuilder builder) => _provider;

    /// <summary>Makes <paramref name="playerId"/> an admin, from now on.</summary>
    public void Add(Guid playerId) => _provider.Add(playerId);

    /// <summary>Makes <paramref name="playerId"/> an admin no more.</summary>
    public void Remove(Guid playerId) => _provider.Remove(playerId);

    private sealed class Provider : ConfigurationProvider
    {
        private readonly Lock _adding = new();
        private readonly Dictionary<Guid, string> _keys = [];
        private int _count;

        public void Add(Guid playerId)
        {
            lock (_adding)
            {
                var key = $"Moderation:AdminPlayerIds:{_count++}";
                _keys[playerId] = key;
                Set(key, playerId.ToString());
            }

            OnReload();
        }

        public void Remove(Guid playerId)
        {
            lock (_adding)
            {
                if (_keys.Remove(playerId, out var key))
                {
                    Data.Remove(key);
                }
            }

            OnReload();
        }
    }
}
