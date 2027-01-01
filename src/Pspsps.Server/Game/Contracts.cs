using System.Diagnostics.CodeAnalysis;
using Pspsps.Application.Homes;
using Pspsps.Application.Moderation;
using Pspsps.Application.Players;
using Pspsps.Application.Rooms;
using Pspsps.Application.Safety;
using Pspsps.Application.Shop;
using Pspsps.Domain.Fishing;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Moderation;
using Pspsps.Domain.Pets;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;
using Pspsps.Domain.Weather;
using Pspsps.Domain.Worlds;

namespace Pspsps.Server.Game;

// What grains take and return, and what the hub sends to browsers. Orleans copies these between pods.

/// <summary>Who a player is, as a room needs to know them: their name, and what their cat wears (shop item IDs).</summary>
[GenerateSerializer, Immutable]
public sealed record PlayerCard(
    [property: Id(0)] Guid PlayerId,
    [property: Id(1)] string DisplayName,
    [property: Id(2)] string FurColor,
    [property: Id(3)] string? Hat = null,
    [property: Id(4)] string? Collar = null,
    [property: Id(5)] int OutfitVersion = 0,
    [property: Id(6)] string? Feet = null,
    [property: Id(7)] string? Body = null,
    [property: Id(8)] string? Face = null,
    [property: Id(9)] string? Gems = null,
    [property: Id(10)] string? Hand = null,
    [property: Id(11)] PetView? Pet = null)
{
    /// <summary>What it wears on its feet, body, face and front paws, the gems in its amulet, and the pet out with it, as a room takes it.</summary>
    public Clothes Clothes => new(Feet, Body, Face, Gems, Hand, Pet?.Tag);
}

/// <summary>
/// What a cat wears: its fur, and the hat, collar and what is on its feet, body and face (item IDs), if any, as of
/// Version (the player's OutfitVersion: a room keeps the newer of two).
/// </summary>
[GenerateSerializer, Immutable]
public sealed record OutfitView(
    [property: Id(0)] Guid PlayerId,
    [property: Id(1)] string FurColor,
    [property: Id(2)] string? Hat,
    [property: Id(3)] string? Collar,
    [property: Id(4)] int Version = 0,
    [property: Id(5)] string? Feet = null,
    [property: Id(6)] string? Body = null,
    [property: Id(7)] string? Face = null,
    [property: Id(8)] string? Gems = null,
    [property: Id(9)] string? Hand = null,
    [property: Id(10)] PetView? Pet = null)
{
    /// <summary>What it wears on its feet, body, face and front paws, the gems in its amulet, and the pet out with it, as a room takes it.</summary>
    public Clothes Clothes => new(Feet, Body, Face, Gems, Hand, Pet?.Tag);

    public static OutfitView From(CatInRoom cat)
    {
        ArgumentNullException.ThrowIfNull(cat);
        return new(cat.PlayerId, cat.FurColor.ToString(), cat.Hat, cat.Collar, cat.OutfitVersion, cat.Feet, cat.Body, cat.Face, cat.Gems, cat.Hand,
            PetView.From(cat.Pet));
    }

    public static OutfitView From(Wardrobe wardrobe)
    {
        ArgumentNullException.ThrowIfNull(wardrobe);
        return new(
            wardrobe.PlayerId, wardrobe.FurColor.ToString(), wardrobe.Hat, wardrobe.Collar, wardrobe.OutfitVersion,
            wardrobe.Feet, wardrobe.Body, wardrobe.Face, wardrobe.Gems, wardrobe.Hand, PetView.From(wardrobe.Pet));
    }
}

[GenerateSerializer, Immutable]
public sealed record CatView(
    [property: Id(0)] Guid PlayerId,
    [property: Id(1)] string DisplayName,
    [property: Id(2)] string FurColor,
    [property: Id(3)] double X,
    [property: Id(4)] double Z,
    [property: Id(5)] string? Pose,
    [property: Id(6)] string? Hat,
    [property: Id(7)] string? Collar,
    [property: Id(8)] string? Feet = null,
    [property: Id(9)] string? Body = null,
    [property: Id(10)] string? Face = null,
    [property: Id(11)] string? Gems = null,
    [property: Id(12)] string? Hand = null,
    [property: Id(13)] PetView? Pet = null)
{
    public static CatView From(CatInRoom cat) =>
        new(cat.PlayerId, cat.DisplayName, cat.FurColor.ToString(), cat.Position.X, cat.Position.Z, Emotes.NameOf(cat.Pose),
            cat.Hat, cat.Collar, cat.Feet, cat.Body, cat.Face, cat.Gems, cat.Hand, PetView.From(cat.Pet));
}

/// <summary>
/// A pet as every cat sees it: out on a walk beside its cat (in what the room sends about the cat), or at home. Its ID, its
/// colour (a <see cref="FrogColour"/>: "Green"), its name, and (added later) the hat it wears (one of PetCare.Hats; none
/// from a pod before hats, or for a frog wearing none).
/// </summary>
[GenerateSerializer, Immutable]
public sealed record PetView(
    [property: Id(0)] Guid Id, [property: Id(1)] string Colour, [property: Id(2)] string Name, [property: Id(3)] string? Hat = null)
{
    /// <summary>The pet as the Domain has it; none for a colour this pod doesn't know (sent by a newer one).</summary>
    public PetTag? Tag => Enum.TryParse<FrogColour>(Colour, ignoreCase: false, out var colour) && Enum.IsDefined(colour)
        ? new PetTag(Id, colour, Name, Hat)
        : null;

    [return: NotNullIfNotNull(nameof(tag))]
    public static PetView? From(PetTag? tag) => tag is null ? null : new(tag.Id, tag.Colour.ToString(), tag.Name, tag.Hat);
}

[GenerateSerializer, Immutable]
public sealed record ChatView([property: Id(0)] Guid PlayerId, [property: Id(1)] string Text, [property: Id(2)] DateTimeOffset At)
{
    public static ChatView From(ChatLine line) => new(line.PlayerId, line.Text, line.At);
}

/// <summary>A cat was renamed: its new name, shown above it and on its card from now on.</summary>
[GenerateSerializer, Immutable]
public sealed record RenameView([property: Id(0)] Guid PlayerId, [property: Id(1)] string DisplayName)
{
    public static RenameView From(CatInRoom cat) => new(cat.PlayerId, cat.DisplayName);
}

/// <summary>A cat did an emote (one of Emotes.All: "sit", "meow", "wave", "sleep", "dance"), or its walked frog a trick (Emotes.FrogTricks).</summary>
[GenerateSerializer, Immutable]
public sealed record EmoteView([property: Id(0)] Guid PlayerId, [property: Id(1)] string Emote, [property: Id(2)] DateTimeOffset At)
{
    public static EmoteView From(CatEmote emote) => new(emote.PlayerId, emote.Emote, emote.At);
}

/// <summary>
/// A cat threw something from where it stood (From) to a spot (To), in the room's floor metres (out in the open world,
/// world metres). What it throws, the browser draws.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record ThrowView(
    [property: Id(0)] Guid PlayerId, [property: Id(1)] double FromX, [property: Id(2)] double FromZ,
    [property: Id(3)] double ToX, [property: Id(4)] double ToZ)
{
    public static ThrowView From(CatThrow thrown) => new(thrown.PlayerId, thrown.From.X, thrown.From.Z, thrown.To.X, thrown.To.Z);
}

/// <summary>
/// The weather over a world (<see cref="WeatherSpell"/>): "clear", "rain", "storm" or "snow", from when until when, the seed
/// every browser draws it from alike (when lightning strikes), and whether it is winter (snow on the ground, snowballs).
/// <see cref="Climate"/> says the world is one where the weather never changes ("sunny", which the browser then lights as full
/// day too, or "rainy"); null for the calendar's. The hub puts it in a room's snapshot; a room's grain never sets it.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record WeatherView(
    [property: Id(0)] string Kind,
    [property: Id(1)] bool Winter,
    [property: Id(2)] DateTimeOffset Since,
    [property: Id(3)] DateTimeOffset Until,
    [property: Id(4)] int Seed,
    [property: Id(5)] string? Climate = null)
{
    private static readonly WeatherView Sunny = Lasting(WeatherKind.Clear, WorldClimate.Sunny);

    private static readonly WeatherView Rainy = Lasting(WeatherKind.Rain, WorldClimate.Rainy);

    /// <summary>
    /// The weather of a world of <paramref name="climate"/> where it never changes: always the same, so nobody needs to ask that
    /// world's grain. Null for the calendar's, whose grain knows.
    /// </summary>
    public static WeatherView? For(WorldClimate climate) => climate switch
    {
        WorldClimate.Sunny => Sunny,
        WorldClimate.Rainy => Rainy,
        _ => null,
    };

    /// <summary>The climate's name, as the browser gets it; null for the calendar's.</summary>
    public static string? NameOf(WorldClimate climate) => climate switch
    {
        WorldClimate.Sunny => "sunny",
        WorldClimate.Rainy => "rainy",
        _ => null,
    };

    // Long under way and with no end in sight, so it never fades in or out.
    private static WeatherView Lasting(WeatherKind kind, WorldClimate climate) => new(
        WeatherSchedule.NameOf(kind), false,
        new DateTimeOffset(2000, 1, 1, 0, 0, 0, TimeSpan.Zero), new DateTimeOffset(2100, 1, 1, 0, 0, 0, TimeSpan.Zero), 0, NameOf(climate));

    public static WeatherView From(WeatherSpell spell, bool winter)
    {
        ArgumentNullException.ThrowIfNull(spell);
        return new(WeatherSchedule.NameOf(spell.Kind), winter, spell.Since, spell.Until, spell.Seed);
    }
}

/// <summary>
/// What a DJ booth's room plays: its <see cref="Track"/>, or the loops mixed over it (any of <see cref="Beat"/>,
/// <see cref="Bass"/> and <see cref="Melody"/>), each with who put it on, if a cat did. <see cref="At"/> is
/// where the music is, in seconds, within <see cref="Round"/> seconds that everything it plays fits into a whole number of
/// times: every browser plays from there, so everyone hears the same part of the bar.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record ClubMusicView(
    [property: Id(0)] Guid? TrackBy,
    [property: Id(1)] string Track,
    [property: Id(2)] string? Beat,
    [property: Id(3)] string? Bass,
    [property: Id(4)] string? Melody,
    [property: Id(5)] double At,
    [property: Id(6)] Guid? BeatBy = null,
    [property: Id(7)] Guid? BassBy = null,
    [property: Id(8)] Guid? MelodyBy = null)
{
    /// <summary>The seconds the music goes round in: every loop and every track's bars divide it.</summary>
    public const int Round = 64;

    public static double AtOf(DateTimeOffset now) => now.ToUnixTimeMilliseconds() % (Round * 1000) / 1000.0;
}

/// <summary>A cat at the DJ booth put on a track (one of DjTracks.All) for the whole room.</summary>
[GenerateSerializer, Immutable]
public sealed record TrackView([property: Id(0)] Guid PlayerId, [property: Id(1)] string Track);

/// <summary>A mushroom patch within a cat's reach: its room, and its spot in that room's own frame (Domain.Foraging.MushroomPatch).</summary>
[GenerateSerializer, Immutable]
public sealed record PatchView([property: Id(0)] string RoomId, [property: Id(1)] double X, [property: Id(2)] double Z)
{
    public static PatchView From(Pspsps.Domain.Foraging.MushroomPatch patch)
    {
        ArgumentNullException.ThrowIfNull(patch);
        return new PatchView(patch.RoomId, patch.Spot.X, patch.Spot.Z);
    }

    public Pspsps.Domain.Foraging.MushroomPatch ToPatch() => new(RoomId, new Pspsps.Domain.Rooms.Position(X, Z));
}

/// <summary>
/// A patch the player picked, from the hub to the browser (no grain sends it): the coins the pick paid (none when the patch
/// was still growing back, or for one listed by MushroomPicks), the player's coins after a pick that paid, in how many
/// seconds it has grown back and how long a patch takes in all, and the patch: its room, and its spot in that room.
/// </summary>
public sealed record ForageView(int Coins, int? TotalCoins, double GrowsBackIn, double GrowBack, string RoomId, double X, double Z)
{
    public static ForageView From(Pspsps.Domain.Foraging.Forage forage, int? totalCoins)
    {
        ArgumentNullException.ThrowIfNull(forage);
        return new ForageView(forage.Coins, totalCoins, forage.GrowsBackIn.TotalSeconds,
            Pspsps.Domain.Foraging.MushroomPatches.GrowBack.TotalSeconds, forage.Patch.RoomId, forage.Patch.Spot.X, forage.Patch.Spot.Z);
    }
}

/// <summary>
/// A room as the browser draws it when the cat comes in. <see cref="Notice"/> says why the cat is here when it isn't where
/// it was going (that room was full, say, and it landed in the next place on its way out). <see cref="Looks"/> is the version of
/// the published looks these rooms go with (IRoomLibrary.Looks; none in a home or the preview world, or from an older pod).
/// <see cref="Tab"/> is what the server knows this tab's connection by, which the tab names to come back after a drop
/// (GameHub.ReturnToWorld); the hub fills it in, for the tab itself.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record RoomSnapshot(
    [property: Id(0)] string WorldId,
    [property: Id(1)] string RoomId,
    [property: Id(2)] string RoomName,
    [property: Id(3)] double Width,
    [property: Id(4)] double Depth,
    [property: Id(5)] IReadOnlyList<CatView> Cats,
    [property: Id(6)] IReadOnlyList<ChatView> Chat,
    [property: Id(7)] IReadOnlyList<RoomLink> Rooms,
    [property: Id(8)] PondView? Pond,
    [property: Id(9)] IReadOnlyList<DoorView> Doors,
    [property: Id(10)] IReadOnlyList<PropView> Props,
    [property: Id(11)] HomeView? Home = null,
    [property: Id(12)] string? Notice = null,
    [property: Id(13)] WorldMapView? WorldMap = null,
    [property: Id(14)] string? Look = null,
    [property: Id(15)] IReadOnlyList<ChunkView>? Chunks = null,
    [property: Id(16)] BallView? Ball = null,
    [property: Id(17)] IReadOnlyList<OutlineView>? Walkable = null,
    [property: Id(18)] IReadOnlyList<OutlineView>? Blocked = null,
    [property: Id(19)] string? Track = null,
    [property: Id(20)] IReadOnlyList<TerraceView>? Terraces = null,
    [property: Id(21)] IReadOnlyList<GardenView>? Gardens = null,
    [property: Id(22)] WeatherView? Weather = null,
    [property: Id(23)] string? Looks = null,
    [property: Id(24)] string? Tab = null,
    [property: Id(25)] IReadOnlyList<PlotView>? Lane = null,
    [property: Id(26)] ClubMusicView? Music = null);

/// <summary>
/// One outdoor room of the open world, for drawing it in place: its middle in world metres (X, Z), its floor, and its
/// pond, doors and props in metres from that middle.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record ChunkView(
    [property: Id(0)] string RoomId,
    [property: Id(1)] string Name,
    [property: Id(2)] double X,
    [property: Id(3)] double Z,
    [property: Id(4)] double Width,
    [property: Id(5)] double Depth,
    [property: Id(6)] PondView? Pond,
    [property: Id(7)] IReadOnlyList<DoorView> Doors,
    [property: Id(8)] IReadOnlyList<PropView> Props,
    [property: Id(9)] string? Look,
    [property: Id(10)] IReadOnlyList<PathView>? Paths = null,
    [property: Id(11)] IReadOnlyList<TerraceView>? Terraces = null,
    [property: Id(12)] IReadOnlyList<OutlineView>? Walkable = null,
    [property: Id(13)] IReadOnlyList<OutlineView>? Blocked = null,
    [property: Id(14)] IReadOnlyList<PlotSpotView>? Plots = null);

/// <summary>
/// An outline on a room's floor, as a polygon's corners in metres from the room's middle: ground cats may walk on, or
/// something that stands in their way. A room that sends no walkable outline is walkable all over its rectangle.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record OutlineView([property: Id(0)] IReadOnlyList<PointView> Corners)
{
    /// <summary>The outlines as the browser gets them; null for none, which is not sent.</summary>
    public static IReadOnlyList<OutlineView>? From(IReadOnlyList<IReadOnlyList<Position>> outlines)
    {
        ArgumentNullException.ThrowIfNull(outlines);
        return outlines.Count == 0
            ? null
            : [.. outlines.Select(outline => new OutlineView([.. outline.Select(corner => new PointView(corner.X, corner.Z))]))];
    }
}

/// <summary>A spot on a room's floor, in metres from the room's middle.</summary>
[GenerateSerializer, Immutable]
public sealed record PointView([property: Id(0)] double X, [property: Id(1)] double Z);

/// <summary>A raised stretch of ground: its middle (X, Z) in metres from the room's middle, its size and its height.</summary>
[GenerateSerializer, Immutable]
public sealed record TerraceView(
    [property: Id(0)] double X,
    [property: Id(1)] double Z,
    [property: Id(2)] double Width,
    [property: Id(3)] double Depth,
    [property: Id(4)] double Height,
    [property: Id(5)] string? Colour = null,
    [property: Id(6)] bool Round = false,
    [property: Id(7)] string? Slope = null,
    [property: Id(8)] double Base = 0,
    [property: Id(9)] string? Surface = null,
    [property: Id(10)] string? Edge = null)
{
    /// <summary>The terraces as the browser gets them; null for none, which is not sent.</summary>
    public static IReadOnlyList<TerraceView>? From(IReadOnlyList<RoomTerrace> terraces)
    {
        ArgumentNullException.ThrowIfNull(terraces);
        return terraces.Count == 0
            ? null
            : [.. terraces.Select(t => new TerraceView(t.X, t.Z, t.Width, t.Depth, t.Height, t.Colour, t.Round, t.Slope, t.Base, t.Surface, t.Edge))];
    }
}

/// <summary>A narrow strip of floor out of a room's edge: its middle (X, Z) in metres from the room's middle, and its size.</summary>
[GenerateSerializer, Immutable]
public sealed record PathView(
    [property: Id(0)] double X,
    [property: Id(1)] double Z,
    [property: Id(2)] double Width,
    [property: Id(3)] double Depth);

/// <summary>
/// A player's home, as the browser draws it and its owner decorates it: whose it is, who may visit ("Friends", "Anyone"
/// or "Nobody"), the furniture in it, and its version (a room or a browser told of two changes keeps the newer).
/// </summary>
[GenerateSerializer, Immutable]
public sealed record HomeView(
    [property: Id(0)] Guid OwnerId,
    [property: Id(1)] string OwnerName,
    [property: Id(2)] string Visitors,
    [property: Id(3)] IReadOnlyList<FurnitureView> Furniture,
    [property: Id(4)] int Version = 0,
    [property: Id(5)] bool? LightsOff = null)
{
    public static HomeView From(HomePlan plan)
    {
        ArgumentNullException.ThrowIfNull(plan);
        return new(
            plan.OwnerId, plan.OwnerName, plan.Visitors.ToString(), [.. plan.Furniture.Select(FurnitureView.From)], plan.Version, plan.LightsOff);
    }

    /// <summary>The home as anyone but its owner is told of it: not whether the lights are kept off, which would tell what a dark house doesn't.</summary>
    public HomeView ForVisitors() => this with { LightsOff = null };

    /// <summary>Whether a visitor sees the same home in <paramref name="other"/>, whichever is newer.</summary>
    public bool ShowsAs(HomeView other)
    {
        ArgumentNullException.ThrowIfNull(other);
        return OwnerId == other.OwnerId && OwnerName == other.OwnerName && Visitors == other.Visitors && Furniture.SequenceEqual(other.Furniture);
    }

    /// <summary>The furniture as the room's decoration.</summary>
    public IReadOnlyList<PropView> Props() =>
    [
        .. Furniture.Select(piece =>
            PropView.From(Home.PropOf(piece.ItemId, new Position(piece.X, piece.Z), piece.QuarterTurns))),
    ];
}

/// <summary>
/// A piece of furniture in a home: its ID (to turn it or put it away), the shop item it is (which is also the kind of
/// prop it's drawn as) and its name, where it stands, the circle it takes up, and which way it faces in quarter turns.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record FurnitureView(
    [property: Id(0)] Guid Id,
    [property: Id(1)] string ItemId,
    [property: Id(2)] string Name,
    [property: Id(3)] double X,
    [property: Id(4)] double Z,
    [property: Id(5)] double Radius,
    [property: Id(6)] int QuarterTurns)
{
    public static FurnitureView From(PlacedFurniture piece)
    {
        ArgumentNullException.ThrowIfNull(piece);
        var item = ShopCatalog.Find(piece.ItemId);
        return new(piece.Id, piece.ItemId, item?.Name ?? piece.ItemId, piece.X, piece.Z, item?.Radius ?? 0, piece.QuarterTurns);
    }
}

/// <summary>Where a room's pond is, for drawing it and walking to it.</summary>
[GenerateSerializer, Immutable]
public sealed record PondView([property: Id(0)] double X, [property: Id(1)] double Z, [property: Id(2)] double Radius);

/// <summary>
/// A piece of the room's decoration, for drawing it: what it is (Kind), where it stands (X, Z), the circle round there it
/// is drawn inside (Radius), and which way it faces (Facing, radians: 0 faces the front of the room). Cats walk through it.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record PropView(
    [property: Id(0)] string Kind,
    [property: Id(1)] double X,
    [property: Id(2)] double Z,
    [property: Id(3)] double Radius,
    [property: Id(4)] double Facing,
    [property: Id(5)] double Block = 0)
{
    public static PropView From(Prop prop)
    {
        ArgumentNullException.ThrowIfNull(prop);
        return new PropView(prop.Kind, prop.Spot.X, prop.Spot.Z, prop.Radius, prop.Facing, prop.Block);
    }
}

/// <summary>
/// The pitch's ball (or puck: Kind) in world metres (X, Z), how fast it is rolling (VelocityX, VelocityZ, metres a
/// second), and the goals scored so far in the net at each end.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record BallView(
    [property: Id(0)] string Kind,
    [property: Id(1)] double X,
    [property: Id(2)] double Z,
    [property: Id(3)] double VelocityX,
    [property: Id(4)] double VelocityZ,
    [property: Id(5)] int WestGoals = 0,
    [property: Id(6)] int EastGoals = 0)
{
    public static BallView From(string kind, PitchBall ball)
    {
        ArgumentNullException.ThrowIfNull(ball);
        return new BallView(kind, ball.Position.X, ball.Position.Z, ball.VelocityX, ball.VelocityZ, ball.WestGoals, ball.EastGoals);
    }
}

/// <summary>
/// A room's community garden as cats see it (Domain.Rooms.Garden), by its room (the open world draws several): the water
/// in its tank (Level: 0 empty, a step for each throw, more while it overflows), whether it overflows into the pipes
/// (Flowing), whether its sprinklers spray, its crop's stage (Stage: CropStage, 0 sown to 4 harvested), whether the crop
/// droops for want of water (Wilted), and how many crops went to its shed (Harvests).
/// </summary>
[GenerateSerializer, Immutable]
public sealed record GardenView(
    [property: Id(0)] string RoomId,
    [property: Id(1)] int Level,
    [property: Id(2)] bool Flowing,
    [property: Id(3)] bool Spraying,
    [property: Id(4)] int Stage,
    [property: Id(5)] bool Wilted,
    [property: Id(6)] int Harvests)
{
    public static GardenView From(string roomId, GardenLook look) =>
        new(roomId, look.Level, look.Flowing, look.Spraying, (int)look.Stage, look.Wilted, look.Harvests);
}

/// <summary>
/// A door out of the room: a round spot on the floor (X, Z, Radius) to walk onto, and the room it leads to, for drawing
/// it and walking through it. A hatch (a door drawn as a prop of its own, <see cref="DoorHatch"/>) names its design's
/// kind (<see cref="Hatch"/>) and which way it faces (<see cref="HatchFacing"/>). A door up or down stairs the room draws
/// itself (<see cref="Door.Stairs"/>) is drawn as its mat alone (<see cref="Stairs"/>). A door only some cats pass says what
/// it asks (<see cref="Requires"/>: "ninja"), so the browser draws it sealed to the others. A cat is on the door from its
/// mat back to the drawn door (<see cref="Back"/> behind its spot), as wide as it is (<see cref="Width"/>; none, the usual):
/// <see cref="Door.InReach"/>. With no <see cref="Back"/> (a secret hatch, or a pod on older code) it is the round spot.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record DoorView(
    [property: Id(0)] string Id,
    [property: Id(1)] double X,
    [property: Id(2)] double Z,
    [property: Id(3)] double Radius,
    [property: Id(4)] string ToRoomId,
    [property: Id(5)] string ToRoomName,
    [property: Id(6)] string? Edge = null,
    [property: Id(7)] string? Hatch = null,
    [property: Id(8)] double HatchFacing = 0,
    [property: Id(9)] bool Stairs = false,
    [property: Id(10)] string? Requires = null,
    [property: Id(11)] double? Back = null,
    [property: Id(12)] double? Width = null)
{
    public static DoorView From(Door door, RoomDefinition to)
    {
        ArgumentNullException.ThrowIfNull(door);
        ArgumentNullException.ThrowIfNull(to);
        return new DoorView(door.Id, door.Spot.X, door.Spot.Z, door.Radius, to.Id, to.Name, door.Edge?.ToString().ToLowerInvariant(), door.Hatch?.Kind, door.Hatch?.Facing ?? 0, door.Stairs, RequiresOf(door), door.Back, door.Width);
    }

    public static DoorView From(Door door, IRoomLibrary rooms)
    {
        ArgumentNullException.ThrowIfNull(door);
        var to = rooms.Find(door.ToRoom) ?? throw new InvalidOperationException($"No room '{door.ToRoom}'.");
        return new DoorView(door.Id, door.Spot.X, door.Spot.Z, door.Radius, to.Id, to.Name, door.Edge?.ToString().ToLowerInvariant(), door.Hatch?.Kind, door.Hatch?.Facing ?? 0, door.Stairs, RequiresOf(door), door.Back, door.Width);
    }

    // What the door asks of a cat, as the browser names it ("ninja"); null for a door anyone may take.
    private static string? RequiresOf(Door door) => door.Requires?.ToString().ToLowerInvariant();
}

/// <summary>
/// Where a door a cat went through leads: a room, and the door in it the cat comes in by (none: its spawn point, as from
/// a home).
/// </summary>
[GenerateSerializer, Immutable]
public sealed record DoorTarget([property: Id(0)] string RoomId, [property: Id(1)] string? DoorId);

/// <summary>A card as a player sees it.</summary>
[GenerateSerializer, Immutable]
public sealed record CardView(
    [property: Id(0)] int Id, [property: Id(1)] string Element, [property: Id(2)] int Value, [property: Id(3)] string Colour,
    [property: Id(4)] string Power)
{
    public static CardView From(Domain.Dojo.DuelCard card) => new(
        card.Id, Word(card.Element), card.Value, Word(card.Colour), card.Power == Domain.Dojo.CardPower.None ? "" : Word(card.Power));

    internal static string Word<T>(T value)
        where T : struct, Enum => System.Text.Json.JsonNamingPolicy.CamelCase.ConvertName(value.ToString());
}

/// <summary>
/// A finished round as one player sees it: their card and the other's, what each counted as, who took it (1 them, -1 not,
/// 0 neither), and whose card was chosen for them out of time.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record RoundView(
    [property: Id(0)] int Number, [property: Id(1)] CardView Mine, [property: Id(2)] string MineElement, [property: Id(3)] int MineValue,
    [property: Id(4)] CardView Theirs, [property: Id(5)] string TheirElement, [property: Id(6)] int TheirValue, [property: Id(7)] int Result,
    [property: Id(8)] bool MineLate = false, [property: Id(9)] bool TheirsLate = false);

/// <summary>
/// A duel as one player may see it: their own hand, both piles of won cards, whether each has chosen (never what), the
/// last round, what each card counts more or less this round, and how it stands ("none", "waiting", "playing" or "over";
/// the result 1 won, -1 lost, 0 over with nobody winning: called off).
/// </summary>
[GenerateSerializer, Immutable]
public sealed record DuelView(
    [property: Id(0)] string State,
    [property: Id(1)] string Kind,
    [property: Id(2)] Guid? OpponentId,
    [property: Id(3)] string? OpponentName,
    [property: Id(4)] IReadOnlyList<CardView> Hand,
    [property: Id(5)] IReadOnlyList<CardView> Won,
    [property: Id(6)] IReadOnlyList<CardView> TheirWon,
    [property: Id(7)] bool Picked,
    [property: Id(8)] bool TheyPicked,
    [property: Id(9)] int Round,
    [property: Id(10)] int SecondsLeft,
    [property: Id(11)] RoundView? Last,
    [property: Id(12)] int Result,
    [property: Id(13)] string Barred,
    [property: Id(14)] bool LowWins,
    [property: Id(15)] bool Changed,
    [property: Id(16)] int Version,
    [property: Id(17)] int Bonus = 0,
    [property: Id(18)] int TheirBonus = 0)
{
    public static DuelView From(Domain.Dojo.Duel? duel, Guid playerId, DateTimeOffset now)
    {
        var me = duel?.Player(playerId);
        if (duel is null || me is null)
        {
            return new DuelView("none", "mat", null, null, [], [], [], false, false, 0, 0, null, 0, "", false, false, duel?.Version ?? 0);
        }

        var them = duel.Players.FirstOrDefault(p => p.Id != playerId);
        var state = duel.Over ? "over" : duel.Started ? "playing" : "waiting";
        RoundView? last = null;
        if (duel.LastRound is { } round)
        {
            var mineFirst = duel.Players[0].Id == playerId;
            var (mine, theirs) = mineFirst ? (round.First, round.Second) : (round.Second, round.First);
            var result = round.Winner is null ? 0 : round.Winner == playerId ? 1 : -1;
            last = new RoundView(
                round.Number, CardView.From(mine.Card), CardView.Word(mine.Element), mine.Value,
                CardView.From(theirs.Card), CardView.Word(theirs.Element), theirs.Value, result, mine.Late, theirs.Late);
        }

        return new DuelView(
            state, CardView.Word(duel.Kind), them?.Id, them?.Name, [.. me.Hand.Select(CardView.From)], [.. me.Won.Select(CardView.From)],
            [.. them?.Won.Select(CardView.From) ?? []], me.Picked is not null, them?.Picked is not null, duel.Round,
            duel.Started && !duel.Over ? Math.Max(0, (int)Math.Ceiling((duel.Deadline - now).TotalSeconds)) : 0, last,
            duel.Winner is null ? 0 : duel.Winner == playerId ? 1 : -1,
            me.Barred is { } barred ? CardView.Word(barred) : "", duel.LowWins, duel.Changed, duel.Version, me.Bonus, them?.Bonus ?? 0);
    }
}

/// <summary>A duel's answer to one player: what they see, and a win to be counted, handed out once.</summary>
[GenerateSerializer, Immutable]
public sealed record DuelAnswer([property: Id(0)] DuelView View, [property: Id(1)] Guid? WonBy, [property: Id(2)] bool OverSensei);

/// <summary>The Dojo as the browser draws it: the duel, the player's wins and belts, and whether the Sensei will duel them.</summary>
public sealed record DojoScreen(DuelView View, int Wins, bool IsNinja, string? Belt, string? NextBelt, int NextAt, bool SenseiOpen);

/// <summary>
/// A cat at a table of Fire Stones as every cat at it may see it: its name, energy and stone, whether it is out, and in the
/// battle going whether it is in it and has chosen its card (never which).
/// </summary>
[GenerateSerializer, Immutable]
public sealed record FireCatView(
    [property: Id(0)] Guid PlayerId, [property: Id(1)] string Name, [property: Id(2)] int Energy, [property: Id(3)] int Stone,
    [property: Id(4)] bool Out, [property: Id(5)] bool Fighting, [property: Id(6)] bool Picked);

/// <summary>
/// A card played in a finished battle: by which seat, whether it was played for them out of time, the energy it won or lost
/// (1, -1, 0), and whether it won the battle (false from a pod before it was sent).
/// </summary>
[GenerateSerializer, Immutable]
public sealed record FirePlayView(
    [property: Id(0)] int Seat, [property: Id(1)] CardView Card, [property: Id(2)] bool Late, [property: Id(3)] int Change,
    [property: Id(4)] bool Won);

/// <summary>A finished battle: "duel" or "element" (and which), on which stone, and every card played in it.</summary>
[GenerateSerializer, Immutable]
public sealed record FireBattleView(
    [property: Id(0)] int Number, [property: Id(1)] string Kind, [property: Id(2)] string Element, [property: Id(3)] int Stone,
    [property: Id(4)] IReadOnlyList<FirePlayView> Plays);

/// <summary>
/// The last stone of the inner ring picked: the how-manyth pick, by which seat, which stone (0 to 5), and the numbers under
/// all six, turned up. The numbers of a turn whose stone isn't picked yet are never sent.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record FireDrawView([property: Id(0)] int Number, [property: Id(1)] int Seat, [property: Id(2)] int Stone, [property: Id(3)] IReadOnlyList<int> Numbers);

/// <summary>
/// A table of Fire Stones as one cat may see it: the seats, the outer ring (<see cref="Stones"/>, a letter a stone: f fire,
/// w water, s snow, a all elements, d card duel), whose turn it is, what it is choosing (<see cref="Phase"/>: "stone",
/// "move", "element", "opponent" or "battle") and the number under its inner stone, the two stones it reaches, the inner
/// stone last picked (<see cref="Drawn"/>), the cats it may choose to duel on a card-duel stone (<see cref="Opponents"/>),
/// the battle going ("duel" or "element", and its element) and the last one, the time left, this cat's seat (-1 watching)
/// and hand (none for another), and how it stands ("none", "waiting", "playing" or "over", the winner none for a tie).
/// </summary>
[GenerateSerializer, Immutable]
public sealed record FireView(
    [property: Id(0)] int Table,
    [property: Id(1)] int Seats,
    [property: Id(2)] string State,
    [property: Id(3)] string Phase,
    [property: Id(4)] IReadOnlyList<FireCatView> Cats,
    [property: Id(5)] int Turn,
    [property: Id(6)] int Spin,
    [property: Id(7)] IReadOnlyList<int> Choices,
    [property: Id(8)] int SecondsLeft,
    [property: Id(9)] int YourSeat,
    [property: Id(10)] IReadOnlyList<CardView> Hand,
    [property: Id(11)] string Battle,
    [property: Id(12)] string BattleElement,
    [property: Id(13)] FireBattleView? Last,
    [property: Id(14)] Guid? WinnerId,
    [property: Id(15)] int TurnsLeft,
    [property: Id(16)] int Version,
    [property: Id(17)] string Stones,
    [property: Id(18)] FireDrawView? Drawn,
    [property: Id(19)] IReadOnlyList<int> Opponents)
{
    /// <summary>The outer ring, a letter a stone.</summary>
    public static string Ring { get; } = string.Concat(Enumerable.Range(0, Domain.Dojo.FireStones.StoneCount).Select(stone =>
        Domain.Dojo.FireStones.KindOf(stone) switch
        {
            Domain.Dojo.FireStone.Fire => "f",
            Domain.Dojo.FireStone.Water => "w",
            Domain.Dojo.FireStone.Snow => "s",
            Domain.Dojo.FireStone.All => "a",
            _ => "d",
        }));

    public static FireView From(int table, Domain.Dojo.FireStones? game, Guid playerId, DateTimeOffset now)
    {
        if (game is null)
        {
            return new FireView(table, 0, "none", "", [], -1, 0, [], 0, -1, [], "", "", null, null, 0, 0, Ring, null, []);
        }

        var playing = game.State == Domain.Dojo.FireStonesState.Playing;
        var started = game.State != Domain.Dojo.FireStonesState.Waiting;
        var seat = game.SeatOf(playerId);
        var cats = game.Cats.Select((cat, at) => new FireCatView(
            cat.Id, cat.Name, cat.Energy, cat.Stone, started && cat.Out, game.Fighting.Contains(at), cat.Picked is not null)).ToList();
        List<CardView> hand = seat >= 0 && started && !game.Cats[seat].Out ? [.. game.Cats[seat].Hand.Select(CardView.From)] : [];
        return new FireView(
            table, game.Seats, CardView.Word(game.State), playing ? CardView.Word(game.Phase) : "", cats,
            playing ? game.Turn : -1, playing ? game.Spin : 0, [.. game.Choices],
            playing ? Math.Max(0, (int)Math.Ceiling((game.Deadline - now).TotalSeconds)) : 0, seat, hand,
            game.Battle is { } kind ? CardView.Word(kind) : "", game.BattleElement is { } fought ? CardView.Word(fought) : "", LastOf(game),
            game.State == Domain.Dojo.FireStonesState.Over ? game.Winner : null, game.TurnsLeft, game.Version, Ring,
            game.LastDraw is { } drawn ? new FireDrawView(drawn.Number, drawn.Seat, drawn.Stone, [.. drawn.Numbers]) : null, [.. game.Opponents]);
    }

    private static FireBattleView? LastOf(Domain.Dojo.FireStones game)
    {
        if (game.LastBattle is not { } battle)
        {
            return null;
        }

        var element = battle.Element is { } fought ? CardView.Word(fought) : "";
        return new FireBattleView(
            battle.Number, CardView.Word(battle.Kind), element, battle.Stone,
            [.. battle.Plays.Select(play => new FirePlayView(play.Seat, CardView.From(play.Card), play.Late, play.Change, play.Won))]);
    }
}

/// <summary>
/// A table of Fire Stones' answer to one cat: what they see, and a win to be counted, with the cats second to it
/// (FireStones.Seconds; null from a pod before them), how many cats the game started with (0 from a pod before that), and
/// every cat's place (FireStones.PlacesToCount, the winner first; null from a pod before them), handed out once.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record FireAnswer(
    [property: Id(0)] FireView View,
    [property: Id(1)] Guid? WonBy,
    [property: Id(2)] IReadOnlyList<Guid>? Seconds = null,
    [property: Id(3)] int Cats = 0,
    [property: Id(4)] IReadOnlyList<FirePlaced>? Places = null)
{
    /// <summary>How many cats the game started with: from an older pod's answer, which has no count, the fewest it can be.</summary>
    public int CatsCounted => Cats > 0 ? Cats : Math.Max(2, Places?.Count ?? (1 + (Seconds?.Count ?? 0)));

    /// <summary>The cats placed after the winner, with their places: from an older pod's answer, which has none, its seconds.</summary>
    public IEnumerable<FirePlaced> OthersPlaced => Places is { } places
        ? places.Where(p => p.Place > 1)
        : (Seconds ?? []).Select(id => new FirePlaced(id, 2));
}

/// <summary>A cat's place in a game of Fire Stones that ended (Domain.Dojo.FirePlace): 1 the winner.</summary>
[GenerateSerializer, Immutable]
public sealed record FirePlaced([property: Id(0)] Guid Id, [property: Id(1)] int Place);

/// <summary>
/// The fire dojo's table as the browser draws it: the game, the player's wins there, how far they are toward the fire
/// suit, whether they have the fire gem, and whether the game is theirs against the Sensei; and something to tell the player
/// beside the game (the fire gem won but not saved), if anything.
/// </summary>
public sealed record FireScreen(
    FireView View, int Wins, bool IsNinja, FireSuitView? Suit = null, bool HasFireGem = false, bool Sensei = false, string? Notice = null);

/// <summary>
/// The fire dojo's Sensei's menu: whether he gave the cat its amulet just now (the first time it came), whether it owns the
/// whole fire suit (only then can it beat him), whether it has the fire gem, and its progress toward the suit.
/// </summary>
public sealed record FireSenseiScreen(bool AmuletGiven, bool SuitComplete, bool HasFireGem, FireSuitView Suit);

/// <summary>
/// A player's progress toward the fire suit (Domain.Dojo.FireSuit): the pieces earned (item IDs, in order), the piece being
/// earned (none once the suit is complete) and its bar in percent, every piece in order with its name (Names, in the same
/// order), and whether the suit is complete.
/// </summary>
public sealed record FireSuitView(
    IReadOnlyList<string> Earned, string? Working, int Percent, IReadOnlyList<string> Pieces, bool Complete, IReadOnlyList<string> Names)
{
    public static FireSuitView Of(int points)
    {
        var suit = SuitView.Of(Domain.Dojo.FireSuit.Of(points), Domain.Dojo.FireSuit.Pieces);
        return new(suit.Earned, suit.Working, suit.Percent, suit.Pieces, suit.Complete, suit.Names);
    }
}

/// <summary>
/// A player's progress toward a suit earned piece by piece (the water suit's, Domain.Dojo.WaterSuit), as FireSuitView says
/// the fire suit's: the pieces earned (item IDs, in order), the piece being earned (none once the suit is complete) and its
/// bar in percent, every piece in order with its name (Names, in the same order), and whether the suit is complete.
/// </summary>
public sealed record SuitView(
    IReadOnlyList<string> Earned, string? Working, int Percent, IReadOnlyList<string> Pieces, bool Complete, IReadOnlyList<string> Names)
{
    /// <summary>The water suit's progress for <paramref name="points"/>.</summary>
    public static SuitView OfWater(int points) => Of(Domain.Dojo.WaterSuit.Of(points), Domain.Dojo.WaterSuit.Pieces);

    /// <summary><paramref name="progress"/> toward a suit of <paramref name="pieces"/>, with their names.</summary>
    public static SuitView Of(Domain.Dojo.SuitProgress progress, IReadOnlyList<string> pieces) =>
        new([.. progress.Earned], progress.Working, progress.Percent, [.. pieces], progress.Complete, [.. pieces.Select(id => ShopCatalog.Find(id)?.Name ?? id)]);
}

/// <summary>A cat in a race of Cascade Run as every cat at the table may see it: its name, its stone (row and column), and whether it is out, and swept off.</summary>
[GenerateSerializer, Immutable]
public sealed record WaterCatView(
    [property: Id(0)] Guid PlayerId, [property: Id(1)] string Name, [property: Id(2)] int Row, [property: Id(3)] int Column,
    [property: Id(4)] bool Out, [property: Id(5)] bool Swept);

/// <summary>A card of Cascade Run: its element ("fire", "water" or "snow") and number, or a power card (no element: "").</summary>
[GenerateSerializer, Immutable]
public sealed record WaterCardView([property: Id(0)] int Id, [property: Id(1)] string Element, [property: Id(2)] int Value, [property: Id(3)] bool Power)
{
    public static WaterCardView From(Domain.Dojo.CascadeCard card) => new(card.Id, card.Power ? "" : CardView.Word(card.Element), card.Value, card.Power);
}

/// <summary>A card on the player's stream: milliseconds until it floats in (0 once it has), and until it is gone.</summary>
[GenerateSerializer, Immutable]
public sealed record WaterFloatView([property: Id(0)] WaterCardView Card, [property: Id(1)] int MsIn, [property: Id(2)] int MsLeft);

/// <summary>The last card thrown: by which seat, at which stone, and what it did ("cleared", "grew", "tooSmall", "washed" or "power").</summary>
[GenerateSerializer, Immutable]
public sealed record WaterThrowView(
    [property: Id(0)] int Number, [property: Id(1)] int Seat, [property: Id(2)] WaterCardView Card, [property: Id(3)] int Row,
    [property: Id(4)] int Column, [property: Id(5)] string Outcome);

/// <summary>
/// A table of Cascade Run as one cat may see it: the seats; the rows of the river in sight, from <see cref="Back"/> (the next
/// to fall) to <see cref="Front"/>, a row a string of two letters a stone (the element f, w or s, or - for clear, then the size
/// 0 to 3); milliseconds until the back row falls; this cat's seat (-1 watching) and its stream of cards (none for another); the
/// last card thrown; and how it stands ("none", "waiting", "playing" or "over", the winner none for a tie).
/// </summary>
[GenerateSerializer, Immutable]
public sealed record WaterView(
    [property: Id(0)] int Table,
    [property: Id(1)] int Seats,
    [property: Id(2)] string State,
    [property: Id(3)] IReadOnlyList<WaterCatView> Cats,
    [property: Id(4)] int Back,
    [property: Id(5)] int Front,
    [property: Id(6)] IReadOnlyList<string> Rows,
    [property: Id(7)] int MsToFall,
    [property: Id(8)] int YourSeat,
    [property: Id(9)] IReadOnlyList<WaterFloatView> Stream,
    [property: Id(10)] WaterThrowView? Last,
    [property: Id(11)] Guid? WinnerId,
    [property: Id(12)] int Version)
{
    public static WaterView From(int table, Domain.Dojo.CascadeRun? game, Guid playerId, DateTimeOffset now)
    {
        if (game is null)
        {
            return new WaterView(table, 0, "none", [], 0, 0, [], 0, -1, [], null, null, 0);
        }

        var started = game.State != Domain.Dojo.CascadeRunState.Waiting;
        var playing = game.State == Domain.Dojo.CascadeRunState.Playing;
        var cats = game.Cats.Select(cat => new WaterCatView(cat.Id, cat.Name, cat.Row, cat.Column, started && cat.Out, cat.Swept)).ToList();
        List<string> rows = started ? [.. Enumerable.Range(game.Back, Math.Max(0, game.Front - game.Back + 1)).Select(row => RowOf(game, row))] : [];
        var stream = game.StreamOf(playerId, now, Domain.Dojo.CascadeRun.CardFor).Select(floating => new WaterFloatView(
            WaterCardView.From(floating.Card), Ms(floating.Arrives - now), Ms(floating.Gone - now))).ToList();
        var last = game.LastThrow is { } thrown
            ? new WaterThrowView(thrown.Number, thrown.Seat, WaterCardView.From(thrown.Card), thrown.Row, thrown.Column, CardView.Word(thrown.Outcome))
            : null;
        return new WaterView(
            table, game.Seats, CardView.Word(game.State), cats, game.Back, game.Front, rows, playing ? Ms(game.NextFall - now) : 0,
            game.SeatOf(playerId), stream, last, game.State == Domain.Dojo.CascadeRunState.Over ? game.Winner : null, game.Version);
    }

    private static int Ms(TimeSpan span) => Math.Max(0, (int)Math.Ceiling(span.TotalMilliseconds));

    private static string RowOf(Domain.Dojo.CascadeRun game, int row) => string.Concat(Enumerable.Range(0, Domain.Dojo.CascadeRun.Columns).Select(column =>
        game.StoneAt(row, column) is { IsClear: false, Element: { } element } stone ? $"{CardView.Word(element)[0]}{stone.Size}" : "-0"));
}

/// <summary>
/// A table of Cascade Run's answer to one cat: what they see, and a race's win and places to be counted (the cats in the
/// order they finished, the winner first: Domain.Dojo.CascadeRun.PlacesToCount), with how many cats the race started with
/// and which of the placed cats the waterfall swept off, handed out once. Places is missing from an older pod's answer: its
/// win alone is counted then; so are Cats (0) and Swept.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record WaterAnswer(
    [property: Id(0)] WaterView View,
    [property: Id(1)] Guid? WonBy,
    [property: Id(2)] IReadOnlyList<Guid>? Places = null,
    [property: Id(3)] int Cats = 0,
    [property: Id(4)] IReadOnlyList<Guid>? Swept = null)
{
    /// <summary>How many cats the race started with: from an older pod's answer, which has no count, the fewest it can be.</summary>
    public int CatsCounted => Cats > 0 ? Cats : Math.Max(2, Places?.Count ?? 0);
}

/// <summary>
/// The water dojo's table as the browser draws it: the race, the player's wins there, how far they are toward the water
/// suit, whether they have the water gem, and whether the race is theirs against the Sensei; and something to tell the
/// player beside the race (the water gem won but not saved), if anything.
/// </summary>
public sealed record WaterScreen(
    WaterView View, int Wins, bool IsNinja, SuitView? Suit = null, bool HasWaterGem = false, bool Sensei = false, string? Notice = null);

/// <summary>
/// The water dojo's Sensei's menu: whether he gave the cat its amulet just now (the first time it came to either Sensei),
/// whether it owns the whole water suit (only then can it beat him), whether it has the water gem, and its progress toward
/// the suit.
/// </summary>
public sealed record WaterSenseiScreen(bool AmuletGiven, bool SuitComplete, bool HasWaterGem, SuitView Suit);

/// <summary>
/// A ninja at a table of Summit Siege as every cat at it may see it: its role ("fire", "water" or "snow"), tile, health,
/// power meter and cards held, whether its revive card is unplayed, its shield and rage, whether it is stuck in the snow or
/// left, and whether its plan for the turn is ready (never what it is).
/// </summary>
[GenerateSerializer, Immutable]
public sealed record SnowNinjaView(
    [property: Id(0)] Guid PlayerId, [property: Id(1)] string Name, [property: Id(2)] string Role, [property: Id(3)] int X,
    [property: Id(4)] int Y, [property: Id(5)] int Health, [property: Id(6)] int MaxHealth, [property: Id(7)] int Meter,
    [property: Id(8)] int Cards, [property: Id(9)] bool ReviveCard, [property: Id(10)] bool Shield, [property: Id(11)] bool Rage,
    [property: Id(12)] bool Stuck, [property: Id(13)] bool Left, [property: Id(14)] bool Ready);

/// <summary>A snowman of Summit Siege: its ID, kind ("slinger", "lobber" or "brute", or "tusk" in his cave), tile and health, whether it is stunned, and the turns it still burns.</summary>
[GenerateSerializer, Immutable]
public sealed record SnowmanView(
    [property: Id(0)] int Id, [property: Id(1)] string Kind, [property: Id(2)] int X, [property: Id(3)] int Y,
    [property: Id(4)] int Health, [property: Id(5)] int MaxHealth, [property: Id(6)] bool Stunned, [property: Id(7)] int Burning);

/// <summary>
/// A step of the last turn: its kind ("move", "throw", "card", "hit", "shielded", "heal", "revive", "stuck", "melted",
/// "round" or "spawn"; against Tusk also "charge" and "beam", the Sensei's, with the element as its ninja, "push" and
/// "icicle"), the ninja it is about (its role, else "") or the snowman (its ID, else -1), a tile and an amount.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record SnowStepView(
    [property: Id(0)] string Kind, [property: Id(1)] string Ninja, [property: Id(2)] int Snowman, [property: Id(3)] int X,
    [property: Id(4)] int Y, [property: Id(5)] int Amount);

/// <summary>This cat's plan for the turn: the tile it moves to, its action ("none", "target", "card" or "revive") and the tile aimed at, and whether it is ready.</summary>
[GenerateSerializer, Immutable]
public sealed record SnowPlanView(
    [property: Id(0)] int X, [property: Id(1)] int Y, [property: Id(2)] string Action, [property: Id(3)] int TargetX,
    [property: Id(4)] int TargetY, [property: Id(5)] bool Ready);

/// <summary>
/// A table of Summit Siege as one cat may see it: how it stands ("none", "waiting", "playing" or "over", and whether the team
/// won), the round and turns played, the ninjas (fire, water, snow, as far as taken) and the roles still free, the snowmen,
/// milliseconds left to plan (counting the time the last turn is shown), this cat's role ("" watching) and its plan, and the
/// steps of the last turn; once over, whether it pays its cats (it lasted a minute, a round cleared: SummitSiege.Pays).
/// Against Tusk (Boss): the Sensei's element and power (SummitSiege.SenseiElement, SenseiPower), how many ninjas started, and
/// the experience and coins the fight pays each ninja as it stands (SummitSiege.TuskPay). LastChance: the game is lost if this
/// turn runs out with nothing planned (SummitSiege.LastChance).
/// </summary>
[GenerateSerializer, Immutable]
public sealed record SnowView(
    [property: Id(0)] int Table,
    [property: Id(1)] string State,
    [property: Id(2)] int Round,
    [property: Id(3)] int Turns,
    [property: Id(4)] IReadOnlyList<SnowNinjaView> Ninjas,
    [property: Id(5)] IReadOnlyList<string> FreeRoles,
    [property: Id(6)] IReadOnlyList<SnowmanView> Snowmen,
    [property: Id(7)] int MsLeft,
    [property: Id(8)] string YourRole,
    [property: Id(9)] SnowPlanView? YourPlan,
    [property: Id(10)] IReadOnlyList<SnowStepView> Last,
    [property: Id(11)] bool Won,
    [property: Id(12)] int Version,
    [property: Id(13)] bool Pays = false,
    [property: Id(14)] bool Boss = false,
    [property: Id(15)] string SenseiElement = "",
    [property: Id(16)] int SenseiPower = 0,
    [property: Id(17)] int Team = 0,
    [property: Id(18)] int Experience = 0,
    [property: Id(19)] int Coins = 0,
    [property: Id(20)] bool LastChance = false)
{
    private static readonly IReadOnlyList<string> AllRoles = ["fire", "water", "snow"];

    public static SnowView From(int table, Domain.Dojo.SummitSiege? game, Guid playerId, DateTimeOffset now)
    {
        if (game is null)
        {
            return new SnowView(table, "none", 0, 0, [], AllRoles, [], 0, "", null, [], false, 0);
        }

        var started = game.State != Domain.Dojo.SummitState.Waiting;
        var playing = game.State == Domain.Dojo.SummitState.Playing;
        var ninjas = game.Ninjas.Select(n => new SnowNinjaView(
            n.Id, n.Name, CardView.Word(n.Role), n.X, n.Y, n.Health, n.Stats.Health, n.Meter, n.Cards, n.HasReviveCard, n.Shield,
            n.Rage, started && n.Stuck, n.Left, n.Ready)).ToList();
        var snowmen = game.Snowmen.Select(s => new SnowmanView(
            s.Id, CardView.Word(s.Kind), s.X, s.Y, s.Health, s.MaxHealth, s.Stunned, s.Burning)).ToList();
        var mine = game.Ninja(playerId);
        var plan = playing && mine?.Plan is { } p
            ? new SnowPlanView(p.X, p.Y, CardView.Word(p.Action), p.TargetX, p.TargetY, mine.Ready)
            : null;
        var steps = game.LastTurn.Select(step => new SnowStepView(
            CardView.Word(step.Kind), step.Ninja is { } role ? CardView.Word(role) : "", step.Snowman, step.X, step.Y, step.Amount)).ToList();
        return new SnowView(
            table, CardView.Word(game.State), game.Round, game.Turns, ninjas, [.. game.FreeRoles.Select(role => CardView.Word(role))], snowmen,
            playing ? Math.Max(0, (int)Math.Ceiling((game.Deadline - now).TotalMilliseconds)) : 0,
            mine is null ? "" : CardView.Word(mine.Role), plan, steps, game.Won, game.Version, game.Pays)
        {
            Boss = game.Boss,
            SenseiElement = game.Boss ? CardView.Word(game.SenseiElement) : "",
            SenseiPower = game.SenseiPower,
            Team = game.Team,
            Experience = game.TuskPay.Experience,
            Coins = game.TuskPay.Coins,
            LastChance = game.LastChance,
        };
    }
}

/// <summary>
/// A table of Summit Siege's answer to one cat: what they see, the cats a team's win is to be counted for, and the cats a game
/// pays with the rounds their team cleared (SummitSiege.Paid, RoundsCleared), all handed out once. Against Tusk (Boss), the
/// experience and coins it pays each instead (SummitSiege.TuskPay), and a win brings Tusk's cloak. Changed: the call changed
/// the table (a look plays the turn out once its time is up), so the others there should look too.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record SnowAnswer(
    [property: Id(0)] SnowView View, [property: Id(1)] IReadOnlyList<Guid> WonBy, [property: Id(2)] IReadOnlyList<Guid>? Paid = null,
    [property: Id(3)] int Rounds = 0, [property: Id(4)] int Experience = 0, [property: Id(5)] int Coins = 0, [property: Id(6)] bool Boss = false,
    [property: Id(7)] bool Changed = false);

/// <summary>
/// The snow dojo's table as the browser draws it: the game, the player's wins there, their way along the snow track, whether
/// they have the snow gem, what couldn't be saved for them (a gem), said beside the table, and their coins (a game pays them,
/// often in another cat's call: the counter on screen catches up with each answer).
/// </summary>
public sealed record SnowScreen(
    SnowView View, int Wins, bool IsNinja, SnowTrackView? Track = null, bool HasSnowGem = false, string? Notice = null, int? Coins = null);

/// <summary>
/// A player's way along the snow track (Domain.Dojo.SnowSuit): the level reached of the top level, how far toward the next in
/// percent (with the experience into it and what it needs), the things to wear earned (item IDs, in order), every thing to wear
/// the track brings, the suit first, with its name and level (Pieces, Names, PieceLevels, in the same order: SnowSuit.Items), the next reward on the way (a piece's item ID, or
/// "snow-gem"), its name and level (none, and 0, when nothing is left to earn yet), the gem's level, and whether the top is reached.
/// </summary>
public sealed record SnowTrackView(
    int Level, int TopLevel, int Percent, int Into, int Needed, IReadOnlyList<string> Earned, IReadOnlyList<string> Pieces,
    IReadOnlyList<string> Names, IReadOnlyList<int> PieceLevels, string? NextReward, string? NextRewardName, int NextRewardLevel,
    int GemLevel, bool Top)
{
    /// <summary>The snow track's progress for <paramref name="xp"/>, the experience earned in all.</summary>
    public static SnowTrackView Of(int xp)
    {
        var progress = Domain.Dojo.SnowSuit.Of(xp);
        var pieces = Domain.Dojo.SnowSuit.Items;
        return new(
            progress.Level, Domain.Dojo.SnowSuit.TopLevel, progress.Percent, progress.Into, progress.Needed, [.. progress.Earned], [.. pieces],
            [.. pieces.Select(id => ShopCatalog.Find(id)?.Name ?? id)], [.. Domain.Dojo.SnowSuit.ItemLevels], progress.NextReward,
            NameOf(progress.NextReward), progress.NextRewardLevel, Domain.Dojo.SnowSuit.GemLevel, progress.Top);
    }

    private static string? NameOf(string? reward)
    {
        if (reward == Domain.Dojo.SnowSuit.Gem)
        {
            return "Snow gem";
        }

        return reward is null ? null : ShopCatalog.Find(reward)?.Name ?? reward;
    }
}

/// <summary>A coin payment a finished game of Paw Four owes.</summary>
[GenerateSerializer, Immutable]
public sealed record PawFourPayView([property: Id(0)] Guid PlayerId, [property: Id(1)] int Coins);

/// <summary>
/// A table of Paw Four as browsers draw it: which table of the room, its two seats, the board row by row from the bottom
/// ('.', 'r' or 'y'), whose turn it is, how the game stands ("waiting", "playing", "won" or "drawn"), the winner and its
/// line, the seconds since the last move, and what this change paid.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record PawFourView(
    [property: Id(0)] int Table,
    [property: Id(1)] Guid? RedId,
    [property: Id(2)] string? RedName,
    [property: Id(3)] Guid? YellowId,
    [property: Id(4)] string? YellowName,
    [property: Id(5)] string Cells,
    [property: Id(6)] string Turn,
    [property: Id(7)] string State,
    [property: Id(8)] Guid? WinnerId,
    [property: Id(9)] IReadOnlyList<int> Line,
    [property: Id(10)] int Version,
    [property: Id(11)] int IdleSeconds,
    [property: Id(12)] IReadOnlyList<PawFourPayView> Pays)
{
    public static PawFourView From(
        int table, Domain.PawFour.PawFourTable game, DateTimeOffset now, IReadOnlyList<Domain.PawFour.PawFourPay> pays)
    {
        var playing = game.State == Domain.PawFour.PawFourState.Playing;
        var state = game.State switch
        {
            Domain.PawFour.PawFourState.Playing => "playing",
            Domain.PawFour.PawFourState.Won => "won",
            Domain.PawFour.PawFourState.Drawn => "drawn",
            _ => "waiting",
        };
        return new PawFourView(
            table, game.RedSeat?.Id, game.RedSeat?.Name, game.YellowSeat?.Id, game.YellowSeat?.Name, game.Cells,
            game.Turn.ToString(), state, game.Winner, [.. game.Line], game.Version,
            playing ? (int)(now - game.MovedAt).TotalSeconds : 0, [.. pays.Select(p => new PawFourPayView(p.PlayerId, p.Coins))]);
    }
}

/// <summary>A change at a table of Paw Four: the table after, and what is to be paid for it.</summary>
[GenerateSerializer, Immutable]
public sealed record PawFourMove([property: Id(0)] PawFourView View, [property: Id(1)] IReadOnlyList<PawFourPayView> Pays);

/// <summary>What a mini game paid (named for the first, the mine cart), and the player's coins after.</summary>
public sealed record CartRunPaidView(int Coins, int TotalCoins);

/// <summary>
/// How a reel went: "caught" with the fish and the coins it paid, "too-early" or "too-late" with nothing. TotalCoins is
/// the player's coins after a catch (filled in by the hub, which pays it), and null when nothing was caught.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record ReelView(
    [property: Id(0)] string Outcome,
    [property: Id(1)] string? FishId,
    [property: Id(2)] string? FishName,
    [property: Id(3)] int Coins,
    [property: Id(4)] int? TotalCoins)
{
    public const string Caught = "caught";

    public static ReelView From(ReelResult result)
    {
        ArgumentNullException.ThrowIfNull(result);
        var outcome = result.Outcome switch
        {
            ReelOutcome.Caught => Caught,
            ReelOutcome.TooEarly => "too-early",
            ReelOutcome.TooLate => "too-late",
            _ => throw new ArgumentOutOfRangeException(nameof(result), result.Outcome, "Not a reel outcome."),
        };
        return new ReelView(outcome, result.Fish?.Id, result.Fish?.Name, result.Coins, null);
    }
}

/// <summary>A catch, shown to everyone in the room.</summary>
[GenerateSerializer, Immutable]
public sealed record CatchView(
    [property: Id(0)] Guid PlayerId, [property: Id(1)] string FishId, [property: Id(2)] string FishName, [property: Id(3)] int Coins);

/// <summary>A room the player can go to from here.</summary>
[GenerateSerializer, Immutable]
public sealed record RoomLink([property: Id(0)] string Id, [property: Id(1)] string Name);

public sealed record WorldSummary(string Id, string Name, int Population, int Capacity, string? Climate = null);

/// <summary>Raised by grains for anything the player did wrong; the hub shows the message.</summary>
[GenerateSerializer]
public sealed class GameRuleException(string message) : Exception(message);

/// <summary>One browser tab's session (its connection ID) of a player, as the pod holding it renews its lease.</summary>
[GenerateSerializer, Immutable]
public sealed record PlayerSession([property: Id(0)] Guid PlayerId, [property: Id(1)] string Session);

/// <summary>Where a player's cat is: a room of a world.</summary>
[GenerateSerializer, Immutable]
public sealed record PlayerPlace([property: Id(0)] string WorldId, [property: Id(1)] string RoomId);

/// <summary>
/// A player card: another cat, where the player looking stands with them (FriendState: "None", "RequestSent",
/// "RequestReceived" or "Friends"), the names of the hat and collar it wears, if any, whether its home would let the
/// player looking in now, and the hat and collar themselves (shop item IDs), for the card's picture of the cat. An admin
/// looking also gets the cat's standing (<see cref="CardModerationView"/>); anyone else, null. What it wears on its feet,
/// body, face and front paws comes the same way: the items (Feet, Body, Face, Hand) and their names (ClothesNames, in that order). Gems: the
/// gems in its amulet (Player.Gems: "fire" for a fire ninja, "water" for a water ninja, who beat that dojo's Sensei, or both: "fire,water"), if any.
/// </summary>
public sealed record PlayerCardView(
    Guid PlayerId, string DisplayName, string FurColor, string FriendState, string? HatName = null, string? CollarName = null,
    bool CanVisitHome = false, string? Hat = null, string? Collar = null, CardModerationView? Moderation = null,
    string? Feet = null, string? Body = null, string? Face = null, IReadOnlyList<string>? ClothesNames = null, string? Gems = null, string? Hand = null);

/// <summary>
/// Something in the shop (Kind: "Hat", "Collar", "Feet", "Body", "Face", "Hand", "Fur" or "Furniture"; a fur's colour in
/// FurColor). SoldHere: the catalogue in the room the cat is in sells it. Earned: never sold, earned instead (the fire
/// suit's pieces), so never SoldHere. ForPets: frog furniture, sold at the Pet Shop's machine and by no catalogue.
/// </summary>
public sealed record ShopItemView(
    string Id, string Name, string Kind, int Price, string? FurColor, bool SoldHere = false, bool Earned = false, bool ForPets = false)
{
    public static ShopItemView From(ShopItem item, bool soldHere)
    {
        ArgumentNullException.ThrowIfNull(item);
        return new(item.Id, item.Name, item.Kind.ToString(), item.Price, item.Fur?.ToString(), soldHere && !item.Earned, item.Earned, item.ForPets);
    }
}

/// <summary>
/// The shop as one player sees it: everything in it, in the catalogue's order, then what is earned and never sold, the
/// player's coins, what they have (item IDs) and how many of each, what their cat wears, and how many of one piece of
/// furniture a player can have; and the gems in its amulet (Player.Gems), if any.
/// </summary>
public sealed record ShopView(
    IReadOnlyList<ShopItemView> Items, int Coins, IReadOnlyList<string> Owned, string FurColor, string? Hat, string? Collar,
    IReadOnlyDictionary<string, int> Counts, int MaxOfEachFurniture, string? Feet = null, string? Body = null, string? Face = null,
    string? Gems = null, string? Hand = null)
{
    public static ShopView From(Wardrobe wardrobe, Func<ShopItem, bool> soldHere)
    {
        ArgumentNullException.ThrowIfNull(wardrobe);
        ArgumentNullException.ThrowIfNull(soldHere);
        return new(
            [.. ShopCatalog.Everything.Select(item => ShopItemView.From(item, soldHere(item)))],
            wardrobe.Coins,
            wardrobe.Owned,
            wardrobe.FurColor.ToString(),
            wardrobe.Hat,
            wardrobe.Collar,
            wardrobe.Counts,
            ShopCatalog.MaxOfEachFurniture,
            wardrobe.Feet,
            wardrobe.Body,
            wardrobe.Face,
            wardrobe.Gems,
            wardrobe.Hand);
    }
}

/// <summary>
/// A home the player may go into, on the map's list of them: whose, their fur (their face), whether they are the player's friend,
/// and whether they are online, where anyone may know that.
/// </summary>
public sealed record HomeToVisitView(Guid PlayerId, string DisplayName, string FurColor, bool IsFriend, bool IsOnline)
{
    public static HomeToVisitView From(HomeToVisit home)
    {
        ArgumentNullException.ThrowIfNull(home);
        return new(home.OwnerId, home.OwnerName, home.FurColor.ToString(), home.IsFriend, home.IsOnline);
    }
}

/// <summary>A page of the homes the player may go into: how many there are in all, and where the next page starts (null: no more).</summary>
public sealed record HomesToVisitView(IReadOnlyList<HomeToVisitView> Homes, int Total, int? Next);

/// <summary>
/// One of the player's friends or friend requests (as <see cref="PlayerCardView"/>), and for a friend in a room, where:
/// null when they're offline (or between rooms).
/// </summary>
public sealed record FriendView(
    Guid PlayerId, string DisplayName, string FurColor, string FriendState, FriendPlaceView? Place, bool CanVisitHome = false);

/// <summary>
/// Where a friend is, with the names to show. In a home, which is in no world, the world is empty and HomeOwnerId says
/// whose it is.
/// </summary>
public sealed record FriendPlaceView(
    string WorldId, string WorldName, string RoomId, string RoomName, Guid? HomeOwnerId = null);

/// <summary>
/// A ban or mute as the browser shows it: why, and until when (null: for good). Who decided it isn't shown to the player.
/// </summary>
public sealed record SanctionView(string Reason, DateTimeOffset? Until)
{
    [return: NotNullIfNotNull(nameof(sanction))]
    public static SanctionView? From(Sanction? sanction) => sanction is null ? null : new(sanction.Reason, sanction.Until);
}

/// <summary>
/// The moderation part of a player card, for an admin only: whether the cat is an admin too (admins aren't moderated),
/// the ban and mute it is under now, and the networks it played from lately (null: none seen, or network bans off).
/// </summary>
public sealed record CardModerationView(
    bool IsAdmin, SanctionView? Ban, SanctionView? Mute, IReadOnlyList<NetworkView>? Networks = null)
{
    /// <summary>The networks as an admin sees them; null for none.</summary>
    public static IReadOnlyList<NetworkView>? NetworksOf(IReadOnlyList<RecentAddress> recent)
    {
        ArgumentNullException.ThrowIfNull(recent);
        return recent.Count == 0 ? null : [.. recent.Select(NetworkView.From)];
    }
}

/// <summary>
/// A network a cat played from lately, for an admin: Key (its keyed hash, which the admin bans it by) and Label (the hash's
/// first 8 hex digits: never the address), how many players were on it in the last 7 days (more than one: a shared
/// network, a school or a phone network maybe), when this cat last was, its ban in force, and whether that ban is this
/// cat's (BannedWithIt: lifted with it) or another cat's on the same network.
/// </summary>
public sealed record NetworkView(
    string Key, string Label, int Players, DateTimeOffset LastSeen, SanctionView? Ban, bool BannedWithIt = false)
{
    public static NetworkView From(RecentAddress address)
    {
        ArgumentNullException.ThrowIfNull(address);
        return new(address.AddressHash, address.Label, address.Players, address.LastSeen, SanctionView.From(address.Ban),
            address.BannedWithIt);
    }
}

/// <summary>A sign-up refused because the network is banned: what the player is told, and the ban (why, until when).</summary>
public sealed record BannedView(string Message, SanctionView Ban)
{
    public static BannedView From(Sanction ban)
    {
        ArgumentNullException.ThrowIfNull(ban);
        return new(ban.SaysBanned(), SanctionView.From(ban));
    }
}

/// <summary>
/// The signed-in player (/api/me): who they are, whether they are an admin, and the ban and mute they're under now (the
/// browser shows a banned player why, and a muted one why their chat is off), and whether they are a ninja: the browser draws
/// the doors only ninjas pass as sealed to everyone else; the gems in its amulet (Player.Gems), if any.
/// </summary>
public sealed record MeView(
    Guid Id, string DisplayName, string FurColor, int Coins, bool IsGuest, string? Hat, string? Collar, int OutfitVersion,
    bool IsAdmin, SanctionView? Ban, SanctionView? Mute, bool IsNinja = false, string? Feet = null, string? Body = null,
    string? Face = null, string? Gems = null, string? Hand = null)
{
    public static MeView From(PlayerProfile player, bool isAdmin, Standing standing)
    {
        ArgumentNullException.ThrowIfNull(player);
        ArgumentNullException.ThrowIfNull(standing);
        return new(player.Id, player.DisplayName, player.FurColor.ToString(), player.Coins, player.IsGuest, player.Hat,
            player.Collar, player.OutfitVersion, isAdmin, SanctionView.From(standing.Ban), SanctionView.From(standing.Mute), player.IsNinja,
            player.Feet, player.Body, player.Face, player.Gems, player.Hand);
    }
}

/// <summary>A ban or mute in force, for the admin page: why, since and until when, and which admin decided it.</summary>
public sealed record AdminSanctionView(string Reason, DateTimeOffset Since, DateTimeOffset? Until, Guid ById, string ByName);

/// <summary>
/// A player banned or muted now, on the admin page, with how many networks are banned with them now (Lift offers them).
/// </summary>
public sealed record SanctionedPlayerView(
    Guid PlayerId, string DisplayName, AdminSanctionView? Ban, AdminSanctionView? Mute, int NetworkBans = 0)
{
    public static SanctionedPlayerView From(SanctionedPlayer player)
    {
        ArgumentNullException.ThrowIfNull(player);
        return new(player.PlayerId, player.DisplayName, Of(player.Ban, player.BannedByName), Of(player.Mute, player.MutedByName),
            player.NetworkBans);
    }

    private static AdminSanctionView? Of(Sanction? sanction, string? byName) =>
        sanction is null ? null : new(sanction.Reason, sanction.Since, sanction.Until, sanction.By, byName ?? "");
}

/// <summary>
/// A line of the audit trail on the admin page. Kind: "Warned", "Muted", "Banned", "MuteLifted", "BanLifted", "Renamed",
/// "AddressBanned" or "AddressBanLifted" (those two with Address, the network's label: never the address).
/// </summary>
public sealed record ModerationLogView(
    Guid PlayerId, string PlayerName, string Kind, Guid ById, string ByName, DateTimeOffset At, string? Reason,
    DateTimeOffset? Until, string? Address = null)
{
    public static ModerationLogView From(ModerationLogLine line)
    {
        ArgumentNullException.ThrowIfNull(line);
        return new(line.PlayerId, line.PlayerName, line.Kind.ToString(), line.ByPlayerId, line.ByName, line.At, line.Reason,
            line.Until, line.Address);
    }
}

/// <summary>
/// A network banned now, on the admin page: Key (its keyed hash, to lift it by), Label (the hash's first 8 hex digits:
/// never the address), the banned cat it was banned with, how many players were on it in the last 7 days, why, since and
/// until when, and which admin banned it.
/// </summary>
public sealed record NetworkBanView(
    string Key, string Label, Guid PlayerId, string PlayerName, int Players, string Reason, DateTimeOffset Since,
    DateTimeOffset Until, string ByName)
{
    public static NetworkBanView From(AddressBanLine line)
    {
        ArgumentNullException.ThrowIfNull(line);
        return new(line.AddressHash, line.Label, line.PlayerId, line.PlayerName, line.Players, line.Ban.Reason,
            line.Ban.Since, line.Ban.Until ?? line.Ban.Since, line.ByName);
    }
}

/// <summary>
/// The admin page: the open reports (oldest first), who is banned or muted now, what admins did lately (newest first),
/// and the networks banned now (newest first).
/// </summary>
public sealed record AdminOverviewView(
    IReadOnlyList<OpenReportView> Reports, IReadOnlyList<SanctionedPlayerView> Sanctioned, IReadOnlyList<ModerationLogView> Recent,
    IReadOnlyList<NetworkBanView> NetworkBans)
{
    public static AdminOverviewView From(ModerationOverview overview, IRoomLibrary rooms)
    {
        ArgumentNullException.ThrowIfNull(overview);
        return new(
            [.. overview.Reports.Select(report => OpenReportView.From(report, rooms))],
            [.. overview.Sanctioned.Select(SanctionedPlayerView.From)],
            [.. overview.Recent.Select(ModerationLogView.From)],
            [.. overview.AddressBans.Select(NetworkBanView.From)]);
    }
}

/// <summary>A line of a report's chat, as the room had it: who said it (their name then), what, and when.</summary>
public sealed record ReportLineView(Guid PlayerId, string DisplayName, string Text, DateTimeOffset At);

/// <summary>
/// An open report on the admin page: who reported whom, why (Reason: a ReportReason's name) and the note, where (Place,
/// to read: "Town Square, Tabby", or "A home"), when, and the room's last chat lines, oldest first.
/// </summary>
public sealed record OpenReportView(
    Guid Id, Guid ReporterId, string ReporterName, Guid ReportedId, string ReportedName, string Reason, string? Note,
    string Place, DateTimeOffset FiledAt, IReadOnlyList<ReportLineView> Context)
{
    public static OpenReportView From(OpenReport report, IRoomLibrary rooms)
    {
        ArgumentNullException.ThrowIfNull(report);
        return new(
            report.Id, report.ReporterId, report.ReporterName, report.ReportedId, report.ReportedName, report.Reason.ToString(),
            report.Note, PlaceOf(report.WorldId, report.Room, rooms), report.FiledAt,
            [.. report.Context.Select(line => new ReportLineView(line.PlayerId, line.DisplayName, line.Text, line.At))]);
    }

    /// <summary>Where a report was filed, to read: the room and the world, or a home (which is in no world).</summary>
    public static string PlaceOf(string worldId, string room, IRoomLibrary rooms)
    {
        ArgumentNullException.ThrowIfNull(room);
        var roomId = room;
        if (room.Contains('/', StringComparison.Ordinal))
        {
            if (RoomKey.HomeOwner(room) is not null)
            {
                return "A home";
            }

            roomId = RoomKey.Parse(room).RoomId;
        }

        var roomName = rooms.OfWorld(worldId).Find(roomId)?.Name ?? roomId;
        return WorldCatalog.Find(worldId) is { } world ? $"{roomName}, {world.Name}" : roomName;
    }
}

/// <summary>
/// An admin's action on a player, from the admin page (as the hub's Moderate takes it); with a lift, LiftNetworks lifts the
/// networks banned with them too (as the hub's LiftNetworkBans).
/// </summary>
public sealed record ModerateRequestView(string? Action, string? Reason, string? Length, bool LiftNetworks = false);

/// <summary>A warning from the admins the player hasn't seen yet: its ID (to say it was seen) and its words.</summary>
public sealed record WarningView(Guid Id, string Text);

/// <summary>A player this one has muted (their chat is hidden from this player's browser), for the list of mutes.</summary>
public sealed record MutedView(Guid PlayerId, string DisplayName, string FurColor)
{
    public static MutedView From(MutedPlayer muted)
    {
        ArgumentNullException.ThrowIfNull(muted);
        return new(muted.PlayerId, muted.DisplayName, muted.FurColor.ToString());
    }
}

/// <summary>A report sent: whether the player has the cat they reported muted now, and their mutes after.</summary>
public sealed record ReportReceipt(bool Muted, IReadOnlyList<MutedView> Mutes);

/// <summary>
/// A cat on a run of the Alpine Slide as every cat there may see it: its seat, how it steered (pairs of tick and keys held,
/// flattened: [tick, steer, tick, steer, ...]: the browser rides the sleds from them, as Domain.Slide.SlideRide does), the
/// tick it crossed the finish line and its place and coins once that is final (-1 and 0 till then), and whether it left.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record SlideCatView(
    [property: Id(0)] Guid PlayerId, [property: Id(1)] string Name, [property: Id(2)] int Seat, [property: Id(3)] IReadOnlyList<int> Steers,
    [property: Id(4)] int FinishTick, [property: Id(5)] int Place, [property: Id(6)] int Coins, [property: Id(7)] bool Left);

/// <summary>
/// A run of the Alpine Slide as one cat may see it: its seats and how it stands ("waiting" for cats, "racing", or "over"),
/// the course (its 90 segments' kinds), the cats, this cat's seat (-1 not in it), milliseconds since the start (negative while
/// counting down to it), and the ticks whose riding is final.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record SlideView(
    [property: Id(0)] int Run,
    [property: Id(1)] int Seats,
    [property: Id(2)] string State,
    [property: Id(3)] IReadOnlyList<int> Track,
    [property: Id(4)] IReadOnlyList<SlideCatView> Cats,
    [property: Id(5)] int YourSeat,
    [property: Id(6)] int MsFromStart,
    [property: Id(7)] int SettledTicks)
{
    public static SlideView From(Domain.Slide.SlideRace race, Guid playerId, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(race);
        var places = race.PlacesAt(now).ToDictionary(place => place.Cat.Id);
        var cats = race.Cats.Select(cat =>
        {
            var place = places.GetValueOrDefault(cat.Id);
            return new SlideCatView(
                cat.Id, cat.Name, cat.Seat, [.. cat.Steers.SelectMany(steer => new[] { steer.Tick, steer.Steer })],
                place?.FinishTick ?? -1, place?.Place ?? 0, place?.Coins ?? 0, cat.Left);
        }).ToList();
        var started = race.StartsAt is { } start ? (int)Math.Floor((now - start).TotalMilliseconds) : 0;
        return new SlideView(
            race.Run, race.Seats, CardView.Word(race.State), race.Track, cats, race.Cat(playerId)?.Seat ?? -1, started, race.SettledTicks(now));
    }
}

/// <summary>
/// A place in a race of the Alpine Slide, paid once by the run's grain whichever call saw it final, and the cat's coins after
/// (null when they couldn't be saved).
/// </summary>
[GenerateSerializer, Immutable]
public sealed record SlidePaid(
    [property: Id(0)] Guid PlayerId, [property: Id(1)] int Place, [property: Id(2)] int Coins, [property: Id(3)] int? TotalCoins = null);

/// <summary>A run of the Alpine Slide's answer to one cat: what it sees, and the places this call paid (each once).</summary>
[GenerateSerializer, Immutable]
public sealed record SlideAnswer([property: Id(0)] SlideView View, [property: Id(1)] IReadOnlyList<SlidePaid> Paid);

/// <summary>A run of the Alpine Slide as the browser draws it, and the player's coins when this call paid it.</summary>
public sealed record SlideScreen(SlideView View, int? TotalCoins = null);

/// <summary>
/// A finished run at the surf spot, as the server rode it: its style points, the coins it pays, a competition's place (0
/// for none), whether survival was ridden to the end, how far, and whether the grain ended and paid it already (a run
/// left unheard), so it must not be paid again.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record SurfPaid(
    [property: Id(0)] int Score, [property: Id(1)] int Coins, [property: Id(2)] int Place, [property: Id(3)] bool Completed, [property: Id(4)] int Distance,
    [property: Id(5)] bool AlreadyPaid = false);

/// <summary>
/// What a run at the surf spot paid (already, while the tab was away, when <c>AlreadyPaid</c>), the player's coins after,
/// and the score the server counted. <c>Updated</c>: the game was updated during it, which ended it; whether and
/// what it was paid then is no longer known (a pod from before version 2 of the grain didn't pay it).
/// </summary>
public sealed record SurfPaidView(int Coins, int TotalCoins, int Score, int Place, bool Completed, bool AlreadyPaid, bool Updated = false);

/// <summary>
/// A finished jetpack flight, as the server flew it: the points it is paid for, the coins it paid, how many levels it
/// finished, whether that was all of them, and whether the grain ended it itself (a flight left unheard). The grain has paid it.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record FlightPaid(
    [property: Id(0)] int Score, [property: Id(1)] int Coins, [property: Id(2)] int Levels, [property: Id(3)] bool Completed, [property: Id(4)] bool AlreadyPaid = false);

/// <summary>
/// What a jetpack flight paid (already, while the tab was away, when <c>AlreadyPaid</c>), the player's coins after, and the
/// score the server counted. <c>Updated</c>: the game was updated during it, which ended it; its finished levels were paid
/// then, and how much is no longer known.
/// </summary>
public sealed record FlightPaidView(int Coins, int TotalCoins, int Score, int Levels, bool Completed, bool AlreadyPaid, bool Updated = false);
