using System.Globalization;
using Pspsps.Domain.Slide;

namespace Pspsps.Server.Game;

/// <summary>
/// What a run of the Alpine Slide (<see cref="SlideRaceGrain"/>) keeps between calls: the sleds at its start, filling up,
/// and the races they started. As soon as the last sled is taken, its race starts and the start's sleds are free again for
/// the next cats, while that race goes on. Each place is handed out to be paid once, by whichever call or tick of the
/// grain's timer (<see cref="Tick"/>) saw it final, so a place that becomes final after every cat stopped calling is paid
/// all the same. A seat is the tab's that took it: another tab of the same player (an old connection closing late) can't
/// get it up. A cat not heard from for a while is gone: its sled at the start is free again, and in a race it is out.
/// </summary>
internal sealed class SlideTable(int run, TimeProvider time)
{
    /// <summary>How long a race that is over is kept, for its cats to see how it ended.</summary>
    internal static readonly TimeSpan KeptOver = TimeSpan.FromMinutes(2);

    /// <summary>A cat on a sled at the start not heard from this long (its browser looks every two seconds) has gone.</summary>
    internal static readonly TimeSpan WaitingGone = TimeSpan.FromSeconds(12);

    /// <summary>A cat in a race not heard from this long (its browser looks four times a second) has gone: it is out.</summary>
    internal static readonly TimeSpan RacingGone = TimeSpan.FromSeconds(15);

    private readonly List<Started> _races = [];
    private readonly Dictionary<Guid, DateTimeOffset> _seen = [];
    private readonly Dictionary<Guid, string> _seatOf = [];
    private SlideRace? _lineup;

    /// <summary>Which run (1 to 4) a grain key ("...#slide:{room}:{run}") is.</summary>
    public static int RunOf(string key)
    {
        ArgumentNullException.ThrowIfNull(key);
        return int.Parse(key[(key.LastIndexOf(':') + 1)..], CultureInfo.InvariantCulture);
    }

    /// <summary>Whether anything is left to settle: a race going, or a cat on a sled at the start. The grain's timer runs while there is.</summary>
    public bool Busy => _races.Exists(started => started.Race.State == SlideRaceState.Racing) || _lineup?.Cats.Count > 0;

    /// <summary>
    /// Sits the player, from the tab <paramref name="session"/>, on a free sled of the run's <paramref name="seats"/>: the last
    /// one taken starts the race. A cat still riding a race of this run is shown it.
    /// </summary>
    public SlideAnswer Sit(Guid playerId, string name, int seats, string session) => Act(playerId, now =>
    {
        _seatOf[playerId] = session;
        if (Riding(playerId, now) is not null)
        {
            return;
        }

        if (_lineup is null || _lineup.Seats != seats)
        {
            _lineup = new SlideRace(run, seats);
        }

        _lineup.Join(playerId, name, now);
        if (_lineup.State == SlideRaceState.Racing)
        {
            _races.Add(new Started(_lineup));
            _lineup = new SlideRace(run, seats);
        }
    });

    public SlideAnswer Look(Guid playerId) => Act(playerId, _ => { });

    public SlideAnswer Steer(Guid playerId, int steer, int tick) => Act(playerId, now => Riding(playerId, now)?.Steer(playerId, steer, tick, now));

    /// <summary>Gets the player up, if <paramref name="session"/> is the tab that sat it down.</summary>
    public SlideAnswer Leave(Guid playerId, string session) => Act(playerId, now =>
    {
        if (_seatOf.TryGetValue(playerId, out var seated) && seated != session)
        {
            return;
        }

        _seatOf.Remove(playerId);
        _lineup?.Leave(playerId, now);
        foreach (var started in _races)
        {
            started.Race.Leave(playerId, now);
        }
    });

    /// <summary>The grain's timer: the cats gone are got up, and the places that became final are handed out.</summary>
    public IReadOnlyList<SlidePaid> Tick() => Settle(time.GetUtcNow());

    // The race the cat is riding: in it, not left, and not over the finish line yet.
    private SlideRace? Riding(Guid playerId, DateTimeOffset now) => _races.Select(started => started.Race).LastOrDefault(race =>
        race.State == SlideRaceState.Racing && race.Cat(playerId) is { Left: false } cat && !race.RideOf(cat, race.TickAt(now)).Finished);

    private SlideAnswer Act(Guid playerId, Action<DateTimeOffset> act)
    {
        var now = time.GetUtcNow();
        _seen[playerId] = now;
        DropGone(now);
        act(now);
        var paid = Settle(now);
        return new SlideAnswer(SlideView.From(Shown(playerId), playerId, now), paid);
    }

    // Cats not heard from: off the start's sleds, and out of the races they were riding.
    private void DropGone(DateTimeOffset now)
    {
        bool Gone(Guid cat, TimeSpan after) => !_seen.TryGetValue(cat, out var seen) || now - seen > after;
        if (_lineup is { } lineup)
        {
            foreach (var cat in lineup.Cats.Where(cat => Gone(cat.Id, WaitingGone)).ToList())
            {
                lineup.Leave(cat.Id, now);
            }
        }

        foreach (var race in _races.Select(started => started.Race).Where(race => race.State == SlideRaceState.Racing))
        {
            foreach (var cat in race.Cats.Where(cat => !cat.Left && Gone(cat.Id, RacingGone)).ToList())
            {
                race.Leave(cat.Id, now);
            }
        }
    }

    // The places that became final, each handed out once; races long over are forgotten, and so are cats on none.
    private List<SlidePaid> Settle(DateTimeOffset now)
    {
        DropGone(now);
        var paid = new List<SlidePaid>();
        foreach (var started in _races)
        {
            started.Race.Settle(now);
            foreach (var place in started.Race.PlacesAt(now).Where(place => started.Paid.Add(place.Cat.Id)))
            {
                paid.Add(new SlidePaid(place.Cat.Id, place.Place, place.Coins));
            }

            if (started.Race.State == SlideRaceState.Over)
            {
                started.OverAt ??= now;
            }
        }

        _races.RemoveAll(started => now - started.OverAt > KeptOver);
        foreach (var cat in _seen.Keys.Where(cat => !Holds(cat)).ToList())
        {
            _seen.Remove(cat);
            _seatOf.Remove(cat);
        }

        return paid;
    }

    // Whether the cat is on a sled at the start or in a race still kept.
    private bool Holds(Guid cat) => _lineup?.Has(cat) == true || _races.Exists(started => started.Race.Has(cat));

    // What the cat sees: the start's sleds while it sits on one, else the last race it was in, else the start's sleds.
    private SlideRace Shown(Guid playerId)
    {
        _lineup ??= new SlideRace(run, SlideTrack.Seats[run - 1]);
        if (_lineup.Has(playerId))
        {
            return _lineup;
        }

        return _races.Select(started => started.Race).LastOrDefault(race => race.Has(playerId)) ?? _lineup;
    }

    private sealed class Started(SlideRace race)
    {
        public SlideRace Race { get; } = race;

        /// <summary>The cats whose place was handed out to be paid.</summary>
        public HashSet<Guid> Paid { get; } = [];

        public DateTimeOffset? OverAt { get; set; }
    }
}
