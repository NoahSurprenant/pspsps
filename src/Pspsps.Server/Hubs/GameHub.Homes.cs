using Microsoft.AspNetCore.SignalR;
using Pspsps.Application.Homes;
using Pspsps.Domain.Worlds;
using Pspsps.Server.Game;

namespace Pspsps.Server.Hubs;

// The homes to visit, for the map's list of them.
public sealed partial class GameHub
{
    /// <summary>How many homes a page of the list has.</summary>
    public const int HomesPerPage = 25;

    /// <summary>A connection may ask for the list this many times within <see cref="HomesAsksWithin"/>: nobody types or presses faster.</summary>
    internal const int HomesAsks = 12;

    internal static readonly TimeSpan HomesAsksWithin = TimeSpan.FromSeconds(6);

    private const string HomesFound = "homes-found";
    private const string HomesAsked = "homes-asked";

    /// <summary>
    /// The homes the player may go into now, a page of them from <paramref name="from"/> on, with <paramref name="name"/> in
    /// their owner's name if given. Looked up at the first page, and the pages after it are of that same list, so none shows
    /// twice or is left out as cats come and go.
    /// </summary>
    public async Task<HomesToVisitView> HomesToVisit(string? name, int from)
    {
        EnsureNotAskedTooOften();
        if (from <= 0 || !Context.Items.TryGetValue(HomesFound, out var kept) || kept is not IReadOnlyList<HomeFound> found)
        {
            from = Math.Max(0, from);
            found = await homes.FindToVisitAsync(PlayerId, name, await OnlineNowAsync(), Context.ConnectionAborted);
            Context.Items[HomesFound] = found;
        }

        var page = await homes.ReadToVisitAsync([.. found.Skip(from).Take(HomesPerPage)], Context.ConnectionAborted);
        // Written so that no number asked for overflows.
        int? next = found.Count - HomesPerPage > from ? from + HomesPerPage : null;
        return new HomesToVisitView([.. page.Select(HomeToVisitView.From)], found.Count, next);
    }

    private void EnsureNotAskedTooOften()
    {
        var now = time.GetUtcNow();
        if (!Context.Items.TryGetValue(HomesAsked, out var kept) || kept is not Queue<DateTimeOffset> asked)
        {
            Context.Items[HomesAsked] = asked = new Queue<DateTimeOffset>();
        }

        while (asked.TryPeek(out var first) && now - first >= HomesAsksWithin)
        {
            asked.Dequeue();
        }

        if (asked.Count >= HomesAsks)
        {
            throw new HubException("Not so fast. Try again in a moment.");
        }

        asked.Enqueue(now);
    }

    // Everyone in one of the worlds everyone plays: one call a world. One that doesn't answer has nobody home.
    private async Task<IReadOnlyCollection<Guid>> OnlineNowAsync()
    {
        var players = await Task.WhenAll(WorldCatalog.All.Select(async Task<IReadOnlyList<Guid>> (world) =>
        {
            try
            {
                return await grains.GetGrain<IWorldGrain>(world.Id).GetPlayers().WaitAsync(WorldWait, time);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                LogWorldNotListed(logger, e, world.Id);
                return [];
            }
        }));
        return players.SelectMany(inIt => inIt).ToHashSet();
    }
}
