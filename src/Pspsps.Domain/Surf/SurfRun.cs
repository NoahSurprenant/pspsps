using Pspsps.Domain.Runs;

namespace Pspsps.Domain.Surf;

/// <summary>
/// One run at the surf spot as the server keeps it: the mode, the seed of its dice, when it started, and what the
/// browser said the player did, each change dated by the browser's tick. The browser never says what it scored: the run
/// is ridden here from those moves (<see cref="SurfRide"/>) and paid for that (<see cref="SurfPay"/>). The moves are dated
/// within what the run's clock allows (<see cref="RunClock"/>), and the run is ridden no further than it allows.
/// </summary>
public sealed class SurfRun : ICountedRun
{
    /// <summary>How many ticks back a move may be dated: ten seconds, for a connection that drops and comes back.</summary>
    public const int Lag = 240;

    /// <summary>How long a run may stand still for want of a connection, all told.</summary>
    public static readonly TimeSpan MostStopped = TimeSpan.FromMinutes(2);

    /// <summary>The most moves one run may send: more than one a tick for its longest.</summary>
    public const int MostMoves = 24000;

    private readonly List<SurfMove> _moves = [];
    private readonly RunClock _clock;

    private SurfRun(SurfMode mode, int seed, DateTimeOffset started)
    {
        Mode = mode;
        Seed = seed;
        _clock = new RunClock(started, SurfRide.TicksPerSecond, SurfRide.MostTicks, Lag, MostStopped);
    }

    public SurfMode Mode { get; }

    public int Seed { get; }

    public int Number => Seed;

    /// <summary>When the browser was last heard from about this run: its start, or its last moves.</summary>
    public DateTimeOffset LastHeard => _clock.LastHeard;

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

    public bool IsSpent(DateTimeOffset now) => _clock.IsSpent(now);

    public int TickAt(DateTimeOffset now) => _clock.TickAt(now);

    /// <summary>
    /// Takes the moves <paramref name="packed"/> four numbers each (tick, pointer x, pointer y, buttons), in order, passing
    /// over those it has: each pointer kept near the stage and its buttons to the known ones. None at all only says the
    /// player is still there.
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

        _clock.Hear(now, packed.Count == 0 ? null : packed[^4]);
        for (var at = 0; at < packed.Count; at += 4)
        {
            if (_clock.Date(packed[at]) is not { } tick)
            {
                continue;
            }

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
        var allowed = TickAt(now) + RunClock.Slack;
        var heard = _moves.Count > 0 ? _moves[^1].Tick + 1 : 0;
        var through = Math.Clamp(ticks < 0 ? heard : ticks, 0, Math.Min(allowed, SurfRide.MostTicks));
        return SurfRide.Ride(Mode, Seed, _moves, through);
    }
}
