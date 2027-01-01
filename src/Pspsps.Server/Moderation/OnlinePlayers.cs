using Pspsps.Application.Rooms;
using Pspsps.Domain.Worlds;
using Pspsps.Server.Game;

namespace Pspsps.Server.Moderation;

/// <summary>
/// Who is playing now, for the admins' list: the worlds say who is in them (one call a world), and only the players shown are
/// asked which room they are in. Never throws, and waits <see cref="Patience"/> at most for each: a world or a cat that
/// doesn't answer shows nobody, or no room.
/// </summary>
public sealed partial class OnlinePlayers(IGrainFactory grains, IRoomLibrary rooms, TimeProvider time, ILogger<OnlinePlayers> logger)
{
    /// <summary>How long the page waits for the game to say where its players are.</summary>
    public static readonly TimeSpan Patience = TimeSpan.FromSeconds(2);

    /// <summary>Every player in a world now, by ID, with the world.</summary>
    public async Task<IReadOnlyDictionary<Guid, WorldDefinition>> NowAsync()
    {
        var worlds = WorldCatalog.All.Append(WorldCatalog.Preview).ToList();
        var players = await Task.WhenAll(worlds.Select(world =>
            Answered(() => grains.GetGrain<IWorldGrain>(world.Id).GetPlayers(), [])));
        var online = new Dictionary<Guid, WorldDefinition>();
        foreach (var (world, inIt) in worlds.Zip(players))
        {
            foreach (var playerId in inIt)
            {
                online[playerId] = world;
            }
        }

        return online;
    }

    /// <summary>
    /// As <see cref="NowAsync"/>, but null unless every world answered: for what must not be done to a player who is
    /// playing.
    /// </summary>
    public async Task<IReadOnlyDictionary<Guid, WorldDefinition>?> EveryWorldAsync()
    {
        var worlds = WorldCatalog.All.Append(WorldCatalog.Preview).ToList();
        var players = await Task.WhenAll(worlds.Select(world =>
            Answered<IReadOnlyList<Guid>?>(async () => await grains.GetGrain<IWorldGrain>(world.Id).GetPlayers(), null)));
        if (players.Any(inIt => inIt is null))
        {
            return null;
        }

        var online = new Dictionary<Guid, WorldDefinition>();
        foreach (var (world, inIt) in worlds.Zip(players))
        {
            foreach (var playerId in inIt!)
            {
                online[playerId] = world;
            }
        }

        return online;
    }

    /// <summary>
    /// Where each of <paramref name="playerIds"/> is, to read: "Town Square, Tabby", "At home, Tabby", or the world alone
    /// when they are between rooms. Only those <paramref name="online"/>.
    /// </summary>
    public async Task<IReadOnlyDictionary<Guid, string>> PlacesAsync(
        IEnumerable<Guid> playerIds, IReadOnlyDictionary<Guid, WorldDefinition> online)
    {
        ArgumentNullException.ThrowIfNull(online);
        var asked = playerIds.Where(online.ContainsKey).Distinct().ToList();
        var places = await Task.WhenAll(asked.Select(playerId =>
            Answered(() => grains.GetGrain<IPlayerSessionGrain>(playerId).Locate(), null)));
        return asked.Zip(places).ToDictionary(pair => pair.First, pair => Read(pair.First, pair.Second, online[pair.First]));
    }

    private string Read(Guid playerId, PlayerPlace? place, WorldDefinition world)
    {
        if (place is null)
        {
            return world.Name;
        }

        if (RoomKey.HomeOwner(place.WorldId, place.RoomId) is { } owner)
        {
            return owner == playerId ? $"At home, {world.Name}" : $"Visiting a home, {world.Name}";
        }

        return OpenReportView.PlaceOf(place.WorldId, place.RoomId, rooms);
    }

    private async Task<T> Answered<T>(Func<Task<T>> ask, T otherwise)
    {
        try
        {
            return await ask().WaitAsync(Patience, time);
        }
        catch (Exception e)
        {
            LogNoAnswer(logger, e);
            return otherwise;
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "The game didn't say who is playing, for the admins' list of players")]
    private static partial void LogNoAnswer(ILogger logger, Exception exception);
}
