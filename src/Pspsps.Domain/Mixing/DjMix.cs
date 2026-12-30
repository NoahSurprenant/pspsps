namespace Pspsps.Domain.Mixing;

/// <summary>
/// A song a cat records at the DJ booth's mixer (<see cref="Rooms.PropKinds.ClubDjStage"/>). The browser says how many of
/// the mixer's loops play whenever that changes; the score is counted here, on the server's clock: a point a second for
/// each loop playing, over the song's first <see cref="LongestSong"/>. A coin is paid for every <see cref="PointsPerCoin"/>.
/// </summary>
public sealed class DjMix
{
    /// <summary>The most loops that count at once: one for each of the mixer's rows (beat, bass, melody).</summary>
    public const int MostLoops = 3;

    public const int PointsPerCoin = 10;

    /// <summary>How much of a song is scored: what plays after it adds nothing.</summary>
    public static TimeSpan LongestSong { get; } = TimeSpan.FromMinutes(3);

    /// <summary>The most a song scores: every row playing for the whole of it.</summary>
    public static int MostScore => MostLoops * (int)LongestSong.TotalSeconds;

    /// <summary>The most a song pays.</summary>
    public static int MostCoins => MostScore / PointsPerCoin;

    private readonly DateTimeOffset _ends;
    private DateTimeOffset _counted;
    private double _loopSeconds;

    private DjMix(DateTimeOffset started)
    {
        _ends = started + LongestSong;
        _counted = started;
    }

    /// <summary>How many loops play now, as far as the score goes.</summary>
    public int Playing { get; private set; }

    /// <summary>Starts recording a song, with nothing playing yet.</summary>
    public static DjMix Record(DateTimeOffset now) => new(now);

    /// <summary>
    /// Goes on with a song started at <paramref name="started"/>, which had scored <paramref name="counted"/>
    /// (<see cref="Counted"/>), from <paramref name="now"/>, with nothing playing yet.
    /// </summary>
    public static DjMix GoOn(DateTimeOffset started, double counted, DateTimeOffset now) =>
        new(started) { _counted = now, _loopSeconds = counted };

    /// <summary>From <paramref name="now"/>, <paramref name="loops"/> loops play (no fewer than none, no more than <see cref="MostLoops"/>).</summary>
    public void Play(int loops, DateTimeOffset now)
    {
        Count(now);
        Playing = Math.Clamp(loops, 0, MostLoops);
    }

    /// <summary>What the song has scored by <paramref name="now"/>.</summary>
    public int Score(DateTimeOffset now) => (int)Math.Round(Counted(now));

    /// <summary>As <see cref="Score"/>, to the part of a second.</summary>
    public double Counted(DateTimeOffset now)
    {
        Count(now);
        return _loopSeconds;
    }

    /// <summary>Ends the song: the coins it is worth.</summary>
    public int Finish(DateTimeOffset now) => Score(now) / PointsPerCoin;

    // Adds what played since the last count, up to the song's end; time never runs backwards.
    private void Count(DateTimeOffset now)
    {
        var until = now < _ends ? now : _ends;
        if (until <= _counted)
        {
            return;
        }

        _loopSeconds += Playing * (until - _counted).TotalSeconds;
        _counted = until;
    }
}
