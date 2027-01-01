using Pspsps.Domain.Fishing;
using Pspsps.Domain.Foraging;
using Pspsps.Domain.Players;
using Pspsps.Domain.Tours;

namespace Pspsps.Domain.Rooms;

/// <summary>
/// Who is in one room of one world and what they said lately. Lives in memory only (the room's actor holds it) and is
/// never saved: a room that empties forgets everything.
/// </summary>
public sealed class RoomState(RoomDefinition room, Guid? owner = null)
{
    public const int MaxChatLength = 120;
    public const int ChatHistory = 20;

    /// <summary>How long a cat waits between emotes.</summary>
    public static TimeSpan EmoteCooldown { get; } = TimeSpan.FromSeconds(1);

    /// <summary>How long a cat waits after casting or reeling before casting again: one bite timer at a time, not a flood.</summary>
    public static TimeSpan CastCooldown { get; } = TimeSpan.FromSeconds(1);

    /// <summary>How long a room's track plays before another can be put on: the floor's lights never flicker between tracks.</summary>
    public static TimeSpan TrackCooldown { get; } = TimeSpan.FromSeconds(10);

    /// <summary>The most loops a cat puts on or off at the mixer within <see cref="LoopWindow"/>.</summary>
    public const int LoopsPerWindow = 8;

    public static TimeSpan LoopWindow { get; } = TimeSpan.FromSeconds(8);

    /// <summary>How far from the DJ booth's edge a cat can stand and still reach the decks.</summary>
    public const double BoothReach = 1.5;

    private readonly Dictionary<Guid, CatInRoom> _cats = [];

    // Which session (a browser tab's connection) controls each cat, and when it last renewed its lease: a player is one
    // cat, in their newest tab.
    private readonly Dictionary<Guid, SessionLease> _leases = [];
    private readonly Queue<ChatLine> _chat = new();

    // When each cat last emoted, for the cooldown.
    private readonly Dictionary<Guid, DateTimeOffset> _lastEmotes = [];

    // When each cat last gave a tour, for the tour cooldown.
    private readonly Dictionary<Guid, DateTimeOffset> _lastTours = [];

    // When each cat last threw, for the throw cooldown.
    private readonly Dictionary<Guid, DateTimeOffset> _lastThrows = [];

    // Lines in the pond, by cat: cast, waiting for the bite only the server knows.
    private readonly Dictionary<Guid, FishingLine> _lines = [];

    // When each cat last cast or reeled, for the cast cooldown.
    private readonly Dictionary<Guid, DateTimeOffset> _lastCasts = [];

    // When the track last changed, for the track cooldown.
    private DateTimeOffset? _trackChangedAt;

    // When each cat last put loops on or off, the latest ones within LoopWindow: its pace at the mixer.
    private readonly Dictionary<Guid, Queue<DateTimeOffset>> _loopChanges = [];

    public RoomDefinition Room { get; } = room;

    /// <summary>The track the room's DJ booth plays (one of <see cref="DjTracks.All"/>), for everyone here; null in a room without a booth.</summary>
    public string? Track { get; private set; } = room.Props.Any(p => p.Kind == PropKinds.ClubDjStage) ? DjTracks.Default : null;

    /// <summary>
    /// The loops cats mixed live, which play instead of the track: one a row at most (<see cref="DjLoops"/>); all null while
    /// the track plays.
    /// </summary>
    public string? Beat { get; private set; }

    public string? Bass { get; private set; }

    public string? Melody { get; private set; }

    /// <summary>Who put the track on, and each mixed loop; null where no cat did.</summary>
    public Guid? TrackBy { get; private set; }

    public Guid? BeatBy { get; private set; }

    public Guid? BassBy { get; private set; }

    public Guid? MelodyBy { get; private set; }

    private bool IsMix => Beat is not null || Bass is not null || Melody is not null;

    /// <summary>Whose home the room is, or null for a world's room. However full the home, its owner gets in.</summary>
    public Guid? Owner { get; } = owner;

    public IReadOnlyCollection<CatInRoom> Cats => _cats.Values;

    public IReadOnlyCollection<ChatLine> RecentChat => _chat;

    /// <summary>The sessions (tabs) controlling the cats here: the tabs to tell when the room is lost.</summary>
    public IReadOnlyList<string> Sessions => [.. _leases.Values.Select(lease => lease.Session)];

    public bool IsFull => _cats.Count >= Room.Capacity;

    /// <summary>
    /// Puts a cat at the room's spawn point, or just inside the door <paramref name="throughDoor"/> when it comes in
    /// through one, controlled by <paramref name="session"/>, whose lease starts <paramref name="now"/>, wearing
    /// <paramref name="hat"/>, <paramref name="collar"/> and <paramref name="clothes"/> (as of <paramref name="outfitVersion"/>). A cat already here
    /// (the player's other tab) keeps its spot and passes to the new session, in the newer of its outfit and this one; a
    /// line the other tab cast is reeled in, with nothing on it (the new tab never cast it). <paramref name="at"/> is where a tab
    /// coming back says its cat stood: the cat stands there again, if it could have walked there (<see cref="RoomFloor.CanWalkTo"/>).
    /// </summary>
    public CatInRoom Join(
        Guid playerId,
        string displayName,
        FurColor furColor,
        string session,
        DateTimeOffset now,
        string? throughDoor = null,
        string? hat = null,
        string? collar = null,
        int outfitVersion = 0,
        Clothes? clothes = null,
        Position? at = null)
    {
        if (_cats.TryGetValue(playerId, out var existing))
        {
            if (!Controls(playerId, session))
            {
                _lines.Remove(playerId);
            }

            _leases[playerId] = SessionLease.Start(session, now);
            return Dress(playerId, furColor, hat, collar, outfitVersion, clothes) ?? existing;
        }

        if (IsFull && playerId != Owner)
        {
            throw new DomainException($"{Room.Name} is full.");
        }

        var arrival = throughDoor is null ? Room.Spawn : Room.GetDoor(throughDoor).Arrival;
        if (at is { } stood && RoomFloor.CanWalkTo(Room, stood))
        {
            arrival = stood;
        }

        var cat = new CatInRoom(playerId, displayName, furColor, arrival, Hat: hat, Collar: collar, OutfitVersion: outfitVersion,
            Feet: clothes?.Feet, Body: clothes?.Body, Face: clothes?.Face, Gems: clothes?.Gems, Hand: clothes?.Hand, Pet: clothes?.Pet);
        _cats.Add(playerId, cat);
        _leases[playerId] = SessionLease.Start(session, now);
        return cat;
    }

    /// <summary>
    /// Removes the cat when <paramref name="session"/> controls it; false when it wasn't here or another session took it
    /// over (a replaced tab closing must not take the newer tab's cat with it).
    /// </summary>
    public bool Leave(Guid playerId, string session)
    {
        if (!Controls(playerId, session))
        {
            return false;
        }

        _leases.Remove(playerId);
        _lastEmotes.Remove(playerId);
        _lastTours.Remove(playerId);
        _lastThrows.Remove(playerId);
        _lines.Remove(playerId);
        _lastCasts.Remove(playerId);
        _loopChanges.Remove(playerId);
        return _cats.Remove(playerId);
    }

    /// <summary>
    /// Takes the cat out, whichever session controls it: it may no longer be here (a home whose owner stopped letting it
    /// in). Returns the session that controlled it, to tell; null when the cat wasn't here.
    /// </summary>
    public string? SendOut(Guid playerId)
    {
        if (!_leases.TryGetValue(playerId, out var lease) || !Leave(playerId, lease.Session))
        {
            return null;
        }

        return lease.Session;
    }

    /// <summary>
    /// Takes the cat out through the door <paramref name="doorId"/>, when <paramref name="session"/> controls it and it
    /// stands on that door; returns the door, which says where it leads. Refused, and the cat stays, when it isn't on the
    /// door: a cat only goes through a door it walked up to.
    /// </summary>
    public Door LeaveThrough(Guid playerId, string session, string doorId)
    {
        var cat = Get(playerId);
        if (!Controls(playerId, session))
        {
            throw new DomainException("You aren't in this room.");
        }

        var door = Room.GetDoor(doorId);
        if (!door.InReach(cat.Position))
        {
            throw new DomainException("Walk up to the door to go through it.");
        }

        Leave(playerId, session);
        return door;
    }

    /// <summary>
    /// Renews the lease of the cat <paramref name="session"/> controls. A renewal never brings a cat back: when the cat is
    /// gone, the session has lost it (and its tab should walk back in); when another session took it over, it hasn't.
    /// </summary>
    public CatRenewal Renew(Guid playerId, string session, DateTimeOffset now)
    {
        if (Controls(playerId, session))
        {
            _leases[playerId] = _leases[playerId].Renew(now);
            return CatRenewal.Renewed;
        }

        return _cats.ContainsKey(playerId) ? CatRenewal.TakenOver : CatRenewal.Gone;
    }

    /// <summary>
    /// Takes out every cat whose session stopped renewing its lease (its connection went away without saying so, as when
    /// its pod dies). Returns whose cats left.
    /// </summary>
    public IReadOnlyList<Guid> RemoveExpired(DateTimeOffset now)
    {
        var expired = _leases.Where(l => l.Value.HasExpired(now)).Select(l => l.Key).ToList();
        foreach (var playerId in expired)
        {
            _leases.Remove(playerId);
            _cats.Remove(playerId);
            _lastEmotes.Remove(playerId);
            _lastTours.Remove(playerId);
            _lastThrows.Remove(playerId);
            _lines.Remove(playerId);
            _lastCasts.Remove(playerId);
            _loopChanges.Remove(playerId);
        }

        return expired;
    }

    /// <summary>
    /// Walks the cat towards <paramref name="target"/>, stopping at the room's walls. Returns where it ends up. A cat that
    /// walks off reels its line in, with nothing on it.
    /// </summary>
    public Position Move(Guid playerId, Position target)
    {
        var cat = Get(playerId);
        if (!double.IsFinite(target.X) || !double.IsFinite(target.Z))
        {
            throw new DomainException("That isn't a spot in the room.");
        }

        // A plain room lets the cat anywhere on its rectangle; a room with outlines walks it there, stopping at their edge.
        var position = RoomFloor.IsShaped(Room)
            ? RoomFloor.WalkToward(spot => RoomFloor.Walks(Room, spot), RoomFloor.Nearest(Room, cat.Position), Room.Clamp(target))
            : Room.Clamp(target);
        _cats[playerId] = cat with { Position = position, Pose = CatPose.Standing };
        _lines.Remove(playerId);
        return position;
    }

    /// <summary>
    /// The player changed what their cat wears (in the shop, from any of their tabs): the cat here, if it is here, wears
    /// it from now on, and shows it to cats arriving later. Null when the cat isn't in this room, or already wears a newer
    /// outfit than <paramref name="version"/> (the changes arrived out of order).
    /// </summary>
    public CatInRoom? Dress(Guid playerId, FurColor furColor, string? hat, string? collar, int version, Clothes? clothes = null)
    {
        if (!_cats.TryGetValue(playerId, out var cat) || version < cat.OutfitVersion)
        {
            return null;
        }

        var dressed = cat with
        {
            FurColor = furColor, Hat = hat, Collar = collar, OutfitVersion = version, Feet = clothes?.Feet, Body = clothes?.Body, Face = clothes?.Face,
            // Gems are only ever won, never lost: none sent (an older pod's outfit) keeps those the cat has.
            Gems = clothes?.Gems ?? cat.Gems,
            Hand = clothes?.Hand,
            Pet = clothes?.Pet,
        };
        _cats[playerId] = dressed;
        return dressed;
    }

    /// <summary>
    /// The player renamed their cat (from their own card, or an admin from theirs): the cat here, if it is here, is shown
    /// it from now on (CatRenamed). Null when the cat isn't in this room.
    /// </summary>
    public CatInRoom? Rename(Guid playerId, string displayName)
    {
        if (!_cats.TryGetValue(playerId, out var cat))
        {
            return null;
        }

        var renamed = cat with { DisplayName = displayName };
        _cats[playerId] = renamed;
        return renamed;
    }

    /// <summary>The cat's line in the water, if any: a bite applies only to the line it was cast for.</summary>
    public FishingLine? LineOf(Guid playerId) => _lines.GetValueOrDefault(playerId);

    /// <summary>
    /// Casts the cat's line into the room's pond: it must stand at the water's edge, with no line already out.
    /// <paramref name="roll"/> in [0, 1) picks when the fish bites.
    /// </summary>
    public FishingLine Cast(Guid playerId, DateTimeOffset now, double roll)
    {
        var cat = Get(playerId);
        var pond = Room.Pond ?? throw new DomainException("There's no water to fish in here.");
        if (!pond.InReach(cat.Position))
        {
            throw new DomainException("Walk up to the pond to fish.");
        }

        if (_lines.ContainsKey(playerId))
        {
            throw new DomainException("Your line is already in the water.");
        }

        if (_lastCasts.TryGetValue(playerId, out var last) && now - last < CastCooldown)
        {
            throw new DomainException("Not so fast: wait a moment before casting again.");
        }

        var line = FishingLine.Cast(now, roll);
        _lines[playerId] = line;
        _lastCasts[playerId] = now;
        return line;
    }

    /// <summary>
    /// The fish bites <paramref name="line"/> at <paramref name="now"/>, if it is still the cat's line (it may have been
    /// reeled in, walked off or taken over since). Returns the session to tell (the one controlling the cat), or null
    /// when there's nobody to tell.
    /// </summary>
    public string? Bite(Guid playerId, FishingLine line, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(line);
        if (!ReferenceEquals(LineOf(playerId), line) || !_leases.TryGetValue(playerId, out var lease))
        {
            return null;
        }

        line.Bite(now);
        return lease.Session;
    }

    /// <summary>
    /// A bite on <paramref name="line"/> that wasn't reeled in gets away once its window is over at <paramref name="now"/>:
    /// the line comes out of the water, empty. Returns the session to tell, or null when the line isn't the cat's any
    /// more, hasn't bitten, or its window isn't over yet.
    /// </summary>
    public string? LetGetAway(Guid playerId, FishingLine line, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(line);
        if (!ReferenceEquals(LineOf(playerId), line) || !line.HasGotAway(now) || !_leases.TryGetValue(playerId, out var lease))
        {
            return null;
        }

        _lines.Remove(playerId);
        return lease.Session;
    }

    /// <summary>
    /// Reels the cat's line in: a fish if it's within the bite window (from when the cat was told), nothing if too early
    /// or too late. Either way the line is out of the water after. <paramref name="roll"/> in [0, 1) picks the fish.
    /// </summary>
    public ReelResult Reel(Guid playerId, DateTimeOffset now, double roll)
    {
        Get(playerId);
        if (!_lines.Remove(playerId, out var line))
        {
            throw new DomainException("Cast your line first.");
        }

        _lastCasts[playerId] = now;
        return line.Reel(now, roll);
    }

    /// <summary>The room's mushroom patches within the cat's reach, nearest first (<see cref="MushroomPatches.InReach"/>).</summary>
    public IReadOnlyList<MushroomPatch> MushroomsInReach(Guid playerId) =>
        MushroomPatches.InReach(Get(playerId).Position,
            [.. Room.Props.Where(p => p.Kind == PropKinds.FieldMushrooms).Select(p => (new MushroomPatch(Room.Id, p.Spot), p.Spot, p.Radius))]);

    /// <summary>
    /// The cat, standing at the DJ booth, puts on <paramref name="track"/> (one of <see cref="DjTracks.All"/>) for the
    /// whole room: its music and the dance floor's lights change with it, in place of any loops mixed. A new track at most
    /// once per <see cref="TrackCooldown"/>, from any cat, so the floor can't be flickered. Returns the track now playing.
    /// </summary>
    public string PlayTrack(Guid playerId, string track, DateTimeOffset now)
    {
        EnsureAtTheBooth(playerId, "Step up to the DJ booth to pick a track.");
        if (!DjTracks.IsKnown(track))
        {
            throw new DomainException("That isn't a track.");
        }

        // The same track again ends a mix left playing.
        if (track == Track && !IsMix)
        {
            throw new DomainException($"{DjTracks.NameOf(track)} is playing already.");
        }

        if (_trackChangedAt is { } last && now - last < TrackCooldown)
        {
            throw new DomainException("The record is still spinning: pick another track in a few seconds.");
        }

        Track = track;
        (Beat, Bass, Melody, TrackBy) = (null, null, null, playerId);
        (BeatBy, BassBy, MelodyBy) = (null, null, null);
        _trackChangedAt = now;
        return track;
    }

    /// <summary>
    /// The cat, standing at the DJ booth, puts <paramref name="loop"/> into the mix's <paramref name="row"/> (null: takes
    /// the row off), for the whole room. With every row off, the track plays again. At most <see cref="LoopsPerWindow"/>
    /// changes within <see cref="LoopWindow"/>. False when the row has that already: nothing changed.
    /// </summary>
    public bool PutLoop(Guid playerId, string row, string? loop, DateTimeOffset now)
    {
        EnsureAtTheBooth(playerId, "Step up to the DJ booth to mix.");
        if (!DjLoops.IsRow(row) || (loop is not null && !DjLoops.IsInRow(loop, row)))
        {
            throw new DomainException("That isn't a loop.");
        }

        var had = row switch { "beat" => Beat, "bass" => Bass, _ => Melody };
        if (had == loop)
        {
            return false;
        }

        if (!_loopChanges.TryGetValue(playerId, out var changes))
        {
            _loopChanges[playerId] = changes = new Queue<DateTimeOffset>();
        }

        while (changes.Count > 0 && now - changes.Peek() >= LoopWindow)
        {
            changes.Dequeue();
        }

        if (changes.Count >= LoopsPerWindow)
        {
            throw new DomainException("Easy on the pads: try again in a few seconds.");
        }

        changes.Enqueue(now);
        SetRow(row, loop, playerId);
        return true;
    }

    /// <summary>
    /// Takes off what <paramref name="playerId"/> put on: their loops, and their track for the room's own. For a cat an
    /// admin muted or banned. False when nothing playing is theirs.
    /// </summary>
    public bool DropMusicOf(Guid playerId)
    {
        var theirs = false;
        foreach (var (row, by) in new[] { ("beat", BeatBy), ("bass", BassBy), ("melody", MelodyBy) })
        {
            if (by == playerId)
            {
                SetRow(row, null, null);
                theirs = true;
            }
        }

        if (TrackBy == playerId)
        {
            (Track, TrackBy) = (DjTracks.Default, null);
            theirs = true;
        }

        return theirs;
    }

    private void SetRow(string row, string? loop, Guid? playerId)
    {
        var by = loop is null ? null : playerId;
        switch (row)
        {
            case "beat":
                (Beat, BeatBy) = (loop, by);
                break;
            case "bass":
                (Bass, BassBy) = (loop, by);
                break;
            default:
                (Melody, MelodyBy) = (loop, by);
                break;
        }
    }

    /// <summary>Plays what the room played before (<paramref name="kept"/>); what isn't known any more is left out.</summary>
    public void Restore(ClubMusic kept)
    {
        ArgumentNullException.ThrowIfNull(kept);
        if (Track is null)
        {
            return;
        }

        Track = DjTracks.IsKnown(kept.Track) ? kept.Track : Track;
        Beat = DjLoops.IsInRow(kept.Beat, "beat") ? kept.Beat : null;
        Bass = DjLoops.IsInRow(kept.Bass, "bass") ? kept.Bass : null;
        Melody = DjLoops.IsInRow(kept.Melody, "melody") ? kept.Melody : null;
        (TrackBy, BeatBy, BassBy, MelodyBy) = (kept.TrackBy, kept.BeatBy, kept.BassBy, kept.MelodyBy);
    }

    private void EnsureAtTheBooth(Guid playerId, string stepUp)
    {
        var cat = Get(playerId);
        var booth = Room.Props.FirstOrDefault(p => p.Kind == PropKinds.ClubDjStage)
            ?? throw new DomainException("There's no DJ booth here.");
        if (cat.Position.DistanceTo(booth.Spot) > booth.Radius + BoothReach)
        {
            throw new DomainException(stepUp);
        }
    }

    /// <summary>
    /// Says a line in the room, through <paramref name="filter"/>: words it masks are starred out, and a word it refuses
    /// keeps the whole line out of the room.
    /// </summary>
    public ChatLine Say(Guid playerId, string text, ChatFilter filter, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(filter);
        Get(playerId);
        var trimmed = (text ?? "").Trim();
        if (trimmed.Length == 0)
        {
            throw new DomainException("Say something.");
        }

        if (trimmed.Length > MaxChatLength)
        {
            throw new DomainException($"Chat messages are at most {MaxChatLength} characters.");
        }

        var line = new ChatLine(playerId, filter.Apply(trimmed), now);
        _chat.Enqueue(line);
        while (_chat.Count > ChatHistory)
        {
            _chat.Dequeue();
        }

        return line;
    }

    /// <summary>
    /// The cat gives a tour of the room: in the tour guide hat it wears here, it says the room's line (<see cref="TourLines.LineFor"/>)
    /// as it would any line (<see cref="Say"/>), at most once per <see cref="TourLines.Cooldown"/>. A home has no tour.
    /// </summary>
    public ChatLine GiveTour(Guid playerId, ChatFilter filter, DateTimeOffset now)
    {
        var cat = Get(playerId);
        var line = TourLines.LineFor(cat.Hat, Owner is null ? Room.Id : null);
        if (_lastTours.TryGetValue(playerId, out var last) && now - last < TourLines.Cooldown)
        {
            throw new DomainException(TourLines.TooSoon);
        }

        var said = Say(playerId, line, filter, now);
        _lastTours[playerId] = now;
        return said;
    }

    /// <summary>
    /// The cat does <paramref name="emote"/>, one of <see cref="Emotes.All"/> or, with a frog out, one of
    /// <see cref="Emotes.FrogTricks"/>, at most once per <see cref="EmoteCooldown"/>.
    /// Sit and sleep are held until the cat walks; meow and wave leave the pose as it is.
    /// </summary>
    public CatEmote Emote(Guid playerId, string emote, DateTimeOffset now)
    {
        var cat = Get(playerId);
        Emotes.Check(cat, emote);

        if (_lastEmotes.TryGetValue(playerId, out var last) && now - last < EmoteCooldown)
        {
            throw new DomainException("Not so fast: one emote a second.");
        }

        _lastEmotes[playerId] = now;
        if (Emotes.PoseOf(emote) is { } pose)
        {
            _cats[playerId] = cat with { Pose = pose };
        }

        return new CatEmote(playerId, emote, now);
    }

    /// <summary>
    /// The cat throws at <paramref name="target"/>, from where it stands, at most once per <see cref="Throwing.Cooldown"/>:
    /// no further than <see cref="Throwing.MaxDistance"/>, and on the room's floor: in a shaped room, where the straight
    /// line toward the spot leaves the floor, as a walk would stop.
    /// </summary>
    public CatThrow Throw(Guid playerId, Position target, DateTimeOffset now)
    {
        var cat = Get(playerId);
        var aim = Throwing.Aim(cat.Position, target);
        Throwing.Pace(_lastThrows, playerId, now);
        var lands = RoomFloor.IsShaped(Room)
            ? RoomFloor.WalkToward(spot => RoomFloor.Walks(Room, spot), RoomFloor.Nearest(Room, cat.Position), Room.Clamp(aim))
            : Room.Clamp(aim);
        return new CatThrow(playerId, cat.Position, lands, now);
    }

    /// <summary>
    /// Whether the player's cat is here, played from <paramref name="session"/>: where friends find it. A cat another tab
    /// took over is that tab's.
    /// </summary>
    public bool Has(Guid playerId, string session) => _cats.ContainsKey(playerId) && Controls(playerId, session);

    private bool Controls(Guid playerId, string session) =>
        _leases.TryGetValue(playerId, out var lease) && lease.Session == session;

    private CatInRoom Get(Guid playerId) =>
        _cats.TryGetValue(playerId, out var cat) ? cat : throw new DomainException("You aren't in this room.");
}
