namespace Pspsps.Domain.Dojo;

/// <summary>
/// How the computer places a card at Snow Forts. It sees only what is on the table (the cards revealed in the lanes) and
/// its own hand: never the other's hand, nor the card they place this round. It plans where all its cards will go, to win
/// the two lanes it can win most cheaply, and places one of them. At the first level it looks only at its own lanes; at
/// the second also at the strength the other has shown in each; at the third also at the room the other has left in each.
/// It slips (any card in any lane) less at each level, and the higher levels now and then lead with a card for the lane
/// they mean to give up, to draw the other there.
/// </summary>
public static class FortsBrain
{
    /// <summary>What a card not yet seen is reckoned to add to the lane it goes to.</summary>
    private const double Unseen = 7;

    // How uncertain a lane is: this much for each card still to come in it, and this much however few.
    private const double SpreadPerCard = 3.5;
    private const double SpreadLeast = 1.5;
    private const double Steepness = 1.7;

    /// <summary>What the computer heeds at each level.</summary>
    private enum Sight
    {
        /// <summary>Its own lanes only.</summary>
        Own,

        /// <summary>Also the strength the other has shown in each lane.</summary>
        Lanes,

        /// <summary>Also how much room the other has left in each lane.</summary>
        Full,
    }

    /// <summary>For each level (1 to 3): how often in a hundred it slips, what it heeds, and how often in a hundred it bluffs.</summary>
    private static readonly (int Slips, Sight Sight, int Bluffs)[] Levels = [(25, Sight.Own, 0), (12, Sight.Lanes, 10), (16, Sight.Full, 25)];

    /// <summary>The card and lane a sensible player chooses, seeing all that is on the table: the computer's best, without slips or bluffs.</summary>
    public static (DuelCard Card, int Lane) Sensible(SnowForts game, FortsSide me) => Plan(game, me, Sight.Full, bluff: false);

    /// <summary>Any card of <paramref name="me"/>'s hand in any lane with room.</summary>
    public static (DuelCard Card, int Lane) Any(FortsSide me, Func<int, int> random)
    {
        var card = me.Hand[random(me.Hand.Count)];
        var lanes = Enumerable.Range(0, SnowForts.Lanes).Where(me.HasRoom).ToList();
        return (card, lanes[random(lanes.Count)]);
    }

    /// <summary>The computer's card and lane at <paramref name="level"/>, chosen before the other places theirs.</summary>
    public static (DuelCard Card, int Lane) Computer(SnowForts game, FortsSide me, int level, Func<int, int> random)
    {
        var (slips, sight, bluffs) = Levels[Math.Clamp(level, 1, Levels.Length) - 1];
        if (random(100) < slips)
        {
            return Any(me, random);
        }

        var bluff = bluffs > 0 && random(100) < bluffs;
        return Plan(game, me, sight, bluff);
    }

    private static (DuelCard Card, int Lane) Plan(SnowForts game, FortsSide me, Sight sight, bool bluff)
    {
        var them = game.Opponent(me.Id);
        var hand = me.Hand;
        var planner = new Planner(hand, me, them, sight);
        planner.Search(0);
        var plan = planner.Best;
        var chances = planner.BestChances;

        // Lead with the card that adds least where it goes: what the lanes will hold stays hidden longest.
        var order = Enumerable.Range(0, hand.Count).OrderBy(i => SnowForts.Worth(hand[i], plan[i])).ToList();
        var pick = order[0];
        if (bluff)
        {
            var given = Enumerable.Range(0, SnowForts.Lanes).Where(l => plan.Contains(l)).OrderBy(l => chances[l]).First();
            pick = order.First(i => plan[i] == given);
        }

        return (hand[pick], plan[pick]);
    }

    /// <summary>The chance of winning two lanes of three, each won with the chance given.</summary>
    private static double TwoOfThree(double a, double b, double c) =>
        (a * b * (1 - c)) + (a * (1 - b) * c) + ((1 - a) * b * c) + (a * b * c);

    /// <summary>Tries every way to place the whole hand, and keeps the likeliest to win two lanes.</summary>
    private sealed class Planner
    {
        private readonly IReadOnlyList<DuelCard> _hand;
        private readonly int[] _lanes;
        private readonly int[] _used = new int[SnowForts.Lanes];
        private readonly int[] _mine = new int[SnowForts.Lanes];
        private readonly double[] _theirs = new double[SnowForts.Lanes];
        private readonly double[] _spread = new double[SnowForts.Lanes];
        private readonly double[] _chances = new double[SnowForts.Lanes];
        private double _best = -1;

        public Planner(IReadOnlyList<DuelCard> hand, FortsSide me, FortsSide them, Sight sight)
        {
            _hand = hand;
            _lanes = new int[hand.Count];
            Best = new int[hand.Count];
            var open = Enumerable.Range(0, SnowForts.Lanes).Select(l => SnowForts.LaneHolds - them.In(l).Count()).ToArray();
            var openAll = open.Sum();
            for (var lane = 0; lane < SnowForts.Lanes; lane++)
            {
                _used[lane] = me.In(lane).Count();
                _mine[lane] = me.Strength(lane);

                // The other places as many cards as this player has left: spread by the room they have, or evenly.
                double share;
                if (sight == Sight.Full)
                {
                    share = openAll > 0 ? hand.Count * open[lane] / (double)openAll : 0;
                }
                else
                {
                    share = hand.Count / (double)SnowForts.Lanes;
                }

                _theirs[lane] = (sight >= Sight.Lanes ? them.Strength(lane) : 0) + (Unseen * share);
                _spread[lane] = (SpreadPerCard * Math.Sqrt(share)) + SpreadLeast;
            }
        }

        public int[] Best { get; }

        public double[] BestChances { get; } = new double[SnowForts.Lanes];

        public void Search(int card)
        {
            if (card == _hand.Count)
            {
                Judge();
                return;
            }

            for (var lane = 0; lane < SnowForts.Lanes; lane++)
            {
                if (_used[lane] >= SnowForts.LaneHolds)
                {
                    continue;
                }

                _used[lane]++;
                _lanes[card] = lane;
                Search(card + 1);
                _used[lane]--;
            }
        }

        private void Judge()
        {
            for (var lane = 0; lane < SnowForts.Lanes; lane++)
            {
                var strength = _mine[lane];
                for (var i = 0; i < _hand.Count; i++)
                {
                    if (_lanes[i] == lane)
                    {
                        strength += SnowForts.Worth(_hand[i], lane);
                    }
                }

                _chances[lane] = 1 / (1 + Math.Exp(-Steepness * (strength - _theirs[lane]) / _spread[lane]));
            }

            var chance = TwoOfThree(_chances[0], _chances[1], _chances[2]);
            if (chance > _best)
            {
                _best = chance;
                Array.Copy(_lanes, Best, _lanes.Length);
                Array.Copy(_chances, BestChances, _chances.Length);
            }
        }
    }
}
