namespace Pspsps.Domain.Surf;

/// <summary>The four ways to surf at Sunny Cove (client/src/surf.ts numbers them alike).</summary>
public enum SurfMode
{
    /// <summary>The free ride with the tips shown.</summary>
    Lesson = 0,

    /// <summary>One wave, for fun and practice.</summary>
    Freestyle = 1,

    /// <summary>Three waves, each before three judges who each like something else.</summary>
    Competition = 2,

    /// <summary>The longest wave, with ice in it and a shark at the end.</summary>
    Survival = 3,
}

/// <summary>What a run is doing.</summary>
public enum SurfPhase
{
    Riding,
    Wipeout,
    Respawn,
    Judges,
    Over,
}

/// <summary>One change of what the player does from a tick on: the pointer on the stage, in pixels, and the buttons held.</summary>
public readonly record struct SurfMove(int Tick, int X, int Y, int Buttons);

/// <summary>
/// The surfing game at Sunny Cove, tick by tick (client/src/surf.ts rides the same steps, so the browser shows at once what
/// the server will count): a side view of one breaking wave, the curl chasing the cat from the left. The pointer steers
/// (below the cat to go down the face, above it to climb and leave the lip), circles of it in the air flip, holding the
/// button balances, steadies a flip and grinds the lip, and the four trick keys do tricks, two one after the other a
/// combo. Everything is whole numbers, so every pod and browser rides a run alike from the same moves
/// (tests/Pspsps.Domain.Test/surf-ride-cases.json). Units: a hundredth of a stage pixel (the stage is 760 by 480, y
/// down), a hundredth of a degree, half a point of balance; a tick is a frame at 24 a second.
/// </summary>
public sealed partial class SurfRide
{
    public const int TicksPerSecond = 24;

    /// <summary>No run lasts longer than fifteen minutes: it is over then.</summary>
    public const int MostTicks = 15 * 60 * TicksPerSecond;

    public const int Hold = 1;
    public const int KeyW = 2;
    public const int KeyS = 4;
    public const int KeyA = 8;
    public const int KeyD = 16;
    public const int GoOn = 32;

    /// <summary>Every button a move can hold.</summary>
    public const int AllButtons = 63;

    public const int StageWidth = 760;
    public const int StageHeight = 480;
    public const int Margin = 300;

    public const int Boards = 3;

    public const int JudgesFrames = 101;

    private const int BasicPoints = 10;
    private const int ComboPoints = 20;
    private const int ComboJudgeBonus = 5;
    private const int SpinFrame = 7;
    private const int AirComboLoop = 8;
    private const int WipeoutFrames = 138;
    private const int WipeoutEndingAt = 25;
    private const int WipeoutLastBoardAt = 74;
    private const int RespawnFrames = 75;

    private readonly Dice _dice;
    private readonly List<int> _scores = [];
    private SurfMove _input = new(0, 480, 240, 0);
    private bool _pressedGoOn;
    private int[] _backAt = [0, 0];
    private int[] _frontAt = [0, 0];

    public SurfRide(SurfMode mode, int seed)
    {
        Mode = mode;
        Seed = seed;
        _dice = new Dice((uint)seed);
        Judges = mode == SurfMode.Competition ? JudgesOf(seed) : [];
        SharkOn = mode == SurfMode.Survival;
    }

    public SurfMode Mode { get; }

    public int Seed { get; }

    public int Tick { get; private set; }

    public SurfPhase Phase { get; private set; } = SurfPhase.Riding;

    public int PhaseFrame { get; private set; }

    /// <summary>The style points: the score.</summary>
    public int Style { get; private set; }

    public int Lives { get; private set; } = Boards;

    /// <summary>A competition's nine judges (1 to 14), three a wave.</summary>
    public IReadOnlyList<int> Judges { get; }

    /// <summary>The judges' scores, each wave's three as it ends.</summary>
    public IReadOnlyList<int> Scores => _scores;

    /// <summary>Whether survival was ridden to its end.</summary>
    public bool Completed { get; private set; }

    public int Distance { get; private set; }

    /// <summary>Ticks spent riding, wiping out and paddling back (not waiting before the judges).</summary>
    public int Ridden { get; private set; }

    public bool Over => Phase == SurfPhase.Over;

    /// <summary>Every spin of the run (the judges' tally starts again each wave).</summary>
    public int Spins { get; private set; }

    /// <summary>Every flip landed in the run.</summary>
    public int Flips { get; private set; }

    /// <summary>The most points one ride in the barrel banked.</summary>
    public int LongestTube { get; private set; }

    /// <summary>Which wave of a competition this is, 1 to 3 (1 in the other modes).</summary>
    public int Wave => _wavesDone[1] ? 3 : _wavesDone[0] ? 2 : 1;

    /// <summary>A competition's place once over: 1 to 3, or 0 for none (the nine scores' average above 9, 7 or 5).</summary>
    public int Place
    {
        get
        {
            if (Mode != SurfMode.Competition || _scores.Count < 9)
            {
                return 0;
            }

            var sum = _scores.Sum();
            return sum > 81 ? 1 : sum > 63 ? 2 : sum > 45 ? 3 : 0;
        }
    }

    /// <summary>The nine judges of a competition from its seed: 1 to 14, none twice.</summary>
    public static IReadOnlyList<int> JudgesOf(int seed)
    {
        var dice = new Dice((uint)seed ^ 0x5bd1e995u);
        var picked = new List<int>();
        while (picked.Count < 9)
        {
            var judge = (int)dice.Below(14) + 1;
            if (!picked.Contains(judge))
            {
                picked.Add(judge);
            }
        }

        return picked;
    }

    /// <summary>The first <paramref name="count"/> throws of a run's dice from <paramref name="seed"/>, each below <paramref name="below"/>.</summary>
    public static IReadOnlyList<int> Throws(int seed, int count, int below)
    {
        var dice = new Dice((uint)seed);
        return [.. Enumerable.Range(0, count).Select(_ => (int)dice.Below((uint)below))];
    }

    /// <summary>Rides a run of <paramref name="mode"/> from <paramref name="seed"/> through <paramref name="ticks"/> ticks of <paramref name="moves"/> (in order of tick), or until it is over.</summary>
    public static SurfRide Ride(SurfMode mode, int seed, IReadOnlyList<SurfMove> moves, int ticks)
    {
        ArgumentNullException.ThrowIfNull(moves);
        var run = new SurfRide(mode, seed);
        var still = new SurfMove(0, 480, 240, 0);
        var at = 0;
        for (var tick = 0; tick < ticks && !run.Over; tick++)
        {
            while (at + 1 < moves.Count && moves[at + 1].Tick <= tick)
            {
                at++;
            }

            run.Step(moves.Count > 0 && moves[at].Tick <= tick ? moves[at] : still);
        }

        return run;
    }

    /// <summary>Rides one tick with <paramref name="move"/>'s pointer and buttons.</summary>
    public void Step(SurfMove move)
    {
        if (Over)
        {
            return;
        }

        _pressedGoOn = (move.Buttons & GoOn) != 0 && (_input.Buttons & GoOn) == 0;
        _input = new SurfMove(
            move.Tick, Math.Clamp(move.X, -Margin, StageWidth + Margin), Math.Clamp(move.Y, -Margin, StageHeight + Margin), move.Buttons);
        Tick++;
        PhaseFrame++;
        if (Tick >= MostTicks)
        {
            End();
            return;
        }

        if (Phase != SurfPhase.Judges)
        {
            Ridden++;
        }

        if (Phase == SurfPhase.Respawn)
        {
            if (PhaseFrame >= RespawnFrames)
            {
                Respawn();
            }

            return;
        }

        if (Phase == SurfPhase.Judges)
        {
            BetweenWaves();
            return;
        }

        Frame();
        if (Phase == SurfPhase.Wipeout)
        {
            WipingOut();
        }
    }

    /// <summary>The direction from the origin to (x, y) in whole degrees, −180 to 180, rounded (atan2 without floating point).</summary>
    public static int Degrees(long y, long x)
    {
        if (x == 0 && y == 0)
        {
            return 0;
        }

        var ax = Math.Abs(x);
        var ay = Math.Abs(y);
        var small = Math.Min(ax, ay);
        var big = Math.Max(ax, ay);
        var k = 0;
        while (k < 45 && small * 1_000_000 > big * TanHalf[k])
        {
            k++;
        }

        var first = ay > ax ? 90 - k : k;
        var side = x < 0 ? 180 - first : first;
        return y < 0 ? -side : side;
    }

    /// <summary>A rotation in hundredths of a degree kept within −180° to 180°.</summary>
    public static int Wrap(int rotation) => (((rotation + 18000) % 36000) + 36000) % 36000 - 18000;

    /// <summary>a / b rounded as the reference's Math.round does: halves up. b must be positive.</summary>
    public static int RoundDiv(int a, int b) => (int)Math.Floor(((2.0 * a) + b) / (2.0 * b));

    /// <summary>What <paramref name="flips"/> flips pay as the cat lands: 10, 20, 30… for each down from the most (twice that holding a trick).</summary>
    public static int FlipPointsOf(int flips, bool holdingATrick) => (holdingATrick ? 20 : 10) * flips * (flips + 1) / 2;

    private static readonly int[] TanHalf =
    [
        8727, 26186, 43661, 61163, 78702, 96289, 113936, 131652, 149451, 167343, 185339, 203452, 221695, 240079, 258618, 277325,
        296213, 315299, 334595, 354119, 373885, 393910, 414214, 434812, 455726, 476976, 498582, 520567, 542956, 565773, 589045,
        612801, 637070, 661886, 687281, 713293, 739961, 767327, 795436, 824336, 854081, 884725, 916331, 948965, 982697,
    ];

    /// <summary>The run's dice: the same seed gives the same throws here and in the browser.</summary>
    private sealed class Dice(uint seed)
    {
        private uint _state = seed;

        public uint Below(uint n)
        {
            unchecked
            {
                _state += 0x6d2b79f5u;
                var t = _state;
                t = (t ^ (t >> 15)) * (t | 1u);
                t ^= t + ((t ^ (t >> 7)) * (t | 61u));
                return (t ^ (t >> 14)) % n;
            }
        }
    }
}
