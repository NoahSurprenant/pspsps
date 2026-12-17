namespace Pspsps.Domain.Dojo;

/// <summary>
/// How the computer chooses a card: the Student and the Sensei play sensibly, and the Sensei, now and then, answers a card
/// he has seen coming.
/// </summary>
public static class DuelBrain
{
    /// <summary>Each number a card drawn may count, and how likely it is (as <see cref="Duel"/> draws them).</summary>
    private static readonly (int Value, double Chance)[] Numbers = [.. NumbersDrawn()];

    /// <summary>
    /// The card a sensible player chooses without seeing the other's: the likeliest to take the round, more so when it
    /// would bring a set closer or finish one, the surest when the other's pile grows, and a card that throws theirs away
    /// when they have some.
    /// </summary>
    public static DuelCard Sensible(Duel duel, Duelist me)
    {
        var them = duel.Players.First(p => p.Id != me.Id);
        var threatened = them.Won.Count >= 2;
        DuelCard? best = null;
        var bestWorth = double.MinValue;
        foreach (var card in me.Hand.Where(me.May))
        {
            var (win, tie) = Chances(duel, me, them, card);
            var worth = win * (1 + Gain(me.Won, card)) + (threatened ? (win + tie) * 3 : 0);
            if (card.Power is CardPower.Discard or CardPower.Wipe)
            {
                worth += win * them.Won.Count * 0.5;
            }

            if (worth > bestWorth)
            {
                (best, bestWorth) = (card, worth);
            }
        }

        return best ?? me.Hand[0];
    }

    /// <summary>The card that answers <paramref name="coming"/> best: one that takes the round, else one that ties, the lowest of equals.</summary>
    public static DuelCard Answer(Duel duel, Duelist me, DuelCard coming)
    {
        var them = duel.Players.First(p => p.Id != me.Id);
        var theirs = new Played(coming, coming.Element, coming.Value + them.Bonus);
        return me.Hand.Where(me.May)
            .OrderByDescending(card => Math.Sign(duel.Compare(new Played(card, card.Element, card.Value + me.Bonus), theirs)))
            .ThenBy(card => card.Value)
            .First();
    }

    // The chance that card takes the round and that it ties, against any card the other may play.
    private static (double Win, double Tie) Chances(Duel duel, Duelist me, Duelist them, DuelCard card)
    {
        var elements = Enum.GetValues<Element>().Where(e => e != them.Barred).ToList();
        var mine = card.Value + me.Bonus;
        var win = 0.0;
        var tie = 0.0;
        foreach (var element in elements)
        {
            if (element != card.Element)
            {
                win += duel.Beats(card.Element, element) ? 1.0 / elements.Count : 0;
                continue;
            }

            foreach (var (value, chance) in Numbers)
            {
                var theirs = value + them.Bonus;
                if (mine == theirs)
                {
                    tie += chance / elements.Count;
                }
                else if (duel.LowWins ? mine < theirs : mine > theirs)
                {
                    win += chance / elements.Count;
                }
            }
        }

        return (win, tie);
    }

    // What winning card would do for pile: finish a set, or pair with each card of another colour already there.
    private static int Gain(IReadOnlyList<DuelCard> pile, DuelCard card) =>
        Duel.SetIn([.. pile, card]).Count > 0 ? 100 : pile.Count(c => c.Colour != card.Colour);

    private static IEnumerable<(int Value, double Chance)> NumbersDrawn()
    {
        var plain = (100 - Duel.PowerInHundred) / 100.0 / (Duel.Highest - Duel.Lowest + 1);
        var power = Duel.PowerInHundred / 100.0 / (Duel.PowerHighest - Duel.PowerLowest + 1);
        for (var value = Duel.Lowest; value <= Duel.PowerHighest; value++)
        {
            var chance = (value <= Duel.Highest ? plain : 0) + (value >= Duel.PowerLowest ? power : 0);
            yield return (value, chance);
        }
    }
}
