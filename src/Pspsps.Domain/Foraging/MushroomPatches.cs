using System.Globalization;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Foraging;

/// <summary>What a pick of mushrooms paid, and how long until that patch has grown back for the cat that picked it.</summary>
public sealed record Forage(int Coins, TimeSpan GrowsBackIn);

/// <summary>
/// The mushroom patches (<see cref="PropKinds.FieldMushrooms"/>) cats pick for a few coins. Each cat picks a patch for
/// itself: once picked, it grows back for that cat after <see cref="GrowBack"/>, and another cat's patch is still there.
/// A walk-around pastime, so it pays far less than fishing or the games: four patches picked as fast as they grow back
/// make 8 coins a minute. Lives in memory in the room, like the cats.
/// </summary>
public sealed class MushroomPatches
{
    /// <summary>What one pick pays.</summary>
    public const int Coins = 4;

    /// <summary>How far from a patch's edge a cat can stand and still pick it.</summary>
    public const double Reach = 1.5;

    /// <summary>How long a picked patch takes to grow back.</summary>
    public static TimeSpan GrowBack { get; } = TimeSpan.FromMinutes(2);

    // When each cat's picked patches (by spot) have grown back.
    private readonly Dictionary<(Guid Player, Position Patch), DateTimeOffset> _growing = [];

    /// <summary>
    /// The cat of <paramref name="playerId"/>, standing at <paramref name="cat"/>, picks the nearest of
    /// <paramref name="patches"/> (in the same frame as <paramref name="cat"/>) within reach that it hasn't picked lately.
    /// </summary>
    public Forage Pick(Guid playerId, Position cat, IReadOnlyList<Prop> patches, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(patches);
        if (patches.Count == 0)
        {
            throw new DomainException("There are no mushrooms to pick here.");
        }

        var near = patches.Where(p => cat.DistanceTo(p.Spot) <= p.Radius + Reach).OrderBy(p => cat.DistanceTo(p.Spot)).ToList();
        if (near.Count == 0)
        {
            throw new DomainException("Walk up to the mushrooms to pick them.");
        }

        foreach (var grown in _growing.Where(g => g.Value <= now).Select(g => g.Key).ToList())
        {
            _growing.Remove(grown);
        }

        var ripe = near.FirstOrDefault(p => !_growing.ContainsKey((playerId, p.Spot)));
        if (ripe is null)
        {
            var wait = near.Min(p => _growing[(playerId, p.Spot)]) - now;
            var seconds = ((int)Math.Ceiling(wait.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
            throw new DomainException($"You picked these already. They grow back in {seconds} seconds.");
        }

        _growing[(playerId, ripe.Spot)] = now + GrowBack;
        return new Forage(Coins, GrowBack);
    }
}
