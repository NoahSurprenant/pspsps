namespace Pspsps.Domain.Slide;

/// <summary>What crossing an obstacle does to a sled whose width overlaps it.</summary>
public enum SlideEffect
{
    /// <summary>Nothing: clear track.</summary>
    None,

    /// <summary>A rock or a log: the cat falls off and sits a while before it rides on.</summary>
    Crash,

    /// <summary>A bump or a cliff: a jump, which slows the sled.</summary>
    Jump,

    /// <summary>An ice patch (a slick strip of the summer track): a short burst of speed.</summary>
    Ice,
}

/// <summary>An obstacle across a segment's middle: what it does, and the stretches of the track's width it covers (−1000 to 1000).</summary>
public sealed record SlideObstacle(SlideEffect Effect, IReadOnlyList<(int From, int To)> Spans);

/// <summary>
/// The tracks of the Alpine Slide: each 90 segments long, the start and the finish among them, every segment one of 25
/// kinds. Kinds 0 to 22 are clear track, decoration beside it, or an obstacle across it; 98 is the start and 99 the
/// finish. Each run has a course of its own, the same every race (<see cref="For"/>), harder from run 1 to run 4: the
/// first two have no cliffs.
/// </summary>
public static class SlideTrack
{
    /// <summary>How many segments a track has, the start and the finish among them.</summary>
    public const int Length = 90;

    public const int Start = 98;

    public const int Finish = 99;

    /// <summary>The large cliff, always followed by <see cref="CliffBottom"/>.</summary>
    public const int Cliff = 14;

    public const int CliffBottom = 15;

    /// <summary>The runs, by their number (1 to 4): how many cats each seats.</summary>
    public static IReadOnlyList<int> Seats { get; } = [2, 2, 3, 4];

    /// <summary>Every kind of segment there is: 25.</summary>
    public static IReadOnlyList<int> Kinds { get; } = [.. Enumerable.Range(0, 23), Start, Finish];

    private static readonly (int, int) Left = (-1000, -333);
    private static readonly (int, int) Middle = (-333, 333);
    private static readonly (int, int) Right = (333, 1000);
    private static readonly (int, int) All = (-1000, 1000);

    private static readonly Dictionary<int, SlideObstacle> Obstacles = new()
    {
        [1] = new(SlideEffect.Jump, [(-333, 1000)]),
        [2] = new(SlideEffect.Jump, [All]),
        [3] = new(SlideEffect.Jump, [Right]),
        [4] = new(SlideEffect.Jump, [Left]),
        [5] = new(SlideEffect.Crash, [Left, Right]),
        [6] = new(SlideEffect.Crash, [(-1000, 333)]),
        [7] = new(SlideEffect.Crash, [(-333, 1000)]),
        [11] = new(SlideEffect.Crash, [Middle]),
        [13] = new(SlideEffect.Crash, [(-250, 250)]),
        [Cliff] = new(SlideEffect.Jump, [All]),
        [17] = new(SlideEffect.Jump, [Middle]),
        [18] = new(SlideEffect.Jump, [Right]),
        [19] = new(SlideEffect.Jump, [Left]),
        [20] = new(SlideEffect.Ice, [Left]),
        [21] = new(SlideEffect.Ice, [Right]),
        [22] = new(SlideEffect.Crash, [(-1000, -450), (450, 1000)]),
    };

    /// <summary>The obstacle across a segment of <paramref name="kind"/>, if it has one.</summary>
    public static SlideObstacle? ObstacleOf(int kind) => Obstacles.GetValueOrDefault(kind);

    // What each run's segments are drawn from, by weight: clear and decorated track, bumps, cliffs, ice, logs and rocks.
    private static readonly int[] Clear = [0, 12, 8, 9, 10, 16];
    private static readonly int[] Bumps = [2, 3, 4, 17, 18, 19];
    private static readonly int[] Cliffs = [1, Cliff];
    private static readonly int[] Ice = [20, 21];
    private static readonly int[] Logs = [5, 6, 7, 11];
    private static readonly int[] Rocks = [13, 22];

    private static readonly int[][] Groups = [Clear, Bumps, Cliffs, Ice, Logs, Rocks];

    private static readonly int[][] Weights =
    [
        [64, 12, 0, 12, 7, 5],
        [52, 14, 0, 10, 14, 10],
        [40, 14, 8, 10, 16, 12],
        [30, 14, 10, 9, 22, 15],
    ];

    /// <summary>
    /// The course of run <paramref name="run"/> (1 to 4), the same every time: the start, three clear segments, the
    /// segments drawn by the run's weights from its own fixed seed, three clear segments and the finish. A segment after a
    /// rock or a log never has another (a sled can always steer round the next), and a large cliff is always followed by
    /// its bottom.
    /// </summary>
    public static IReadOnlyList<int> For(int run)
    {
        if (run < 1 || run > Seats.Count)
        {
            throw new ArgumentOutOfRangeException(nameof(run), run, "The runs are 1 to 4.");
        }

        var weights = Weights[run - 1];
        var random = new Mulberry((uint)(run * 7919));
        var track = new int[Length];
        track[0] = Start;
        track[Length - 1] = Finish;
        for (var index = 4; index < Length - 4; index++)
        {
            var before = track[index - 1];
            if (before == Cliff)
            {
                track[index] = CliffBottom;
                continue;
            }

            var group = ObstacleOf(before)?.Effect == SlideEffect.Crash ? 0 : Pick(weights, random);
            var kinds = Groups[group];
            var kind = kinds[random.Below(kinds.Length)];
            // A large cliff needs room for its bottom before the clear run-out.
            track[index] = kind == Cliff && index >= Length - 5 ? 1 : kind;
        }

        return track;
    }

    private static int Pick(int[] weights, Mulberry random)
    {
        var roll = random.Below(weights.Sum());
        for (var group = 0; group < weights.Length; group++)
        {
            roll -= weights[group];
            if (roll < 0)
            {
                return group;
            }
        }

        return 0;
    }

    /// <summary>A small random number generator whose numbers depend only on its seed, so a run's course never changes.</summary>
    private sealed class Mulberry(uint seed)
    {
        private uint _state = seed;

        public int Below(int count)
        {
            _state += 0x6D2B79F5;
            var z = _state;
            z = (z ^ (z >> 15)) * (z | 1);
            z ^= z + ((z ^ (z >> 7)) * (z | 61));
            z ^= z >> 14;
            return (int)(z % (uint)count);
        }
    }
}
