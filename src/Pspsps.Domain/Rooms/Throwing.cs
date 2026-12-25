namespace Pspsps.Domain.Rooms;

/// <summary>
/// A cat threw something from where it stands to a spot near it: shown to the room, not kept. What it throws (a water
/// balloon, a snowball) is the browser's to draw; the room only says where from and where to.
/// </summary>
public sealed record CatThrow(Guid PlayerId, Position From, Position To, DateTimeOffset At);

/// <summary>The rules of a throw, the same in a room and out in the open world.</summary>
public static class Throwing
{
    /// <summary>How far a cat throws at most, in metres: a spot further off is thrown at as far as this, straight toward it.</summary>
    public const double MaxDistance = 10;

    /// <summary>How long a cat waits between throws: no one fills the room with them.</summary>
    public static TimeSpan Cooldown { get; } = TimeSpan.FromMilliseconds(500);

    /// <summary>Where a throw from <paramref name="from"/> at <paramref name="target"/> lands, before the floor's edges: no further than <see cref="MaxDistance"/>.</summary>
    public static Position Aim(Position from, Position target)
    {
        if (!double.IsFinite(target.X) || !double.IsFinite(target.Z))
        {
            throw new DomainException("That isn't a spot to throw at.");
        }

        var distance = from.DistanceTo(target);
        if (distance <= MaxDistance)
        {
            return target;
        }

        var fraction = MaxDistance / distance;
        return new Position(from.X + ((target.X - from.X) * fraction), from.Z + ((target.Z - from.Z) * fraction));
    }

    /// <summary>Refuses a throw sooner than <see cref="Cooldown"/> after the cat's last one (<paramref name="last"/>, by cat), else notes this one.</summary>
    internal static void Pace(Dictionary<Guid, DateTimeOffset> last, Guid playerId, DateTimeOffset now)
    {
        if (last.TryGetValue(playerId, out var before) && now - before < Cooldown)
        {
            throw new DomainException("Not so fast: one throw at a time.");
        }

        last[playerId] = now;
    }
}
