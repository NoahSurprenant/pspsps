namespace Pspsps.Domain.Slide;

public enum SlideRaceState
{
    /// <summary>Not every seat of the run is taken yet.</summary>
    Waiting,

    /// <summary>Every seat was taken: the race starts <see cref="SlideRace.GetReady"/> later and is going.</summary>
    Racing,

    /// <summary>Every cat still in it has crossed the finish line (or none is left).</summary>
    Over,
}

/// <summary>One cat in a race: its seat (the sleds are in a row across the start), and how it steered.</summary>
public sealed class SlideCat
{
    private readonly List<(int Tick, int Steer)> _steers = [];

    internal SlideCat(Guid id, string name, int seat)
    {
        Id = id;
        Name = name;
        Seat = seat;
    }

    public Guid Id { get; }

    public string Name { get; }

    public int Seat { get; }

    /// <summary>The tick each change of steering came in and the keys held from then on, in order.</summary>
    public IReadOnlyList<(int Tick, int Steer)> Steers => _steers;

    /// <summary>The tick it left the race going from: it is out from then on. Null while it is in.</summary>
    public int? LeftTick { get; internal set; }

    public bool Left => LeftTick is not null;

    internal void SteerFrom(int tick, int steer)
    {
        if (_steers.Count > 0 && _steers[^1].Tick == tick)
        {
            _steers[^1] = (tick, steer);
        }
        else if (_steers.Count == 0 || _steers[^1].Steer != steer)
        {
            _steers.Add((tick, steer));
        }
    }
}

/// <summary>A cat over the finish line for good: its place (1 first), the tick it crossed, and the coins the place pays.</summary>
public sealed record SlidePlace(SlideCat Cat, int Place, int FinishTick, int Coins);

/// <summary>
/// A race down one run of the Alpine Slide. Cats sit on its sleds one at a time, each on the first free seat; the race
/// starts as soon as every seat is taken (there is no starting with fewer), <see cref="GetReady"/> later, and a seat left
/// before that is free again. Then every sled rides the run's course (<see cref="SlideTrack.For"/>) by <see cref="SlideRide"/>,
/// steered by what its cat sent: the browser sends only which keys it holds and from which tick, never where its sled is or
/// when it finished, so where every sled is and who crossed the line first are worked out here, from the steering alone.
/// A change may be dated at most <see cref="Lag"/> ticks back (the time a message takes), never ahead, so a place is
/// final once the clock is that far past it. Places pay 20, 10, 5 and 5 coins (<see cref="Pay"/>), first to fourth. A cat
/// that leaves a race going (closes the panel, loses its connection) is out of it and paid nothing; the others race on and
/// are placed among themselves.
/// </summary>
public sealed class SlideRace
{
    /// <summary>From the last seat taken to the start: every cat's screen opens the race and counts down.</summary>
    public static readonly TimeSpan GetReady = TimeSpan.FromSeconds(3);

    /// <summary>How many ticks back a change of steering may be dated: 500 ms.</summary>
    public const int Lag = 10;

    /// <summary>The most changes of steering a cat may send in one race.</summary>
    public const int MostSteers = 4000;

    /// <summary>Five minutes: no ride lasts longer (a sled that fell off at every obstacle takes about two).</summary>
    public const int MostTicks = 6000;

    /// <summary>The coins for each place, first to fourth.</summary>
    public static IReadOnlyList<int> Pay { get; } = [20, 10, 5, 5];

    private readonly List<SlideCat> _cats = [];

    /// <summary>The latest tick the clock was seen at.</summary>
    private int _latestTick = int.MinValue;

    public SlideRace(int run, int seats)
    {
        if (run < 1 || run > SlideTrack.Seats.Count)
        {
            throw new ArgumentOutOfRangeException(nameof(run), run, "The runs are 1 to 4.");
        }

        if (seats < 2 || seats > Pay.Count)
        {
            throw new ArgumentOutOfRangeException(nameof(seats), seats, "A run seats 2 to 4 cats.");
        }

        Run = run;
        Seats = seats;
        Track = SlideTrack.For(run);
    }

    public int Run { get; }

    public int Seats { get; }

    public IReadOnlyList<int> Track { get; }

    public SlideRaceState State { get; private set; }

    /// <summary>When the race starts (tick 0): set when the last seat is taken.</summary>
    public DateTimeOffset? StartsAt { get; private set; }

    /// <summary>The cats in seat order.</summary>
    public IReadOnlyList<SlideCat> Cats => [.. _cats.OrderBy(cat => cat.Seat)];

    public SlideCat? Cat(Guid id) => _cats.Find(cat => cat.Id == id);

    public bool Has(Guid id) => Cat(id) is not null;

    /// <summary>
    /// The tick at <paramref name="now"/>: negative before the start, and before the last seat is taken. It never goes back,
    /// even if the clock does (set back by a time server): a place once final stays final.
    /// </summary>
    public int TickAt(DateTimeOffset now)
    {
        if (StartsAt is not { } start)
        {
            return int.MinValue;
        }

        _latestTick = Math.Max(_latestTick, (int)Math.Floor((now - start).TotalMilliseconds / SlideRide.TickMs));
        return _latestTick;
    }

    /// <summary>Sits a cat on the first free sled; the last seat taken starts the race.</summary>
    public void Join(Guid id, string name, DateTimeOffset now)
    {
        if (Has(id))
        {
            return;
        }

        if (State != SlideRaceState.Waiting)
        {
            throw new DomainException("This race has started.");
        }

        var seat = Enumerable.Range(0, Seats).First(free => _cats.TrueForAll(cat => cat.Seat != free));
        _cats.Add(new SlideCat(id, name, seat));
        if (_cats.Count == Seats)
        {
            State = SlideRaceState.Racing;
            StartsAt = now + GetReady;
        }
    }

    /// <summary>Gets a cat up: before the start its seat is free again; from the start it is out of the race.</summary>
    public void Leave(Guid id, DateTimeOffset now)
    {
        if (Cat(id) is not { } cat)
        {
            return;
        }

        if (State == SlideRaceState.Waiting)
        {
            _cats.Remove(cat);
            return;
        }

        cat.LeftTick ??= Math.Max(0, TickAt(now));
        Settle(now);
    }

    /// <summary>
    /// The cat holds <paramref name="steer"/> keys (−2 to 2: left negative) from tick <paramref name="tick"/> on, as its browser
    /// counted: dated no further back than <see cref="Lag"/> ticks, nor before its last change, and never ahead of now.
    /// </summary>
    public void Steer(Guid id, int steer, int tick, DateTimeOffset now)
    {
        if (steer < -SlideRide.MostSteer || steer > SlideRide.MostSteer)
        {
            throw new DomainException("Steer left or right.");
        }

        if (State != SlideRaceState.Racing || Cat(id) is not { Left: false } cat)
        {
            return;
        }

        if (cat.Steers.Count >= MostSteers)
        {
            throw new DomainException("That's a lot of steering. Ride it out.");
        }

        var latest = Math.Max(0, TickAt(now));
        var earliest = Math.Max(latest - Lag, cat.Steers.Count > 0 ? cat.Steers[^1].Tick : 0);
        cat.SteerFrom(Math.Clamp(tick, Math.Min(earliest, latest), latest), steer);
    }

    /// <summary>Where <paramref name="cat"/>'s sled is after <paramref name="ticks"/> ticks (or where it left the race).</summary>
    public SlideSled RideOf(SlideCat cat, int ticks)
    {
        ArgumentNullException.ThrowIfNull(cat);
        return SlideRide.Ride(cat.Seat, Seats, cat.Steers, Track, Math.Clamp(ticks, 0, MostTicks), cat.LeftTick ?? int.MaxValue);
    }

    /// <summary>The ticks whose steering can no longer change at <paramref name="now"/>: what is ridden through them is final.</summary>
    public int SettledTicks(DateTimeOffset now) => State == SlideRaceState.Waiting ? 0 : Math.Clamp(TickAt(now) - Lag, 0, MostTicks);

    /// <summary>
    /// The cats over the finish line for good at <paramref name="now"/>, first first: by the tick each crossed, then the
    /// further past the line in that tick, then the lower seat. A cat that left after crossing keeps its place.
    /// </summary>
    public IReadOnlyList<SlidePlace> PlacesAt(DateTimeOffset now)
    {
        var settled = SettledTicks(now);
        var finished = _cats
            .Select(cat => (Cat: cat, Sled: RideOf(cat, settled)))
            .Where(ride => ride.Sled.Finished)
            .OrderBy(ride => ride.Sled.FinishTick)
            .ThenByDescending(ride => ride.Sled.Overshoot)
            .ThenBy(ride => ride.Cat.Seat)
            .ToList();
        return [.. finished.Select((ride, index) => new SlidePlace(ride.Cat, index + 1, ride.Sled.FinishTick, Pay[index]))];
    }

    /// <summary>
    /// Ends the race once every cat has crossed the line for good, or left without crossing it, or time ran out. A cat that
    /// left after crossing keeps the race going until its place is final, so that place is still paid.
    /// </summary>
    public void Settle(DateTimeOffset now)
    {
        if (State != SlideRaceState.Racing)
        {
            return;
        }

        var placed = PlacesAt(now).Select(place => place.Cat.Id).ToHashSet();
        if (SettledTicks(now) >= MostTicks || _cats.TrueForAll(cat => placed.Contains(cat.Id) || (cat.Left && !RideOf(cat, MostTicks).Finished)))
        {
            State = SlideRaceState.Over;
        }
    }
}
