namespace Pspsps.Domain.Runs;

/// <summary>A run of a game the server plays again from its moves: its number, and when the browser was last heard from about it.</summary>
public interface ICountedRun
{
    int Number { get; }

    DateTimeOffset LastHeard { get; }

    /// <summary>Whether it has stood still for longer than it may by <paramref name="now"/>: it is over then.</summary>
    bool IsSpent(DateTimeOffset now);
}

/// <summary>
/// The server's clock of one run, by which the browser's moves are dated: at most <c>lag</c> ticks back (long enough for a
/// batch that was held up), never ahead, and always after the move before. The browser numbers its moves by its own ticks,
/// each later than the last, so a batch sent again because its answer was lost adds nothing: what was heard already is
/// passed over.
/// <para>
/// A browser that beats (sends an empty batch at the start, and at least one a second when it has nothing to say) stops its
/// run <see cref="Silence"/> after it was last answered; so does this clock after it last heard, so an outage costs a player
/// nothing. All the stops of a run together last no longer than its <c>mostStopped</c>: after that the run is over
/// (<see cref="IsSpent"/>), so going quiet is no way to play in slow motion. A page from before the beats never sends an empty batch, and has the clock
/// that never stops.
/// </para>
/// </summary>
public sealed class RunClock(DateTimeOffset started, int ticksPerSecond, int mostTicks, int lag, TimeSpan mostStopped)
{
    /// <summary>How long a run goes on unheard before it stops (client/src/runPost.ts stops as long after its last answer).</summary>
    public static readonly TimeSpan Silence = TimeSpan.FromSeconds(5);

    /// <summary>A move dated this many ticks ahead of the clock is taken as now: the browser's clock and this one differ a little.</summary>
    public const int Slack = 2;

    // A browser this many seconds behind the clock is one that stopped sooner; the clock goes back to this far ahead of it.
    private static readonly TimeSpan MostBehind = TimeSpan.FromSeconds(3);
    private static readonly TimeSpan Behind = TimeSpan.FromSeconds(2);

    private TimeSpan _played;
    private TimeSpan _stopped;
    private TimeSpan _gaveBack;
    private bool _beats;
    private int _latest;
    private int _said = -1;
    private int _dated = -1;

    /// <summary>When the browser was last heard from: the start, or its last batch.</summary>
    public DateTimeOffset LastHeard { get; private set; } = started;

    /// <summary>The tick at <paramref name="now"/>: it never goes back, even if the clock does.</summary>
    public int TickAt(DateTimeOffset now)
    {
        var (played, _) = Since(now);
        var tick = (int)Math.Clamp(Math.Floor((_played + played).TotalMilliseconds * ticksPerSecond / 1000), 0, mostTicks);
        _latest = Math.Max(_latest, tick);
        return _latest;
    }

    /// <summary>Whether the stops, this one with them, have lasted longer than they may by <paramref name="now"/>.</summary>
    public bool IsSpent(DateTimeOffset now) => _stopped + Since(now).Stopped > mostStopped;

    /// <summary>
    /// A batch is heard at <paramref name="now"/>, its newest move made at the browser's tick <paramref name="newest"/> (null
    /// for an empty one, a beat): what comes after is dated by this moment. A browser that beats says a move at least once a
    /// second, so one far behind this clock had stopped sooner than the clock knew (it heard a batch whose answer was lost):
    /// the clock goes back near to it, and what it goes back counts as standing still. Else such stops would add up. If the
    /// batch was only slow on its way, the next is ahead of the clock, which then takes back what it gave: never more.
    /// </summary>
    public void Hear(DateTimeOffset now, int? newest)
    {
        var (played, stopped) = Since(now);
        _played += played;
        _stopped += stopped;
        _beats |= newest is null;
        LastHeard = now > LastHeard ? now : LastHeard;
        TickAt(LastHeard);
        if (_beats && newest is { } tick && tick > _said)
        {
            KeepNear(tick);
        }
    }

    /// <summary>The tick a move counts from that the browser says it made at its tick <paramref name="said"/>; null for one heard already.</summary>
    public int? Date(int said)
    {
        if (said <= _said)
        {
            return null;
        }

        _said = said;
        // After the last move (on its tick only when the clock has no later one to give), and no further back than the lag.
        var newest = _latest + Slack;
        var after = _dated < 0 ? 0 : Math.Min(_dated + 1, newest);
        _dated = Math.Clamp(said, Math.Max(_latest - lag, after), newest);
        return _dated;
    }

    private void KeepNear(int tick)
    {
        var behind = TimeSpan.FromSeconds((double)(_latest - tick) / ticksPerSecond);
        var back = TimeSpan.Zero;
        if (behind > MostBehind)
        {
            back = behind - Behind;
        }
        else if (behind < TimeSpan.Zero)
        {
            back = behind > -_gaveBack ? behind : -_gaveBack;
        }

        _played -= back;
        _stopped += back;
        _gaveBack += back;
        _latest = 0;
        TickAt(LastHeard);
    }

    // Of the time since the last batch, how long the run went on and how long it stood still.
    private (TimeSpan Played, TimeSpan Stopped) Since(DateTimeOffset now)
    {
        var gap = now > LastHeard ? now - LastHeard : TimeSpan.Zero;
        if (!_beats || gap <= Silence)
        {
            return (gap, TimeSpan.Zero);
        }

        return (Silence, gap - Silence);
    }
}
