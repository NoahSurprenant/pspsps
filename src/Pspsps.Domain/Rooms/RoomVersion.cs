namespace Pspsps.Domain.Rooms;

public enum RoomVersionState
{
    /// <summary>Being worked on: players never see it.</summary>
    Draft,

    /// <summary>The room as players have it; a room has at most one.</summary>
    Published,

    /// <summary>Once published, since replaced; kept so the room can go back to it.</summary>
    Archived,
}

/// <summary>
/// One version of a room's layout. A room is what its published version says; to change it, a draft is made (from the
/// published version, or from nothing for a new room), edited, checked against every other room (<see cref="RoomBook"/>)
/// and published, which archives the version it replaces. Going back is publishing a copy of an archived version.
/// </summary>
public sealed class RoomVersion
{
    private RoomVersion()
    {
        RoomId = string.Empty;
        Layout = null!;
    }

    public Guid Id { get; private set; }

    public string RoomId { get; private set; }

    /// <summary>1 for a room's first version, and one more for each after it.</summary>
    public int Number { get; private set; }

    public RoomVersionState State { get; private set; }

    /// <summary>1 for a new draft, and one more with each edit: an admin saving over a draft someone else has since changed is refused.</summary>
    public int Revision { get; private set; }

    public RoomLayout Layout { get; private set; }

    /// <summary>
    /// The look the room has once this version is published (how it is painted and what is round it), or null for a version that
    /// leaves the room's look as it is. It is drafted, scheduled, published and rolled back with the layout.
    /// </summary>
    public RoomLook? Look { get; private set; }

    /// <summary>
    /// What a draft changes of the room's overlays once it is published, or the overlays a version was live with; null for a draft that
    /// leaves them as they are. Like the look, they are drafted, scheduled, published and rolled back with the layout.
    /// </summary>
    public VersionOverlays? Overlays { get; private set; }

    public Guid? CreatedBy { get; private set; }

    public DateTimeOffset CreatedAt { get; private set; }

    public DateTimeOffset? PublishedAt { get; private set; }

    /// <summary>When a draft is to go live by itself; null for one that waits to be published by hand. Saving the draft again takes it off.</summary>
    public DateTimeOffset? GoLiveAt { get; private set; }

    /// <summary>The admin who scheduled it, who the publishing is put down to.</summary>
    public Guid? ScheduledBy { get; private set; }

    public static RoomVersion Draft(string roomId, int number, RoomLayout layout, Guid? createdBy, DateTimeOffset now, RoomLook? look = null)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(roomId);
        ArgumentNullException.ThrowIfNull(layout);
        if (number < 1)
        {
            throw new DomainException("A room's versions are numbered from 1.");
        }

        return new RoomVersion
        {
            Id = Guid.NewGuid(),
            RoomId = roomId,
            Number = number,
            State = RoomVersionState.Draft,
            Revision = 1,
            Layout = layout,
            Look = look,
            CreatedBy = createdBy,
            CreatedAt = now,
        };
    }

    /// <summary>Publishes a version straight away: for the rooms a new database starts with.</summary>
    public static RoomVersion Published(string roomId, RoomLayout layout, DateTimeOffset now)
    {
        var version = Draft(roomId, 1, layout, null, now);
        version.Publish(now);
        return version;
    }

    /// <summary>Keeps the layout, and the look when one is given (none given leaves the draft's look as it was).</summary>
    public void Edit(RoomLayout layout, RoomLook? look = null)
    {
        ArgumentNullException.ThrowIfNull(layout);
        if (State != RoomVersionState.Draft)
        {
            throw new DomainException("Only a draft can be edited: make a new draft from this version.");
        }

        Layout = layout;
        Look = look ?? Look;
        Revision++;
        GoLiveAt = null;
        ScheduledBy = null;
    }

    /// <summary>Keeps an overlay with the draft (replacing the draft's overlay of the same ID); like any edit it takes a schedule off.</summary>
    public void SetOverlay(RoomOverlay overlay)
    {
        ArgumentNullException.ThrowIfNull(overlay);
        ChangeOverlays(overlay, bring: true);
    }

    /// <summary>The live <paramref name="overlay"/> is gone once the draft is published; like any edit it takes a schedule off.</summary>
    public void TakeOverlay(RoomOverlay overlay)
    {
        ArgumentNullException.ThrowIfNull(overlay);
        ChangeOverlays(overlay, bring: false);
    }

    /// <summary>Forgets what the draft does to the overlay of that ID, so the live one (or none) stays as it is; false when it did nothing to it.</summary>
    public bool LeaveOverlay(string overlayId)
    {
        if (State != RoomVersionState.Draft || Overlays is null || Overlays.Brings.Concat(Overlays.Takes).All(o => o.Id != overlayId))
        {
            return false;
        }

        KeepWithDraft([.. Overlays.Brings.Where(o => o.Id != overlayId)], [.. Overlays.Takes.Where(o => o.Id != overlayId)]);
        return true;
    }

    private void ChangeOverlays(RoomOverlay overlay, bool bring)
    {
        if (State != RoomVersionState.Draft)
        {
            throw new DomainException("Only a draft can be edited: make a new draft from this version.");
        }

        if (overlay.RoomId != RoomId)
        {
            throw new DomainException($"An overlay of {overlay.RoomId} cannot go with a draft of {RoomId}.");
        }

        var brings = (Overlays?.Brings ?? []).Where(o => o.Id != overlay.Id);
        var takes = (Overlays?.Takes ?? []).Where(o => o.Id != overlay.Id);
        KeepWithDraft([.. bring ? brings.Append(overlay) : brings], [.. bring ? takes : takes.Append(overlay)]);
    }

    private void KeepWithDraft(IReadOnlyList<RoomOverlay> brings, IReadOnlyList<RoomOverlay> takes)
    {
        Overlays = brings.Count + takes.Count == 0 ? null : new VersionOverlays { Brings = brings, Takes = takes };
        Revision++;
        GoLiveAt = null;
        ScheduledBy = null;
    }

    /// <summary>Records all the overlays that are live with a version as it goes live, and again as it is replaced (an admin may have changed one by hand meanwhile), so going back to it brings them back.</summary>
    public void KeepOverlays(IReadOnlyList<RoomOverlay> live)
    {
        ArgumentNullException.ThrowIfNull(live);
        if (State == RoomVersionState.Draft)
        {
            throw new DomainException("A draft has no live overlays: they are recorded as it is published.");
        }

        Overlays = new VersionOverlays { Live = live };
    }

    /// <summary>Takes the draft's own look away, so it goes live with the look the room has now; like any edit it takes a schedule off.</summary>
    public void ClearLook()
    {
        if (State != RoomVersionState.Draft)
        {
            throw new DomainException("Only a draft can be edited: make a new draft from this version.");
        }

        Look = null;
        Revision++;
        GoLiveAt = null;
        ScheduledBy = null;
    }

    /// <summary>Records the look that was in force for a version that has none of its own, so going back to it brings that look back.</summary>
    public void KeepLook(RoomLook look)
    {
        ArgumentNullException.ThrowIfNull(look);
        Look ??= look;
    }

    public void Schedule(DateTimeOffset at, Guid adminId, DateTimeOffset now)
    {
        if (State != RoomVersionState.Draft)
        {
            throw new DomainException("Only a draft can be scheduled.");
        }

        if (at <= now)
        {
            throw new DomainException("A draft goes live in the future: pick a later time, or publish it now.");
        }

        GoLiveAt = at;
        ScheduledBy = adminId;
    }

    public void Unschedule()
    {
        GoLiveAt = null;
        ScheduledBy = null;
    }

    public void Publish(DateTimeOffset now)
    {
        if (State != RoomVersionState.Draft)
        {
            throw new DomainException("Only a draft can be published: make a new draft from this version.");
        }

        State = RoomVersionState.Published;
        PublishedAt = now;
        Unschedule();
    }

    public void Archive()
    {
        if (State != RoomVersionState.Published)
        {
            throw new DomainException("Only the published version can be replaced.");
        }

        State = RoomVersionState.Archived;
    }

    /// <summary>
    /// A new draft of the room with this version's layout and look, and what brings back its overlays from those live now
    /// (<paramref name="liveOverlays"/>), to edit or to go back to.
    /// </summary>
    public RoomVersion DraftFrom(int number, Guid? createdBy, DateTimeOffset now, IReadOnlyCollection<RoomOverlay> liveOverlays)
    {
        var draft = Draft(RoomId, number, Layout, createdBy, now, Look);
        draft.Overlays = Overlays?.BackFrom(liveOverlays);
        return draft;
    }
}
