namespace Pspsps.Domain.Dojo;

/// <summary>What a stone of the ring is: a quiet stone, or one of the duel's three elements.</summary>
public enum FireStone
{
    /// <summary>Nothing happens on it, unless another cat stands there.</summary>
    Quiet,
    Fire,
    Water,
    Snow,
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
    /// <summary>The cat whose turn it is chooses which of the two stones its spin reaches to move to.</summary>
    Move,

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

    internal FireCat(Guid id, string name)
    {
        Id = id;
        Name = name;
    }

    public Guid Id { get; }

    public string Name { get; }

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

    internal List<DuelCard> Cards => _hand;
}

/// <summary>A card played in a battle: by whom (their seat), whether it was played for them out of time, and the energy it won or lost them.</summary>
public sealed record FirePlay(int Seat, DuelCard Card, bool Late, int Change);

/// <summary>A finished battle: what started it, on which stone, the cards played and what each won or lost.</summary>
public sealed record FireBattle(int Number, FireBattleKind Kind, Element? Element, int Stone, IReadOnlyList<FirePlay> Plays);

/// <summary>
/// Fire Stones, the fire dojo's game for two to four cats (no computer players): a ring of <see cref="StoneCount"/> stones,
/// every fourth one quiet and the three between them fire, water and snow. Each cat starts on its own stone with
/// <see cref="StartEnergy"/> energy and a hand of <see cref="HandSize"/> cards (an element and a number, as at the Dojo's
/// duels, without powers). On its turn a cat is given a spin from 1 to 6 and moves that many stones either way round. Landing on
/// another cat, the two duel: fire beats snow, snow beats water, water beats fire, the same element goes to the higher number.
/// Landing on an element's stone, every cat still in plays a card in secret, only cards of that element count, and the highest
/// wins. A battle's winner gains a point of energy (never above the start), every loser loses one, and a cat with none left is
/// out. The last cat with energy wins; after <see cref="Rounds"/> turns each, the one with the most (a tie wins nobody).
/// </summary>
public sealed class FireStones
{
    public const int StoneCount = 16;
    public const int StartEnergy = 6;
    public const int HandSize = 5;
    public const int LowestSpin = 1;
    public const int HighestSpin = 6;
    public const int MinSeats = 2;
    public const int MaxSeats = 4;

    /// <summary>How many turns each seat has at most before the game ends on energy.</summary>
    public const int Rounds = 8;

    /// <summary>The numbers a card drawn may have.</summary>
    internal const int Lowest = 2;
    internal const int Highest = 12;

    /// <summary>How long a turn waits for its move before the cat is moved forward for it.</summary>
    public static TimeSpan MoveWithin { get; } = TimeSpan.FromSeconds(15);

    /// <summary>How long a battle waits for cards before one is played for each cat out of time (which loses).</summary>
    public static TimeSpan PickWithin { get; } = TimeSpan.FromSeconds(20);

    /// <summary>How long past its time a move or card already on its way still counts (the clock shows whole seconds).</summary>
    public static TimeSpan Grace { get; } = TimeSpan.FromSeconds(1.5);

    /// <summary>A game won sooner than this after it started counts for nobody: cats can't farm wins.</summary>
    public static TimeSpan CountsAfter { get; } = TimeSpan.FromSeconds(60);

    private readonly Func<int, int> _random;
    private readonly Func<int> _spin;
    private readonly List<FireCat> _cats = [];
    private readonly List<int> _fighting = [];
    private int _cards;
    private int _battles;

    /// <param name="seats">How many cats the table seats: the game starts when all are taken.</param>
    /// <param name="random">A number from 0 up to but not including its argument: the cards drawn, and those played for a cat out of time.</param>
    /// <param name="spins">Each turn's spin, from <see cref="LowestSpin"/> to <see cref="HighestSpin"/>; by default drawn with <paramref name="random"/>.</param>
    public FireStones(int seats, Func<int, int> random, Func<int>? spins = null)
    {
        if (seats is < MinSeats or > MaxSeats)
        {
            throw new DomainException($"A table seats {MinSeats} to {MaxSeats} cats.");
        }

        Seats = seats;
        _random = random;
        _spin = spins ?? (() => LowestSpin + random(HighestSpin - LowestSpin + 1));
    }

    public int Seats { get; }

    /// <summary>The cats at the table, in their seats' order.</summary>
    public IReadOnlyList<FireCat> Cats => _cats;

    public FireStonesState State { get; private set; }

    public FirePhase Phase { get; private set; }

    /// <summary>The seat whose turn it is.</summary>
    public int Turn { get; private set; }

    /// <summary>How many stones the cat whose turn it is moves, either way round.</summary>
    public int Spin { get; private set; }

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

    /// <summary>Grows with every change.</summary>
    public int Version { get; private set; }

    public FireCat? Cat(Guid id) => _cats.Find(c => c.Id == id);

    public int SeatOf(Guid id) => _cats.FindIndex(c => c.Id == id);

    /// <summary>What the stone numbered <paramref name="stone"/> is: quiet, then fire, water and snow, round and round.</summary>
    public static FireStone KindOf(int stone) => (FireStone)(((stone % StoneCount) + StoneCount) % StoneCount % 4);

    /// <summary>The stone the cat in <paramref name="seat"/> starts on: the seats spread evenly round the ring.</summary>
    public int StartOf(int seat) => seat * StoneCount / Seats;

    /// <summary>The two stones the cat whose turn it is may move to: <see cref="Spin"/> stones on round the ring, and as many back.</summary>
    public IReadOnlyList<int> Choices =>
        State == FireStonesState.Playing && Phase == FirePhase.Move
            ? [Round(_cats[Turn].Stone + Spin), Round(_cats[Turn].Stone - Spin)]
            : [];

    /// <summary>Takes a seat while one is free; the last seat taken starts the game. A cat seated already, or at a full table, is left as it is.</summary>
    public void Join(Guid id, string name, DateTimeOffset now)
    {
        if (State != FireStonesState.Waiting || Cat(id) is not null)
        {
            return;
        }

        _cats.Add(new FireCat(id, name));
        Version++;
        if (_cats.Count == Seats)
        {
            Start(now);
        }
    }

    /// <summary>Moves the cat whose turn it is to <paramref name="stone"/>, one of the two its spin reaches (<see cref="Choices"/>), and plays out where it lands.</summary>
    public void Move(Guid id, int stone, DateTimeOffset now)
    {
        if (State != FireStonesState.Playing || Phase != FirePhase.Move)
        {
            throw new DomainException("It's no time to move.");
        }

        if (SeatOf(id) != Turn)
        {
            throw new DomainException("It's not your turn.");
        }

        if (!Choices.Contains(stone))
        {
            throw new DomainException($"Your spin of {Spin} doesn't reach that stone.");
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

    /// <summary>Chooses the card with <paramref name="cardId"/> for the battle going; the last card in plays the battle out.</summary>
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

        cat.Picked = cat.Hand.FirstOrDefault(c => c.Id == cardId) ?? throw new DomainException("That card isn't in your hand.");
        Version++;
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
    /// Once the time and its <see cref="Grace"/> are up: moves the cat whose turn it is forward round the ring, or plays any
    /// card for each cat in the battle that has not chosen, which loses. Whether it did.
    /// </summary>
    public bool Hurry(DateTimeOffset now)
    {
        if (State != FireStonesState.Playing || now < Deadline + Grace)
        {
            return false;
        }

        if (Phase == FirePhase.Move)
        {
            Land(Choices[0], now);
            return true;
        }

        foreach (var cat in _fighting.Select(seat => _cats[seat]).Where(c => c.Picked is null))
        {
            cat.Late = true;
            cat.Picked = cat.Hand[_random(cat.Hand.Count)];
        }

        Version++;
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

        if (Phase == FirePhase.Move && seat == Turn)
        {
            NextTurn(now);
            return;
        }

        EndIfOneLeft(now);
    }

    private static int Round(int stone) => ((stone % StoneCount) + StoneCount) % StoneCount;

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
        Phase = FirePhase.Move;
        Battle = null;
        BattleElement = null;
        _fighting.Clear();
        Spin = Math.Clamp(_spin(), LowestSpin, HighestSpin);
        Deadline = now + MoveWithin;
        Version++;
    }

    // The cat whose turn it is lands on <stone>: a duel with a cat there (the one with the most energy, the first seated of
    // equals), else a battle of the stone's element for every cat still in, else nothing and the turn passes.
    private void Land(int stone, DateTimeOffset now)
    {
        var mover = _cats[Turn];
        mover.Stone = stone;
        Version++;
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

        var kind = KindOf(stone);
        if (kind != FireStone.Quiet)
        {
            var element = kind switch
            {
                FireStone.Fire => Element.Fire,
                FireStone.Water => Element.Water,
                _ => Element.Snow,
            };
            Fight(FireBattleKind.Element, element, [.. Enumerable.Range(0, _cats.Count).Where(seat => !_cats[seat].Out)], now);
            return;
        }

        NextTurn(now);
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
        foreach (var seat in _fighting)
        {
            var cat = _cats[seat];
            var change = ChangeFor(seat, winners);
            cat.Energy = Math.Clamp(cat.Energy + change, 0, StartEnergy);
            plays.Add(new FirePlay(seat, cat.Picked!, cat.Late, change));
            cat.Cards.Remove(cat.Picked!);
            cat.Picked = null;
            cat.Late = false;
        }

        LastBattle = new FireBattle(++_battles, Battle ?? FireBattleKind.Element, BattleElement, _cats[Turn].Stone, plays);
        foreach (var cat in _cats.Where(c => !c.Out))
        {
            Refill(cat);
        }

        NextTurn(now);
    }

    // A battle with nobody winning (equal cards, nobody holding the element) costs nobody anything.
    private static int ChangeFor(int seat, List<int> winners)
    {
        if (winners.Count == 0)
        {
            return 0;
        }

        return winners.Contains(seat) ? 1 : -1;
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
            cat.Cards.Add(Draw());
        }
    }

    private DuelCard Draw()
    {
        var element = (Element)_random(3);
        var value = Lowest + _random(Highest - Lowest + 1);
        var colour = (CardColour)_random(6);
        return new DuelCard(_cards++, element, value, colour);
    }
}
