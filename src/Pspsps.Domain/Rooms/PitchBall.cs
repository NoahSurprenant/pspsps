namespace Pspsps.Domain.Rooms;

/// <summary>
/// The ball (or, on the ice, the puck) a pitch's cats kick about, in world metres. A cat's step kicks it when the step
/// passes close behind it; it then rolls on, slowing at the surface's rate, and bounces off the boards. Into the net at
/// either end is a goal: it is counted for that end, and the ball goes back to where it started, at rest. A rink's boards
/// go round its corners in arcs of <paramref name="corner"/> metres (0: square corners, as the pitch's); the browser keeps
/// the puck it draws inside the same line (client/src/iceWalk.ts, insideBoards; pitch-boards-cases.json holds the two alike).
/// </summary>
public sealed class PitchBall(Position centre, double halfWidth, double halfDepth, bool onIce, Position start, double corner = 0)
{
    /// <summary>How far inside the room's edge the ball stops: the deck and boards round it.</summary>
    public const double Margin = 1.2;

    /// <summary>The arcs of a rink whose boards are rounded (<see cref="PropKinds.Rink2BoardBack"/> and its kin), in metres.</summary>
    public const double RinkCorner = 5;

    /// <summary>
    /// The ball of a pitch as its props say: what it is, whether it is on ice, and whether its boards are rounded, so the
    /// boards drawn and the line the puck keeps to are always of one definition of the room. Null for a room with no ball.
    /// </summary>
    /// <param name="room">The room, with its overlays laid over it.</param>
    /// <param name="toWorld">Where a spot of the room, from its middle, is in the world.</param>
    public static PitchBall? Of(RoomDefinition room, Func<Position, Position> toWorld)
    {
        ArgumentNullException.ThrowIfNull(room);
        ArgumentNullException.ThrowIfNull(toWorld);
        return BallOf(room) is { } ball
            ? new PitchBall(
                toWorld(new Position(0, 0)), (room.Width / 2) - Margin, (room.Depth / 2) - Margin,
                room.Props.Any(p => p.Kind == PropKinds.IcePatch), toWorld(ball.Spot),
                room.Props.Any(p => p.Kind == PropKinds.Rink2BoardBack) ? RinkCorner : 0)
            : null;
    }

    /// <summary>The ball or puck among a room's props; null when it has none.</summary>
    public static Prop? BallOf(RoomDefinition room)
    {
        ArgumentNullException.ThrowIfNull(room);
        return room.Props.FirstOrDefault(p => p.Kind is PropKinds.PitchBall or PropKinds.Puck);
    }


    /// <summary>How near a cat's step must pass to kick, in metres.</summary>
    public const double Reach = 0.9;

    /// <summary>The speed a kick gives: the puck flies faster than a ball, in metres a second.</summary>
    public double KickSpeed => onIce ? 10 : 6.5;

    /// <summary>How fast it slows, per second: a ball drags on grass, a puck hardly slows on ice.</summary>
    public double Drag => onIce ? 0.3 : 2.2;

    /// <summary>What a board gives back of a bounce.</summary>
    public const double Bounce = 0.7;

    /// <summary>How far either side of the pitch's middle line a net's mouth reaches, in metres: the nets are 2.1 m wide.</summary>
    public const double GoalHalfWidth = 1.05;

    private const double RestBelow = 0.05;

    /// <summary>The goals scored in the net at the west end, since the pitch woke.</summary>
    public int WestGoals { get; private set; }

    /// <summary>The goals scored in the net at the east end, since the pitch woke.</summary>
    public int EastGoals { get; private set; }

    private readonly Position _start = start;

    public Position Position { get; private set; } = start;

    public double VelocityX { get; private set; }

    public double VelocityZ { get; private set; }

    public bool Moving => Math.Abs(VelocityX) > 0 || Math.Abs(VelocityZ) > 0;

    /// <summary>Whether a spot of the pitch is ice underfoot.</summary>
    public bool OnIce => onIce;

    /// <summary>
    /// Kicks it when the step from <paramref name="from"/> to <paramref name="to"/> passes in reach in front of it: the way the
    /// cat is walking to (<paramref name="aim"/>), which on ice is not quite the way it slides, unless the ball lies behind that.
    /// </summary>
    public bool Kick(Position from, Position to, FloorSpeed aim = default)
    {
        var dx = to.X - from.X;
        var dz = to.Z - from.Z;
        var length = Math.Sqrt((dx * dx) + (dz * dz));
        if (length < 1e-6)
        {
            return false;
        }

        var along = (((Position.X - from.X) * dx) + ((Position.Z - from.Z) * dz)) / length;
        if (along < 0)
        {
            return false;
        }

        var at = Math.Min(along, length);
        var nearest = new Position(from.X + (dx / length * at), from.Z + (dz / length * at));
        if (nearest.DistanceTo(Position) > Reach)
        {
            return false;
        }

        var aimed = Math.Sqrt((aim.X * aim.X) + (aim.Z * aim.Z));
        var ahead = ((Position.X - from.X) * aim.X) + ((Position.Z - from.Z) * aim.Z) > 0;
        (dx, dz) = aimed > 1e-6 && ahead ? (aim.X / aimed, aim.Z / aimed) : (dx / length, dz / length);
        VelocityX = dx * KickSpeed;
        VelocityZ = dz * KickSpeed;
        return true;
    }

    private void Score(bool west)
    {
        if (west)
        {
            WestGoals++;
        }
        else
        {
            EastGoals++;
        }

        Position = _start;
        VelocityX = 0;
        VelocityZ = 0;
    }

    /// <summary>Lets <paramref name="seconds"/> go by: it rolls, bounces off the boards, and slows.</summary>
    public void Step(double seconds)
    {
        if (!Moving)
        {
            return;
        }

        var x = Position.X + (VelocityX * seconds);
        var z = Position.Z + (VelocityZ * seconds);
        var vx = VelocityX;
        var vz = VelocityZ;
        if (Math.Abs(x - centre.X) > halfWidth && Math.Abs(z - centre.Z) <= GoalHalfWidth)
        {
            Score(x < centre.X);
            return;
        }

        // Past the arc of a corner: back onto it, and what of its speed went into the boards comes back, as off a straight one.
        var (outX, outZ) = (Math.Abs(x - centre.X) - (halfWidth - corner), Math.Abs(z - centre.Z) - (halfDepth - corner));
        var out2 = Math.Sqrt((outX * outX) + (outZ * outZ));
        if (corner > 0 && outX > 0 && outZ > 0 && out2 > corner)
        {
            var (nx, nz) = (outX / out2 * Math.Sign(x - centre.X), outZ / out2 * Math.Sign(z - centre.Z));
            x = centre.X + (Math.Sign(x - centre.X) * (halfWidth - corner)) + (nx * corner);
            z = centre.Z + (Math.Sign(z - centre.Z) * (halfDepth - corner)) + (nz * corner);
            var into = Math.Max(0, (vx * nx) + (vz * nz)) * (1 + Bounce);
            vx -= into * nx;
            vz -= into * nz;
        }

        if (Math.Abs(x - centre.X) > halfWidth)
        {
            x = centre.X + (Math.Sign(x - centre.X) * halfWidth);
            vx = -vx * Bounce;
        }

        if (Math.Abs(z - centre.Z) > halfDepth)
        {
            z = centre.Z + (Math.Sign(z - centre.Z) * halfDepth);
            vz = -vz * Bounce;
        }

        var slow = Math.Exp(-Drag * seconds);
        vx *= slow;
        vz *= slow;
        if (Math.Sqrt((vx * vx) + (vz * vz)) < RestBelow)
        {
            vx = 0;
            vz = 0;
        }

        Position = new Position(x, z);
        VelocityX = vx;
        VelocityZ = vz;
    }
}
