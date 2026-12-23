namespace Pspsps.Domain.Dojo;

/// <summary>What a stone of the ring is: one of the duel's three elements, all three, or a card duel.</summary>
public enum FireStone
{
    Fire,
    Water,
    Snow,

    /// <summary>All three elements: the cat that lands on it chooses which one's battle is played.</summary>
    All,

    /// <summary>A card duel: the cat that lands on it chooses a cat still in the game to duel.</summary>
    Duel,
}

public enum FireStonesState
{
    /// <summary>Not every seat at the table is taken yet.</summary>
    Waiting,
    Playing,
    Over,
}

public enum FirePhase
{
    /// <summary>The cat whose turn it is picks one of the inner ring's six stones, face down.</summary>
    Stone,

    /// <summary>The cat whose turn it is chooses which of the two stones its number reaches to move to.</summary>
    Move,

    /// <summary>The cat whose turn it is landed on the all-elements stone and chooses the element of the battle.</summary>
    Element,

    /// <summary>The cat whose turn it is landed on a card-duel stone and chooses which cat to duel.</summary>
    Opponent,

    /// <summary>The cats in a battle each choose a card in secret.</summary>
    Battle,
}

public enum FireBattleKind
{
    /// <summary>A cat landed on another: the two duel with any element, as at the Dojo's mat.</summary>
    Duel,

    /// <summary>A cat landed on an element's stone: every cat still in plays, and only cards of that element count.</summary>
    Element,
}

/// <summary>One cat at a table of Fire Stones: its seat, energy, stone and hand.</summary>
public sealed class FireCat
{
    private readonly List<DuelCard> _hand = [];

    internal FireCat(Guid id, string name, bool computer)
    {
        Id = id;
        Name = name;
        Computer = computer;
    }

    public Guid Id { get; }

    public string Name { get; }

    /// <summary>Whether the computer plays it (the Sensei): its choices are <see cref="FireSenseiBrain"/>'s, made on its own.</summary>
    public bool Computer { get; }

    public int Energy { get; internal set; }

    /// <summary>The stone of the ring it stands on, numbered from 0 round the ring.</summary>
    public int Stone { get; internal set; }

    public IReadOnlyList<DuelCard> Hand => _hand;

    /// <summary>The card chosen for the battle going, not shown to the others until every card is in.</summary>
    public DuelCard? Picked { get; internal set; }

    /// <summary>Whether <see cref="Picked"/> was chosen for this cat, out of time: it loses.</summary>
    internal bool Late { get; set; }

    /// <summary>Whether it left the game going: it is out, whatever its energy said.</summary>
    public bool Left { get; internal set; }

    /// <summary>Out of the game: no energy left, or gone.</summary>
    public bool Out => Left || Energy <= 0;

    /// <summary>The number of the battle (<see cref="FireBattle.Number"/>) that took its last energy; 0 while it has some.</summary>
    public int KnockedOutIn { get; internal set; }

    /// <summary>For a cat that left the game while still in it: how many battles had been fought then; 0 otherwise.</summary>
    public int LeftAfter { get; internal set; }

    /// <summary>
    /// When it went out of the game, counted across the game (1 the first out): knocked out (cats out in one battle in seat
    /// order) or leaving while still in; 0 while it is in.
    /// </summary>
    public int OutOrder { get; internal set; }

    internal List<DuelCard> Cards => _hand;
}

/// <summary>
/// How one cat ended a game of Fire Stones, as its place is decided (<see cref="FireStones.PlacesOf"/>): its energy, whether
/// it left the game while still in it, the number of the battle that knocked it out (0 when none did), how many battles had
/// been fought when it left (for a cat that quit), and when it went out of the game (<see cref="FireCat.OutOrder"/>; 0 when
/// unknown or still in).
/// </summary>
public sealed record FireStanding(Guid Id, int Energy, bool Quit, int KnockedOutIn, int LeftAfter = 0, int OutOrder = 0);

/// <summary>The place a cat finished a game of Fire Stones in (<see cref="FireStones.PlacesOf"/>): 1 the winner.</summary>
public sealed record FirePlace(Guid Id, int Place);

/// <summary>
/// A card played in a battle: by whom (their seat), whether it was played for them out of time, the energy it won or lost
/// them, and whether it won the battle (an element's battle's winner gains nothing, so the change alone can't say).
/// </summary>
public sealed record FirePlay(int Seat, DuelCard Card, bool Late, int Change, bool Won);

/// <summary>
/// A stone of the inner ring picked: the how-manyth pick of the game, by which seat, which of the six stones, and the
/// numbers that were under all six (in the stones' order), turned up for every cat to see.
/// </summary>
public sealed record FireDraw(int Number, int Seat, int Stone, IReadOnlyList<int> Numbers);

/// <summary>A finished battle: what started it, on which stone, the cards played and what each won or lost.</summary>
public sealed record FireBattle(int Number, FireBattleKind Kind, Element? Element, int Stone, IReadOnlyList<FirePlay> Plays);

/// <summary>
/// Fire Stones, the fire dojo's game for two to four cats (at the tables, no computer players; the Sensei plays one cat
/// alone, <see cref="Rigged"/> until it wears the whole fire suit): an outer ring of <see cref="StoneCount"/>
/// stones (<see cref="KindOf"/>: four each of fire, water and snow, two of all three elements and two card duels) round an
/// inner ring of <see cref="InnerStones"/> stones. Each cat starts on its own stone with <see cref="StartEnergy"/> energy and a
/// hand of <see cref="HandSize"/> cards (an element and a number, as at the Dojo's duels, without powers). Each turn the
/// numbers 1 to 6 are shuffled face down over the inner stones; the cat whose turn it is picks one, all six are turned up, and
/// it moves the number under its stone either way round the outer ring. Landing on another cat, or on a card-duel stone (where
/// it chooses whom), the two duel: fire beats snow, snow beats water, water beats fire, the same element goes to the higher
/// number. Landing on an element's stone (or the all-elements stone, choosing the element), every cat still in plays a card in
/// secret, one of that element if it holds one, and the highest of the element wins; a cat holding none plays any card and
/// loses a point whatever it plays. A duel's winner gains a point of energy (never above the start) and its loser loses one;
/// an element's battle's winner keeps its energy and every other cat loses one. A cat with none left is out. The last cat
/// with energy wins; after <see cref="Rounds"/> turns each, the one with the most (a tie wins nobody).
/// </summary>
public sealed class FireStones
{
    public const int StoneCount = 16;
    public const int StartEnergy = 6;
    public const int HandSize = 5;
    public const int LowestSpin = 1;
    public const int HighestSpin = 6;

    /// <summary>How many stones the inner ring has: one for each number from <see cref="LowestSpin"/> to <see cref="HighestSpin"/>.</summary>
    public const int InnerStones = HighestSpin - LowestSpin + 1;
    public const int MinSeats = 2;
    public const int MaxSeats = 4;

    /// <summary>How many turns each seat has at most before the game ends on energy.</summary>
    public const int Rounds = 8;

    /// <summary>The numbers a card drawn may have.</summary>
    internal const int Lowest = 2;
    internal const int Highest = 12;

    /// <summary>
    /// How long a turn waits for each of its choices (the inner stone, the way round, the element or the cat to duel) before
    /// it is made for the cat: a stone and an element or cat at random, the way on round the ring.
    /// </summary>
    public static TimeSpan MoveWithin { get; } = TimeSpan.FromSeconds(15);

    /// <summary>How long a battle waits for cards before one is played for each cat out of time (which loses).</summary>
    public static TimeSpan PickWithin { get; } = TimeSpan.FromSeconds(20);

    /// <summary>How long past its time a move or card already on its way still counts (the clock shows whole seconds).</summary>
    public static TimeSpan Grace { get; } = TimeSpan.FromSeconds(1.5);

    /// <summary>
    /// How long the computer waits before picking its inner stone, once its turn begins: the battle before it is shown in
    /// the browser meanwhile (fireSession.ts, revealFor).
    /// </summary>
    public static TimeSpan ComputerPicksAfter { get; } = TimeSpan.FromSeconds(4);

    /// <summary>How long the computer waits before moving, once its stone is picked: the six numbers are shown turned up meanwhile.</summary>
    public static TimeSpan ComputerMovesAfter { get; } = TimeSpan.FromSeconds(2.5);

    /// <summary>How long the computer waits before choosing an element or a cat to duel.</summary>
    public static TimeSpan ComputerChoosesAfter { get; } = TimeSpan.FromSeconds(1.5);

    /// <summary>A game won sooner than this after it started counts for nobody: cats can't farm wins.</summary>
    public static TimeSpan CountsAfter { get; } = TimeSpan.FromSeconds(60);

    // Above any cat's time out of the game (PlacesOf), so a cat still in ranks ahead of every cat out.
    private const int StillInScore = 1_000_000;

    // The outer ring, clockwise from the back (KindOf).
    private static readonly FireStone[] Layout =
    [
        FireStone.Duel, FireStone.Water, FireStone.Fire, FireStone.Snow, FireStone.All, FireStone.Fire, FireStone.Water, FireStone.Snow,
        FireStone.Duel, FireStone.Fire, FireStone.Snow, FireStone.Water, FireStone.All, FireStone.Fire, FireStone.Water, FireStone.Snow,
    ];

    private readonly Func<int, int> _random;
    private readonly Func<IReadOnlyList<int>> _shuffle;
    private readonly List<FireCat> _cats = [];
    private readonly List<int> _fighting = [];
    private int _cards;
    private int _battles;
    private int _outs;
    private int _draws;
    private int[] _inner = [];

    /// <param name="seats">How many cats the table seats: the game starts when all are taken.</param>
    /// <param name="random">A number from 0 up to but not including its argument: the cards drawn, the numbers shuffled, and the choices made for a cat out of time.</param>
    /// <param name="shuffles">
    /// Each turn's numbers under the inner stones, in the stones' order: <see cref="LowestSpin"/> to <see cref="HighestSpin"/>,
    /// each once; by default shuffled with <paramref name="random"/> (<see cref="Shuffle"/>).
    /// </param>
    /// <param name="rigged">Whether the computer always holds the winning card (<see cref="Rigged"/>).</param>
    public FireStones(int seats, Func<int, int> random, Func<IReadOnlyList<int>>? shuffles = null, bool rigged = false)
    {
        if (seats is < MinSeats or > MaxSeats)
        {
            throw new DomainException($"A table seats {MinSeats} to {MaxSeats} cats.");
        }

        Seats = seats;
        Rigged = rigged;
        _random = random;
        _shuffle = shuffles ?? (() => Shuffle(random));
    }

    public int Seats { get; }

    /// <summary>
    /// Whether the computer always holds the winning card: it plays after the others' cards are in, a card that beats them
    /// all (<see cref="FireSenseiBrain.Winning"/>), and the other cats' cards go up to <see cref="Highest"/> less one, so
    /// one always does. So the Sensei wins every battle against a cat without the whole fire suit.
    /// </summary>
    public bool Rigged { get; }

    /// <summary>The cats at the table, in their seats' order.</summary>
    public IReadOnlyList<FireCat> Cats => _cats;

    public FireStonesState State { get; private set; }

    public FirePhase Phase { get; private set; }

    /// <summary>The seat whose turn it is.</summary>
    public int Turn { get; private set; }

    /// <summary>How many stones the cat whose turn it is moves, either way round: the number under the inner stone it picked, 0 before.</summary>
    public int Spin { get; private set; }

    /// <summary>The last inner stone picked, and the numbers turned up with it, until the next is picked. The numbers of a turn not picked yet are never shown.</summary>
    public FireDraw? LastDraw { get; private set; }

    /// <summary>The seats the cat whose turn it is may choose to duel, on a card-duel stone: every other cat still in.</summary>
    public IReadOnlyList<int> Opponents =>
        State == FireStonesState.Playing && Phase == FirePhase.Opponent ? OthersIn() : [];

    /// <summary>The battle going: what started it, and the seats of the cats in it.</summary>
    public FireBattleKind? Battle { get; private set; }

    public Element? BattleElement { get; private set; }

    public IReadOnlyList<int> Fighting => _fighting;

    public FireBattle? LastBattle { get; private set; }

    public DateTimeOffset Deadline { get; private set; }

    public DateTimeOffset StartedAt { get; private set; }

    public DateTimeOffset? EndedAt { get; private set; }

    /// <summary>Turns played so far.</summary>
    public int Turns { get; private set; }

    public int TurnsLeft => State == FireStonesState.Playing ? (Rounds * Seats) - Turns : 0;

    public Guid? Winner { get; private set; }

    /// <summary>Whether the win counts toward the cat's wins: only a game that lasted <see cref="CountsAfter"/>.</summary>
    public bool Counts => Winner is not null && EndedAt is { } ended && ended - StartedAt >= CountsAfter;

    /// <summary>The cats second in a game over whose places are counted: in a game that <see cref="Counts"/>, never against the computer.</summary>
    public IReadOnlyList<Guid> SecondsToCount => Counts && !_cats.Exists(cat => cat.Computer) ? Seconds : [];

    /// <summary>
    /// The cat whose win in a game over is to be counted: the winner of a game that <see cref="Counts"/>, or of one against
    /// the computer however quick (nobody farms the Sensei); never the computer's own. None when nobody won.
    /// </summary>
    public Guid? WinToCount
    {
        get
        {
            var againstComputer = _cats.Exists(cat => cat.Computer);
            return State == FireStonesState.Over && Winner is { } winner && Cat(winner) is { Computer: false } && (Counts || againstComputer)
                ? winner
                : null;
        }
    }

    /// <summary>
    /// The cats second in a game over that a cat won (<see cref="SecondsOf"/>); none while it goes on, or when nobody won.
    /// </summary>
    public IReadOnlyList<Guid> Seconds => State == FireStonesState.Over ? SecondsOf(Winner, Standings()) : [];

    /// <summary>
    /// Every cat's place in a game over that a cat won (<see cref="PlacesOf"/>), the winner first; none while it goes on, or
    /// when nobody won.
    /// </summary>
    public IReadOnlyList<FirePlace> Places => State == FireStonesState.Over ? PlacesOf(Winner, Standings()) : [];

    /// <summary>The places of a game over whose places are counted toward the fire suit: in a game that <see cref="Counts"/>, never against the computer.</summary>
    public IReadOnlyList<FirePlace> PlacesToCount => Counts && !_cats.Exists(cat => cat.Computer) ? Places : [];

    /// <summary>
    /// Who came second to <paramref name="winner"/>, the first: the cat second in <see cref="PlacesOf"/> (the one still in at
    /// the end with the most energy; when none is still in, the one knocked out last). None when nobody won, or nobody else
    /// has a place.
    /// </summary>
    public static IReadOnlyList<Guid> SecondsOf(Guid? winner, IReadOnlyList<FireStanding> cats) =>
        [.. PlacesOf(winner, cats).Where(p => p.Place == 2).Select(p => p.Id)];

    /// <summary>
    /// The place each cat finished in a game <paramref name="winner"/> won: the winner first; then the cats still in at the
    /// end (a game ended after its turns) by their energy, the most first; then the cats out of the game, the later out
    /// first: knocked out in a battle, or leaving while still in (after the battles fought by then, before the next). Every
    /// place is one cat's: of cats equal (out in one battle, or with the same energy), the one in the later seat is placed
    /// ahead. A cat that left while still in takes its place but is not listed (it earns nothing). In place order. None when
    /// nobody won.
    /// </summary>
    public static IReadOnlyList<FirePlace> PlacesOf(Guid? winner, IReadOnlyList<FireStanding> cats)
    {
        ArgumentNullException.ThrowIfNull(cats);
        if (winner is not { } first)
        {
            return [];
        }

        // Higher is better: any cat still in is ahead of every cat out; a cat knocked out in battle n is out at 2n, one that
        // left after n battles at 2n + 1 (before battle n + 1); then the later out, then the later seat (cats is in seat order).
        var ranked = cats
            .Select((c, seat) => (Cat: c, Seat: seat))
            .Where(c => c.Cat.Id != first && (c.Cat.Quit || c.Cat.KnockedOutIn > 0 || c.Cat.Energy > 0))
            .OrderByDescending(c => OutAt(c.Cat))
            .ThenByDescending(c => c.Cat.OutOrder)
            .ThenByDescending(c => c.Seat)
            .Select((c, i) => (c.Cat, Place: i + 2))
            .Where(c => !c.Cat.Quit)
            .Select(c => new FirePlace(c.Cat.Id, c.Place));
        return [new FirePlace(first, 1), .. ranked];
    }

    private static int OutAt(FireStanding cat)
    {
        if (cat.Quit)
        {
            return (2 * cat.LeftAfter) + 1;
        }

        return cat.KnockedOutIn > 0 ? 2 * cat.KnockedOutIn : StillInScore + cat.Energy;
    }

    // How each cat stands at the end, for its place: a cat that left while still in has quit.
    private List<FireStanding> Standings() =>
        [.. _cats.Select(c => new FireStanding(c.Id, c.Out ? 0 : c.Energy, c.Left && c.KnockedOutIn == 0, c.KnockedOutIn, c.LeftAfter, c.OutOrder))];

    /// <summary>Grows with every change.</summary>
    public int Version { get; private set; }

    public FireCat? Cat(Guid id) => _cats.Find(c => c.Id == id);

    public int SeatOf(Guid id) => _cats.FindIndex(c => c.Id == id);

    /// <summary>
    /// What the stone numbered <paramref name="stone"/> is, clockwise from the back (12 o'clock): card duel, water, fire, snow,
    /// all elements (3 o'clock), fire, water, snow, card duel (6 o'clock), fire, snow, water, all elements (9 o'clock), fire,
    /// water, snow.
    /// </summary>
    public static FireStone KindOf(int stone) => Layout[Round(stone)];

    /// <summary>The numbers <see cref="LowestSpin"/> to <see cref="HighestSpin"/> in an order shuffled with <paramref name="random"/>, each order as likely (Fisher-Yates).</summary>
    public static IReadOnlyList<int> Shuffle(Func<int, int> random)
    {
        var numbers = Enumerable.Range(LowestSpin, InnerStones).ToArray();
        for (var last = numbers.Length - 1; last > 0; last--)
        {
            var other = random(last + 1);
            (numbers[last], numbers[other]) = (numbers[other], numbers[last]);
        }

        return numbers;
    }

    /// <summary>The stone the cat in <paramref name="seat"/> starts on: the seats spread evenly round the ring.</summary>
    public int StartOf(int seat) => seat * StoneCount / Seats;

    /// <summary>The two stones the cat whose turn it is may move to, once it has picked its inner stone: <see cref="Spin"/> stones on round the ring, and as many back.</summary>
    public IReadOnlyList<int> Choices =>
        State == FireStonesState.Playing && Phase == FirePhase.Move
            ? [Round(_cats[Turn].Stone + Spin), Round(_cats[Turn].Stone - Spin)]
            : [];

    /// <summary>
    /// Takes a seat while one is free, for a cat or the <paramref name="computer"/>; the last seat taken starts the game. A
    /// cat seated already, or at a full table, is left as it is.
    /// </summary>
    public void Join(Guid id, string name, DateTimeOffset now, bool computer = false)
    {
        if (State != FireStonesState.Waiting || Cat(id) is not null)
        {
            return;
        }

        _cats.Add(new FireCat(id, name, computer));
        Version++;
        if (_cats.Count == Seats)
        {
            Start(now);
        }
    }

    /// <summary>
    /// The cat whose turn it is picks inner stone <paramref name="stone"/> (0 to 5): all six numbers are turned up
    /// (<see cref="LastDraw"/>), and the one under its stone is how far it moves.
    /// </summary>
    public void PickStone(Guid id, int stone, DateTimeOffset now)
    {
        MyTurn(id, FirePhase.Stone, "You've picked your stone this turn.");
        if (stone is < 0 or >= InnerStones)
        {
            throw new DomainException("Pick one of the six stones.");
        }

        Reveal(stone, now);
    }

    /// <summary>Picks as <see cref="PickStone"/> does, unless the turn's time and its grace ran out first: then a stone was picked for the cat, and it moved on.</summary>
    public void PickStoneInTime(Guid id, int stone, DateTimeOffset now)
    {
        if (!Hurry(now))
        {
            PickStone(id, stone, now);
        }
    }

    /// <summary>Moves the cat whose turn it is to <paramref name="stone"/>, one of the two its number reaches (<see cref="Choices"/>), and plays out where it lands.</summary>
    public void Move(Guid id, int stone, DateTimeOffset now)
    {
        MyTurn(id, FirePhase.Move, "It's no time to move.");

        if (!Choices.Contains(stone))
        {
            throw new DomainException($"Your {Spin} doesn't reach that stone.");
        }

        Land(stone, now);
    }

    /// <summary>Moves as <see cref="Move"/> does, unless the turn's time and its grace ran out first: then the cat was moved for already.</summary>
    public void MoveInTime(Guid id, int stone, DateTimeOffset now)
    {
        if (!Hurry(now))
        {
            Move(id, stone, now);
        }
    }

    /// <summary>The cat whose turn it is, on the all-elements stone, chooses <paramref name="element"/>: every cat still in plays a battle of it.</summary>
    public void ChooseElement(Guid id, Element element, DateTimeOffset now)
    {
        MyTurn(id, FirePhase.Element, "It's no time to choose an element.");
        if (!Enum.IsDefined(element))
        {
            throw new DomainException("Choose fire, water or snow.");
        }

        Fight(FireBattleKind.Element, element, OthersIn(withMover: true), now);
    }

    /// <summary>Chooses as <see cref="ChooseElement"/> does, unless the time and its grace ran out first: then one was chosen for the cat.</summary>
    public void ChooseElementInTime(Guid id, Element element, DateTimeOffset now)
    {
        if (!Hurry(now))
        {
            ChooseElement(id, element, now);
        }
    }

    /// <summary>The cat whose turn it is, on a card-duel stone, chooses the cat in <paramref name="seat"/> (one of <see cref="Opponents"/>) to duel.</summary>
    public void ChooseOpponent(Guid id, int seat, DateTimeOffset now)
    {
        MyTurn(id, FirePhase.Opponent, "It's no time to choose a cat to duel.");
        if (!Opponents.Contains(seat))
        {
            throw new DomainException("Choose a cat still in the game.");
        }

        Fight(FireBattleKind.Duel, null, [Turn, seat], now);
    }

    /// <summary>Chooses as <see cref="ChooseOpponent"/> does, unless the time and its grace ran out first: then one was chosen for the cat.</summary>
    public void ChooseOpponentInTime(Guid id, int seat, DateTimeOffset now)
    {
        if (!Hurry(now))
        {
            ChooseOpponent(id, seat, now);
        }
    }

    /// <summary>
    /// Chooses the card with <paramref name="cardId"/> for the battle going; the last card in plays the battle out. In an
    /// element's battle a cat holding a card of the element plays one of them.
    /// </summary>
    public void Pick(Guid id, int cardId, DateTimeOffset now)
    {
        if (State != FireStonesState.Playing || Phase != FirePhase.Battle)
        {
            throw new DomainException("There's no battle to play.");
        }

        var seat = SeatOf(id);
        if (!_fighting.Contains(seat))
        {
            throw new DomainException("You're not in this battle.");
        }

        var cat = _cats[seat];
        if (cat.Picked is not null)
        {
            throw new DomainException("You've chosen your card for this battle.");
        }

        var card = cat.Hand.FirstOrDefault(c => c.Id == cardId) ?? throw new DomainException("That card isn't in your hand.");
        if (Battle == FireBattleKind.Element && BattleElement is { } element && card.Element != element && Holds(cat, element))
        {
            throw new DomainException($"You hold a {element.ToString().ToLowerInvariant()} card: play one of those.");
        }

        cat.Picked = card;
        Version++;
        AnswerIfRigged();
        Resolve(now);
    }

    /// <summary>Chooses as <see cref="Pick"/> does, unless the battle's time and its grace ran out first: then it was played without this card.</summary>
    public void PickInTime(Guid id, int cardId, DateTimeOffset now)
    {
        if (!Hurry(now))
        {
            Pick(id, cardId, now);
        }
    }

    /// <summary>
    /// Once the time and its <see cref="Grace"/> are up: makes the choice the cat whose turn it is has not made (an inner stone
    /// at random and the way on round the ring, the way on, an element at random or a cat to duel at random), or plays any
    /// card for each cat in the battle that has not chosen, which loses. Whether it did.
    /// </summary>
    public bool Hurry(DateTimeOffset now)
    {
        // The computer's choices are its own, made once its wait is over (no grace: nothing of its is on the way).
        var computerTurn = State == FireStonesState.Playing && Phase != FirePhase.Battle && _cats[Turn].Computer;
        if (State != FireStonesState.Playing || now < Deadline + (computerTurn ? TimeSpan.Zero : Grace))
        {
            return false;
        }

        if (computerTurn)
        {
            ComputerTurn(now);
            return true;
        }

        if (Phase != FirePhase.Battle)
        {
            HurryTurn(now);
            return true;
        }

        foreach (var cat in _fighting.Select(seat => _cats[seat]).Where(c => c.Picked is null && !c.Computer))
        {
            cat.Late = true;
            cat.Picked = cat.Hand[_random(cat.Hand.Count)];
        }

        Version++;
        AnswerIfRigged();
        Resolve(now);
        return true;
    }

    /// <summary>
    /// Gets up from the table. Before the game starts, the seat is free again; during one, the cat is out of it, and a battle
    /// it was in goes on without it (a duel is off). After one, nothing changes.
    /// </summary>
    public void Leave(Guid id, DateTimeOffset now)
    {
        var seat = SeatOf(id);
        if (seat < 0 || State == FireStonesState.Over)
        {
            return;
        }

        Version++;
        if (State == FireStonesState.Waiting)
        {
            _cats.RemoveAt(seat);
            return;
        }

        var cat = _cats[seat];
        if (!cat.Out)
        {
            // It goes out now, after the battles fought so far: its place is taken, below any cat still in.
            cat.LeftAfter = _battles;
            cat.OutOrder = ++_outs;
        }

        cat.Left = true;
        cat.Picked = null;
        if (Phase == FirePhase.Battle && _fighting.Remove(seat))
        {
            if (_fighting.Count < 2)
            {
                CallOffBattle();
                NextTurn(now);
                return;
            }

            Resolve(now);
            return;
        }

        if (Phase != FirePhase.Battle && seat == Turn)
        {
            NextTurn(now);
            return;
        }

        EndIfOneLeft(now);
    }

    private static int Round(int stone) => ((stone % StoneCount) + StoneCount) % StoneCount;

    private static bool Holds(FireCat cat, Element element) => cat.Hand.Any(c => c.Element == element);

    // Refuses a choice that isn't the turn's: not playing, not this phase, or another cat's turn.
    private void MyTurn(Guid id, FirePhase phase, string notNow)
    {
        if (State != FireStonesState.Playing)
        {
            throw new DomainException(notNow);
        }

        if (Phase == FirePhase.Battle)
        {
            throw new DomainException("There's a battle to play first.");
        }

        if (SeatOf(id) != Turn)
        {
            throw new DomainException("It's not your turn.");
        }

        if (Phase == phase)
        {
            return;
        }

        throw new DomainException(Phase == FirePhase.Stone ? "Pick one of the six stones first." : notNow);
    }

    // The seats of the other cats still in (with the cat whose turn it is, for a battle of every cat), in seat order.
    private List<int> OthersIn(bool withMover = false) =>
        [.. Enumerable.Range(0, _cats.Count).Where(seat => !_cats[seat].Out && (withMover || seat != Turn))];

    private void HurryTurn(DateTimeOffset now)
    {
        switch (Phase)
        {
            case FirePhase.Stone:
                Reveal(_random(InnerStones), now);
                Land(Choices[0], now);
                break;
            case FirePhase.Move:
                Land(Choices[0], now);
                break;
            case FirePhase.Element:
                Fight(FireBattleKind.Element, (Element)_random(3), OthersIn(withMover: true), now);
                break;
            default:
                Fight(FireBattleKind.Duel, null, [Turn, Opponents[_random(Opponents.Count)]], now);
                break;
        }
    }

    // The computer's choice of the turn, its wait over: an inner stone at random (they are face down), then its way round
    // the ring, the element or the cat to duel as FireSenseiBrain decides.
    private void ComputerTurn(DateTimeOffset now)
    {
        var me = _cats[Turn];
        switch (Phase)
        {
            case FirePhase.Stone:
                Reveal(_random(InnerStones), now);
                break;
            case FirePhase.Move:
                Land(FireSenseiBrain.Way(this, me), now);
                break;
            case FirePhase.Element:
                Fight(FireBattleKind.Element, FireSenseiBrain.ElementFor(this, me), OthersIn(withMover: true), now);
                break;
            default:
                Fight(FireBattleKind.Duel, null, [Turn, FireSenseiBrain.Opponent(this)], now);
                break;
        }
    }

    // How long the cat whose turn it is has for a choice: a cat <human>, the computer its wait.
    private TimeSpan ToChoose(TimeSpan human, TimeSpan computer) => _cats[Turn].Computer ? computer : human;

    // The cat whose turn it is picked inner stone <stone>: every number is turned up, and it has the turn's time again to choose its way.
    private void Reveal(int stone, DateTimeOffset now)
    {
        Spin = _inner[stone];
        LastDraw = new FireDraw(++_draws, Turn, stone, _inner);
        Phase = FirePhase.Move;
        Deadline = now + ToChoose(MoveWithin, ComputerMovesAfter);
        Version++;
    }

    private void Start(DateTimeOffset now)
    {
        for (var seat = 0; seat < _cats.Count; seat++)
        {
            var cat = _cats[seat];
            cat.Energy = StartEnergy;
            cat.Stone = StartOf(seat);
            Refill(cat);
        }

        State = FireStonesState.Playing;
        StartedAt = now;
        Turn = 0;
        BeginTurn(now);
    }

    private void BeginTurn(DateTimeOffset now)
    {
        Phase = FirePhase.Stone;
        Battle = null;
        BattleElement = null;
        _fighting.Clear();
        Spin = 0;
        var numbers = _shuffle().ToArray();
        if (!numbers.Order().SequenceEqual(Enumerable.Range(LowestSpin, InnerStones)))
        {
            throw new InvalidOperationException("The inner stones hide the numbers 1 to 6, each once.");
        }

        _inner = numbers;
        Deadline = now + ToChoose(MoveWithin, ComputerPicksAfter);
        Version++;
    }

    // The cat whose turn it is lands on <stone>. A card-duel stone: it chooses a cat still in to duel (the only one, chosen
    // for it), whoever stands there. Else a duel with a cat there (the one with the most energy, the first seated of equals),
    // else on the all-elements stone it chooses the element, else a battle of the stone's element for every cat still in.
    private void Land(int stone, DateTimeOffset now)
    {
        var mover = _cats[Turn];
        mover.Stone = stone;
        Version++;
        var kind = KindOf(stone);
        if (kind == FireStone.Duel)
        {
            var others = OthersIn();
            if (others.Count == 1)
            {
                Fight(FireBattleKind.Duel, null, [Turn, others[0]], now);
                return;
            }

            Choose(FirePhase.Opponent, now);
            return;
        }

        var met = _cats
            .Select((cat, seat) => (cat, seat))
            .Where(c => c.seat != Turn && !c.cat.Out && c.cat.Stone == stone)
            .OrderByDescending(c => c.cat.Energy)
            .ThenBy(c => c.seat)
            .Select(c => (int?)c.seat)
            .FirstOrDefault();
        if (met is { } other)
        {
            Fight(FireBattleKind.Duel, null, [Turn, other], now);
            return;
        }

        if (kind == FireStone.All)
        {
            Choose(FirePhase.Element, now);
            return;
        }

        var element = kind switch
        {
            FireStone.Fire => Element.Fire,
            FireStone.Water => Element.Water,
            _ => Element.Snow,
        };
        Fight(FireBattleKind.Element, element, OthersIn(withMover: true), now);
    }

    private void Choose(FirePhase phase, DateTimeOffset now)
    {
        Phase = phase;
        Deadline = now + ToChoose(MoveWithin, ComputerChoosesAfter);
        Version++;
    }

    private void Fight(FireBattleKind kind, Element? element, IReadOnlyList<int> seats, DateTimeOffset now)
    {
        Phase = FirePhase.Battle;
        Battle = kind;
        BattleElement = element;
        _fighting.Clear();
        _fighting.AddRange(seats);
        Deadline = now + PickWithin;
        Version++;

        // The computer chooses its card at once, not knowing the others', unless it is rigged: then it waits for theirs.
        foreach (var computer in _fighting.Select(seat => _cats[seat]).Where(c => c.Computer && !Rigged))
        {
            computer.Picked = FireSenseiBrain.Card(this, computer, _random);
        }
    }

    // Rigged, once every other card of the battle is in: the computer plays a card that beats them all, which takes the
    // place of the lowest in its hand (its hand is never shown).
    private void AnswerIfRigged()
    {
        if (!Rigged || _fighting.Exists(seat => !_cats[seat].Computer && _cats[seat].Picked is null))
        {
            return;
        }

        foreach (var computer in _fighting.Select(seat => _cats[seat]).Where(c => c.Computer && c.Picked is null))
        {
            var (element, value) = FireSenseiBrain.Winning(this, computer, _random);
            var lowest = computer.Cards.IndexOf(computer.Cards.MinBy(c => c.Value) ?? computer.Cards[0]);
            var card = new DuelCard(_cards++, element, value, (CardColour)_random(6));
            computer.Cards[lowest] = card;
            computer.Picked = card;
        }
    }

    private void CallOffBattle()
    {
        foreach (var cat in _cats)
        {
            cat.Picked = null;
            cat.Late = false;
        }
    }

    private void Resolve(DateTimeOffset now)
    {
        if (_fighting.Exists(seat => _cats[seat].Picked is null))
        {
            return;
        }

        var scores = _fighting.ToDictionary(seat => seat, Score);
        var best = scores.Values.Max();
        List<int> winners = Battle == FireBattleKind.Duel ? DuelWinners() : [.. scores.Where(s => s.Value == best && best > 0).Select(s => s.Key)];
        var plays = new List<FirePlay>();
        var number = ++_battles;
        foreach (var seat in _fighting)
        {
            var cat = _cats[seat];
            var change = Battle == FireBattleKind.Element ? ElementChangeFor(cat, seat, winners) : ChangeFor(seat, winners);
            cat.Energy = Math.Clamp(cat.Energy + change, 0, StartEnergy);
            if (cat.Energy == 0)
            {
                cat.KnockedOutIn = number;
            }

            plays.Add(new FirePlay(seat, cat.Picked!, cat.Late, change, winners.Contains(seat)));
            cat.Cards.Remove(cat.Picked!);
            cat.Picked = null;
            cat.Late = false;
        }

        // Cats out in this battle go out in seat order (the later seat placed ahead).
        foreach (var cat in _cats.Where(c => c.KnockedOutIn == number))
        {
            cat.OutOrder = ++_outs;
        }

        LastBattle = new FireBattle(number, Battle ?? FireBattleKind.Element, BattleElement, _cats[Turn].Stone, plays);
        foreach (var cat in _cats.Where(c => !c.Out))
        {
            Refill(cat);
        }

        NextTurn(now);
    }

    // A duel: its winner gains a point and its loser loses one; equal cards change nothing.
    private static int ChangeFor(int seat, List<int> winners)
    {
        if (winners.Count == 0)
        {
            return 0;
        }

        return winners.Contains(seat) ? 1 : -1;
    }

    // An element's battle: nobody gains. The highest card of the element (or each of equal highest) keeps its energy and every
    // other cat loses a point, as does a cat holding no card of the element, whatever it played. With nobody winning (nobody
    // playing the element in time) a cat holding the element loses nothing.
    private int ElementChangeFor(FireCat cat, int seat, List<int> winners)
    {
        if (BattleElement is { } element && !Holds(cat, element))
        {
            return -1;
        }

        return winners.Count == 0 || winners.Contains(seat) ? 0 : -1;
    }

    // What a card counts for in an element's battle: its number if it is that element and played in time, else nothing.
    private int Score(int seat)
    {
        var cat = _cats[seat];
        return Battle == FireBattleKind.Element && (cat.Late || cat.Picked!.Element != BattleElement) ? 0 : cat.Picked!.Value;
    }

    // The duel's rules (Duel.cs, Compare): a card out of time loses, the element that beats the other wins, else the higher number.
    private List<int> DuelWinners()
    {
        var (a, b) = (_cats[_fighting[0]], _cats[_fighting[1]]);
        int compared;
        if (a.Late || b.Late)
        {
            compared = b.Late.CompareTo(a.Late);
        }
        else if (a.Picked!.Element != b.Picked!.Element)
        {
            compared = DuelCard.BeatenBy(a.Picked.Element) == b.Picked.Element ? 1 : -1;
        }
        else
        {
            compared = a.Picked.Value.CompareTo(b.Picked.Value);
        }

        return compared switch
        {
            > 0 => [_fighting[0]],
            < 0 => [_fighting[1]],
            _ => [],
        };
    }

    private void NextTurn(DateTimeOffset now)
    {
        Turns++;
        if (EndIfOneLeft(now))
        {
            return;
        }

        if (Turns >= Rounds * Seats)
        {
            var most = _cats.Where(c => !c.Out).Max(c => c.Energy);
            var leaders = _cats.Where(c => !c.Out && c.Energy == most).ToList();
            End(leaders.Count == 1 ? leaders[0].Id : null, now);
            return;
        }

        do
        {
            Turn = (Turn + 1) % _cats.Count;
        }
        while (_cats[Turn].Out);

        BeginTurn(now);
    }

    // The game ends once one cat at most is still in: it wins.
    private bool EndIfOneLeft(DateTimeOffset now)
    {
        var inGame = _cats.Where(c => !c.Out).ToList();
        if (inGame.Count > 1)
        {
            return false;
        }

        End(inGame.Count == 1 ? inGame[0].Id : null, now);
        return true;
    }

    private void End(Guid? winner, DateTimeOffset now)
    {
        State = FireStonesState.Over;
        Winner = winner;
        EndedAt = now;
        Battle = null;
        BattleElement = null;
        _fighting.Clear();
        CallOffBattle();
        Version++;
    }

    private void Refill(FireCat cat)
    {
        while (cat.Cards.Count < HandSize)
        {
            cat.Cards.Add(Draw(cat));
        }
    }

    // Rigged, the other cats' cards stop one short of the highest, so the computer always has one that beats them.
    private DuelCard Draw(FireCat cat)
    {
        var highest = Rigged && !cat.Computer ? Highest - 1 : Highest;
        var element = (Element)_random(3);
        var value = Lowest + _random(highest - Lowest + 1);
        var colour = (CardColour)_random(6);
        return new DuelCard(_cards++, element, value, colour);
    }
}
