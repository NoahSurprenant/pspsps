namespace Pspsps.Domain.Dojo;

public enum DuelKind
{
    /// <summary>Two players at a mat.</summary>
    Mat,

    /// <summary>A practice student who plays fairly.</summary>
    Practice,

    /// <summary>The Sensei, who cannot be beaten by anyone without the black belt.</summary>
    Sensei,
}

/// <summary>A card played, and what its number counted for.</summary>
public sealed record Played(DuelCard Card, Element Element, int Value);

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
/// </summary>
public sealed class Duel
{
    public const int HandSize = 5;

    /// <summary>How long a round waits for a card before one is chosen for the player.</summary>
    public static TimeSpan PickWithin { get; } = TimeSpan.FromSeconds(20);

    /// <summary>The chance that a card drawn carries a power.</summary>
    private const int PowerInHundred = 15;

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

    /// <summary>The three cards that won.</summary>
    public IReadOnlyList<DuelCard> WinningSet { get; private set; } = [];

    public bool Started => _players.Count == 2;

    public bool Over => Winner is not null;

    /// <summary>The rules waiting for this round: equal elements to the lower number, and the elements changed.</summary>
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

        Deadline = now + PickWithin;
    }

    /// <summary>
    /// Chooses the card with <paramref name="cardId"/>; when both have chosen, the round is played.
    /// <paramref name="senseiUnbeatable"/> has a computer opponent that is the Sensei answer with a card that wins.
    /// </summary>
    public void Pick(Guid id, int cardId, DateTimeOffset now, bool senseiUnbeatable = false)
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
            other.Picked = Kind == DuelKind.Sensei && senseiUnbeatable ? Answer(other, player, card) : AnyCard(other);
        }

        Resolve(now);
    }

    /// <summary>Chooses for whoever has not, once the round's time is up.</summary>
    public void Hurry(DateTimeOffset now)
    {
        if (!Started || Over || now < Deadline)
        {
            return;
        }

        foreach (var player in _players.Where(p => p.Picked is null))
        {
            player.Picked = AnyCard(player);
        }

        Version++;
        Resolve(now);
    }

    /// <summary>Leaving a duel going gives it to the other.</summary>
    public void Leave(Guid id)
    {
        if (!Started)
        {
            _players.RemoveAll(p => p.Id == id);
            Version++;
            return;
        }

        if (!Over && Player(id) is not null)
        {
            Winner = _players.First(p => p.Id != id).Id;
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

    private DuelCard AnyCard(Duelist player)
    {
        var may = player.Hand.Where(player.May).ToList();
        return may[_random(may.Count)];
    }

    // The Sensei sees the card coming: the strongest of his that beats it, or the best he has.
    private DuelCard Answer(Duelist sensei, Duelist challenger, DuelCard card)
    {
        var winning = _cards++;
        var element = Enum.GetValues<Element>().First(e => DuelCard.BeatenBy(e) == Turned(card.Element));
        var played = _change ? Enum.GetValues<Element>().First(e => Turned(e) == element) : element;
        var answer = new DuelCard(
            1000 + winning, played, Math.Min(12, card.Value + challenger.Bonus + 2), (CardColour)(sensei.Won.Count % 6));
        sensei.Cards[0] = answer;
        return answer;
    }

    private Element Turned(Element element) => _change ? DuelCard.BeatenBy(element) : element;

    private void Resolve(DateTimeOffset now)
    {
        if (_players.Exists(p => p.Picked is null))
        {
            return;
        }

        var (first, second) = (_players[0], _players[1]);
        var a = new Played(first.Picked!, Turned(first.Picked!.Element), first.Picked!.Value + first.Bonus);
        var b = new Played(second.Picked!, Turned(second.Picked!.Element), second.Picked!.Value + second.Bonus);
        var winner = Compare(a, b) switch { > 0 => first, < 0 => second, _ => null };
        LastRound = new DuelRound(Round, a, b, winner?.Id);

        // What waited for this round is used up before this round's winner sets up the next.
        _lowWins = _change = false;
        foreach (var player in _players)
        {
            player.Bonus = 0;
            player.Barred = null;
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

    private int Compare(Played a, Played b)
    {
        if (a.Element != b.Element)
        {
            return DuelCard.BeatenBy(a.Element) == b.Element ? 1 : -1;
        }

        return _lowWins ? b.Value.CompareTo(a.Value) : a.Value.CompareTo(b.Value);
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
                break;
            case CardPower.Change:
                _change = true;
                break;
            case CardPower.Block:
                loser.Barred = DuelCard.BeatenBy(card.Element);
                break;
            case CardPower.Discard:
                var found = loser.Pile.FindIndex(c => c.Element == DuelCard.BeatenBy(card.Element));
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
            ? new DuelCard(_cards++, element, 9 + _random(4), colour, (CardPower)(1 + _random(7)))
            : new DuelCard(_cards++, element, 2 + _random(9), colour);
    }
}
