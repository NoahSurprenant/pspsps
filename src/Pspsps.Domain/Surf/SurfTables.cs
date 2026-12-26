namespace Pspsps.Domain.Surf;

/// <summary>A stretch of survival: up to which distance, the wave's speed (0 keeps it), whether it counts a frame by itself, and what else it does.</summary>
internal readonly record struct SurvivalStretch(int Until, int Speed, bool Counts, int Act);

/// <summary>The surfing game's tables (client/src/surf.ts has the same).</summary>
internal static class SurfTables
{
    // What a stretch of survival does besides set the wave's speed; an action over 100 is the distance to reach.
    public const int Start = 1;
    public const int Slide = 2;
    public const int IceWarned = 3;
    public const int IceOn = 4;
    public const int IceOff = 5;
    public const int Warn = 6;
    public const int SecondOn = 7;
    public const int SecondOff = 8;
    public const int IceIfOff = 9;
    public const int SecondIfOff = 10;

    /// <summary>How many frames a basic trick takes to start (scoring when it does) and to end.</summary>
    public static readonly IReadOnlyDictionary<string, int> BasicFrames = new Dictionary<string, int>(StringComparer.Ordinal)
    {
        ["wave"] = 6, ["lie"] = 7, ["hand"] = 8, ["dance"] = 4,
    };

    /// <summary>A combo on the water, from its first trick: the frames to its points, then the frames it plays before going back to that trick.</summary>
    public static readonly IReadOnlyDictionary<string, (int Points, int Back)> ComboFrames = new Dictionary<string, (int Points, int Back)>(StringComparer.Ordinal)
    {
        ["wave>pawwave"] = (8, 32), ["hand>pawwave"] = (4, 31), ["wave>sundance"] = (7, 22), ["dance>sundance"] = (7, 22),
        ["hand>pawkick"] = (10, 10), ["dance>pawkick"] = (10, 16), ["hand>tailstand"] = (5, 10), ["lie>tailstand"] = (7, 10),
        ["dance>spincycle"] = (5, 18), ["lie>spincycle"] = (5, 18), ["wave>sunbather"] = (11, 19), ["lie>sunbather"] = (4, 12),
    };

    /// <summary>The six combos, in the order the judges who like them are numbered (9 to 14).</summary>
    private static readonly string[] Combos = ["pawwave", "tailstand", "pawkick", "sundance", "spincycle", "sunbather"];

    /// <summary>Which combo two basic tricks make, the first one done then the second.</summary>
    public static readonly IReadOnlyDictionary<string, string> ComboFor = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["wave+hand"] = "pawwave", ["hand+wave"] = "pawwave",
        ["lie+hand"] = "tailstand", ["hand+lie"] = "tailstand",
        ["hand+dance"] = "pawkick", ["dance+hand"] = "pawkick",
        ["wave+dance"] = "sundance", ["dance+wave"] = "sundance",
        ["lie+dance"] = "spincycle", ["dance+lie"] = "spincycle",
        ["wave+lie"] = "sunbather", ["lie+wave"] = "sunbather",
    };

    /// <summary>Which of the six combos a trick in progress shows, on the water or in the air; -1 for none.</summary>
    public static int ComboIndexOf(string type)
    {
        if (type.EndsWith('+'))
        {
            return -1;
        }

        var inAir = type.EndsWith('^');
        var mark = type.IndexOf('>', StringComparison.Ordinal);
        if (!inAir && mark < 0)
        {
            return -1;
        }

        var name = inAir ? type[..^1] : type[(mark + 1)..];
        return Array.IndexOf(Combos, name);
    }

    /// <summary>A competition wave's stretches: up to which count, and the wave's speed in it (0 keeps it).</summary>
    public static readonly IReadOnlyList<IReadOnlyList<(int Until, int Speed)>> CompetitionWaves =
    [
        [(1000, 0), (1100, 0), (1200, 5), (2200, 6), (2201, 0), (2300, 5)],
        [(1400, 0), (1500, 0), (1600, 5), (1700, 6), (2700, 7), (2800, 6), (2801, 0), (3300, 0)],
        [(1400, 0), (1500, 0), (1600, 6), (1700, 6), (1800, 7), (2800, 7), (2900, 7), (3000, 6), (3001, 6), (3500, 0)],
    ];

    /// <summary>Survival's three parts.</summary>
    public static readonly IReadOnlyList<IReadOnlyList<SurvivalStretch>> SurvivalParts =
    [
        [
            new(34, 4, true, Start), new(36, 4, true, Slide), new(200, 4, true, 0), new(201, 4, true, IceWarned), new(300, 6, false, 2100),
            new(1000, 7, false, 0), new(1001, 7, false, IceOff), new(1100, 6, false, IceOff), new(1200, 8, false, 0), new(2040, 9, false, 0),
            new(2080, 7, false, 0), new(2100, 6, false, 0),
        ],
        [
            new(2164, 5, true, 0), new(2165, 5, true, Slide), new(2300, 5, true, 0), new(2301, 5, true, IceOn), new(3099, 5, false, 3100),
            new(3100, 6, false, 0), new(3200, 7, true, 0), new(3300, 8, true, Warn), new(4300, 9, true, 0), new(4400, 8, true, 0),
            new(4500, 7, true, 0), new(4501, 7, true, IceOff), new(4600, 8, true, IceOff), new(4700, 9, true, 0), new(5700, 9, true, 0),
            new(5800, 8, true, 0), new(5900, 7, true, 0),
        ],
        [
            new(5964, 7, true, 0), new(5965, 7, true, Slide), new(6100, 7, true, 0), new(6101, 7, true, IceOn), new(6125, 7, true, 0),
            new(6126, 7, true, SecondOn), new(6127, 8, false, 7000), new(6400, 7, false, 0), new(6900, 8, false, 0), new(7000, 9, false, 0),
            new(7001, 9, true, IceIfOff), new(7099, 9, true, IceIfOff), new(7100, 9, true, SecondIfOff), new(7101, 8, false, 8200),
            new(7500, 8, false, 0), new(7600, 8, false, SecondOff), new(7800, 9, false, 0), new(8100, 9, false, IceOff), new(8200, 8, false, 0),
            new(8300, 7, true, 0), new(8301, 7, true, 0), new(8400, 7, true, 0), new(8500, 8, true, 0), new(8600, 9, true, 0),
            new(9600, 10, true, 0), new(9700, 11, true, 0), new(9800, 9, true, 0), new(9900, 8, true, 0), new(9999, 8, true, 0),
            new(10000, 4, true, 0),
        ],
    ];
}
