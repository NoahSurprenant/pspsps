using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Pspsps.Application.Abstractions;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Worlds;

namespace Pspsps.Application.Rooms;

public sealed class RoomLibrary(IServiceScopeFactory scopes, TimeProvider time) : IRoomLibrary
{
    private volatile RoomBook? _book;
    private volatile RoomBook? _summer;
    private volatile RoomBook? _preview;
    private volatile string _looks = string.Empty;
    private WorldRooms? _summerRooms;
    private WorldRooms? _previewRooms;

    private RoomBook Book => _book ?? throw new InvalidOperationException("The rooms haven't been loaded yet.");

    public RoomDefinition? Find(string id) => Book.Find(id, time.GetUtcNow());

    public IReadOnlyList<RoomDefinition> All => Book.At(time.GetUtcNow());

    public RoomDefinition Start => All[0];

    public string Looks => _looks;

    public IRoomLibrary OfWorld(string worldId)
    {
        if (worldId == WorldCatalog.PreviewId)
        {
            // The browser reads the drafts' looks each time it comes into the preview world.
            return _previewRooms ??= new WorldRooms(() => _preview ?? Book, () => string.Empty, time);
        }

        return WorldCatalog.IsAlwaysSummer(worldId) ? _summerRooms ??= new WorldRooms(() => _summer ?? Book, () => _looks, time) : this;
    }

    public async Task RefreshAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
        var layouts = await db.RoomVersions.AsNoTracking()
            .Where(v => v.State == RoomVersionState.Published)
            .ToDictionaryAsync(v => v.RoomId, v => v.Layout, cancellationToken);
        var entries = await db.RoomOverlays.AsNoTracking().ToListAsync(cancellationToken);
        IReadOnlyList<RoomOverlay> overlays = [.. entries.Where(entry => layouts.ContainsKey(entry.RoomId)).Select(entry => entry.ToOverlay())];
        // An overlay saved for a room's draft waits out of the live rooms until that draft is published; the preview has it from the start.
        var book = RoomBook.Create(layouts, RoomBook.OverlaysThatFit(layouts, overlays));
        // Read after the rooms: a publish between the two is then a newer version than the rooms, never an older one, which
        // would leave a browser on the look from before.
        _looks = LooksVersion.Of(await LooksVersion.KeptAsync(db, cancellationToken));
        _book = book;
        _summer = book.AlwaysSummer();

        var drafts = (await db.RoomVersions.AsNoTracking()
            .Where(v => v.State == RoomVersionState.Draft)
            .ToListAsync(cancellationToken))
            .GroupBy(v => v.RoomId)
            .ToDictionary(group => group.Key, group => group.MaxBy(v => v.Revision)!.Layout);
        var played = new Dictionary<string, RoomLayout>(layouts);
        foreach (var (roomId, layout) in drafts)
        {
            played[roomId] = layout;
        }

        // The preview plays each draft with the overlays as they are once it is published.
        var waiting = (await db.RoomVersions.AsNoTracking().Where(v => v.State == RoomVersionState.Draft && v.Overlays != null).ToListAsync(cancellationToken))
            .GroupBy(v => v.RoomId).Select(group => group.MaxBy(v => v.Revision)!).Select(v => v.Overlays!).ToList();
        var previewOverlays = (IReadOnlyList<RoomOverlay>)[.. waiting.Aggregate((IEnumerable<RoomOverlay>)overlays, (laid, changes) => changes.LaidOver(laid)).Where(o => played.ContainsKey(o.RoomId))];

        // Drafts that don't fit together yet (an admin part way through an edit) leave the preview playing the published rooms; they are never touched.
        _preview = RoomBook.Problems(played, previewOverlays).Count == 0 ? RoomBook.Create(played, previewOverlays) : null;
    }

    /// <summary>The rooms of a world that plays on a book of its own.</summary>
    private sealed class WorldRooms(Func<RoomBook> book, Func<string> looks, TimeProvider time) : IRoomLibrary
    {
        public RoomDefinition? Find(string id) => book().Find(id, time.GetUtcNow());

        public IReadOnlyList<RoomDefinition> All => book().At(time.GetUtcNow());

        public RoomDefinition Start => All[0];

        public string Looks => looks();

        public IRoomLibrary OfWorld(string worldId) => this;

        public Task RefreshAsync(CancellationToken cancellationToken) => Task.CompletedTask;
    }
}

/// <summary>A library of a fixed set of rooms, for tests that need no database.</summary>
public sealed class FixedRoomLibrary(RoomBook book, TimeProvider? time = null, RoomBook? preview = null) : IRoomLibrary
{
    private readonly TimeProvider _time = time ?? TimeProvider.System;

    /// <summary>The starting rooms (<see cref="RoomCatalog"/>), with no overlays.</summary>
    public static FixedRoomLibrary Starting(TimeProvider? time = null) =>
        new(RoomBook.Create(RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of), []), time);

    public RoomDefinition? Find(string id) => book.Find(id, _time.GetUtcNow());

    public IReadOnlyList<RoomDefinition> All => book.At(_time.GetUtcNow());

    public RoomDefinition Start => All[0];

    public string Looks => string.Empty;

    public IRoomLibrary OfWorld(string worldId)
    {
        if (worldId == WorldCatalog.PreviewId && preview is not null)
        {
            return new FixedRoomLibrary(preview, _time);
        }

        return WorldCatalog.IsAlwaysSummer(worldId) ? new FixedRoomLibrary(book.AlwaysSummer(), _time) : this;
    }

    public Task RefreshAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
