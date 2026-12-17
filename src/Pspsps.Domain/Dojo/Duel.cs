namespace Pspsps.Domain.Dojo;

public enum DuelKind
{
    /// <summary>Two players at a mat.</summary>
    Mat,

    /// <summary>A practice student: plays sensibly, but one round in three plays any card.</summary>
    Practice,

    /// <summary>The Sensei, the last test before the black belt: plays sensibly, and about one round in three sees the card coming.</summary>
    Sensei,
}

/// <summary>A card played, what its number counted for, and whether it was chosen for a player out of time (it loses the round).</summary>
public sealed record Played(DuelCard Card, Element Element, int Value, bool Late = false);

/// <summary>A finished round: both cards, and who took it (null for neither).</summary>
public sealed record DuelRound(int Number, Played First, Played Second, Guid? Winner);

public sealed class Duelist
{
    private readonly List<DuelCard> _hand = [];
    private readonly List<DuelCard> _won = [];

    internal Duelist(Guid id, string name, bool computer)
    {
        Id = id;
        Name = name;
        Computer = computer;
    }

    public Guid Id { get; }

    public string Name { get; }

    public bool Computer { get; }

    public IReadOnlyList<DuelCard> Hand => _hand;

    public IReadOnlyList<DuelCard> Won => _won;

    public DuelCard? Picked { get; internal set; }

    /// <summary>Whether <see cref="Picked"/> was chosen for this player, out of time.</summary>
    internal bool Late { get; set; }

    /// <summary>What waits for this player's next card: numbers added to it, and an element barred from it.</summary>
    public int Bonus { get; internal set; }

    public Element? Barred { get; internal set; }

    internal List<DuelCard> Cards => _hand;

    internal List<DuelCard> Pile => _won;

    /// <summary>Whether <paramref name="card"/> may be played this round: a barred element only if there is nothing else.</summary>
    public bool May(DuelCard card) => card.Element != Barred || _hand.TrueForAll(c => c.Element == Barred);
}

/// <summary>
/// A duel of cards: each player holds five, both choose one in secret, and the cards are turned over together. Fire beats
/// leaf, leaf beats water, water beats fire; the same element goes to the higher number. The winner keeps their card, and
/// the first to hold three that make a set, in three different colours, wins: three of one element, or one of each.
/// A card chosen for a player out of time loses the round, and a duel at the mat left before its third round, or won in
/// less than <see cref="MatCountsAfter"/>, counts for nobody.
/// </summary>
public sealed class Duel
{
    public const int HandSize = 5;

    /// <summary>How long a round waits for a card before one is chosen for the player.</summary>
    public static TimeSpan PickWithin { get; } = TimeSpan.FromSeconds(20);

    /// <summary>The first round with the practice student waits longer: a first duel's words are read over it.</summary>
    public static TimeSpan FirstPracticePickWithin { get; } = TimeSpan.FromSeconds(60);

    /// <summary>A duel at the mat left before this round is called off: nobody wins it.</summary>
    public const int CountsFromRound = 3;

    /// <summary>How long a round waits past its time for a card already on its way (the clock shows whole seconds).</summary>
    public static TimeSpan Grace { get; } = TimeSpan.FromSeconds(1.5);

    /// <summary>A duel at the mat won sooner than this after it started counts for nobody: two cats can't farm belts.</summary>
    public static TimeSpan MatCountsAfter { get; } = TimeSpan.FromSeconds(25);

    /// <summary>The chance that a card drawn carries a power.</summary>
    internal const int PowerInHundred = 15;

    /// <summary>The numbers a card drawn may have: plain ones, and those of a card with a power.</summary>
    internal const int Lowest = 2;
    internal const int Highest = 10;
    internal const int PowerLowest = 9;
    internal const int PowerHighest = 12;

    /// <summary>How often the Student plays any card, and the Sensei sees the card coming.</summary>
    private const int StudentSlipsInHundred = 33;
    private const int SenseiSeesInHundred = 35;

    private readonly Func<int, int> _random;
    private readonly List<Duelist> _players = [];
    private bool _lowWins;
    private bool _change;
    private int _cards;

    /// <summary><paramref name="random"/> gives a number from 0 up to but not including its argument.</summary>
    public Duel(DuelKind kind, Func<int, int> random)
    {
        Kind = kind;
        _random = random;
    }

    public DuelKind Kind { get; }

    public IReadOnlyList<Duelist> Players => _players;

    public int Round { get; private set; } = 1;

    public DateTimeOffset Deadline { get; private set; }

    public DuelRound? LastRound { get; private set; }

    public Guid? Winner { get; private set; }

    /// <summary>When the duel started (its second player sat), and when it was won.</summary>
    public DateTimeOffset StartedAt { get; private set; }

    public DateTimeOffset? WonAt { get; private set; }

    /// <summary>Whether the win counts toward belts: at the mat only after <see cref="MatCountsAfter"/>.</summary>
    public bool Counts => WonAt is { } won && (Kind != DuelKind.Mat || won - StartedAt >= MatCountsAfter);

    /// <summary>The three cards that won.</summary>
    public IReadOnlyList<DuelCard> WinningSet { get; private set; } = [];

    public bool Started => _players.Count == 2;

    /// <summary>Whether the duel ended with nobody winning: someone left before <see cref="CountsFromRound"/>.</summary>
    public bool CalledOff { get; private set; }

    public bool Over => Winner is not null || CalledOff;

    /// <summary>The rules waiting for this round: equal elements to the lower number, and the circle run backwards.</summary>
    public bool LowWins => _lowWins;

    public bool Changed => _change;

    public int Version { get; private set; }

    public Duelist? Player(Guid id) => _players.Find(p => p.Id == id);

    /// <summary>Takes a place at the duel; the second one starts it.</summary>
    public void Join(Guid id, string name, DateTimeOffset now, bool computer = false)
    {
        if (Started || Player(id) is not null)
        {
            return;
        }

        var player = new Duelist(id, name, computer);
        _players.Add(player);
        Version++;
        if (!Started)
        {
            return;
        }

        foreach (var each in _players)
        {
            Refill(each);
        }

        StartedAt = now;
        Deadline = now + (Kind == DuelKind.Practice ? FirstPracticePickWithin : PickWithin);
    }

    /// <summary>Chooses the card with <paramref name="cardId"/>; when both have chosen, the round is played.</summary>
    public void Pick(Guid id, int cardId, DateTimeOffset now)
    {
        if (!Started || Over)
        {
            throw new DomainException("There's no round to play.");
        }

        var player = Player(id) ?? throw new DomainException("You're not in this duel.");
        if (player.Picked is not null)
        {
            throw new DomainException("You've chosen your card for this round.");
        }

        var card = player.Hand.FirstOrDefault(c => c.Id == cardId) ?? throw new DomainException("That card isn't in your hand.");
        if (!player.May(card))
        {
            throw new DomainException($"{card.Element} is blocked this round.");
        }

        player.Picked = card;
        Version++;
        var other = _players.First(p => p.Id != id);
        if (other.Computer && other.Picked is null)
        {
            other.Picked = ComputerCard(other, card);
        }

        Resolve(now);
    }

    /// <summary>
    /// Chooses the card as <see cref="Pick"/> does, unless the round's time and its grace ran out first: then the round is
    /// played without it (<see cref="Hurry"/>), and the card is not carried into the next.
    /// </summary>
    public void PickInTime(Guid id, int cardId, DateTimeOffset now)
    {
        if (!Hurry(now))
        {
            Pick(id, cardId, now);
        }
    }

    /// <summary>
    /// Chooses for whoever has not, once the round's time and its <see cref="Grace"/> are up: any card they may play, which
    /// loses the round (the computer is never late). Whether it played the round.
    /// </summary>
    public bool Hurry(DateTimeOffset now)
    {
        if (!Started || Over || now < Deadline + Grace)
        {
            return false;
        }

        foreach (var player in _players.Where(p => p.Picked is null))
        {
            player.Late = !player.Computer;
            player.Picked = player.Computer ? ComputerCard(player, null) : AnyCard(player);
        }

        Version++;
        Resolve(now);
        return true;
    }

    /// <summary>
    /// Leaving a duel going gives it to the other (the computer too), or calls a duel at the mat off before
    /// <see cref="CountsFromRound"/>.
    /// </summary>
    public void Leave(Guid id, DateTimeOffset now)
    {
        if (!Started)
        {
            _players.RemoveAll(p => p.Id == id);
            Version++;
            return;
        }

        if (!Over && Player(id) is not null)
        {
            if (Kind == DuelKind.Mat && Round < CountsFromRound)
            {
                CalledOff = true;
            }
            else
            {
                Winner = _players.First(p => p.Id != id).Id;
                WonAt = now;
            }

            Version++;
        }
    }

    /// <summary>Three cards of <paramref name="pile"/> that win, if there are: different colours, one element or all three.</summary>
    public static IReadOnlyList<DuelCard> SetIn(IReadOnlyList<DuelCard> pile)
    {
        for (var i = 0; i < pile.Count; i++)
        {
            for (var j = i + 1; j < pile.Count; j++)
            {
                for (var k = j + 1; k < pile.Count; k++)
                {
                    DuelCard[] three = [pile[i], pile[j], pile[k]];
                    var elements = three.Select(c => c.Element).Distinct().Count();
                    if (elements != 2 && three.Select(c => c.Colour).Distinct().Count() == 3)
                    {
                        return three;
                    }
                }
            }
        }

        return [];
    }

    /// <summary>
    /// The won card of <paramref name="pile"/> whose loss leaves the fewest cards that would finish a set (the latest of
    /// equals), or -1 for none.
    /// </summary>
    public static int Discarding(IReadOnlyList<DuelCard> pile)
    {
        var found = -1;
        var fewest = int.MaxValue;
        for (var i = 0; i < pile.Count; i++)
        {
            var left = pile.Where((_, j) => j != i).ToList();
            var finishing = Finishers(left);
            if (finishing <= fewest)
            {
                (found, fewest) = (i, finishing);
            }
        }

        return found;
    }

    /// <summary>How many of the eighteen kinds of card (an element in a colour) would finish a set with <paramref name="pile"/>.</summary>
    public static int Finishers(IReadOnlyList<DuelCard> pile) =>
        Enum.GetValues<Element>()
            .SelectMany(e => Enum.GetValues<CardColour>().Select(c => new DuelCard(-1, e, 0, c)))
            .Count(card => SetIn([.. pile, card]).Count > 0);

    /// <summary>Whether element <paramref name="a"/> beats <paramref name="b"/> this round, the circle backwards after a change.</summary>
    public bool Beats(Element a, Element b) => _change ? DuelCard.BeatenBy(b) == a : DuelCard.BeatenBy(a) == b;

    /// <summary>Which of two cards takes the round as it stands: above 0 the first, below the second, 0 neither.</summary>
    internal int Compare(Played a, Played b)
    {
        if (a.Late || b.Late)
        {
            return b.Late.CompareTo(a.Late);
        }

        if (a.Element != b.Element)
        {
            return Beats(a.Element, b.Element) ? 1 : -1;
        }

        return _lowWins ? b.Value.CompareTo(a.Value) : a.Value.CompareTo(b.Value);
    }

    private DuelCard AnyCard(Duelist player)
    {
        var may = player.Hand.Where(player.May).ToList();
        return may[_random(may.Count)];
    }

    // The Student slips now and then; the Sensei now and then sees the card coming (none when the player is out of time).
    private DuelCard ComputerCard(Duelist computer, DuelCard? coming)
    {
        if (Kind == DuelKind.Sensei && coming is not null && _random(100) < SenseiSeesInHundred)
        {
            return DuelBrain.Answer(this, computer, coming);
        }

        if (Kind == DuelKind.Practice && _random(100) < StudentSlipsInHundred)
        {
            return AnyCard(computer);
        }

        return DuelBrain.Sensible(this, computer);
    }

    private void Resolve(DateTimeOffset now)
    {
        if (_players.Exists(p => p.Picked is null))
        {
            return;
        }

        var (first, second) = (_players[0], _players[1]);
        var a = PlayedBy(first);
        var b = PlayedBy(second);
        var winner = Compare(a, b) switch { > 0 => first, < 0 => second, _ => null };
        LastRound = new DuelRound(Round, a, b, winner?.Id);

        // What waited for this round is used up before this round's winner sets up the next.
        _lowWins = _change = false;
        foreach (var player in _players)
        {
            player.Bonus = 0;
            player.Barred = null;
            player.Late = false;
            player.Cards.Remove(player.Picked!);
            player.Picked = null;
        }

        if (winner is not null)
        {
            var loser = winner == first ? second : first;
            var card = winner == first ? a.Card : b.Card;
            winner.Pile.Add(card);
            Use(card, winner, loser);
            var set = SetIn(winner.Won);
            if (set.Count > 0)
            {
                Winner = winner.Id;
                WonAt = now;
                WinningSet = set;
            }
        }

        foreach (var player in _players)
        {
            Refill(player);
        }

        Round++;
        Deadline = now + PickWithin;
        Version++;
    }

    private static Played PlayedBy(Duelist player)
    {
        var card = player.Picked!;
        return new Played(card, card.Element, card.Value + player.Bonus, player.Late);
    }

    private void Use(DuelCard card, Duelist winner, Duelist loser)
    {
        switch (card.Power)
        {
            case CardPower.Raise:
                winner.Bonus = 2;
                break;
            case CardPower.Lower:
                loser.Bonus = -2;
                break;
            case CardPower.LowWins:
                _lowWins = true;
                winner.Bonus = -2;
                break;
            case CardPower.Change:
                _change = true;
                winner.Bonus = 2;
                break;
            case CardPower.Block:
                loser.Barred = DuelCard.Beating(card.Element);
                break;
            case CardPower.Discard:
                var found = Discarding(loser.Won);
                if (found >= 0)
                {
                    loser.Pile.RemoveAt(found);
                }

                break;
            case CardPower.Wipe:
                loser.Pile.RemoveAll(c => c.Colour == card.Colour);
                break;
            default:
                break;
        }
    }

    private void Refill(Duelist player)
    {
        while (player.Cards.Count < HandSize)
        {
            player.Cards.Add(Draw());
        }
    }

    private DuelCard Draw()
    {
        var element = (Element)_random(3);
        var colour = (CardColour)_random(6);
        return _random(100) < PowerInHundred
            ? new DuelCard(_cards++, element, PowerLowest + _random(PowerHighest - PowerLowest + 1), colour, (CardPower)(1 + _random(7)))
            : new DuelCard(_cards++, element, Lowest + _random(Highest - Lowest + 1), colour);
    }
}
