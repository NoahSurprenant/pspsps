namespace Pspsps.Domain.Slide;

/// <summary>A sled on the track at one tick (<see cref="SlideRide"/>).</summary>
public sealed class SlideSled
{
    /// <summary>How far down the track, in units from the start (<see cref="SlideRide.Segment"/> a segment).</summary>
    public int S { get; internal set; }

    /// <summary>Across the track: 0 the middle, ±1000 its sides.</summary>
    public int X { get; internal set; }

    public int Speed { get; internal set; }

    /// <summary>Ticks left sitting in the track after falling off.</summary>
    public int Down { get; internal set; }

    /// <summary>Ticks left going fast after an ice patch.</summary>
    public int Boost { get; internal set; }

    /// <summary>The tick it crossed the finish line, or -1.</summary>
    public int FinishTick { get; internal set; } = -1;

    /// <summary>How far past the line it was at that tick: of two sleds over the line in one tick, the further was first.</summary>
    public int Overshoot { get; internal set; }

    /// <summary>How many times it fell off.</summary>
    public int Crashes { get; internal set; }

    public bool Finished => FinishTick >= 0;

    /// <summary>A sled <paramref name="s"/> down the track, <paramref name="x"/> across, going at <paramref name="speed"/>.</summary>
    public static SlideSled At(int s, int x, int speed) => new() { S = s, X = x, Speed = speed };
}

/// <summary>
/// The ride down the Alpine Slide, tick by tick (client/src/slide.ts rides the same steps, so its own sled answers at once):
/// a sled goes down by itself, the cat only steers, left or right, one key or two (twice as fast). Each segment's obstacle
/// lies across its middle: a sled whose width touches a rock or a log falls off, stops there and sits
/// <see cref="CrashTicks"/> before it rides on from standing; a bump or a cliff is a jump, which slows it; an ice patch
/// speeds it up a moment. Everything is in whole units, so every pod and browser rides it alike.
/// </summary>
public static class SlideRide
{
    /// <summary>How long one tick is.</summary>
    public const int TickMs = 50;

    /// <summary>How long a segment is.</summary>
    public const int Segment = 1000;

    /// <summary>Where the finish line is: the start of the last segment.</summary>
    public const int Finish = (SlideTrack.Length - 1) * Segment;

    public const int Half = 1000;

    public const int SledHalf = 150;

    public const int Cruise = 100;

    public const int Accel = 4;

    public const int Boosted = 170;

    public const int BoostTicks = 20;

    public const int JumpSpeed = 55;

    public const int CrashTicks = 30;

    /// <summary>How far a sled moves sideways in a tick for each key held that way.</summary>
    public const int SteerStep = 35;

    /// <summary>The most keys held one way: two.</summary>
    public const int MostSteer = 2;

    private const int Reach = Half - SledHalf;

    /// <summary>Where seat <paramref name="seat"/> of <paramref name="seats"/> starts across the track.</summary>
    public static int StartX(int seat, int seats) => (2 * seat + 1 - seats) * 1500 / (2 * seats);

    /// <summary>What the obstacle of <paramref name="kind"/> does to a sled at <paramref name="x"/>, if it touches it.</summary>
    public static SlideEffect Hit(int kind, int x)
    {
        var obstacle = SlideTrack.ObstacleOf(kind);
        if (obstacle is null)
        {
            return SlideEffect.None;
        }

        return obstacle.Spans.Any(span => x + SledHalf > span.From && x - SledHalf < span.To) ? obstacle.Effect : SlideEffect.None;
    }

    /// <summary>Rides <paramref name="sled"/> one tick, numbered <paramref name="tick"/>, steering <paramref name="steer"/> (−2 to 2).</summary>
    public static void Step(SlideSled sled, int steer, IReadOnlyList<int> track, int tick)
    {
        ArgumentNullException.ThrowIfNull(sled);
        ArgumentNullException.ThrowIfNull(track);
        if (sled.Finished)
        {
            return;
        }

        if (sled.Down > 0)
        {
            sled.Down--;
            return;
        }

        sled.X = Math.Clamp(sled.X + (steer * SteerStep), -Reach, Reach);
        sled.Speed = NextSpeed(sled);
        var from = sled.S;
        var to = from + sled.Speed;
        // Each segment's obstacle lies across its middle; a tick never goes past more than one.
        var index = (int)Math.Floor((to - (Segment / 2.0)) / Segment);
        var line = (index * Segment) + (Segment / 2);
        if (index >= 0 && index < track.Count && line > from)
        {
            switch (Hit(track[index], sled.X))
            {
                case SlideEffect.Crash:
                    sled.S = line;
                    sled.Speed = 0;
                    sled.Boost = 0;
                    sled.Down = CrashTicks;
                    sled.Crashes++;
                    return;
                case SlideEffect.Jump:
                    sled.Speed = JumpSpeed;
                    sled.Boost = 0;
                    break;
                case SlideEffect.Ice:
                    sled.Boost = BoostTicks;
                    break;
                default:
                    break;
            }
        }

        sled.S = to;
        if (sled.S >= Finish)
        {
            sled.FinishTick = tick;
            sled.Overshoot = sled.S - Finish;
        }
    }

    private static int NextSpeed(SlideSled sled)
    {
        if (sled.Boost > 0)
        {
            sled.Boost--;
            return Boosted;
        }

        return sled.Speed < Cruise ? Math.Min(Cruise, sled.Speed + Accel) : Math.Max(Cruise, sled.Speed - Accel);
    }

    /// <summary>
    /// Rides a sled from seat <paramref name="seat"/> of <paramref name="seats"/> through ticks 0 to <paramref name="ticks"/> − 1,
    /// steered by <paramref name="steers"/> (the tick each change came in and the keys held from then on, in order); it is out
    /// from <paramref name="stopAt"/> on, if given (it left the race).
    /// </summary>
    public static SlideSled Ride(int seat, int seats, IReadOnlyList<(int Tick, int Steer)> steers, IReadOnlyList<int> track, int ticks, int stopAt = int.MaxValue)
    {
        ArgumentNullException.ThrowIfNull(steers);
        var sled = new SlideSled { X = StartX(seat, seats) };
        var at = 0;
        var end = Math.Min(ticks, stopAt);
        for (var tick = 0; tick < end && !sled.Finished; tick++)
        {
            while (at + 1 < steers.Count && steers[at + 1].Tick <= tick)
            {
                at++;
            }

            var steer = steers.Count > 0 && steers[at].Tick <= tick ? steers[at].Steer : 0;
            Step(sled, steer, track, tick);
        }

        return sled;
    }
}
