namespace Pspsps.Domain.Rooms;

/// <summary>
/// The overlays that go with a version of a room. A draft has what publishing it changes: those it brings and those it takes away.
/// A version that is or was live has them all as they were with it, so going back to it brings back just those.
/// </summary>
public sealed record VersionOverlays
{
    /// <summary>Each replaces the room's live overlay of the same ID, or adds one, once the draft is published.</summary>
    public IReadOnlyList<RoomOverlay> Brings { get; init; } = [];

    /// <summary>The live overlays that are gone once the draft is published, as they were when that was decided.</summary>
    public IReadOnlyList<RoomOverlay> Takes { get; init; } = [];

    /// <summary>
    /// All the overlays that were live with a version when it was last live; null for a draft, and for a version replaced before this
    /// was recorded (all that is known of that one is what it brought).
    /// </summary>
    public IReadOnlyList<RoomOverlay>? Live { get; init; }

    /// <summary>The overlays of a room as they are (<paramref name="live"/>) once this is published.</summary>
    public IEnumerable<RoomOverlay> LaidOver(IEnumerable<RoomOverlay> live)
    {
        ArgumentNullException.ThrowIfNull(live);
        return live.Where(o => !Brings.Concat(Takes).Any(mine => Same(mine, o))).Concat(Brings);
    }

    /// <summary>What a draft must change of the overlays live now to have those of this version again.</summary>
    public VersionOverlays? BackFrom(IReadOnlyCollection<RoomOverlay> live)
    {
        ArgumentNullException.ThrowIfNull(live);
        // Not known in full: what it brought comes back, and no other is touched.
        var back = Live is null
            ? new VersionOverlays { Brings = Brings }
            : new VersionOverlays { Brings = Live, Takes = [.. live.Where(o => !Live.Any(kept => Same(kept, o)))] };
        return back.Brings.Count + back.Takes.Count == 0 ? null : back;
    }

    public static bool Same(RoomOverlay a, RoomOverlay b)
    {
        ArgumentNullException.ThrowIfNull(a);
        ArgumentNullException.ThrowIfNull(b);
        return a.RoomId == b.RoomId && a.Id == b.Id;
    }
}
