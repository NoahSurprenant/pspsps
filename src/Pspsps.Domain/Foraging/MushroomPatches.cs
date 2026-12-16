using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Foraging;

/// <summary>
/// A mushroom patch (<see cref="PropKinds.FieldMushrooms"/>): the room it grows in and its spot there, in the room's own
/// frame. The same patch in every world, so a cat that picked it in one world finds it picked in all of them.
/// </summary>
public sealed record MushroomPatch(string RoomId, Position Spot);

/// <summary>How a pick went: the patch, the coins it paid (none: the cat picked it lately), and how long until it has grown back.</summary>
public sealed record Forage(MushroomPatch Patch, int Coins, TimeSpan GrowsBackIn);

/// <summary>
/// The rules of the mushroom patches cats pick for a few coins. Each cat picks a patch for itself: once picked, it grows
/// back for that cat after <see cref="GrowBack"/>, and another cat's patch is still there. A walk-around pastime, so it
/// pays far less than fishing or the games. When each cat's picked patches grow back is kept for the player
/// (<see cref="MushroomPick"/>), not in a room, so no world or room forgets it.
/// </summary>
public static class MushroomPatches
{
    /// <summary>What one pick pays.</summary>
    public const int Coins = 4;

    /// <summary>How far from a patch's edge a cat can stand and still pick it.</summary>
    public const double Reach = 1.5;

    /// <summary>How long a picked patch takes to grow back.</summary>
    public static TimeSpan GrowBack { get; } = TimeSpan.FromMinutes(2);

    /// <summary>
    /// The patches within reach of a cat standing at <paramref name="cat"/>, nearest first: of <paramref name="patches"/>,
    /// each with its spot in the cat's frame and its radius.
    /// </summary>
    public static IReadOnlyList<MushroomPatch> InReach(Position cat, IReadOnlyList<(MushroomPatch Patch, Position Spot, double Radius)> patches)
    {
        ArgumentNullException.ThrowIfNull(patches);
        if (patches.Count == 0)
        {
            throw new DomainException("There are no mushrooms to pick here.");
        }

        var near = patches.Where(p => cat.DistanceTo(p.Spot) <= p.Radius + Reach).OrderBy(p => cat.DistanceTo(p.Spot)).Select(p => p.Patch).ToList();
        return near.Count > 0 ? near : throw new DomainException("Walk up to the mushrooms to pick them.");
    }

    /// <summary>
    /// Picks the first of <paramref name="inReach"/> that isn't growing back (<paramref name="growing"/>: when each patch
    /// the cat picked has grown back), or, when all are, pays nothing and says when the soonest is back.
    /// </summary>
    public static Forage Pick(IReadOnlyList<MushroomPatch> inReach, IReadOnlyDictionary<MushroomPatch, DateTimeOffset> growing, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(inReach);
        ArgumentNullException.ThrowIfNull(growing);
        if (inReach.Count == 0)
        {
            throw new DomainException("Walk up to the mushrooms to pick them.");
        }

        foreach (var patch in inReach)
        {
            if (!growing.TryGetValue(patch, out var back) || back <= now)
            {
                return new Forage(patch, Coins, GrowBack);
            }
        }

        var soonest = inReach.MinBy(p => growing[p]) ?? inReach[0];
        return new Forage(soonest, 0, growing[soonest] - now);
    }
}

/// <summary>
/// A patch a player picked, until it has grown back for them: an aggregate of its own, keyed by the player and the patch,
/// so two picks of one patch at once (two tabs, two worlds) are one, and the other is refused by the database.
/// </summary>
public sealed class MushroomPick
{
    private MushroomPick()
    {
        RoomId = "";
    }

    public Guid PlayerId { get; private set; }

    public string RoomId { get; private set; }

    public double SpotX { get; private set; }

    public double SpotZ { get; private set; }

    /// <summary>When the patch has grown back for the player: from then the record is spent, and pruned.</summary>
    public DateTimeOffset GrowsBackAt { get; private set; }

    public MushroomPatch Patch => new(RoomId, new Position(SpotX, SpotZ));

    /// <summary>The record of <paramref name="playerId"/> picking a patch, <paramref name="forage"/>, at <paramref name="now"/>.</summary>
    public static MushroomPick Of(Guid playerId, Forage forage, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(forage);
        return new MushroomPick
        {
            PlayerId = playerId,
            RoomId = forage.Patch.RoomId,
            SpotX = forage.Patch.Spot.X,
            SpotZ = forage.Patch.Spot.Z,
            GrowsBackAt = now + forage.GrowsBackIn,
        };
    }
}
