namespace Pspsps.Domain.Dojo;

/// <summary>A card placed in a fort lane, and whether the clock placed it for its player (then it counts nothing).</summary>
public sealed record FortCard(DuelCard Card, int Lane, bool Late = false);

/// <summary>A round revealed: the card each player placed, the first player's and the second's.</summary>
public sealed record FortsRound(int Number, FortCard First, FortCard Second);

/// <summary>One player at Snow Forts: the cards still in hand and those placed in the lanes.</summary>
public sealed class FortsSide
{
    private readonly List<DuelCard> _hand = [];
    private readonly List<FortCard> _placed = [];

    internal FortsSide(Guid id, string name, bool computer)
    {
        Id = id;
        Name = name;
        Computer = computer;
    }

    public Guid Id { get; }

    public string Name { get; }

    public bool Computer { get; }

    public IReadOnlyList<DuelCard> Hand => _hand;

    /// <summary>The cards revealed in the lanes, in the order placed.</summary>
    public IReadOnlyList<FortCard> Placed => _placed;

    /// <summary>The card chosen this round, not yet revealed: told to nobody but its player.</summary>
    public FortCard? Choice { get; internal set; }

    /// <summary>How many of the cards placed the player chose themselves (not the clock).</summary>
    public int PlacedThemselves => _placed.Count(c => !c.Late);

    internal List<DuelCard> Cards => _hand;

    internal List<FortCard> Lanes => _placed;

    /// <summary>The cards of this player's in <paramref name="lane"/>.</summary>
    public IEnumerable<FortCard> In(int lane) => _placed.Where(c => c.Lane == lane);

    /// <summary>Whether <paramref name="lane"/> has room for another of this player's cards.</summary>
    public bool HasRoom(int lane) => lane is >= 0 and < SnowForts.Lanes && In(lane).Count() < SnowForts.LaneHolds;

    /// <summary>The lane's strength for this player: its numbers, and <see cref="SnowForts.BannerBonus"/> more for each card of the lane's banner.</summary>
    public int Strength(int lane) => In(lane).Sum(c => SnowForts.Worth(c.Card, lane, c.Late));

    public int TotalStrength => Enumerable.Range(0, SnowForts.Lanes).Sum(Strength);
}

/// <summary>How a game of Snow Forts ended for one player.</summary>
public enum FortsOutcome
{
    /// <summary>Not over yet, or the player isn't in it.</summary>
    None,
    Won,
    Drawn,
    Lost,
}

/// <summary>
/// Snow Forts, the Snow Dojo's game of cards: three fort lanes fly the banners of fire, water and leaf. Each player holds
/// six cards and no more come: in each of six rounds both place one card in secret in a lane (three of theirs at most in a
/// lane), and then both are turned over. A lane's strength for a player is the sum of their numbers there, and
/// <see cref="BannerBonus"/> more for each of their cards of the lane's element. After the sixth round the player who wins
/// two lanes wins; if that is level, the bigger strength over all lanes; else it is a draw. A card the clock places for a
/// player out of time is their best, and it counts nothing. The computer chooses its card at the start of each round,
/// from what is on the table, before any card of the round is placed: it never sees the other's.
/// </summary>
public sealed class SnowForts
{
    public const int HandSize = 6;
    public const int Rounds = HandSize;
    public const int Lanes = 3;

    /// <summary>The most cards a player may place in one lane.</summary>
    public const int LaneHolds = 3;

    /// <summary>What a card adds in a lane flying its element's banner, over its number.</summary>
    public const int BannerBonus = 4;

    /// <summary>The numbers a card may have.</summary>
    public const int Lowest = 2;
    public const int Highest = 10;

    /// <summary>The wins at Snow Forts from which the computer plays at each level after the first.</summary>
    public const int SecondLevelAt = 10;
    public const int ThirdLevelAt = 25;

    /// <summary>The element of each lane's banner, left to right.</summary>
    public static IReadOnlyList<Element> Banners { get; } = [Element.Fire, Element.Water, Element.Leaf];

    /// <summary>How long a round waits for a card before the clock places one.</summary>
    public static TimeSpan PickWithin { get; } = TimeSpan.FromSeconds(20);

    /// <summary>The least time between two games started: a page can't start games as fast as it can ask.</summary>
    public static TimeSpan StartsEvery { get; } = TimeSpan.FromSeconds(2);

    /// <summary>How long after leaving a game before its end the player waits for the next: the fort is being rebuilt.</summary>
    public static TimeSpan RebuildFor { get; } = TimeSpan.FromSeconds(20);

    /// <summary>How long a round waits past its time for a card already on its way (the clock shows whole seconds).</summary>
    public static TimeSpan Grace { get; } = TimeSpan.FromSeconds(1.5);

    private readonly Func<int, int> _random;
    private readonly List<FortsSide> _players = [];
    private int _cards;

    /// <summary>
    /// A game against the computer at <paramref name="level"/> (1 to 3); <paramref name="random"/> gives a number from 0 up
    /// to but not including its argument.
    /// </summary>
    public SnowForts(int level, Func<int, int> random)
    {
        Level = Math.Clamp(level, 1, 3);
        _random = random;
    }

    public int Level { get; }

    public IReadOnlyList<FortsSide> Players => _players;

    public int Round { get; private set; } = 1;

    public DateTimeOffset Deadline { get; private set; }

    public FortsRound? LastRound { get; private set; }

    public DateTimeOffset StartedAt { get; private set; }

    public DateTimeOffset? EndedAt { get; private set; }

    public bool Started => _players.Count == 2;

    /// <summary>Whether a player left before the end: the other wins, and the leaver is paid nothing.</summary>
    public bool Forfeited { get; private set; }

    public bool Over => EndedAt is not null;

    /// <summary>The winner once over, or null for a draw.</summary>
    public Guid? Winner { get; private set; }

    public int Version { get; private set; }

    /// <summary>The level the computer plays at for a player with <paramref name="wins"/> at Snow Forts.</summary>
    public static int LevelFor(int wins) => wins >= ThirdLevelAt ? 3 : wins >= SecondLevelAt ? 2 : 1;

    /// <summary>The wins that bring the next level, or null at the last.</summary>
    public static int? NextLevelAt(int wins) => wins >= ThirdLevelAt ? null : wins >= SecondLevelAt ? ThirdLevelAt : SecondLevelAt;

    /// <summary>What <paramref name="card"/> adds in <paramref name="lane"/>: its number, more under its own banner, nothing if late.</summary>
    public static int Worth(DuelCard card, int lane, bool late = false) =>
        late ? 0 : card.Value + (Banners[lane] == card.Element ? BannerBonus : 0);

    public FortsSide? Player(Guid id) => _players.Find(p => p.Id == id);

    /// <summary>The other player of <paramref name="id"/>'s.</summary>
    public FortsSide Opponent(Guid id) => _players.First(p => p.Id != id);

    public FortsOutcome OutcomeFor(Guid id) =>
        !Over || Player(id) is null ? FortsOutcome.None
        : Winner is null ? FortsOutcome.Drawn
        : Winner == id ? FortsOutcome.Won
        : FortsOutcome.Lost;

    /// <summary>Takes a place; the second starts the game, dealing six cards each.</summary>
    public void Join(Guid id, string name, DateTimeOffset now, bool computer = false)
    {
        if (Started || Player(id) is not null)
        {
            return;
        }

        _players.Add(new FortsSide(id, name, computer));
        Version++;
        if (!Started)
        {
            return;
        }

        foreach (var player in _players)
        {
            while (player.Cards.Count < HandSize)
            {
                player.Cards.Add(Draw());
            }
        }

        StartedAt = now;
        Deadline = now + PickWithin;
        ComputerChooses();
    }

    /// <summary>Places the card with <paramref name="cardId"/> in <paramref name="lane"/> (0 to 2), in secret; when both have, they are revealed.</summary>
    public void Place(Guid id, int cardId, int lane, DateTimeOffset now)
    {
        if (!Started || Over)
        {
            throw new DomainException("There's no round to play.");
        }

        var player = Player(id) ?? throw new DomainException("You're not in this game.");
        if (player.Choice is not null)
        {
            throw new DomainException("You've placed your card for this round.");
        }

        var card = player.Hand.FirstOrDefault(c => c.Id == cardId) ?? throw new DomainException("That card isn't in your hand.");
        if (!player.HasRoom(lane))
        {
            throw new DomainException(lane is >= 0 and < Lanes ? "That fort holds three of your cards already." : "There's no such fort.");
        }

        player.Choice = new FortCard(card, lane);
        Version++;
        Reveal(now);
    }

    /// <summary>
    /// Places the card as <see cref="Place"/> does, unless the round's time and its grace ran out first: then the clock
    /// places for the player (<see cref="Hurry"/>), and this card stays in hand for the next round.
    /// </summary>
    public void PlaceInTime(Guid id, int cardId, int lane, DateTimeOffset now)
    {
        if (!Hurry(now))
        {
            Place(id, cardId, lane, now);
        }
    }

    /// <summary>
    /// Once the round's time and its <see cref="Grace"/> are up, places for whoever has not, never to their good: their
    /// best card (the highest number), which counts nothing, in the lane where they have the fewest cards. Whether it
    /// played the round.
    /// </summary>
    public bool Hurry(DateTimeOffset now)
    {
        if (!Started || Over || now < Deadline + Grace)
        {
            return false;
        }

        foreach (var player in _players.Where(p => p.Choice is null))
        {
            player.Choice = Spent(player);
        }

        Version++;
        Reveal(now);
        return true;
    }

    /// <summary>Leaving a game going gives it to the other (the computer too): a forfeit, paid nothing.</summary>
    public void Leave(Guid id, DateTimeOffset now)
    {
        if (!Started)
        {
            _players.RemoveAll(p => p.Id == id);
            Version++;
            return;
        }

        if (Over || Player(id) is null)
        {
            return;
        }

        Forfeited = true;
        Winner = Opponent(id).Id;
        EndedAt = now;
        Version++;
    }

    /// <summary>The late card the clock places for <paramref name="player"/>: their best card, in the open lane where they have the fewest.</summary>
    internal static FortCard Spent(FortsSide player)
    {
        var best = player.Hand.OrderByDescending(c => c.Value).ThenBy(c => c.Id).First();
        var lane = Enumerable.Range(0, Lanes).Where(player.HasRoom).OrderBy(l => player.In(l).Count()).First();
        return new FortCard(best, lane, Late: true);
    }

    // The computer chooses at the start of each round, from what is on the table: before any card of the round is placed.
    private void ComputerChooses()
    {
        foreach (var player in _players.Where(p => p.Computer && p.Choice is null))
        {
            var (card, lane) = FortsBrain.Computer(this, player, Level, _random);
            player.Choice = new FortCard(card, lane);
        }
    }

    private void Reveal(DateTimeOffset now)
    {
        if (_players.Exists(p => p.Choice is null))
        {
            return;
        }

        var (first, second) = (_players[0], _players[1]);
        LastRound = new FortsRound(Round, first.Choice!, second.Choice!);
        foreach (var player in _players)
        {
            var choice = player.Choice!;
            player.Cards.Remove(choice.Card);
            player.Lanes.Add(choice);
            player.Choice = null;
        }

        Version++;
        if (Round == Rounds)
        {
            Winner = Judge(first, second);
            EndedAt = now;
            return;
        }

        Round++;
        Deadline = now + PickWithin;
        ComputerChooses();
    }

    /// <summary>Who wins with these lanes: whoever won two (a lane level is won by neither), else the bigger strength over all, else nobody.</summary>
    public static Guid? Judge(FortsSide first, FortsSide second)
    {
        var lanes = Enumerable.Range(0, Lanes).Select(l => first.Strength(l).CompareTo(second.Strength(l))).ToList();
        if (lanes.Count(c => c > 0) >= 2)
        {
            return first.Id;
        }

        if (lanes.Count(c => c < 0) >= 2)
        {
            return second.Id;
        }

        var total = first.TotalStrength.CompareTo(second.TotalStrength);
        return total switch { > 0 => first.Id, < 0 => second.Id, _ => null };
    }

    private DuelCard Draw()
    {
        var element = (Element)_random(3);
        var colour = (CardColour)_random(6);
        return new DuelCard(_cards++, element, Lowest + _random(Highest - Lowest + 1), colour);
    }
}
