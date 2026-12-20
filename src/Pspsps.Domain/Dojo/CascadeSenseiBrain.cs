namespace Pspsps.Domain.Dojo;

/// <summary>A step of a cat at Cascade Run: a move onto the stone at a row and column, or the throw of a card at it.</summary>
/// <param name="CardId">The card thrown; none for a move.</param>
public sealed record CascadeChoice(int Row, int Column, int? CardId = null);

/// <summary>
/// How the Sensei races at Cascade Run (<see cref="CascadeCat.Computer"/>), by a few fixed rules, one step at a time: onto a
/// clear stone ahead of him if there is one (straight ahead, else the one nearer the middle of the river, else the other);
/// else a card that clears a stone ahead, in that order, the one soonest gone that does; else a power card, when a stone
/// ahead is blocked; else a step sideways, onto a clear stone with a way on from it; else he waits. He never throws a card
/// that would only grow a stone, nor steps back. Rigged (<see cref="CascadeRun.Rigged"/>), he always has the card he needs,
/// and only ever steps ahead.
/// </summary>
public static class CascadeSenseiBrain
{
    /// <summary>The lowest number of the card he is given when rigged, unless the obstacle needs more: most often high.</summary>
    public const int HighFrom = 8;

    /// <summary>The middle column of the river, which he leans toward.</summary>
    private const int Middle = CascadeRun.Columns / 2;

    /// <summary>
    /// The stones ahead of <paramref name="me"/> that are in sight, in the order he prefers them: straight ahead, then the one
    /// nearer the middle column, then the other.
    /// </summary>
    public static IReadOnlyList<(int Row, int Column)> Ahead(CascadeRun game, CascadeCat me)
    {
        ArgumentNullException.ThrowIfNull(game);
        ArgumentNullException.ThrowIfNull(me);
        var row = me.Row + 1;
        int[] sides = [me.Column - 1, me.Column + 1];
        return [.. new[] { me.Column }.Concat(sides.OrderBy(column => Math.Abs(column - Middle)))
            .Where(column => game.StoneAt(row, column) is not null)
            .Select(column => (row, column))];
    }

    /// <summary>Whether <paramref name="card"/> thrown at <paramref name="stone"/> clears it: a power card always, else an element that beats it with a number high enough.</summary>
    public static bool Clears(CascadeCard card, CascadeStone stone)
    {
        ArgumentNullException.ThrowIfNull(card);
        ArgumentNullException.ThrowIfNull(stone);
        return card.Power || (stone.Element is { } element && DuelCard.BeatenBy(card.Element) == element && card.Value >= CascadeRun.Needs(stone.Size));
    }

    /// <summary>The first stone ahead of <paramref name="me"/>, in his order, with an obstacle on it; none when every stone ahead is clear, or none is in sight.</summary>
    public static (int Row, int Column)? Blocking(CascadeRun game, CascadeCat me)
    {
        ArgumentNullException.ThrowIfNull(game);
        foreach (var (row, column) in Ahead(game, me))
        {
            if (game.StoneAt(row, column) is { IsClear: false })
            {
                return (row, column);
            }
        }

        return null;
    }

    /// <summary>
    /// His next step at <paramref name="now"/>, by his rules (see the class); none when he waits. Without
    /// <paramref name="aside"/>, never a step sideways (rigged, he clears the way ahead instead) nor a power card.
    /// </summary>
    public static CascadeChoice? Choose(CascadeRun game, CascadeCat me, DateTimeOffset now, bool aside = true)
    {
        ArgumentNullException.ThrowIfNull(game);
        ArgumentNullException.ThrowIfNull(me);
        var ahead = Ahead(game, me);
        foreach (var (row, column) in ahead)
        {
            if (Free(game, me, row, column))
            {
                return new CascadeChoice(row, column);
            }
        }

        var cards = game.StreamOf(me.Id, now).Select(floating => floating.Card).ToList();
        foreach (var (row, column) in ahead)
        {
            if (game.StoneAt(row, column) is { IsClear: false } stone && cards.Find(card => !card.Power && Clears(card, stone)) is { } card)
            {
                return new CascadeChoice(row, column, card.Id);
            }
        }

        if (!aside)
        {
            return null;
        }

        if (cards.Find(card => card.Power) is { } power && Blocking(game, me) is not null)
        {
            return new CascadeChoice(me.Row, me.Column, power.Id);
        }

        return Sideways(game, me, cards);
    }

    // A step sideways, nearer the middle first, onto a clear stone no cat stands on, from which a stone ahead is clear or
    // one of <cards> clears it.
    private static CascadeChoice? Sideways(CascadeRun game, CascadeCat me, List<CascadeCard> cards)
    {
        int[] sides = [me.Column - 1, me.Column + 1];
        foreach (var column in sides.OrderBy(side => Math.Abs(side - Middle)))
        {
            if (!Free(game, me, me.Row, column))
            {
                continue;
            }

            var onward = Enumerable.Range(column - 1, 3).Select(next => game.StoneAt(me.Row + 1, next)).OfType<CascadeStone>();
            if (onward.Any(stone => stone.IsClear || cards.Exists(card => !card.Power && Clears(card, stone))))
            {
                return new CascadeChoice(me.Row, column);
            }
        }

        return null;
    }

    // Whether <me> may step onto the stone at <row>, <column>: in sight, clear, and no other cat in the race on it.
    private static bool Free(CascadeRun game, CascadeCat me, int row, int column) =>
        game.StoneAt(row, column) is { IsClear: true }
        && !game.Cats.Any(cat => cat != me && !cat.Out && cat.Row == row && cat.Column == column);
}
