namespace Pspsps.Domain.Dojo;

public enum CascadeRunState
{
    /// <summary>Not every seat at the table is taken yet.</summary>
    Waiting,
    Playing,
    Over,
}

/// <summary>What a card thrown at a stone did.</summary>
public enum CascadeOutcome
{
    /// <summary>Its element beats the stone's and its number was high enough: the stone is clear.</summary>
    Cleared,

    /// <summary>The same element as the stone's: the obstacle grew a size.</summary>
    Grew,

    /// <summary>Its element beats the stone's, but its number was too low for the obstacle's size.</summary>
    TooSmall,

    /// <summary>The stone's element beats the card's: nothing happened.</summary>
    Washed,

    /// <summary>A power card: every stone round the cat is clear.</summary>
    Power,
}

/// <summary>
/// A card on a cat's stream: an element and a number, or a power card (no element counts: it clears every stone round the
/// cat). Card <c>n</c> of a cat's stream floats in at <see cref="CascadeRun.ArrivesAt"/> and away <see cref="CascadeRun.CardFor"/> later.
/// </summary>
public sealed record CascadeCard(int Id, Element Element, int Value, bool Power);

/// <summary>A stone of the river: an obstacle of an element and a size (1 small, 2 medium, 3 large), or clear (size 0).</summary>
public sealed record CascadeStone(Element? Element, int Size)
{
    public static CascadeStone Clear { get; } = new(null, 0);

    public bool IsClear => Size == 0;
}

/// <summary>A card thrown: by which seat, at which stone, and what it did.</summary>
public sealed record CascadeThrow(int Number, int Seat, CascadeCard Card, int Row, int Column, CascadeOutcome Outcome);

/// <summary>
/// How one cat ended a race of Cascade Run, as its place is decided (<see cref="CascadeRun.PlacesOf"/>): the stone it stood on
/// last (row and column: a cat swept off keeps the row it was swept from), and whether it left the race while still in it.
/// </summary>
public sealed record CascadeStanding(Guid Id, int Row, int Column, bool Quit);

/// <summary>One cat on the river: its seat, the stone it stands on (row and column), and whether it is out.</summary>
public sealed class CascadeCat
{
    internal CascadeCat(Guid id, string name, bool computer)
    {
        Id = id;
        Name = name;
        Computer = computer;
    }

    public Guid Id { get; }

    public string Name { get; }

    /// <summary>Whether the computer races it (the Sensei): its steps are <see cref="CascadeSenseiBrain"/>'s, taken on their own.</summary>
    public bool Computer { get; }

    /// <summary>The row of the course it stands on: 0 the near bank, <see cref="CascadeRun.GongRow"/> the far one.</summary>
    public int Row { get; internal set; }

    public int Column { get; internal set; }

    /// <summary>Whether the waterfall took the row it stood on.</summary>
    public bool Swept { get; internal set; }

    /// <summary>Whether it left the game going.</summary>
    public bool Left { get; internal set; }

    public bool Out => Swept || Left;

    /// <summary>The cards of its stream already thrown, by ID.</summary>
    internal HashSet<int> Thrown { get; } = [];

    /// <summary>Its stream, every card dealt so far in order: card n arrives at <see cref="CascadeRun.ArrivesAt"/>(n).</summary>
    internal List<CascadeCard> Stream { get; } = [];
}

/// <summary>
/// Cascade Run, the water dojo's game for two to four cats (at the tables, no computer players; the Sensei races one cat
/// alone, <see cref="Rigged"/> until it owns the whole water suit): a race across a river of stones to the
/// gong on the far bank, ahead of a waterfall. The course is <see cref="GongRow"/> + 1 rows of <see cref="Columns"/> stones:
/// the near bank (row 0) where the cats start, the river's stones, each with an obstacle of fire, water or snow, small,
/// medium or large, and the far bank with the gong. Only <see cref="WindowRows"/> rows are above the waterfall: every
/// <see cref="FallEvery"/> (the first after <see cref="FirstFallAfter"/>) the back row falls away, a cat still on it is swept
/// off and out, and the next row of the course comes into sight in front.
/// <para>
/// Each cat has its own stream of cards floating past, a new one every <see cref="CardEvery"/>, each there for
/// <see cref="CardFor"/>. A card thrown at one of the up to eight stones round the cat clears it if its element beats the
/// obstacle's (fire beats snow, snow beats water, water beats fire) and its number is at least <see cref="Needs"/> for the
/// obstacle's size; the same element makes the obstacle a size bigger (up to large); anything else does nothing. A power
/// card clears every stone round the cat. A cat moves one stone at a time, onto any clear stone round it that no other cat
/// stands on. The first cat onto the far bank rings the gong and wins; if every other cat is out first, the last one in wins.
/// </para>
/// </summary>
public sealed class CascadeRun
{
    public const int Columns = 7;
    public const int WindowRows = 7;

    /// <summary>The far bank, with the gong: the last row of the course.</summary>
    public const int GongRow = 15;

    public const int MinSeats = 2;
    public const int MaxSeats = 4;

    /// <summary>How many cards of a cat's stream float past at once.</summary>
    public const int StreamLength = 5;

    /// <summary>The numbers a card drawn may have.</summary>
    internal const int Lowest = 2;
    internal const int Highest = 12;

    /// <summary>One card in this many is a power card.</summary>
    internal const int PowerOneIn = 12;

    /// <summary>How long after the start the first row falls.</summary>
    public static TimeSpan FirstFallAfter { get; } = TimeSpan.FromSeconds(10);

    /// <summary>How long between one row falling and the next.</summary>
    public static TimeSpan FallEvery { get; } = TimeSpan.FromSeconds(7);

    /// <summary>How often a new card floats into a cat's stream.</summary>
    public static TimeSpan CardEvery { get; } = TimeSpan.FromSeconds(1.5);

    /// <summary>How long a card floats past before it is gone.</summary>
    public static TimeSpan CardFor { get; } = CardEvery * StreamLength;

    /// <summary>How long past its time a move or card already on its way still counts: a row falls, a card goes, this much later.</summary>
    public static TimeSpan Grace { get; } = TimeSpan.FromSeconds(0.75);

    /// <summary>A game won sooner than this after it started counts for nobody: cats can't farm wins.</summary>
    public static TimeSpan CountsAfter { get; } = TimeSpan.FromSeconds(60);

    /// <summary>When the computer takes its first step, after the start: the river is shown in the browser meanwhile.</summary>
    public static TimeSpan ComputerStartsAfter { get; } = TimeSpan.FromSeconds(1.5);

    /// <summary>
    /// The least time between the computer's steps, playing fair: to it is added up to <see cref="ComputerTakesUpTo"/> more,
    /// at random, so it is about as quick as a cat that plays sensibly, and the browser shows each step.
    /// </summary>
    public static TimeSpan ComputerStepsAfter { get; } = TimeSpan.FromSeconds(0.8);

    /// <summary>The most added at random to <see cref="ComputerStepsAfter"/>, playing fair.</summary>
    public static TimeSpan ComputerTakesUpTo { get; } = TimeSpan.FromSeconds(0.8);

    /// <summary>The time between the computer's steps when it is <see cref="Rigged"/>.</summary>
    public static TimeSpan RiggedStepsEvery { get; } = TimeSpan.FromSeconds(1.2);

    /// <summary>
    /// Rigged, the least time after a row comes into sight before the computer steps, as a cat that saw it would: up to
    /// <see cref="ComputerTakesUpTo"/> more is added at random, each row.
    /// </summary>
    public static TimeSpan RiggedSeesAfter { get; } = TimeSpan.FromSeconds(0.6);

    /// <summary>Rigged, the highest number another cat's card has: one short of what a large obstacle needs.</summary>
    public const int RiggedCatsHighest = 9;

    private readonly Func<int, int> _random;
    private readonly Func<int, int, CascadeStone>? _course;
    private readonly Func<int, int, CascadeCard>? _deal;
    private readonly List<CascadeCat> _cats = [];
    private readonly List<CascadeStone[]> _rows = [];
    private int _cards;
    private int _throws;

    /// <summary>When the computer takes its next step.</summary>
    private DateTimeOffset _nextStep;

    /// <param name="seats">How many cats the table seats: the game starts when all are taken.</param>
    /// <param name="random">A number from 0 up to but not including its argument: the river's obstacles and the cards dealt.</param>
    /// <param name="course">The obstacle on the river's stone at a row and column; by default drawn with <paramref name="random"/>.</param>
    /// <param name="deal">Card n of the stream of the cat in a seat (its ID is given it); by default drawn with <paramref name="random"/>.</param>
    /// <param name="rigged">Whether the computer always gets to the gong first (<see cref="Rigged"/>).</param>
    public CascadeRun(
        int seats, Func<int, int> random, Func<int, int, CascadeStone>? course = null, Func<int, int, CascadeCard>? deal = null, bool rigged = false)
    {
        if (seats is < MinSeats or > MaxSeats)
        {
            throw new DomainException($"A table seats {MinSeats} to {MaxSeats} cats.");
        }

        Seats = seats;
        Rigged = rigged;
        _random = random;
        _course = course;
        _deal = deal;
    }

    public int Seats { get; }

    /// <summary>
    /// Whether the computer always gets to the gong first. It steps every <see cref="RiggedStepsEvery"/>, and a moment after
    /// each row comes into sight (<see cref="RiggedSeesAfter"/>); it only ever steps ahead, always has the card that clears
    /// the stone ahead of it (the soonest gone of its stream is swapped for it; its stream is never shown), and steps onto a
    /// stone the moment it clears it, so no cat takes it first. The other cats' cards stop at <see cref="RiggedCatsHighest"/>,
    /// with no power cards, and the river's last row is all large obstacles: no other cat ever stands on that row, so none
    /// can step onto the far bank, while the computer waits there for it to come into sight.
    /// </summary>
    public bool Rigged { get; }

    /// <summary>The cats at the table, in their seats' order.</summary>
    public IReadOnlyList<CascadeCat> Cats => _cats;

    public CascadeRunState State { get; private set; }

    /// <summary>The back row still above the waterfall: every row before it has fallen.</summary>
    public int Back { get; private set; }

    /// <summary>The front row in sight: <see cref="WindowRows"/> rows from the back, the far bank at most.</summary>
    public int Front => Math.Min(Back + WindowRows - 1, GongRow);

    /// <summary>When the back row falls next (it goes <see cref="Grace"/> later, for a move on its way).</summary>
    public DateTimeOffset NextFall { get; private set; }

    public DateTimeOffset StartedAt { get; private set; }

    public DateTimeOffset? EndedAt { get; private set; }

    public Guid? Winner { get; private set; }

    /// <summary>Whether the win counts toward the cat's wins: only a game that lasted <see cref="CountsAfter"/>.</summary>
    public bool Counts => Winner is not null && EndedAt is { } ended && ended - StartedAt >= CountsAfter;

    /// <summary>The cats in the places they finished a race over in (<see cref="PlacesOf"/>); none while it goes on.</summary>
    public IReadOnlyList<Guid> Places => State == CascadeRunState.Over
        ? PlacesOf(Winner, [.. _cats.Select(c => new CascadeStanding(c.Id, c.Row, c.Column, c.Left))])
        : [];

    /// <summary>
    /// The places of a race that <see cref="Counts"/>, to be counted toward the water suit; none for any other, nor for a race
    /// against the computer (beating the Sensei earns nothing but his gem).
    /// </summary>
    public IReadOnlyList<Guid> PlacesToCount => Counts && !_cats.Exists(cat => cat.Computer) ? Places : [];

    /// <summary>
    /// Of the cats in <see cref="Places"/>, the ones the waterfall swept off: their places count for less toward the water
    /// suit (<see cref="WaterSuit.PointsFor"/>).
    /// </summary>
    public IReadOnlyList<Guid> SweptPlaces => [.. Places.Where(id => Cat(id) is { Swept: true })];

    /// <summary>
    /// The cats in the order they finished a race <paramref name="winner"/> won: first the winner (the first onto the far bank,
    /// or the last cat in), then the others by how close each was to the gong when the race ended (the row it stood on, the
    /// far bank's the closest), a cat swept off by how far it had got when it was swept (the row it was swept from, which is
    /// behind any cat still in); two on the same row by which is further left (the lower column). A cat that left the race
    /// while still in it has no place. None when nobody won.
    /// </summary>
    public static IReadOnlyList<Guid> PlacesOf(Guid? winner, IReadOnlyList<CascadeStanding> cats)
    {
        ArgumentNullException.ThrowIfNull(cats);
        if (winner is not { } first)
        {
            return [];
        }

        var rest = cats.Where(c => c.Id != first && !c.Quit).OrderByDescending(c => c.Row).ThenBy(c => c.Column).Select(c => c.Id);
        return [first, .. rest];
    }

    public CascadeThrow? LastThrow { get; private set; }

    /// <summary>Grows with every change.</summary>
    public int Version { get; private set; }

    public CascadeCat? Cat(Guid id) => _cats.Find(c => c.Id == id);

    public int SeatOf(Guid id) => _cats.FindIndex(c => c.Id == id);

    /// <summary>The lowest number a card needs to clear an obstacle of <paramref name="size"/>: small 2 (any), medium 6, large 10.</summary>
    public static int Needs(int size) => size switch
    {
        <= 1 => Lowest,
        2 => 6,
        _ => 10,
    };

    /// <summary>The column the cat in <paramref name="seat"/> of <paramref name="seats"/> starts in on the near bank: spread across it.</summary>
    public static int StartColumn(int seats, int seat) => seats switch
    {
        2 => 2 + (seat * 2),
        3 => 1 + (seat * 2),
        _ => seat * 2,
    };

    /// <summary>When card <paramref name="index"/> of every cat's stream floats in: the stream is full at the start.</summary>
    public DateTimeOffset ArrivesAt(int index) => StartedAt + (CardEvery * (index - StreamLength + 1));

    /// <summary>The stone at <paramref name="row"/>, <paramref name="column"/>, while it is in sight.</summary>
    public CascadeStone? StoneAt(int row, int column) =>
        row >= Back && row <= Front && column is >= 0 and < Columns && row < _rows.Count ? _rows[row][column] : null;

    /// <summary>
    /// The cards floating past the cat now, oldest (soonest gone) first, with when each came and goes; and those coming
    /// within <paramref name="ahead"/>, so a screen can float them in.
    /// </summary>
    public IReadOnlyList<(CascadeCard Card, DateTimeOffset Arrives, DateTimeOffset Gone)> StreamOf(Guid id, DateTimeOffset now, TimeSpan ahead = default)
    {
        if (State != CascadeRunState.Playing || Cat(id) is not { Out: false } cat)
        {
            return [];
        }

        Deal(now + ahead);
        var stream = new List<(CascadeCard, DateTimeOffset, DateTimeOffset)>();
        for (var n = 0; n < cat.Stream.Count; n++)
        {
            var card = cat.Stream[n];
            var arrives = ArrivesAt(n);
            var gone = arrives + CardFor;
            if (arrives <= now + ahead && now < gone && !cat.Thrown.Contains(card.Id))
            {
                stream.Add((card, arrives, gone));
            }
        }

        return stream;
    }

    /// <summary>
    /// Takes a seat while one is free, for a cat or the <paramref name="computer"/>; the last seat taken starts the game. A cat
    /// seated already, or at a full table, is left as it is.
    /// </summary>
    public void Join(Guid id, string name, DateTimeOffset now, bool computer = false)
    {
        if (State != CascadeRunState.Waiting || Cat(id) is not null)
        {
            return;
        }

        _cats.Add(new CascadeCat(id, name, computer));
        Version++;
        if (_cats.Count == Seats)
        {
            Start(now);
        }
    }

    /// <summary>
    /// Lets the waterfall take every row whose time came (and its <see cref="Grace"/> went): a cat on one is swept off; and
    /// the computer take every step whose time came, each in its turn with the falls. Whether any row fell.
    /// </summary>
    public bool Flow(DateTimeOffset now)
    {
        var fell = false;
        while (State == CascadeRunState.Playing)
        {
            var computer = _cats.Find(c => c.Computer && !c.Out);
            var falls = NextFall + Grace;
            if (now >= falls && (computer is null || falls <= _nextStep))
            {
                Fall();
                fell = true;
                // Rigged, the computer steps a moment after each row comes into sight, as a cat that saw it would.
                if (Rigged && computer is not null)
                {
                    _nextStep = falls + RiggedSeesAfter + TimeSpan.FromMilliseconds(_random((int)ComputerTakesUpTo.TotalMilliseconds + 1));
                }
            }
            else if (computer is not null && now >= _nextStep)
            {
                var at = _nextStep;
                Step(computer, at);
                _nextStep = at + StepWait();
            }
            else
            {
                break;
            }
        }

        return fell;
    }

    // How long the computer waits before its next step: rigged, always as long; playing fair, a little longer or shorter.
    private TimeSpan StepWait() =>
        Rigged ? RiggedStepsEvery : ComputerStepsAfter + TimeSpan.FromMilliseconds(_random((int)ComputerTakesUpTo.TotalMilliseconds + 1));

    // The back row falls: a cat on it is swept off, and the next row of the course comes into sight.
    private void Fall()
    {
        var at = NextFall;
        Back++;
        NextFall += FallEvery;
        Version++;
        foreach (var cat in _cats.Where(c => !c.Out && c.Row < Back))
        {
            cat.Swept = true;
        }

        Reveal();
        EndIfOneLeft(at);
    }

    // The computer's step at <at>: a move or a throw as CascadeSenseiBrain chooses, or nothing. Rigged, only ever ahead:
    // when it has no card that clears a stone ahead, the soonest gone of its stream becomes one that does.
    private void Step(CascadeCat me, DateTimeOffset at)
    {
        // Rigged, he never steps aside: the way ahead is cleared for him.
        var choice = CascadeSenseiBrain.Choose(this, me, at, aside: !Rigged);
        if (choice is null && Rigged && CascadeSenseiBrain.Blocking(this, me) is { } stone)
        {
            choice = Dealt(me, stone, at);
        }

        if (choice is { CardId: { } card })
        {
            // Rigged, onto the stone it cleared at once: no cat takes it first.
            if (ThrowNow(me, card, choice.Row, choice.Column, at) == CascadeOutcome.Cleared && Rigged)
            {
                MoveNow(me, choice.Row, choice.Column, at);
            }
        }
        else if (choice is not null)
        {
            MoveNow(me, choice.Row, choice.Column, at);
        }
    }

    // Rigged: the soonest gone card of the computer's stream becomes one that clears <stone> (a card of the element that
    // beats its obstacle, its number high enough, most often high): the throw of it, or none when no card floats past.
    private CascadeChoice? Dealt(CascadeCat me, (int Row, int Column) stone, DateTimeOffset at)
    {
        var floating = StreamOf(me.Id, at);
        if (floating.Count == 0 || StoneAt(stone.Row, stone.Column) is not { Element: { } element } obstacle)
        {
            return null;
        }

        var n = me.Stream.IndexOf(floating[0].Card);
        var value = Math.Max(Needs(obstacle.Size), CascadeSenseiBrain.HighFrom + _random(Highest - CascadeSenseiBrain.HighFrom + 1));
        var card = new CascadeCard(_cards++, DuelCard.Beating(element), value, Power: false);
        me.Stream[n] = card;
        return new CascadeChoice(stone.Row, stone.Column, card.Id);
    }

    /// <summary>Throws the card with <paramref name="cardId"/> from the cat's stream at the stone at <paramref name="row"/>, <paramref name="column"/> next to it (a power card at none).</summary>
    public CascadeOutcome Throw(Guid id, int cardId, int row, int column, DateTimeOffset now)
    {
        Flow(now);
        var (_, cat) = Running(id);
        return ThrowNow(cat, cardId, row, column, now);
    }

    // Throws the card with <cardId> of the cat's stream, the race's rows and the computer's steps up to <now> taken.
    private CascadeOutcome ThrowNow(CascadeCat cat, int cardId, int row, int column, DateTimeOffset now)
    {
        var seat = _cats.IndexOf(cat);
        var card = Floating(cat, cardId, now);
        if (card.Power)
        {
            foreach (var (r, c) in Around(cat.Row, cat.Column).ToList())
            {
                _rows[r][c] = CascadeStone.Clear;
            }

            return Thrown(seat, cat, card, cat.Row, cat.Column, CascadeOutcome.Power);
        }

        if (!IsNext(cat, row, column) || StoneAt(row, column) is not { } stone)
        {
            throw new DomainException("Throw at a stone next to you.");
        }

        if (stone.IsClear)
        {
            throw new DomainException("That stone is clear already.");
        }

        CascadeOutcome outcome;
        if (DuelCard.BeatenBy(card.Element) == stone.Element)
        {
            outcome = card.Value >= Needs(stone.Size) ? CascadeOutcome.Cleared : CascadeOutcome.TooSmall;
        }
        else
        {
            outcome = card.Element == stone.Element ? CascadeOutcome.Grew : CascadeOutcome.Washed;
        }

        _rows[row][column] = outcome switch
        {
            CascadeOutcome.Cleared => CascadeStone.Clear,
            CascadeOutcome.Grew => stone with { Size = Math.Min(3, stone.Size + 1) },
            _ => stone,
        };
        return Thrown(seat, cat, card, row, column, outcome);
    }

    /// <summary>Moves the cat one stone, onto a clear stone next to it that no other cat stands on; onto the far bank, it wins.</summary>
    public void Move(Guid id, int row, int column, DateTimeOffset now)
    {
        Flow(now);
        var (_, cat) = Running(id);
        MoveNow(cat, row, column, now);
    }

    // Moves the cat, the race's rows and the computer's steps up to <now> taken.
    private void MoveNow(CascadeCat cat, int row, int column, DateTimeOffset now)
    {
        if (!IsNext(cat, row, column) || StoneAt(row, column) is not { } stone)
        {
            throw new DomainException("Move to a stone next to you.");
        }

        if (!stone.IsClear)
        {
            throw new DomainException("Clear that stone first: throw a card that beats it.");
        }

        if (_cats.Exists(c => c != cat && !c.Out && c.Row == row && c.Column == column))
        {
            throw new DomainException("Another cat stands there.");
        }

        cat.Row = row;
        cat.Column = column;
        Version++;
        if (row == GongRow)
        {
            End(cat.Id, now);
        }
    }

    /// <summary>
    /// Gets up from the table. Before the game starts, the seat is free again; during one, the cat is out of it (one swept off
    /// already stays swept off, keeping its place). After one, nothing changes.
    /// </summary>
    public void Leave(Guid id, DateTimeOffset now)
    {
        Flow(now);
        var seat = SeatOf(id);
        if (seat < 0 || State == CascadeRunState.Over)
        {
            return;
        }

        Version++;
        if (State == CascadeRunState.Waiting)
        {
            _cats.RemoveAt(seat);
            return;
        }

        if (!_cats[seat].Out)
        {
            _cats[seat].Left = true;
            EndIfOneLeft(now);
        }
    }

    /// <summary>The stones round <paramref name="row"/>, <paramref name="column"/> that are in sight, up to eight.</summary>
    public IEnumerable<(int Row, int Column)> Around(int row, int column)
    {
        for (var r = row - 1; r <= row + 1; r++)
        {
            for (var c = column - 1; c <= column + 1; c++)
            {
                if ((r, c) != (row, column) && StoneAt(r, c) is not null)
                {
                    yield return (r, c);
                }
            }
        }
    }

    private static bool IsNext(CascadeCat cat, int row, int column) =>
        (row, column) != (cat.Row, cat.Column) && Math.Abs(row - cat.Row) <= 1 && Math.Abs(column - cat.Column) <= 1;

    private (int Seat, CascadeCat Cat) Running(Guid id)
    {
        if (State != CascadeRunState.Playing)
        {
            throw new DomainException("The race isn't on.");
        }

        var seat = SeatOf(id);
        if (seat < 0)
        {
            throw new DomainException("You're not in this race.");
        }

        var cat = _cats[seat];
        if (cat.Out)
        {
            throw new DomainException("You're out of this race.");
        }

        return (seat, cat);
    }

    // The card with <cardId> from the cat's stream, while it floats past (or went within the grace).
    private CascadeCard Floating(CascadeCat cat, int cardId, DateTimeOffset now)
    {
        Deal(now);
        var n = cat.Stream.FindIndex(c => c.Id == cardId);
        if (n < 0 || cat.Thrown.Contains(cardId))
        {
            throw new DomainException("That card isn't in your stream.");
        }

        if (ArrivesAt(n) > now)
        {
            throw new DomainException("That card hasn't come yet.");
        }

        if (now >= ArrivesAt(n) + CardFor + Grace)
        {
            throw new DomainException("That card has floated past.");
        }

        return cat.Stream[n];
    }

    private CascadeOutcome Thrown(int seat, CascadeCat cat, CascadeCard card, int row, int column, CascadeOutcome outcome)
    {
        cat.Thrown.Add(card.Id);
        Version++;
        LastThrow = new CascadeThrow(++_throws, seat, card, row, column, outcome);
        return outcome;
    }

    private void Start(DateTimeOffset now)
    {
        State = CascadeRunState.Playing;
        StartedAt = now;
        NextFall = now + FirstFallAfter;
        Back = 0;
        Reveal();
        for (var seat = 0; seat < _cats.Count; seat++)
        {
            _cats[seat].Row = 0;
            _cats[seat].Column = StartColumn(Seats, seat);
        }

        Deal(now);
        _nextStep = now + ComputerStartsAfter;
        Version++;
    }

    // Lays the course's rows up to the front in sight: the banks clear, the river's stones each an obstacle.
    private void Reveal()
    {
        while (_rows.Count <= Front)
        {
            var row = _rows.Count;
            _rows.Add([.. Enumerable.Range(0, Columns).Select(column => row == 0 || row == GongRow ? CascadeStone.Clear : Obstacle(row, column))]);
        }
    }

    // An obstacle: any element; small 9 in 20, medium 7 in 20, large 4 in 20.
    private CascadeStone Obstacle(int row, int column)
    {
        var stone = _course?.Invoke(row, column) ?? Drawn();
        // Rigged, the last row of the river is all large obstacles: no other cat's card clears one (RiggedCatsHighest).
        return Rigged && row == GongRow - 1 ? new CascadeStone(stone.Element ?? (Element)_random(3), 3) : stone;
    }

    // An obstacle drawn at random.
    private CascadeStone Drawn()
    {
        var element = (Element)_random(3);
        var roll = _random(20);
        var size = roll switch
        {
            < 9 => 1,
            < 16 => 2,
            _ => 3,
        };
        return new CascadeStone(element, size);
    }

    // Deals every cat's stream up to the card floating in last by <now>, card by card in turn, so a stream is the same
    // whoever asked when.
    private void Deal(DateTimeOffset now)
    {
        var upTo = (int)Math.Floor((now - StartedAt) / CardEvery) + StreamLength - 1;
        var dealt = _cats.Count == 0 ? 0 : _cats.Min(c => c.Stream.Count);
        for (var n = dealt; n <= upTo; n++)
        {
            for (var seat = 0; seat < _cats.Count; seat++)
            {
                if (_cats[seat].Stream.Count <= n)
                {
                    _cats[seat].Stream.Add(Draw(seat, n));
                }
            }
        }
    }

    private CascadeCard Draw(int seat, int n)
    {
        var id = _cards++;
        var card = _deal is not null ? _deal(seat, n) with { Id = id } : Drawn(id);
        return Rigged && !_cats[seat].Computer ? Tamed(card) : card;
    }

    private CascadeCard Drawn(int id)
    {
        if (_random(PowerOneIn) == 0)
        {
            return new CascadeCard(id, Element.Water, 0, Power: true);
        }

        var element = (Element)_random(3);
        var value = Lowest + _random(Highest - Lowest + 1);
        return new CascadeCard(id, element, value, Power: false);
    }

    // Rigged, another cat's card: never a power card (one becomes a card of its element), never above RiggedCatsHighest.
    private CascadeCard Tamed(CascadeCard card) => card.Power
        ? card with { Power = false, Value = Lowest + _random(RiggedCatsHighest - Lowest + 1) }
        : card with { Value = Math.Min(card.Value, RiggedCatsHighest) };

    // The game ends once one cat at most is still in: it wins.
    private void EndIfOneLeft(DateTimeOffset now)
    {
        if (State != CascadeRunState.Playing)
        {
            return;
        }

        var inGame = _cats.Where(c => !c.Out).ToList();
        if (inGame.Count <= 1)
        {
            End(inGame.Count == 1 ? inGame[0].Id : null, now);
        }
    }

    private void End(Guid? winner, DateTimeOffset now)
    {
        State = CascadeRunState.Over;
        Winner = winner;
        EndedAt = now;
        Version++;
    }
}
