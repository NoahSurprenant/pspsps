namespace Pspsps.Domain.Rooms;

/// <summary>
/// Where the cats sent to a spot are on their way there, as the browsers draw them. A cat's place in the world is the spot it
/// was sent to from the moment it is sent, seconds before it is seen to get there; the pitch's ball is kicked by the cat that
/// is seen to reach it, so it goes by these. The pace, and how a cat slides on the ice, are the browser's (client/src/scene.ts,
/// walkSpeed; client/src/iceWalk.ts, slide; ice-walk-cases.json holds the two alike).
/// </summary>
/// <param name="onIce">Whether a spot of the world is ice underfoot.</param>
public sealed class PitchWalks(Func<Position, bool> onIce)
{
    /// <summary>The pace a cat is drawn walking at, in metres a second.</summary>
    public const double Pace = 4;

    private const double Frame = 1.0 / 60;
    private const double Grip = 1.5;
    private const double Brake = 2.2;
    private const double Arrived = 0.02;

    private readonly Dictionary<Guid, Walk> _walks = [];

    /// <summary>How many cats are on their way somewhere.</summary>
    public int Count => _walks.Count;

    /// <summary>Where a cat is on its way; null when it stands where it was sent.</summary>
    public Position? SpotOf(Guid playerId) => _walks.TryGetValue(playerId, out var walk) ? walk.Spot : null;

    /// <summary>
    /// A cat is sent to <paramref name="to"/> at <paramref name="now"/>: from where it is on its way, if it is still walking, else
    /// from <paramref name="standing"/>. True when it kicked the ball on the way it had come since it was last looked at.
    /// </summary>
    public bool Send(Guid playerId, Position standing, Position to, PitchBall ball, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(ball);
        var before = _walks.TryGetValue(playerId, out var walk) ? On(walk, ball, now) : null;
        var spot = before?.Spot ?? standing;
        _walks[playerId] = new Walk(spot, before?.Velocity ?? default, spot, to, now, false);
        return before is { Kicked: true } && walk is { Kicked: false };
    }

    /// <summary>The cat left, or was put somewhere: it walks no more.</summary>
    public void Forget(Guid playerId) => _walks.Remove(playerId);

    /// <summary>Walks every cat on to <paramref name="now"/>; true when one of them kicked the ball on its way.</summary>
    public bool Kick(PitchBall ball, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(ball);
        var kicked = false;
        foreach (var (playerId, walk) in _walks.ToList())
        {
            var next = On(walk, ball, now);
            kicked |= next.Kicked && !walk.Kicked;
            if (next.Velocity == default && next.Spot.DistanceTo(walk.To) < Arrived)
            {
                _walks.Remove(playerId);
            }
            else
            {
                _walks[playerId] = next;
            }
        }

        return kicked;
    }

    // A cat kicks the ball once each time it is sent: a puck that comes back off the boards isn't sent out again by a cat
    // that only slides to a stop.
    private Walk On(Walk walk, PitchBall ball, DateTimeOffset now)
    {
        var (spot, velocity) = Along(walk, now);
        var kicked = walk.Kicked || ball.Kick(walk.Spot, spot, new FloorSpeed(walk.To.X - walk.From.X, walk.To.Z - walk.From.Z));
        return walk with { Spot = spot, Velocity = velocity, At = now, Kicked = kicked };
    }

    /// <summary>What a cat's speed becomes on ice in <paramref name="seconds"/>: it speeds up, turns and stops slowly, so it slides.</summary>
    public static FloorSpeed Slide(FloorSpeed velocity, Position from, Position to, double seconds)
    {
        var distance = from.DistanceTo(to);
        var pace = distance < Arrived ? 0 : Math.Min(Pace, distance * Brake);
        var wanted = pace > 0 ? new FloorSpeed((to.X - from.X) / distance * pace, (to.Z - from.Z) / distance * pace) : default;
        var blend = Math.Min(1, Grip * seconds);
        var next = new FloorSpeed(velocity.X + ((wanted.X - velocity.X) * blend), velocity.Z + ((wanted.Z - velocity.Z) * blend));
        return pace <= 0 && Math.Sqrt((next.X * next.X) + (next.Z * next.Z)) < 0.05 ? default : next;
    }

    private (Position Spot, FloorSpeed Velocity) Along(Walk walk, DateTimeOffset now)
    {
        var (spot, velocity) = (walk.Spot, walk.Velocity);
        // A grain kept busy for long catches up on a second of it: every cat is where it was going soon after.
        for (var left = Math.Clamp((now - walk.At).TotalSeconds, 0, 1); left > 1e-9; left -= Frame)
        {
            var seconds = Math.Min(Frame, left);
            if (onIce(spot))
            {
                velocity = Slide(velocity, spot, walk.To, seconds);
                spot = new Position(spot.X + (velocity.X * seconds), spot.Z + (velocity.Z * seconds));
                continue;
            }

            velocity = default;
            var distance = spot.DistanceTo(walk.To);
            if (distance <= Pace * seconds)
            {
                return (walk.To, default);
            }

            var share = Pace * seconds / distance;
            spot = new Position(spot.X + ((walk.To.X - spot.X) * share), spot.Z + ((walk.To.Z - spot.Z) * share));
        }

        return (spot, velocity);
    }

    private sealed record Walk(Position Spot, FloorSpeed Velocity, Position From, Position To, DateTimeOffset At, bool Kicked);
}
