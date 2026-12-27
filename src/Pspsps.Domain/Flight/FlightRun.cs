using Pspsps.Domain.Runs;

namespace Pspsps.Domain.Flight;

/// <summary>
/// One flight as the server keeps it: its number, its clock, and what the browser said the player held, each change dated
/// by the browser's tick within what the clock allows (<see cref="RunClock"/>). The browser never says what it scored: the
/// flight is flown here from those moves (<see cref="IslandFlight"/>), no further than the clock allows, and paid for that
/// (<see cref="FlightPay"/>).
/// </summary>
public sealed class FlightRun : ICountedRun
{
    /// <summary>How many ticks back a move may be dated: ten seconds, for a batch that was held up.</summary>
    public const int Lag = 10 * IslandFlight.TicksPerSecond;

    /// <summary>The most moves one flight may send: as many as it has ticks.</summary>
    public const int MostMoves = IslandFlight.MostTicks;

    /// <summary>How long a flight may stand still for want of a connection, all told.</summary>
    public static readonly TimeSpan MostStopped = TimeSpan.FromMinutes(5);

    private readonly List<FlightMove> _moves = [];
    private readonly RunClock _clock;

    private FlightRun(int number, DateTimeOffset started)
    {
        Number = number;
        _clock = new RunClock(started, IslandFlight.TicksPerSecond, IslandFlight.MostTicks, Lag, MostStopped);
    }

    public int Number { get; }

    public DateTimeOffset LastHeard => _clock.LastHeard;

    /// <summary>The moves as they count: in order of tick, one at most a tick.</summary>
    public IReadOnlyList<FlightMove> Moves => _moves;

    public static FlightRun Start(int number, DateTimeOffset now) => new(number, now);

    public bool IsSpent(DateTimeOffset now) => _clock.IsSpent(now);

    public int TickAt(DateTimeOffset now) => _clock.TickAt(now);

    /// <summary>
    /// Takes the moves <paramref name="packed"/> two numbers each (tick, buttons), in order, passing over those it has; none
    /// at all only says the player is still there.
    /// </summary>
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

        _clock.Hear(now, packed.Count == 0 ? null : packed[^2]);
        for (var at = 0; at < packed.Count; at += 2)
        {
            if (_clock.Date(packed[at]) is not { } tick)
            {
                continue;
            }

            if (_moves.Count > 0 && _moves[^1].Tick == tick)
            {
                _moves.RemoveAt(_moves.Count - 1);
            }

            _moves.Add(new FlightMove(tick, packed[at + 1] & IslandFlight.AllButtons));
        }
    }

    /// <summary>
    /// Flies the flight through <paramref name="ticks"/> ticks (the browser's count when it ended), no further than the clock
    /// allows at <paramref name="now"/>; a negative count flies it up to the last move heard (a tab that went away).
    /// </summary>
    public IslandFlight Fly(int ticks, DateTimeOffset now)
    {
        var heard = _moves.Count > 0 ? _moves[^1].Tick + 1 : 0;
        return IslandFlight.Fly(_moves, Math.Clamp(ticks < 0 ? heard : ticks, 0, TickAt(now) + RunClock.Slack));
    }
}
