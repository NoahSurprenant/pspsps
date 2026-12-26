namespace Pspsps.Domain.Surf;

/// <summary>
/// One run at the surf spot as the server keeps it: the mode, the seed of its dice, when it started, and what the
/// browser said the player did, each change dated by the browser's tick. The browser never says what it scored: the run
/// is ridden here from those moves (<see cref="SurfRide"/>) and paid for that (<see cref="SurfPay"/>). A move may be dated at
/// most <see cref="Lag"/> ticks back (long enough for a dropped connection to come back and send what it kept), never
/// ahead of this clock, and always after the move before it, so moves that arrive late keep their order and none is lost;
/// the run is ridden no further than this clock allows.
/// </summary>
public sealed class SurfRun
{
    /// <summary>How many ticks back a move may be dated: ten seconds, for a connection that drops and comes back.</summary>
    public const int Lag = 240;

    /// <summary>A move dated this many ticks ahead of the clock is taken as now: the browser's clock and this one differ a little.</summary>
    public const int Slack = 2;

    /// <summary>The most moves one run may send: more than one a tick for its longest.</summary>
    public const int MostMoves = 24000;

    private readonly List<SurfMove> _moves = [];
    private int _latestTick;

    private SurfRun(SurfMode mode, int seed, DateTimeOffset started)
    {
        Mode = mode;
        Seed = seed;
        Started = started;
        LastHeard = started;
    }

    public SurfMode Mode { get; }

    public int Seed { get; }

    public DateTimeOffset Started { get; }

    /// <summary>When the browser was last heard from about this run: its start, or its last moves.</summary>
    public DateTimeOffset LastHeard { get; private set; }

    /// <summary>The moves as they count: in order of tick, one at most a tick.</summary>
    public IReadOnlyList<SurfMove> Moves => _moves;

    /// <summary>Starts a run of <paramref name="mode"/> at <paramref name="now"/>, its dice from <paramref name="seed"/>.</summary>
    public static SurfRun Start(SurfMode mode, int seed, DateTimeOffset now)
    {
        if (!Enum.IsDefined(mode))
        {
            throw new DomainException("That isn't a way to surf.");
        }

        return new SurfRun(mode, seed, now);
    }

    /// <summary>The tick at <paramref name="now"/>: it never goes back, even if the clock does.</summary>
    public int TickAt(DateTimeOffset now)
    {
        var elapsed = (now - Started).TotalMilliseconds;
        var tick = (int)Math.Clamp(Math.Floor(elapsed * SurfRide.TicksPerSecond / 1000), 0, SurfRide.MostTicks);
        _latestTick = Math.Max(_latestTick, tick);
        return _latestTick;
    }

    /// <summary>
    /// Takes the moves <paramref name="packed"/> four numbers each (tick, pointer x, pointer y, buttons), in order: each is
    /// dated within what <see cref="Lag"/> allows, its pointer kept near the stage and its buttons to the known ones.
    /// </summary>
    public void Take(IReadOnlyList<int> packed, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(packed);
        if (packed.Count % 4 != 0)
        {
            throw new DomainException("Moves come in fours.");
        }

        if (_moves.Count + (packed.Count / 4) > MostMoves)
        {
            throw new DomainException("That's a lot of surfing. Ride it out.");
        }

        LastHeard = now;
        var latest = TickAt(now) + Slack;
        for (var at = 0; at < packed.Count; at += 4)
        {
            // After the last move (on its tick only when the clock has no later one to give), and no further back than the lag.
            var after = _moves.Count > 0 ? Math.Min(_moves[^1].Tick + 1, latest) : 0;
            var earliest = Math.Max(latest - Lag - Slack, after);
            var tick = Math.Clamp(packed[at], Math.Min(earliest, latest), latest);
            var move = new SurfMove(
                tick,
                Math.Clamp(packed[at + 1], -SurfRide.Margin, SurfRide.StageWidth + SurfRide.Margin),
                Math.Clamp(packed[at + 2], -SurfRide.Margin, SurfRide.StageHeight + SurfRide.Margin),
                packed[at + 3] & SurfRide.AllButtons);
            if (_moves.Count > 0 && _moves[^1].Tick == tick)
            {
                _moves[^1] = move;
            }
            else
            {
                _moves.Add(move);
            }
        }
    }

    /// <summary>
    /// Rides the run through <paramref name="ticks"/> ticks (the browser's count when it ended), no further than the clock
    /// allows at <paramref name="now"/>; a negative count rides it up to the last move heard (a tab that went away).
    /// </summary>
    public SurfRide Ride(int ticks, DateTimeOffset now)
    {
        var allowed = TickAt(now) + Slack;
        var heard = _moves.Count > 0 ? _moves[^1].Tick + 1 : 0;
        var through = Math.Clamp(ticks < 0 ? heard : ticks, 0, Math.Min(allowed, SurfRide.MostTicks));
        return SurfRide.Ride(Mode, Seed, _moves, through);
    }
}
