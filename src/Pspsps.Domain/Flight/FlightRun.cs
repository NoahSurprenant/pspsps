namespace Pspsps.Domain.Flight;

/// <summary>
/// One flight as the server keeps it: its number, when it started, and what the browser said the player held, each change
/// dated by the browser's tick. The browser never says what it scored: the flight is flown here from those moves
/// (<see cref="IslandFlight"/>) and paid for that (<see cref="FlightPay"/>). A move may be dated at most <see cref="Lag"/> ticks
/// back (long enough for a dropped connection to come back and send what it kept), never ahead of this clock, and always
/// after the move before it; the flight is flown no further than this clock allows.
/// </summary>
public sealed class FlightRun
{
    /// <summary>How many ticks back a move may be dated: ten seconds, for a connection that drops and comes back.</summary>
    public const int Lag = 10 * IslandFlight.TicksPerSecond;

    /// <summary>A move dated this many ticks ahead of the clock is taken as now: the browser's clock and this one differ a little.</summary>
    public const int Slack = 2;

    /// <summary>The most moves one flight may send: as many as it has ticks.</summary>
    public const int MostMoves = IslandFlight.MostTicks;

    private readonly List<FlightMove> _moves = [];
    private readonly DateTimeOffset _started;
    private int _latestTick;

    private FlightRun(int number, DateTimeOffset started)
    {
        Number = number;
        _started = started;
        LastHeard = started;
    }

    public int Number { get; }

    /// <summary>When the browser was last heard from about this flight: its start, or its last moves.</summary>
    public DateTimeOffset LastHeard { get; private set; }

    /// <summary>The moves as they count: in order of tick, one at most a tick.</summary>
    public IReadOnlyList<FlightMove> Moves => _moves;

    public static FlightRun Start(int number, DateTimeOffset now) => new(number, now);

    /// <summary>The tick at <paramref name="now"/>: it never goes back, even if the clock does.</summary>
    public int TickAt(DateTimeOffset now)
    {
        var tick = (int)Math.Clamp(Math.Floor((now - _started).TotalMilliseconds * IslandFlight.TicksPerSecond / 1000), 0, IslandFlight.MostTicks);
        _latestTick = Math.Max(_latestTick, tick);
        return _latestTick;
    }

    /// <summary>Takes the moves <paramref name="packed"/> two numbers each (tick, buttons), in order; none at all only says the player is still there.</summary>
    public void Take(IReadOnlyList<int> packed, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(packed);
        if (packed.Count % 2 != 0)
        {
            throw new DomainException("Moves come in twos.");
        }

        if (_moves.Count + (packed.Count / 2) > MostMoves)
        {
            throw new DomainException("That's a lot of flying. Come in to land.");
        }

        LastHeard = now;
        var latest = TickAt(now) + Slack;
        for (var at = 0; at < packed.Count; at += 2)
        {
            // After the last move (on its tick only when the clock has no later one to give), and no further back than the lag.
            var after = _moves.Count > 0 ? Math.Min(_moves[^1].Tick + 1, latest) : 0;
            var earliest = Math.Max(latest - Lag - Slack, after);
            var move = new FlightMove(Math.Clamp(packed[at], earliest, latest), packed[at + 1] & IslandFlight.AllButtons);
            if (_moves.Count > 0 && _moves[^1].Tick == move.Tick)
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
    /// Flies the flight through <paramref name="ticks"/> ticks (the browser's count when it ended), no further than the clock
    /// allows at <paramref name="now"/>; a negative count flies it up to the last move heard (a tab that went away).
    /// </summary>
    public IslandFlight Fly(int ticks, DateTimeOffset now)
    {
        var heard = _moves.Count > 0 ? _moves[^1].Tick + 1 : 0;
        return IslandFlight.Fly(_moves, Math.Clamp(ticks < 0 ? heard : ticks, 0, TickAt(now) + Slack));
    }
}
