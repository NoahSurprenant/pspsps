using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Abstractions;
using Pspsps.Domain;
using Pspsps.Domain.Rooms;

namespace Pspsps.Application.Rooms;

public sealed record RoomSummary(string RoomId, string Name, int? Published, int? Draft, DateTimeOffset? GoLiveAt = null);

public sealed record VersionSummary(int Number, RoomVersionState State, DateTimeOffset CreatedAt, DateTimeOffset? PublishedAt);

public sealed record RoomDetail(
    string RoomId,
    IReadOnlyList<VersionSummary> Versions,
    RoomLayout? Published,
    RoomLayout? Draft,
    IReadOnlyList<RoomOverlay> Overlays,
    int? DraftRevision = null,
    DateTimeOffset? GoLiveAt = null,
    RoomLook? DraftLook = null,
    // Of Overlays, those that wait with the draft, by ID.
    IReadOnlyList<string>? WaitingOverlays = null,
    // Those that are live now, by ID, whatever the draft does to them.
    IReadOnlyList<string>? LiveOverlays = null,
    // The live ones that are gone once the draft is published (Overlays has them no more).
    IReadOnlyList<RoomOverlay>? LeavingOverlays = null)
{
    /// <summary>Of <see cref="Overlays"/>, by ID, those that bring ice or snow: the worlds where it is always summer leave them out.</summary>
    public IReadOnlyList<string> WintryOverlays => [.. Overlays.Where(overlay => overlay.BringsWinter()).Select(overlay => overlay.Id)];
}

/// <summary>Everything admins author, in the shape the files in the repository hold it, to commit and review.</summary>
public sealed record ContentExport(
    IReadOnlyList<ExportedRoom> Rooms,
    IReadOnlyList<RoomOverlay> Overlays,
    ExportedLooks Looks,
    IReadOnlyList<object> Painters,
    IReadOnlyList<object> Wildlife,
    IReadOnlyList<object> PropDesigns);

public sealed record ExportedRoom(string Id, RoomLayout Layout, RoomLook? Look = null);

public sealed record ExportedLooks(IReadOnlyList<object> Rooms, IReadOnlyList<object> Variants);

public sealed record AuditLine(DateTimeOffset At, Guid? AdminId, string Action, string Target, string Detail);

public sealed record HistoryEntry(Guid Id, DateTimeOffset At, Guid? AdminId, string Action, string Detail, RoomLayout Layout, RoomLook? Look);

/// <summary>What admins do to rooms: draft, check, publish and roll back layouts, and set overlays. Every change is checked as a whole book first.</summary>
public interface IRoomEditor
{
    Task<IReadOnlyList<RoomSummary>> ListAsync(CancellationToken cancellationToken);

    Task<RoomDetail?> GetAsync(string roomId, CancellationToken cancellationToken);

    /// <summary>The published rooms (the starting room first, each with its look), their overlays, the looks that belong to no room, the painter and wildlife recipes and the prop designs, in a stable order.</summary>
    Task<ContentExport> ExportAsync(CancellationToken cancellationToken);

    /// <summary>
    /// Loads the content file: each room whose layout or look differs from its published version becomes its draft, carrying its
    /// look (nothing goes live until it is published). Variants and recipes that are new are saved (nothing uses them yet); ones
    /// that already exist and differ are not touched and are reported, because changing them would change live rooms.
    /// </summary>
    Task<ImportReport> ImportAsync(ContentFile file, Guid adminId, CancellationToken cancellationToken);

    /// <summary>
    /// Keeps the layout as the room's draft (a new room's first one too) and says what would stop it being published.
    /// <paramref name="expectedRevision"/> is the draft's <see cref="RoomDetail.DraftRevision"/> as the admin opened it: when the
    /// draft has been saved since (or is gone), nothing is saved and a <see cref="DomainException"/> says so.
    /// </summary>
    /// <remarks>A <paramref name="look"/> is kept with the draft and goes live with it; none leaves the draft's look as it is.</remarks>
    Task<IReadOnlyList<string>> SaveDraftAsync(string roomId, RoomLayout layout, Guid adminId, int? expectedRevision, CancellationToken cancellationToken, RoomLook? look = null);

    Task DiscardDraftAsync(string roomId, Guid adminId, CancellationToken cancellationToken);

    /// <summary>
    /// Publishes the room's draft in place of the published version, together with the drafts of <paramref name="together"/> (a
    /// new room and the doors that lead to it are only fine as a set); throws <see cref="DomainException"/> with the problems if
    /// the rooms together would be wrong.
    /// </summary>
    Task PublishAsync(string roomId, IReadOnlyList<string> together, Guid adminId, CancellationToken cancellationToken, IReadOnlyList<string>? retire = null);

    /// <summary>
    /// Takes live rooms out of the game (their published version is archived, so it stays in the history and can be rolled back to);
    /// throws <see cref="DomainException"/> with the problems if a room that stays still has a door to one of them. A draft of a
    /// retired room is left as it is.
    /// </summary>
    Task RetireAsync(IReadOnlyList<string> roomIds, Guid adminId, CancellationToken cancellationToken);

    /// <summary>
    /// Checks the room's draft together with the drafts of <paramref name="together"/> as <see cref="PublishAsync"/> does, and sets
    /// them to go live at <paramref name="at"/> (a later time) by themselves: <see cref="PublishDueAsync"/> does it then.
    /// </summary>
    Task ScheduleAsync(string roomId, IReadOnlyList<string> together, DateTimeOffset at, Guid adminId, CancellationToken cancellationToken);

    /// <summary>Takes the room's draft off the schedule; it stays a draft.</summary>
    Task UnscheduleAsync(string roomId, Guid adminId, CancellationToken cancellationToken);

    /// <summary>
    /// Publishes the drafts whose time has come, together. A set that would now be wrong (a room published or changed since) is
    /// not published: it is taken off the schedule, with the problems put in the audit trail. Returns how many rooms went live.
    /// </summary>
    Task<int> PublishDueAsync(CancellationToken cancellationToken);

    /// <summary>
    /// Makes a draft of an earlier version, and publishes it: its layout, its look and the overlays that were live with it, no others. (A version
    /// replaced before its overlays were recorded brings back those it brought, and leaves the rest.)
    /// </summary>
    Task RollbackAsync(string roomId, int number, Guid adminId, CancellationToken cancellationToken);

    /// <summary>
    /// Saves an overlay. A room that has a draft takes it in the draft, so it goes live, is scheduled and rolls back with the layout it was
    /// written for; a room with no draft has it live at once, checked against the live room.
    /// </summary>
    Task SaveOverlayAsync(RoomOverlay overlay, Guid adminId, CancellationToken cancellationToken);

    /// <summary>
    /// Takes an overlay away, changing only the room's draft: a new or changed one that waits there is dropped, and the live one (if any)
    /// stays; a live one is gone once the draft is published, one made of the live room when it has none.
    /// </summary>
    Task DeleteOverlayAsync(string roomId, string overlayId, Guid adminId, CancellationToken cancellationToken);

    /// <summary>A live overlay that was to go with the room's draft stays after all.</summary>
    Task KeepOverlayAsync(string roomId, string overlayId, Guid adminId, CancellationToken cancellationToken);

    /// <summary>
    /// Sets a room's look. A room that has a version takes it in its draft (made from the published version when there is none),
    /// so it goes live, is scheduled and rolls back with the layout; one with no version (a player's home) is saved straight away.
    /// </summary>
    Task SaveLookAsync(string id, RoomLook look, Guid adminId, CancellationToken cancellationToken);

    /// <summary>Takes the look out of a room's draft, so the room goes live with the look it has now.</summary>
    Task ClearDraftLookAsync(string id, Guid adminId, CancellationToken cancellationToken);

    Task SaveVariantAsync(string name, LookVariant variant, Guid adminId, CancellationToken cancellationToken);

    Task DeleteVariantAsync(string name, Guid adminId, CancellationToken cancellationToken);

    /// <summary>
    /// Changes the design of a kind of prop the game already has. The edit stays through later imports until <paramref name="reviewed"/>'s
    /// own design of that kind changes (the file the deployed game came with).
    /// </summary>
    Task SavePropDesignAsync(string kind, double size, IReadOnlyList<PropPart> parts, IReadOnlyList<PropGrowth>? growth, ContentFile reviewed, Guid adminId, CancellationToken cancellationToken);

    /// <summary>Adds or changes a painter recipe: a floor or back wall that looks can name, drawn by the browser from steps.</summary>
    Task SavePainterAsync(string name, string surface, IReadOnlyList<PaintStep> steps, Guid adminId, CancellationToken cancellationToken);

    /// <summary>Takes a painter recipe away; refused while a look paints with it.</summary>
    Task DeletePainterAsync(string name, Guid adminId, CancellationToken cancellationToken);

    /// <summary>Adds or changes a wildlife recipe: a creature that looks can name, drawn from parts and moved in one of a few ways.</summary>
    Task SaveWildlifeAsync(string name, IReadOnlyList<PropPart> parts, WildlifeMotion motion, Guid adminId, CancellationToken cancellationToken);

    /// <summary>Takes a wildlife recipe away; refused while a look has it.</summary>
    Task DeleteWildlifeAsync(string name, Guid adminId, CancellationToken cancellationToken);

    /// <summary>What admins did to rooms and looks, the latest first.</summary>
    Task<IReadOnlyList<AuditLine>> AuditAsync(int limit, CancellationToken cancellationToken);

    /// <summary>The changes saved to one room's drafts (layout and look as each left them), the latest first.</summary>
    Task<IReadOnlyList<HistoryEntry>> HistoryAsync(string roomId, int limit, CancellationToken cancellationToken);
}

public sealed class RoomEditor(IApplicationDbContext db, IRoomLibrary library, TimeProvider time) : IRoomEditor
{
    public async Task<IReadOnlyList<RoomSummary>> ListAsync(CancellationToken cancellationToken)
    {
        var versions = await db.RoomVersions.AsNoTracking().ToListAsync(cancellationToken);
        return [.. versions
            .GroupBy(v => v.RoomId)
            .OrderBy(group => group.Key == RoomBook.StartingRoom ? 0 : 1).ThenBy(group => group.Key, StringComparer.Ordinal)
            .Select(group =>
            {
                var published = group.FirstOrDefault(v => v.State == RoomVersionState.Published);
                var draft = group.FirstOrDefault(v => v.State == RoomVersionState.Draft);
                return new RoomSummary(group.Key, (published ?? draft ?? group.First()).Layout.Name, published?.Number, draft?.Number, draft?.GoLiveAt);
            })];
    }

    public async Task<ImportReport> ImportAsync(ContentFile file, Guid adminId, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(file);
        var applied = new List<string>();
        var unchanged = new List<string>();
        var problems = new List<string>();
        static bool Same<T>(T a, T b) => JsonSerializer.Serialize(a, ContentFile.Json) == JsonSerializer.Serialize(b, ContentFile.Json);

        var designs = await db.PropDesigns.ToDictionaryAsync(d => d.Kind, cancellationToken);
        foreach (var design in file.PropDesignList)
        {
            if (!designs.TryGetValue(design.Kind, out var existing))
            {
                try
                {
                    db.PropDesigns.Add(PropDesign.Of(design.Kind, design.Size, design.Parts, time.GetUtcNow(), design.Growth));
                    Audit(adminId, DesignImported, design.Kind, "");
                    await SaveAsync(cancellationToken);
                    applied.Add($"prop design {design.Kind}: saved");
                }
                catch (DomainException exception)
                {
                    problems.Add($"prop design {design.Kind}: {exception.Message}");
                }
            }
#pragma warning disable S1244 // exact on purpose: has the saved size changed at all, not "is it close"
            else if (existing.Size == design.Size && Same(existing.Parts, design.Parts) && Same(existing.Growth, design.Growth ?? []))
#pragma warning restore S1244
            {
                // The file has caught up with an admin's edit: the edit no longer needs keeping from a later file.
                if (await LastDesignChangeAsync(design.Kind, cancellationToken) is { Action: DesignEdited })
                {
                    Audit(adminId, DesignImported, design.Kind, "");
                    await SaveAsync(cancellationToken);
                }

                unchanged.Add($"prop design {design.Kind}");
            }
            else if (await KeptEditAsync(design, cancellationToken))
            {
                unchanged.Add($"prop design {design.Kind}: kept as edited in the admin");
            }
            else
            {
                await Attempt($"prop design {design.Kind}", async () =>
                {
                    existing.Replace(design.Size, design.Parts, time.GetUtcNow(), design.Growth);
                    Audit(adminId, DesignImported, design.Kind, "");
                    await SaveAsync(cancellationToken);
                }, "replaced (the file differs)");
            }
        }

        // Order matters: a look names painters and creatures, and its rooms name variants, and saving a look checks the names exist, so those load first.
        var painters = await db.PainterRecipes.AsNoTracking().ToDictionaryAsync(p => p.Id, cancellationToken);
        foreach (var painter in file.PainterList)
        {
            if (!painters.TryGetValue(painter.Id, out var existing))
            {
                await Attempt($"painter {painter.Id}", () => SavePainterAsync(painter.Id, painter.Surface, painter.Steps, adminId, cancellationToken));
            }
            else if (existing.Surface == painter.Surface && Same(existing.Steps, painter.Steps))
            {
                unchanged.Add($"painter {painter.Id}");
            }
            else
            {
                await Attempt($"painter {painter.Id}", () => SavePainterAsync(painter.Id, painter.Surface, painter.Steps, adminId, cancellationToken), "replaced (the file differs)");
            }
        }

        // Wildlife too: a look names its creatures.
        var creatures = await db.WildlifeRecipes.AsNoTracking().ToDictionaryAsync(w => w.Id, cancellationToken);
        foreach (var creature in file.WildlifeList)
        {
            if (!creatures.TryGetValue(creature.Id, out var existing))
            {
                await Attempt($"wildlife {creature.Id}", () => SaveWildlifeAsync(creature.Id, creature.Parts, creature.Motion, adminId, cancellationToken));
            }
            else if (Same(existing.Parts, creature.Parts) && Same(existing.Motion, creature.Motion))
            {
                unchanged.Add($"wildlife {creature.Id}");
            }
            else
            {
                problems.Add($"wildlife {creature.Id}: differs from the live recipe; change it in the admin.");
            }
        }

        var looks = await db.RoomLooks.AsNoTracking().ToDictionaryAsync(l => l.Id, cancellationToken);
        var roomsOfFile = file.RoomList.Select(r => r.Id).ToHashSet();
        var roomsWithVersions = (await db.RoomVersions.AsNoTracking().Where(v => v.State != RoomVersionState.Archived).Select(v => v.RoomId).ToListAsync(cancellationToken)).ToHashSet();
        // A room's look goes live with the room, so it is in the room's entry; these are only the looks of places that are no room of the book (a player's home).
        foreach (var (id, look) in file.LookList.Select(l => (l.Id, l.Look)))
        {
            if (roomsOfFile.Contains(id) || roomsWithVersions.Contains(id))
            {
                problems.Add($"look {id}: {id} is a room, so its look goes in the room's own entry (rooms, look): it is drafted, scheduled and published with the room.");
            }
            else if (!looks.TryGetValue(id, out var existing))
            {
                await Attempt($"look {id}", () => SaveLookAsync(id, look, adminId, cancellationToken));
            }
            else if (Same(existing.Look, look))
            {
                unchanged.Add($"look {id}");
            }
            else
            {
                await Attempt($"look {id}", () => SaveLookAsync(id, look, adminId, cancellationToken), "replaced (no room has it)");
            }
        }

        var variants = await db.LookVariants.AsNoTracking().ToDictionaryAsync(v => v.Id, cancellationToken);
        foreach (var variant in file.VariantList)
        {
            if (!variants.TryGetValue(variant.Id, out var existing))
            {
                await Attempt($"variant {variant.Id}", () => SaveVariantAsync(variant.Id, new LookVariant(variant.Sky, variant.WallColour, variant.Floor), adminId, cancellationToken));
            }
            else if (existing.Sky == variant.Sky && existing.WallColour == variant.WallColour && Same(existing.Floor, variant.Floor))
            {
                unchanged.Add($"variant {variant.Id}");
            }
            else
            {
                await Attempt($"variant {variant.Id}", () => SaveVariantAsync(variant.Id, new LookVariant(variant.Sky, variant.WallColour, variant.Floor), adminId, cancellationToken), "replaced (the file differs)");
            }
        }

        foreach (var room in file.RoomList)
        {
            var detail = await GetAsync(room.Id, cancellationToken);
            var live = looks.TryGetValue(room.Id, out var liveEntry) ? liveEntry.Look : null;
            if (detail?.Published is { } published && Same(published, room.Layout) && detail.Draft is null && (room.Look is null || Same(live, room.Look)))
            {
                unchanged.Add($"room {room.Id}");
            }
            else if (detail?.Draft is { } draft && Same(draft, room.Layout) && (room.Look is null ? detail.DraftLook is null : Same(detail.DraftLook ?? live, room.Look)))
            {
                unchanged.Add($"room {room.Id} (already a draft)");
            }
            else
            {
                try
                {
                    await SaveDraftAsync(room.Id, room.Layout, adminId, null, cancellationToken, room.Look);
                    if (room.Look is null && detail?.DraftLook is not null)
                    {
                        await ClearDraftLookAsync(room.Id, adminId, cancellationToken);
                    }

                    applied.Add($"room {room.Id}: saved as a draft");
                }
                catch (DomainException exception)
                {
                    problems.Add($"room {room.Id}: {exception.Message}");
                }
            }
        }

        var overlays = (await db.RoomOverlays.AsNoTracking().ToListAsync(cancellationToken)).Select(o => o.ToOverlay()).ToDictionary(o => (o.RoomId, o.Id));
        var pending = (await db.RoomVersions.AsNoTracking().Where(v => v.State == RoomVersionState.Draft && v.Overlays != null).ToListAsync(cancellationToken))
            .SelectMany(v => v.Overlays!.Brings).ToDictionary(o => (o.RoomId, o.Id));
        // After the rooms, so a draft this file just saved counts: what an overlay waits for is read from the rooms' real state.
        var states = (await db.RoomVersions.AsNoTracking().Where(v => v.State == RoomVersionState.Published || v.State == RoomVersionState.Draft).Select(v => new { v.RoomId, v.State }).ToListAsync(cancellationToken))
            .GroupBy(v => v.RoomId).ToDictionary(g => g.Key, g => g.Select(v => v.State).ToHashSet());
        foreach (var overlay in file.OverlayList)
        {
            if (!states.ContainsKey(overlay.RoomId))
            {
                problems.Add($"overlay {overlay.RoomId}/{overlay.Id}: there is no published or draft room {overlay.RoomId}");
                continue;
            }

            // What the overlay will be once the room's draft is published: the draft's own when it has one, else the live one.
            var current = pending.TryGetValue((overlay.RoomId, overlay.Id), out var waiting) ? waiting : overlays.GetValueOrDefault((overlay.RoomId, overlay.Id));
            if (current is null)
            {
                await Attempt($"overlay {overlay.RoomId}/{overlay.Id}", () => DraftOverlayAsync(overlay, adminId, cancellationToken), $"waits in {overlay.RoomId}'s draft");
            }
            else if (Same(current, overlay))
            {
                unchanged.Add($"overlay {overlay.RoomId}/{overlay.Id}");
            }
            else
            {
                await Attempt($"overlay {overlay.RoomId}/{overlay.Id}", () => DraftOverlayAsync(overlay, adminId, cancellationToken), $"waits in {overlay.RoomId}'s draft (the file differs)");
            }
        }

        if (file.RoomList.Count > 0)
        {
            // The rooms of one file lead to each other, so they are only right as a set, not one at a time against the live rooms.
            problems.AddRange(await ProblemsWithAsync(
                file.RoomList.ToDictionary(r => r.Id, r => r.Layout),
                file.RoomList.Where(r => r.Look is not null).ToDictionary(r => r.Id, r => r.Look!),
                cancellationToken,
                pending: new VersionOverlays { Brings = [.. file.OverlayList.Where(o => file.RoomList.Any(r => r.Id == o.RoomId))] }));
        }

        var touched = file.RoomList.Select(r => r.Id).Concat(file.OverlayList.Select(o => o.RoomId)).ToHashSet();
        var drafts = (await db.RoomVersions.AsNoTracking().Where(v => v.State == RoomVersionState.Draft).Select(v => v.RoomId).ToListAsync(cancellationToken)).Where(touched.Contains).Order(StringComparer.Ordinal).ToList();
        return new ImportReport(applied, unchanged, problems, drafts);

        async Task Attempt(string what, Func<Task> save, string done = "saved")
        {
            try
            {
                await save();
                applied.Add($"{what}: {done}");
            }
            catch (DomainException exception)
            {
                problems.Add($"{what}: {exception.Message}");
            }
        }
    }

    public async Task<ContentExport> ExportAsync(CancellationToken cancellationToken)
    {
        var published = await db.RoomVersions.AsNoTracking().Where(v => v.State == RoomVersionState.Published).ToListAsync(cancellationToken);
        var overlays = await db.RoomOverlays.AsNoTracking().ToListAsync(cancellationToken);
        var looks = await db.RoomLooks.AsNoTracking().OrderBy(l => l.Id).ToListAsync(cancellationToken);
        var roomIds = published.Select(v => v.RoomId).ToHashSet();
        return new ContentExport(
            [.. published
                .OrderBy(v => v.RoomId == RoomBook.StartingRoom ? 0 : 1).ThenBy(v => v.RoomId, StringComparer.Ordinal)
                .Select(v => new ExportedRoom(v.RoomId, v.Layout, looks.FirstOrDefault(l => l.Id == v.RoomId)?.Look))],
            [.. overlays.Select(o => o.ToOverlay()).OrderBy(o => o.RoomId, StringComparer.Ordinal).ThenBy(o => o.Id, StringComparer.Ordinal)],
            new ExportedLooks(
                [.. looks.Where(l => !roomIds.Contains(l.Id)).Select(l => new { l.Id, l.Look })],
                [.. (await db.LookVariants.AsNoTracking().OrderBy(v => v.Id).ToListAsync(cancellationToken)).Select(v => new { v.Id, v.Sky, v.WallColour, v.Floor })]),
            [.. (await db.PainterRecipes.AsNoTracking().OrderBy(r => r.Id).ToListAsync(cancellationToken)).Select(r => new { r.Id, r.Surface, r.Steps })],
            [.. (await db.WildlifeRecipes.AsNoTracking().OrderBy(r => r.Id).ToListAsync(cancellationToken)).Select(r => new { r.Id, r.Parts, r.Motion })],
            [.. (await db.PropDesigns.AsNoTracking().OrderBy(d => d.Kind).ToListAsync(cancellationToken)).Select(d => new { d.Kind, d.Size, d.Parts, d.Growth })]);
    }

    public async Task<RoomDetail?> GetAsync(string roomId, CancellationToken cancellationToken)
    {
        var versions = await db.RoomVersions.AsNoTracking().Where(v => v.RoomId == roomId).OrderByDescending(v => v.Number).ToListAsync(cancellationToken);
        if (versions.Count == 0)
        {
            return null;
        }

        var live = (await db.RoomOverlays.AsNoTracking().Where(o => o.RoomId == roomId).ToListAsync(cancellationToken)).ConvertAll(o => o.ToOverlay());
        var draft = versions.FirstOrDefault(v => v.State == RoomVersionState.Draft);
        var changes = draft?.Overlays ?? new VersionOverlays();
        return new RoomDetail(
            roomId,
            [.. versions.Select(v => new VersionSummary(v.Number, v.State, v.CreatedAt, v.PublishedAt))],
            versions.FirstOrDefault(v => v.State == RoomVersionState.Published)?.Layout,
            draft?.Layout,
            // What the room will have once its draft is published.
            [.. changes.LaidOver(live).OrderBy(o => o.Id, StringComparer.Ordinal)],
            draft?.Revision,
            draft?.GoLiveAt,
            draft?.Look,
            [.. changes.Brings.Select(o => o.Id).Order(StringComparer.Ordinal)],
            [.. live.Select(o => o.Id).Order(StringComparer.Ordinal)],
            [.. changes.Takes.OrderBy(o => o.Id, StringComparer.Ordinal)]);
    }

    public async Task<IReadOnlyList<string>> SaveDraftAsync(string roomId, RoomLayout layout, Guid adminId, int? expectedRevision, CancellationToken cancellationToken, RoomLook? look = null)
    {
        ArgumentNullException.ThrowIfNull(layout);
        if (look is not null)
        {
            ThrowIfProblems(look.Problems(roomId, await LookNamesAsync(cancellationToken)));
        }

        var versions = await db.RoomVersions.Where(v => v.RoomId == roomId).ToListAsync(cancellationToken);
        var draft = versions.FirstOrDefault(v => v.State == RoomVersionState.Draft);
        if (expectedRevision is not null && draft?.Revision != expectedRevision)
        {
            throw new DomainException($"{roomId}'s draft has been changed (or published, or dropped) since you opened it: open it again to see what is there, then make your change again.");
        }

        // The floor drawn lies under all a cat may walk on, whichever of the two this save changes: the look saved with it, else
        // the one the draft has, else the live one.
        var drawn = look ?? draft?.Look ?? (await db.RoomLooks.AsNoTracking().FirstOrDefaultAsync(l => l.Id == roomId, cancellationToken))?.Look;
        ThrowIfProblems(drawn?.FloorProblems(roomId, layout) ?? []);

        if (draft is null)
        {
            db.RoomVersions.Add(RoomVersion.Draft(roomId, versions.Select(v => v.Number).DefaultIfEmpty(0).Max() + 1, layout, adminId, time.GetUtcNow(), look));
        }
        else
        {
            draft.Edit(layout, look);
        }

        Audit(adminId, "draft-saved", roomId, draft is null ? "a new draft" : $"draft over revision {draft.Revision - 1}", new RoomContent(layout, look ?? draft?.Look));
        await SaveAsync(cancellationToken);
        // The admins' preview world plays drafts: this pod has it at once, the others within a few seconds.
        await library.RefreshAsync(cancellationToken);
        return await ProblemsWithAsync(roomId, layout, look ?? draft?.Look, cancellationToken, draft?.Overlays);
    }

    public async Task DiscardDraftAsync(string roomId, Guid adminId, CancellationToken cancellationToken)
    {
        var draft = await db.RoomVersions.FirstOrDefaultAsync(v => v.RoomId == roomId && v.State == RoomVersionState.Draft, cancellationToken)
            ?? throw new DomainException("This room has no draft.");
        db.RoomVersions.Remove(draft);
        Audit(adminId, "draft-discarded", roomId, $"version {draft.Number}");
        await SaveAsync(cancellationToken);
        await library.RefreshAsync(cancellationToken);
    }

    public async Task PublishAsync(string roomId, IReadOnlyList<string> together, Guid adminId, CancellationToken cancellationToken, IReadOnlyList<string>? retire = null)
    {
        var drafts = await DraftsOfAsync(roomId, together, cancellationToken);
        await PublishAsync(drafts, adminId, "published", _ => string.Empty, cancellationToken, retire ?? []);
    }

    public async Task RetireAsync(IReadOnlyList<string> roomIds, Guid adminId, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(roomIds);
        if (roomIds.Count == 0)
        {
            throw new DomainException("Say which rooms to retire.");
        }

        await PublishAsync([], adminId, "published", _ => string.Empty, cancellationToken, roomIds);
    }

    public async Task ScheduleAsync(string roomId, IReadOnlyList<string> together, DateTimeOffset at, Guid adminId, CancellationToken cancellationToken)
    {
        var drafts = await DraftsOfAsync(roomId, together, cancellationToken);
        ThrowIfProblems(await ProblemsWithAsync(drafts.ToDictionary(d => d.RoomId, d => d.Layout), LooksOf(drafts), cancellationToken, pending: PendingOf(drafts)));
        var now = time.GetUtcNow();
        foreach (var draft in drafts)
        {
            draft.Schedule(at, adminId, now);
            Audit(adminId, "publish-scheduled", draft.RoomId, $"version {draft.Number} to go live at {at:u}");
        }

        await SaveAsync(cancellationToken);
    }

    public async Task UnscheduleAsync(string roomId, Guid adminId, CancellationToken cancellationToken)
    {
        var draft = await db.RoomVersions.FirstOrDefaultAsync(v => v.RoomId == roomId && v.State == RoomVersionState.Draft && v.GoLiveAt != null, cancellationToken)
            ?? throw new DomainException("This room has no scheduled draft.");
        draft.Unschedule();
        Audit(adminId, "schedule-removed", roomId, $"version {draft.Number}");
        await SaveAsync(cancellationToken);
    }

    public async Task<int> PublishDueAsync(CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        var due = await db.RoomVersions.Where(v => v.State == RoomVersionState.Draft && v.GoLiveAt != null && v.GoLiveAt <= now).ToListAsync(cancellationToken);
        if (due.Count == 0)
        {
            return 0;
        }

        var problems = await ProblemsWithAsync(due.ToDictionary(d => d.RoomId, d => d.Layout), LooksOf(due), cancellationToken, pending: PendingOf(due));
        if (problems.Count > 0)
        {
            foreach (var draft in due)
            {
                var by = draft.ScheduledBy;
                draft.Unschedule();
                Audit(by, "schedule-failed", draft.RoomId, Truncate($"version {draft.Number} not published: {string.Join(" ", problems)}"));
            }

            await SaveAsync(cancellationToken);
            return 0;
        }

        try
        {
            await PublishAsync(due, due[0].ScheduledBy, "published", d => $" (scheduled for {d.GoLiveAt:u})", cancellationToken);
        }
        catch (DomainException)
        {
            return 0;
        }

        return due.Count;
    }

    private async Task<List<RoomVersion>> DraftsOfAsync(string roomId, IReadOnlyList<string> together, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(together);
        string[] ids = [.. together.Append(roomId).Distinct()];
        var drafts = await db.RoomVersions.Where(v => ids.Contains(v.RoomId) && v.State == RoomVersionState.Draft).ToListAsync(cancellationToken);
        var without = ids.Where(id => drafts.All(d => d.RoomId != id)).ToList();
        if (without.Count > 0)
        {
            throw new DomainException($"{string.Join(", ", without)} has no draft.");
        }

        return drafts;
    }

    private static string Truncate(string text) => text.Length <= 500 ? text : text[..497] + "...";

    public async Task RollbackAsync(string roomId, int number, Guid adminId, CancellationToken cancellationToken)
    {
        var versions = await db.RoomVersions.Where(v => v.RoomId == roomId).ToListAsync(cancellationToken);
        var old = versions.FirstOrDefault(v => v.Number == number) ?? throw new DomainException($"{roomId} has no version {number}.");
        var existing = versions.FirstOrDefault(v => v.State == RoomVersionState.Draft);
        if (existing is not null)
        {
            db.RoomVersions.Remove(existing);
            versions.Remove(existing);
        }

        var live = await LiveOverlaysAsync(roomId, cancellationToken);
        if (old.State == RoomVersionState.Published)
        {
            // Back to the version that is live: with the overlays that are.
            old.KeepOverlays(live);
        }

        var back = old.DraftFrom(versions.Max(v => v.Number) + 1, adminId, time.GetUtcNow(), live);
        db.RoomVersions.Add(back);
        await SaveAsync(cancellationToken);
        await PublishAsync([back], adminId, "rolled-back", _ => $" (a copy of version {number})", cancellationToken);
    }

    public async Task SaveOverlayAsync(RoomOverlay overlay, Guid adminId, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(overlay);
        var published = await PublishedLayoutsAsync(cancellationToken);
        var draft = await db.RoomVersions.FirstOrDefaultAsync(v => v.RoomId == overlay.RoomId && v.State == RoomVersionState.Draft, cancellationToken);
        if (draft is null)
        {
            if (!published.ContainsKey(overlay.RoomId))
            {
                throw new DomainException($"There is no published or draft room {overlay.RoomId}.");
            }

            var overlays = OverlaysOfRooms(published, (await db.RoomOverlays.AsNoTracking().ToListAsync(cancellationToken))
                .Select(entry => entry.ToOverlay())
                .Where(o => o.RoomId != overlay.RoomId || o.Id != overlay.Id)
                .Append(overlay));
            ThrowIfProblems([.. RoomBook.Problems(published, overlays), .. await LookProblemsAsync(published, overlays, new Dictionary<string, RoomLook>(), cancellationToken)]);
            var entry = await db.RoomOverlays.FirstOrDefaultAsync(o => o.RoomId == overlay.RoomId && o.Id == overlay.Id, cancellationToken);
            if (entry is null)
            {
                db.RoomOverlays.Add(RoomOverlayEntry.Of(overlay));
            }
            else
            {
                entry.Replace(overlay);
            }

            Audit(adminId, "overlay-saved", $"{overlay.RoomId}/{overlay.Id}", overlay.Name);
            await SaveAsync(cancellationToken);
            await library.RefreshAsync(cancellationToken);
            return;
        }

        await AddToDraftAsync(draft, overlay, adminId, cancellationToken);
    }

    /// <summary>
    /// Keeps an overlay with the room's draft, making one of the live layout for a room that has none: what an import brings to a live
    /// room, a changed overlay or a new one, waits to be published like the rest of the room.
    /// </summary>
    private async Task DraftOverlayAsync(RoomOverlay overlay, Guid adminId, CancellationToken cancellationToken)
    {
        var versions = await db.RoomVersions.Where(v => v.RoomId == overlay.RoomId).ToListAsync(cancellationToken);
        var draft = versions.FirstOrDefault(v => v.State == RoomVersionState.Draft);
        if (draft is null)
        {
            var live = versions.FirstOrDefault(v => v.State == RoomVersionState.Published)
                ?? throw new DomainException($"There is no published or draft room {overlay.RoomId}.");
            // Checked before there is a draft: one that cannot go with the room leaves none behind.
            ThrowIfProblems(await ProblemsWithAsync(overlay.RoomId, live.Layout, null, cancellationToken, new VersionOverlays { Brings = [overlay] }));
            draft = DraftOfLive(live, versions, overlay.Id, adminId);
        }

        await AddToDraftAsync(draft, overlay, adminId, cancellationToken);
    }

    /// <summary>A draft of the live room as it is, for a change to its overlays to wait in.</summary>
    private RoomVersion DraftOfLive(RoomVersion live, IEnumerable<RoomVersion> versions, string overlayId, Guid adminId)
    {
        var draft = RoomVersion.Draft(live.RoomId, versions.Max(v => v.Number) + 1, live.Layout, adminId, time.GetUtcNow());
        db.RoomVersions.Add(draft);
        Audit(adminId, "draft-saved", live.RoomId, $"a new draft, for the overlay {overlayId}", new RoomContent(live.Layout, null));
        return draft;
    }

    private async Task<List<RoomOverlay>> LiveOverlaysAsync(string roomId, CancellationToken cancellationToken) =>
        (await db.RoomOverlays.AsNoTracking().Where(o => o.RoomId == roomId).ToListAsync(cancellationToken)).ConvertAll(o => o.ToOverlay());

    /// <summary>The overlay waits with the draft, and is checked against the draft's layout as the draft is, so it can only go live together with that layout.</summary>
    private async Task AddToDraftAsync(RoomVersion draft, RoomOverlay overlay, Guid adminId, CancellationToken cancellationToken)
    {
        var variants = await db.LookVariants.AsNoTracking().Select(v => v.Id).ToListAsync(cancellationToken);
        var problems = new List<string>();
        if (string.IsNullOrWhiteSpace(overlay.Id) || string.IsNullOrWhiteSpace(overlay.Name))
        {
            problems.Add($"{overlay.RoomId}/{overlay.Id}: has no ID or no name");
        }

        if (overlay.Window.Problem is { } window)
        {
            problems.Add($"{overlay.RoomId}/{overlay.Id}: {window}");
        }

        if (overlay.Look is not null && !variants.Contains(overlay.Look))
        {
            problems.Add($"{overlay.RoomId}/{overlay.Id}: its look '{overlay.Look}' is not one of ({string.Join(", ", variants)}).");
        }

        ThrowIfProblems(problems);
        draft.SetOverlay(overlay);
        Audit(adminId, "overlay-saved", $"{overlay.RoomId}/{overlay.Id}", $"{overlay.Name} (with the draft, version {draft.Number})");
        await SaveAsync(cancellationToken);
        await library.RefreshAsync(cancellationToken);
    }

    public async Task DeleteOverlayAsync(string roomId, string overlayId, Guid adminId, CancellationToken cancellationToken)
    {
        var versions = await db.RoomVersions.Where(v => v.RoomId == roomId).ToListAsync(cancellationToken);
        var draft = versions.FirstOrDefault(v => v.State == RoomVersionState.Draft);
        var live = await db.RoomOverlays.FirstOrDefaultAsync(o => o.RoomId == roomId && o.Id == overlayId, cancellationToken);
        if (draft?.Overlays?.Brings.Any(o => o.Id == overlayId) == true)
        {
            draft.LeaveOverlay(overlayId);
            Audit(adminId, "overlay-change-dropped", $"{roomId}/{overlayId}", live is null ? "it was never live" : "the live one stays");
        }
        else if (live is null)
        {
            throw new DomainException($"{roomId} has no overlay {overlayId}.");
        }
        else if (draft is null && versions.All(v => v.State != RoomVersionState.Published))
        {
            // Left over from a room that is out of the game: no player has it, and there is nothing to publish.
            db.RoomOverlays.Remove(live);
            Audit(adminId, "overlay-deleted", $"{roomId}/{overlayId}", string.Empty);
        }
        else
        {
            draft ??= DraftOfLive(versions.Single(v => v.State == RoomVersionState.Published), versions, overlayId, adminId);
            draft.TakeOverlay(live.ToOverlay());
            Audit(adminId, "overlay-leaves", $"{roomId}/{overlayId}", $"with the draft, version {draft.Number}");
        }

        await SaveAsync(cancellationToken);
        await library.RefreshAsync(cancellationToken);
    }

    public async Task KeepOverlayAsync(string roomId, string overlayId, Guid adminId, CancellationToken cancellationToken)
    {
        var draft = await db.RoomVersions.FirstOrDefaultAsync(v => v.RoomId == roomId && v.State == RoomVersionState.Draft, cancellationToken);
        if (draft?.Overlays?.Takes.Any(o => o.Id == overlayId) != true)
        {
            throw new DomainException($"{roomId}'s draft does not take the overlay {overlayId} away.");
        }

        draft.LeaveOverlay(overlayId);
        Audit(adminId, "overlay-stays", $"{roomId}/{overlayId}", $"version {draft.Number} leaves it as it is");
        await SaveAsync(cancellationToken);
        await library.RefreshAsync(cancellationToken);
    }

    public async Task ClearDraftLookAsync(string id, Guid adminId, CancellationToken cancellationToken)
    {
        var draft = await db.RoomVersions.FirstOrDefaultAsync(v => v.RoomId == id && v.State == RoomVersionState.Draft && v.Look != null, cancellationToken)
            ?? throw new DomainException($"{id} has no draft with a look.");
        draft.ClearLook();
        Audit(adminId, "draft-look-cleared", id, $"version {draft.Number}");
        await SaveAsync(cancellationToken);
    }

    public async Task SaveLookAsync(string id, RoomLook look, Guid adminId, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(look);
        var now = time.GetUtcNow();
        var names = await LookNamesAsync(cancellationToken);
        var versions = await db.RoomVersions.Where(v => v.RoomId == id && v.State != RoomVersionState.Archived).ToListAsync(cancellationToken);
        if (versions.Count > 0)
        {
            ThrowIfProblems(look.Problems(id, names));
            var scheduleRemoved = string.Empty;
            var draft = versions.FirstOrDefault(v => v.State == RoomVersionState.Draft);
            ThrowIfProblems(look.FloorProblems(id, (draft ?? versions[0]).Layout));
            if (draft is null)
            {
                var all = await db.RoomVersions.Where(v => v.RoomId == id).Select(v => v.Number).ToListAsync(cancellationToken);
                draft = RoomVersion.Draft(id, all.Max() + 1, versions[0].Layout, adminId, now, look);
                db.RoomVersions.Add(draft);
            }
            else
            {
                var wasScheduled = draft.GoLiveAt is not null;
                draft.Edit(draft.Layout, look);
                scheduleRemoved = wasScheduled ? " (its schedule was taken off)" : string.Empty;
            }

            Audit(adminId, "draft-look-saved", id, $"version {draft.Number}{scheduleRemoved}", new RoomContent(draft.Layout, look));
            await SaveAsync(cancellationToken);
            return;
        }

        var entry = await db.RoomLooks.FirstOrDefaultAsync(l => l.Id == id, cancellationToken);
        if (entry is null)
        {
            db.RoomLooks.Add(RoomLookEntry.Of(id, look, now, names));
        }
        else
        {
            entry.Replace(look, now, names);
        }

        Audit(adminId, "look-saved", id, string.Empty);
        await SaveAsync(cancellationToken);
    }

    public async Task SaveVariantAsync(string name, LookVariant variant, Guid adminId, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(variant);
        var now = time.GetUtcNow();
        var names = await LookNamesAsync(cancellationToken);
        var entry = await db.LookVariants.FirstOrDefaultAsync(v => v.Id == name, cancellationToken);
        if (entry is null)
        {
            db.LookVariants.Add(LookVariantEntry.Of(name, variant, now, names));
        }
        else
        {
            entry.Replace(variant, now, names);
        }

        Audit(adminId, "variant-saved", name, string.Empty);
        await SaveAsync(cancellationToken);
    }

    public async Task DeleteVariantAsync(string name, Guid adminId, CancellationToken cancellationToken)
    {
        var entry = await db.LookVariants.FirstOrDefaultAsync(v => v.Id == name, cancellationToken)
            ?? throw new DomainException($"There is no look {name}.");
        var users = await db.RoomOverlays.AsNoTracking().Where(o => o.Look == name).Select(o => o.RoomId + "/" + o.Id).ToListAsync(cancellationToken);
        users.AddRange(await UsedByLooksAsync(look => (look.Backdrop.Seasons ?? []).Any(season => season.Look == name), cancellationToken));
        if (users.Count > 0)
        {
            throw new DomainException($"The look {name} is in use by {string.Join(", ", users)}.");
        }

        db.LookVariants.Remove(entry);
        Audit(adminId, "variant-deleted", name, string.Empty);
        await SaveAsync(cancellationToken);
    }

    private const string DesignImported = "prop-design-saved";

    private const string DesignEdited = "prop-design-edited";

    public async Task SavePropDesignAsync(string kind, double size, IReadOnlyList<PropPart> parts, IReadOnlyList<PropGrowth>? growth, ContentFile reviewed, Guid adminId, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(reviewed);
        var design = await db.PropDesigns.FirstOrDefaultAsync(d => d.Kind == kind, cancellationToken)
            ?? throw new DomainException($"There is no prop design {kind}.");
        design.Replace(size, parts, time.GetUtcNow(), growth);
        var filed = reviewed.PropDesignList.FirstOrDefault(d => d.Kind == kind);
        Audit(adminId, DesignEdited, kind, filed is null ? "" : Fingerprint(filed));
        await SaveAsync(cancellationToken);
    }

    /// <summary>Whether the design's last change was an admin's, made when the file said about it what it says now.</summary>
    private async Task<bool> KeptEditAsync(DraftPropDesign filed, CancellationToken cancellationToken)
    {
        var last = await LastDesignChangeAsync(filed.Kind, cancellationToken);
        return last?.Action == DesignEdited && last.Detail == Fingerprint(filed);
    }

    private Task<RoomAuditEntry?> LastDesignChangeAsync(string kind, CancellationToken cancellationToken) => db.RoomAudit.AsNoTracking()
        .Where(a => a.Target == kind && (a.Action == DesignEdited || a.Action == DesignImported))
        .OrderByDescending(a => a.At).FirstOrDefaultAsync(cancellationToken);

    private static string Fingerprint(DraftPropDesign design) => Convert.ToHexStringLower(SHA256.HashData(
        JsonSerializer.SerializeToUtf8Bytes(new { design.Size, design.Parts, Growth = design.Growth ?? [] }, ContentFile.Json)));

    public async Task SavePainterAsync(string name, string surface, IReadOnlyList<PaintStep> steps, Guid adminId, CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        var entry = await db.PainterRecipes.FirstOrDefaultAsync(r => r.Id == name, cancellationToken);
        if (entry is null)
        {
            db.PainterRecipes.Add(PainterRecipeEntry.Of(name, surface, steps, now));
        }
        else
        {
            if (entry.Surface != surface && await PainterUsersAsync(name, cancellationToken) is { Count: > 0 } users)
            {
                throw new DomainException($"The painter {name} is in use by {string.Join(", ", users)}: it cannot change what it paints.");
            }

            entry.Replace(surface, steps, now);
        }

        Audit(adminId, "painter-saved", name, surface);
        await SaveAsync(cancellationToken);
    }

    public async Task DeletePainterAsync(string name, Guid adminId, CancellationToken cancellationToken)
    {
        var entry = await db.PainterRecipes.FirstOrDefaultAsync(r => r.Id == name, cancellationToken)
            ?? throw new DomainException($"There is no painter {name}.");
        if (await PainterUsersAsync(name, cancellationToken) is { Count: > 0 } users)
        {
            throw new DomainException($"The painter {name} is in use by {string.Join(", ", users)}.");
        }

        db.PainterRecipes.Remove(entry);
        Audit(adminId, "painter-deleted", name, string.Empty);
        await SaveAsync(cancellationToken);
    }

    public async Task SaveWildlifeAsync(string name, IReadOnlyList<PropPart> parts, WildlifeMotion motion, Guid adminId, CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        var entry = await db.WildlifeRecipes.FirstOrDefaultAsync(r => r.Id == name, cancellationToken);
        if (entry is null)
        {
            db.WildlifeRecipes.Add(WildlifeRecipeEntry.Of(name, parts, motion, now));
        }
        else
        {
            entry.Replace(parts, motion, now);
        }

        Audit(adminId, "wildlife-saved", name, motion?.Kind ?? string.Empty);
        await SaveAsync(cancellationToken);
    }

    public async Task DeleteWildlifeAsync(string name, Guid adminId, CancellationToken cancellationToken)
    {
        var entry = await db.WildlifeRecipes.FirstOrDefaultAsync(r => r.Id == name, cancellationToken)
            ?? throw new DomainException($"There is no creature {name}.");
        if (await UsedByLooksAsync(look => look.Wildlife == name, cancellationToken) is { Count: > 0 } users)
        {
            throw new DomainException($"The creature {name} is in use by {string.Join(", ", users)}.");
        }

        db.WildlifeRecipes.Remove(entry);
        Audit(adminId, "wildlife-deleted", name, string.Empty);
        await SaveAsync(cancellationToken);
    }

    private async Task<LookNames> LookNamesAsync(CancellationToken cancellationToken) =>
        LookNames.BuiltIn.With(
            (await db.PainterRecipes.AsNoTracking().Select(r => new { r.Surface, r.Id }).ToListAsync(cancellationToken)).Select(r => (r.Surface, r.Id)),
            await db.WildlifeRecipes.AsNoTracking().Select(r => r.Id).ToListAsync(cancellationToken)) with
        {
            Variants = await db.LookVariants.AsNoTracking().OrderBy(v => v.Id).Select(v => v.Id).ToListAsync(cancellationToken),
        };

    /// <summary>The looks and the seasonal variants that paint with a painter (a variant's own floor too), by name.</summary>
    private async Task<List<string>> PainterUsersAsync(string name, CancellationToken cancellationToken)
    {
        var users = await UsedByLooksAsync(look => look.Floor?.Painter == name || look.Wall?.Painter == name, cancellationToken);
        users.AddRange(await db.LookVariants.AsNoTracking().Where(v => v.FloorPainter == name).Select(v => "variant " + v.Id).ToListAsync(cancellationToken));
        return users;
    }

    private async Task<List<string>> UsedByLooksAsync(Func<RoomLook, bool> uses, CancellationToken cancellationToken) =>
    [
        .. (await db.RoomLooks.AsNoTracking().ToListAsync(cancellationToken)).Where(entry => uses(entry.Look)).Select(entry => entry.Id),
        .. (await db.RoomVersions.AsNoTracking().Where(v => v.State == RoomVersionState.Draft).ToListAsync(cancellationToken))
            .Where(v => v.Look is not null && uses(v.Look)).Select(v => $"{v.RoomId} (draft)"),
    ];

    public async Task<IReadOnlyList<AuditLine>> AuditAsync(int limit, CancellationToken cancellationToken) =>
        [.. (await db.RoomAudit.AsNoTracking().OrderByDescending(a => a.At).Take(Math.Clamp(limit, 1, 500)).ToListAsync(cancellationToken))
            .Select(a => new AuditLine(a.At, a.AdminId, a.Action, a.Target, a.Detail))];

    public async Task<IReadOnlyList<HistoryEntry>> HistoryAsync(string roomId, int limit, CancellationToken cancellationToken) =>
        [.. (await db.RoomAudit.AsNoTracking().Where(a => a.Target == roomId && a.Content != null).OrderByDescending(a => a.At).Take(Math.Clamp(limit, 1, 200)).ToListAsync(cancellationToken))
            .Select(a => new HistoryEntry(a.Id, a.At, a.AdminId, a.Action, a.Detail, a.Content!.Layout, a.Content.Look))];

    private void Audit(Guid? adminId, string action, string target, string detail, RoomContent? content = null) =>
        db.RoomAudit.Add(RoomAuditEntry.Of(adminId, action, target, detail, time.GetUtcNow(), content));

    private static bool SameLook(RoomLook a, RoomLook b) => JsonSerializer.Serialize(a, ContentFile.Json) == JsonSerializer.Serialize(b, ContentFile.Json);

    private static Dictionary<string, RoomLook> LooksOf(IEnumerable<RoomVersion> drafts) =>
        drafts.Where(d => d.Look is not null).ToDictionary(d => d.RoomId, d => d.Look!);

    private async Task PublishAsync(
        List<RoomVersion> drafts, Guid? adminId, string action, Func<RoomVersion, string> note, CancellationToken cancellationToken, IReadOnlyList<string>? retire = null)
    {
        string[] retired = [.. (retire ?? []).Distinct()];
        var draftIds = drafts.Select(d => d.Id).ToList();
        var roomIds = drafts.Select(d => d.RoomId).ToList();
        if (roomIds.Intersect(retired).FirstOrDefault() is { } both)
        {
            throw new DomainException($"{both} cannot be published and retired together.");
        }

        var live = await db.RoomVersions.AsNoTracking().Where(v => v.State == RoomVersionState.Published).Select(v => v.RoomId).ToListAsync(cancellationToken);
        if (retired.Where(id => !live.Contains(id)).ToList() is { Count: > 0 } notLive)
        {
            throw new DomainException($"{string.Join(", ", notLive)} is not live, so it cannot be retired.");
        }

        ThrowIfProblems(await ProblemsWithAsync(drafts.ToDictionary(d => d.RoomId, d => d.Layout), LooksOf(drafts), cancellationToken, retired, PendingOf(drafts)));
        try
        {
            await db.InTransactionAsync(async ct =>
            {
                var going = await db.RoomVersions.Where(v => retired.Contains(v.RoomId) && v.State == RoomVersionState.Published).ToListAsync(ct);
                var wereLive = (await db.RoomOverlays.Where(o => roomIds.Contains(o.RoomId) || retired.Contains(o.RoomId)).ToListAsync(ct)).ConvertAll(o => (o.RoomId, Entry: o, Overlay: o.ToOverlay()));
                IReadOnlyList<RoomOverlay> LiveWith(string roomId) => [.. wereLive.Where(o => o.RoomId == roomId).Select(o => o.Overlay)];
                foreach (var version in going)
                {
                    version.Archive();
                    version.KeepOverlays(LiveWith(version.RoomId));
                    Audit(adminId, "retired", version.RoomId, $"version {version.Number} taken out of the game");
                }

                if (going.Count > 0)
                {
                    await db.SaveChangesAsync(ct);
                }

                var current = await db.RoomVersions.Where(v => roomIds.Contains(v.RoomId) && v.State == RoomVersionState.Published).ToListAsync(ct);
                foreach (var version in current)
                {
                    version.Archive();
                    // Whatever is live with it now, however it came to be: what going back to it brings back.
                    version.KeepOverlays(LiveWith(version.RoomId));
                }

                if (current.Count > 0)
                {
                    await db.SaveChangesAsync(ct);
                }

                var now = time.GetUtcNow();
                var names = await LookNamesAsync(ct);
                var liveLooks = await db.RoomLooks.Where(l => roomIds.Contains(l.Id)).ToDictionaryAsync(l => l.Id, ct);
                foreach (var draft in await db.RoomVersions.Where(v => draftIds.Contains(v.Id)).ToListAsync(ct))
                {
                    var extra = note(draft);
                    liveLooks.TryGetValue(draft.RoomId, out var entry);
                    if (entry is not null)
                    {
                        foreach (var version in current.Where(v => v.RoomId == draft.RoomId))
                        {
                            version.KeepLook(entry.Look);
                        }

                        draft.KeepLook(entry.Look);
                    }

                    var changes = draft.Overlays ?? new VersionOverlays();
                    draft.Publish(now);
                    draft.KeepOverlays([.. changes.LaidOver(LiveWith(draft.RoomId))]);
                    Audit(adminId, action, draft.RoomId, $"version {draft.Number}{extra}");
                    foreach (var overlay in changes.Brings)
                    {
                        var liveOverlay = wereLive.FirstOrDefault(o => VersionOverlays.Same(o.Overlay, overlay)).Entry;
                        if (liveOverlay is null)
                        {
                            db.RoomOverlays.Add(RoomOverlayEntry.Of(overlay));
                        }
                        else
                        {
                            liveOverlay.Replace(overlay);
                        }

                        Audit(adminId, "overlay-saved", $"{overlay.RoomId}/{overlay.Id}", $"{overlay.Name} (published with version {draft.Number})");
                    }

                    foreach (var gone in wereLive.Where(o => changes.Takes.Any(taken => VersionOverlays.Same(taken, o.Overlay))))
                    {
                        db.RoomOverlays.Remove(gone.Entry);
                        Audit(adminId, "overlay-deleted", $"{gone.RoomId}/{gone.Overlay.Id}", $"{gone.Overlay.Name} (taken away with version {draft.Number})");
                    }

                    if (draft.Look is { } look && (entry is null || !SameLook(entry.Look, look)))
                    {
                        if (entry is not null)
                        {
                            entry.Replace(look, now, names);
                        }
                        else
                        {
                            db.RoomLooks.Add(RoomLookEntry.Of(draft.RoomId, look, now, names));
                        }

                        Audit(adminId, "look-saved", draft.RoomId, $"with version {draft.Number}");
                    }
                }

                await db.SaveChangesAsync(ct);
            }, cancellationToken);
        }
        catch (DbUpdateException exception) when (db.IsUniqueViolation(exception))
        {
            throw new DomainException("Someone else changed this room at the same moment: look again and retry.");
        }

        await library.RefreshAsync(cancellationToken);
    }

    private async Task SaveAsync(CancellationToken cancellationToken)
    {
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (db.IsUniqueViolation(exception))
        {
            throw new DomainException("Someone else changed this room at the same moment: look again and retry.");
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new DomainException("Someone else changed this draft at the same moment: open it again and retry.");
        }
    }

    private async Task<Dictionary<string, RoomLayout>> PublishedLayoutsAsync(CancellationToken cancellationToken) =>
        await db.RoomVersions.AsNoTracking()
            .Where(v => v.State == RoomVersionState.Published)
            .ToDictionaryAsync(v => v.RoomId, v => v.Layout, cancellationToken);

    private Task<IReadOnlyList<string>> ProblemsWithAsync(string roomId, RoomLayout layout, RoomLook? look, CancellationToken cancellationToken, VersionOverlays? pending = null) =>
        ProblemsWithAsync(
            new Dictionary<string, RoomLayout> { [roomId] = layout },
            look is null ? new Dictionary<string, RoomLook>() : new Dictionary<string, RoomLook> { [roomId] = look },
            cancellationToken,
            pending: pending);

    private async Task<IReadOnlyList<string>> ProblemsWithAsync(
        IReadOnlyDictionary<string, RoomLayout> replaced, IReadOnlyDictionary<string, RoomLook> looksOf, CancellationToken cancellationToken, IReadOnlyCollection<string>? retired = null, VersionOverlays? pending = null)
    {
        var layouts = await PublishedLayoutsAsync(cancellationToken);
        foreach (var id in retired ?? [])
        {
            layouts.Remove(id);
        }

        foreach (var (id, layout) in replaced)
        {
            layouts[id] = layout;
        }

        // The overlays as they are once the drafts are all published: those they bring in place of the live ones, those they take gone.
        var overlays = OverlaysOfRooms(layouts, (pending ?? new VersionOverlays()).LaidOver((await db.RoomOverlays.AsNoTracking().ToListAsync(cancellationToken)).Select(entry => entry.ToOverlay())));
        return [.. RoomBook.Problems(layouts, overlays), .. await LookProblemsAsync(layouts, overlays, looksOf, cancellationToken, replaced.Keys.ToList())];
    }

    /// <summary>A room is published only with a look to be drawn in, and an overlay only with a look that is there.</summary>
    private async Task<IReadOnlyList<string>> LookProblemsAsync(
        IReadOnlyDictionary<string, RoomLayout> layouts, IReadOnlyList<RoomOverlay> overlays, IReadOnlyDictionary<string, RoomLook> drafted, CancellationToken cancellationToken, IReadOnlyCollection<string>? replaced = null)
    {
        var names = drafted.Count > 0 ? await LookNamesAsync(cancellationToken) : null;
        var looks = (await db.RoomLooks.AsNoTracking().Select(l => l.Id).ToListAsync(cancellationToken)).Concat(drafted.Keys).ToList();
        var variants = await db.LookVariants.AsNoTracking().Select(v => v.Id).ToListAsync(cancellationToken);
        // A placed room, and one whose layout is new, is held to its look as it will be: the draft's, else the live one.
        var onTheMap = layouts.Where(pair => pair.Value.Place is not null || (replaced?.Contains(pair.Key) ?? false)).Select(pair => pair.Key).ToList();
        var live = await db.RoomLooks.AsNoTracking().Where(l => onTheMap.Contains(l.Id)).ToListAsync(cancellationToken);
        var placed = live.Where(l => !drafted.ContainsKey(l.Id)).Select(l => (l.Id, l.Look)).Concat(drafted.Where(pair => onTheMap.Contains(pair.Key)).Select(pair => (Id: pair.Key, Look: pair.Value)));
        return
        [
            .. layouts.Keys.Where(id => !looks.Contains(id)).Order(StringComparer.Ordinal).Select(id => $"{id}: has no look: add one (how it is painted and what is round it) before publishing."),
            .. drafted.OrderBy(pair => pair.Key, StringComparer.Ordinal).SelectMany(pair => pair.Value.Problems(pair.Key, names)),
            .. placed.OrderBy(room => room.Id, StringComparer.Ordinal).SelectMany(room => room.Look.PlaceProblems(room.Id, layouts[room.Id])),
            .. layouts.Where(pair => pair.Value.Look is not null && !variants.Contains(pair.Value.Look)).Select(pair => $"{pair.Key}: its look '{pair.Value.Look}' is not one of ({string.Join(", ", variants)})."),
            .. overlays.Where(o => o.Look is not null && !variants.Contains(o.Look)).Select(o => $"{o.RoomId}/{o.Id}: its look '{o.Look}' is not one of ({string.Join(", ", variants)})."),
        ];
    }

    /// <summary>What <paramref name="drafts"/>, published together, change of their rooms' overlays.</summary>
    private static VersionOverlays PendingOf(IReadOnlyCollection<RoomVersion> drafts) => new()
    {
        Brings = [.. drafts.SelectMany(d => d.Overlays?.Brings ?? [])],
        Takes = [.. drafts.SelectMany(d => d.Overlays?.Takes ?? [])],
    };

    /// <summary>Only the overlays of rooms in the book: one of a room that is still a draft is not checked until that room is.</summary>
    private static List<RoomOverlay> OverlaysOfRooms(Dictionary<string, RoomLayout> layouts, IEnumerable<RoomOverlay> overlays) =>
        [.. overlays.Where(overlay => layouts.ContainsKey(overlay.RoomId))];

    private static void ThrowIfProblems(IReadOnlyList<string> problems)
    {
        if (problems.Count > 0)
        {
            throw new DomainException(string.Join(" ", problems));
        }
    }
}
