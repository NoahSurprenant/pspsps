using System.Globalization;
using Pspsps.Domain.Slide;

namespace Pspsps.Server.Game;

/// <summary>
/// What a run of the Alpine Slide (<see cref="SlideRaceGrain"/>) keeps between calls: the sleds at its start, filling up,
/// and the races they started. As soon as the last sled is taken, its race starts and the start's sleds are free again for
/// the next cats, while that race goes on. Each place is paid once, handed out with whichever call saw it final.
/// </summary>
internal sealed class SlideTable(int run, TimeProvider time)
{
    /// <summary>How long a race that is over is kept, for its cats to see how it ended.</summary>
    internal static readonly TimeSpan KeptOver = TimeSpan.FromMinutes(2);

    private readonly List<Started> _races = [];
    private SlideRace? _lineup;

    /// <summary>Which run (1 to 4) a grain key ("...#slide:{room}:{run}") is.</summary>
    public static int RunOf(string key)
    {
        ArgumentNullException.ThrowIfNull(key);
        return int.Parse(key[(key.LastIndexOf(':') + 1)..], CultureInfo.InvariantCulture);
    }

    public SlideAnswer Sit(Guid playerId, string name, int seats) => Act(playerId, now =>
    {
        // A cat still riding a race of this run is shown it; one done with it may sit for the next.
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

    public SlideAnswer Leave(Guid playerId) => Act(playerId, now =>
    {
        _lineup?.Leave(playerId, now);
        foreach (var started in _races)
        {
            started.Race.Leave(playerId, now);
        }
    });

    // The race the cat is riding: in it, not left, and not over the finish line yet.
    private SlideRace? Riding(Guid playerId, DateTimeOffset now) => _races.Select(started => started.Race).LastOrDefault(race =>
        race.State == SlideRaceState.Racing && race.Cat(playerId) is { Left: false } cat && !race.RideOf(cat, race.TickAt(now)).Finished);

    private SlideAnswer Act(Guid playerId, Action<DateTimeOffset> act)
    {
        var now = time.GetUtcNow();
        act(now);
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
        return new SlideAnswer(SlideView.From(Shown(playerId), playerId, now), paid);
    }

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
