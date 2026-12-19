namespace Pspsps.Domain.Dojo;

/// <summary>
/// How the Sensei plays Fire Stones (<see cref="FireCat.Computer"/>), by a few fixed rules. His habit: his snow cards he
/// plays low, his fire cards high (and his water high, as anyone would). He moves to the stone where the card he would
/// play counts most; on the all-elements stone he chooses that element; in a duel he plays an element he holds, chosen at
/// random, by his habit. Rigged (<see cref="FireStones.Rigged"/>), he always has a card that beats every other in the battle.
/// </summary>
public static class FireSenseiBrain
{
    /// <summary>What a duel, on a card-duel stone or another cat's, is worth to him: about an even chance.</summary>
    internal const int DuelWorth = 6;

    /// <summary>What a battle of an element he holds none of is worth to him: a point lost whatever he plays.</summary>
    internal const int LackingWorth = -5;

    /// <summary>The lowest number of the high cards he plays of fire and water, rigged.</summary>
    private const int HighFrom = 8;

    /// <summary>The lowest number of the water cards he plays in a duel, rigged: from the middle up.</summary>
    private const int MiddleFrom = 6;

    /// <summary>The highest number of the low snow cards he plays in a duel, rigged.</summary>
    private const int LowTo = 5;

    /// <summary>The card of <paramref name="element"/> his habit plays from <paramref name="me"/>'s hand: the lowest snow card, the highest fire or water card; none when he holds none of it.</summary>
    public static DuelCard? Habit(FireCat me, Element element)
    {
        ArgumentNullException.ThrowIfNull(me);
        var held = me.Hand.Where(card => card.Element == element).ToList();
        if (held.Count == 0)
        {
            return null;
        }

        return element == Element.Snow ? held.MinBy(card => card.Value) : held.MaxBy(card => card.Value);
    }

    /// <summary>What a battle of <paramref name="element"/> is worth to him: the number of the card his habit plays in it, or <see cref="LackingWorth"/>.</summary>
    public static int Worth(FireCat me, Element element) => Habit(me, element)?.Value ?? LackingWorth;

    /// <summary>
    /// What landing on <paramref name="stone"/> is worth to him: a duel (a card-duel stone, or another cat still in there)
    /// <see cref="DuelWorth"/>, an element's stone that element's worth, the all-elements stone the best element's.
    /// </summary>
    public static int Worth(FireStones game, FireCat me, int stone)
    {
        ArgumentNullException.ThrowIfNull(game);
        ArgumentNullException.ThrowIfNull(me);
        var kind = FireStones.KindOf(stone);
        if (kind == FireStone.Duel || game.Cats.Any(cat => cat != me && !cat.Out && cat.Stone == stone))
        {
            return DuelWorth;
        }

        return kind switch
        {
            FireStone.Fire => Worth(me, Element.Fire),
            FireStone.Water => Worth(me, Element.Water),
            FireStone.Snow => Worth(me, Element.Snow),
            _ => Enum.GetValues<Element>().Max(element => Worth(me, element)),
        };
    }

    /// <summary>Which of the two stones his number reaches (<see cref="FireStones.Choices"/>) he moves to: the one worth more to him, on round the ring of equals.</summary>
    public static int Way(FireStones game, FireCat me)
    {
        ArgumentNullException.ThrowIfNull(game);
        var choices = game.Choices;
        return Worth(game, me, choices[1]) > Worth(game, me, choices[0]) ? choices[1] : choices[0];
    }

    /// <summary>The element he chooses on the all-elements stone: the one worth most to him, fire then water then snow of equals.</summary>
    public static Element ElementFor(FireStones game, FireCat me)
    {
        ArgumentNullException.ThrowIfNull(game);
        return Enum.GetValues<Element>().OrderByDescending(element => Worth(me, element)).First();
    }

    /// <summary>The cat he duels from a card-duel stone (<see cref="FireStones.Opponents"/>): the one with the least energy, the first seated of equals.</summary>
    public static int Opponent(FireStones game)
    {
        ArgumentNullException.ThrowIfNull(game);
        return game.Opponents.OrderBy(seat => game.Cats[seat].Energy).First();
    }

    /// <summary>
    /// The card he plays in the battle going, not knowing the others': in an element's battle the card his habit plays of
    /// it, or his lowest card when he holds none; in a duel, an element he holds chosen with <paramref name="random"/>, by
    /// his habit.
    /// </summary>
    public static DuelCard Card(FireStones game, FireCat me, Func<int, int> random)
    {
        ArgumentNullException.ThrowIfNull(game);
        ArgumentNullException.ThrowIfNull(me);
        ArgumentNullException.ThrowIfNull(random);
        if (game.Battle == FireBattleKind.Element && game.BattleElement is { } element)
        {
            return Habit(me, element) ?? me.Hand.MinBy(card => card.Value) ?? me.Hand[0];
        }

        var held = Enum.GetValues<Element>().Where(e => me.Hand.Any(card => card.Element == e)).ToList();
        return Habit(me, held[random(held.Count)]) ?? me.Hand[0];
    }

    /// <summary>
    /// Rigged, the card (element and number) he answers the battle's other cards with, every one of them in: one that
    /// beats them all, by his habit. In a duel, the element that beats theirs (a fire card high, a water card from the
    /// middle up, a snow card low); in an element's battle, that element, higher than the best of theirs: a snow card just
    /// higher, a fire or water card high.
    /// </summary>
    public static (Element Element, int Value) Winning(FireStones game, FireCat me, Func<int, int> random)
    {
        ArgumentNullException.ThrowIfNull(game);
        ArgumentNullException.ThrowIfNull(random);
        var theirs = game.Fighting.Select(seat => game.Cats[seat]).Where(cat => cat != me && cat.Picked is not null).ToList();
        if (game.Battle == FireBattleKind.Element && game.BattleElement is { } element)
        {
            // A card of another element, or one played out of time, counts for nothing.
            var best = theirs.Where(cat => cat.Picked?.Element == element && !cat.Late).Select(cat => cat.Picked?.Value ?? 0).DefaultIfEmpty(0).Max();
            var least = Math.Max(FireStones.Lowest, best + 1);
            var value = element == Element.Snow ? least : Math.Max(least, HighFrom + random(FireStones.Highest - HighFrom + 1));
            return (element, Math.Min(FireStones.Highest, value));
        }

        var against = theirs.FirstOrDefault()?.Picked?.Element ?? Element.Fire;
        var beating = DuelCard.Beating(against);
        return beating switch
        {
            Element.Fire => (beating, HighFrom + random(FireStones.Highest - HighFrom + 1)),
            Element.Water => (beating, MiddleFrom + random(FireStones.Highest - MiddleFrom + 1)),
            _ => (beating, FireStones.Lowest + random(LowTo - FireStones.Lowest + 1)),
        };
    }
}
