namespace Pspsps.Domain.Dojo;

public enum SummitState
{
    /// <summary>Not every role at the table is taken yet.</summary>
    Waiting,
    Playing,
    Over,
}

/// <summary>The three kinds of snowman a round sends up the mountain.</summary>
public enum SnowmanKind
{
    /// <summary>Quick, far-reaching and frail: it throws from afar, and harder the further it throws.</summary>
    Slinger,

    /// <summary>Lobs a heavy ball that bursts on the tiles round where it lands.</summary>
    Lobber,

    /// <summary>Big and slow: swipes at the tile next to it and the tiles either side of that one.</summary>
    Brute,

    /// <summary>Tusk, the boss of the ice cave (<see cref="SummitSiege.AgainstTusk"/>): huge, never moves, and attacks the whole field.</summary>
    Tusk,
}

/// <summary>What a ninja plans to do on its turn, besides moving.</summary>
public enum SummitAction
{
    /// <summary>Nothing.</summary>
    None,

    /// <summary>At the tile planned: strike a snowman there, heal a teammate (the snow ninja), or help a stuck teammate up.</summary>
    Target,

    /// <summary>Play a power card on the tile planned: it covers the tiles round it as well.</summary>
    Card,

    /// <summary>The ninja's own revive card, while it is stuck in the snow: back up with full health.</summary>
    Revive,
}

/// <summary>What happened in a turn, step by step, for a screen to show it in order.</summary>
public enum SummitStepKind
{
    /// <summary>A ninja or snowman moved to the tile.</summary>
    Move,

    /// <summary>A ninja or snowman threw at the tile (a strike, or the snow ninja's heal).</summary>
    Throw,

    /// <summary>A ninja played a power card on the tile; <see cref="SummitStep.Amount"/> 1 when it was a combo.</summary>
    Card,

    /// <summary>A ninja or snowman lost <see cref="SummitStep.Amount"/> health.</summary>
    Hit,

    /// <summary>A ninja's shield took a hit for it, and is gone.</summary>
    Shielded,

    /// <summary>A ninja gained <see cref="SummitStep.Amount"/> health.</summary>
    Heal,

    /// <summary>A stuck ninja got up, with <see cref="SummitStep.Amount"/> health.</summary>
    Revive,

    /// <summary>A ninja's health ran out: it is stuck in the snow.</summary>
    Stuck,

    /// <summary>A snowman's health ran out: it melted away.</summary>
    Melted,

    /// <summary>A new round began (<see cref="SummitStep.Amount"/>): its snowmen come up.</summary>
    Round,

    /// <summary>A snowman of the new round came up at the tile.</summary>
    Spawn,

    /// <summary>The Sensei gathers his power (against Tusk): his beam comes next turn. <see cref="SummitStep.Ninja"/> is its element.</summary>
    Charge,

    /// <summary>The Sensei's beam lands on the tile, a power card of <see cref="SummitStep.Ninja"/>'s element.</summary>
    Beam,

    /// <summary>Tusk stamps: a wave of rock pushes every ninja left (each push a <see cref="Move"/>) and hurts each standing one.</summary>
    Push,

    /// <summary>One of Tusk's icicles falls on the tile.</summary>
    Icicle,
}

/// <summary>One step of a turn: its kind, the ninja (by role) or the snowman (by ID, else -1) it is about, a tile and an amount.</summary>
public sealed record SummitStep(SummitStepKind Kind, Element? Ninja, int Snowman, int X, int Y, int Amount);

/// <summary>A snowman of a round: its kind and the tile it comes up on.</summary>
public sealed record SummitSpawn(SnowmanKind Kind, int X, int Y);

/// <summary>What a ninja plans for the turn: the tile it moves to (its own to stay), and what it does from there.</summary>
public sealed record SummitPlan(int X, int Y, SummitAction Action, int TargetX, int TargetY);

/// <summary>A ninja's or a snowman's numbers: health, the damage it does (the snow ninja heals as much), how far it reaches and moves.</summary>
public sealed record SummitStats(int Health, int Attack, int Range, int Move);

/// <summary>One cat's ninja on the mountain: its role (an element), tile, health, power meter and cards, and its plan.</summary>
public sealed class SummitNinja
{
    internal SummitNinja(Guid id, string name, Element role)
    {
        Id = id;
        Name = name;
        Role = role;
        Health = SummitSiege.StatsOf(role).Health;
    }

    public Guid Id { get; }

    public string Name { get; }

    public Element Role { get; }

    public SummitStats Stats => SummitSiege.StatsOf(Role);

    public int X { get; internal set; }

    public int Y { get; internal set; }

    public int Health { get; internal set; }

    /// <summary>The power meter: every move, strike, heal and hit taken fills it by 2; full at 10, it gives a power card.</summary>
    public int Meter { get; internal set; }

    /// <summary>Power cards held, of the ninja's own element: <see cref="SummitSiege.MaxCards"/> at most.</summary>
    public int Cards { get; internal set; }

    /// <summary>Whether its revive card, one a game, is still unplayed.</summary>
    public bool HasReviveCard { get; internal set; } = true;

    /// <summary>A shield (a combo of snow): the next hit does it no harm.</summary>
    public bool Shield { get; internal set; }

    /// <summary>Rage (a combo of water): its next strike or heal is half as much again.</summary>
    public bool Rage { get; internal set; }

    /// <summary>Whether it left the game going: it is off the mountain, and can't be helped up.</summary>
    public bool Left { get; internal set; }

    /// <summary>Whether its plan is final for the turn.</summary>
    public bool Ready { get; internal set; }

    public SummitPlan? Plan { get; internal set; }

    /// <summary>Stuck in the snow: no health left, until revived.</summary>
    public bool Stuck => !Left && Health <= 0;

    public bool Standing => !Left && Health > 0;

    /// <summary>The snowman its planned strike is at, by ID.</summary>
    internal int? AtSnowman { get; set; }

    /// <summary>Whether it has seen the turn just played end (<see cref="SummitSiege.Seen"/>).</summary>
    internal bool Watching { get; set; }

    /// <summary>The teammate its planned heal or help is for.</summary>
    internal Element? AtNinja { get; set; }

    /// <summary>Whether its plan is to help <see cref="AtNinja"/>, stuck in the snow, up.</summary>
    internal bool Helping { get; set; }
}

/// <summary>A snowman on the mountain: its kind, tile and health, and what a fire card left on it.</summary>
public sealed class Snowman
{
    internal Snowman(int id, SnowmanKind kind, int x, int y)
    {
        Id = id;
        Kind = kind;
        X = x;
        Y = y;
        Health = SummitSiege.StatsOf(kind).Health;
        MaxHealth = Health;
    }

    public int Id { get; }

    public SnowmanKind Kind { get; }

    public SummitStats Stats => SummitSiege.StatsOf(Kind);

    public int X { get; internal set; }

    public int Y { get; internal set; }

    public int Health { get; internal set; }

    /// <summary>The health it came up with: its kind's (<see cref="Stats"/>), but Tusk's by the size of the team (<see cref="SummitSiege.TuskHealthFor"/>).</summary>
    public int MaxHealth { get; internal set; }

    /// <summary>Stunned by a fire card: it does nothing in the snowmen's next turn.</summary>
    public bool Stunned { get; internal set; }

    /// <summary>Turns a fire combo's flames still burn it, <see cref="SummitSiege.FlameDamage"/> at the end of each.</summary>
    public int Burning { get; internal set; }
}

/// <summary>
/// Summit Siege, the snow dojo's game for a team of three cats, a fire, a water and a snow ninja (no computer players), against
/// the snowmen, on a snowy mountain top of <see cref="Columns"/> by <see cref="Rows"/> tiles: the ninjas start on its left edge,
/// the snowmen come up on its two right-hand columns. Each turn every ninja plans at once, within <see cref="PlanWithin"/>:
/// a move to a tile it reaches (as many steps as its move, across and up or down, onto an empty tile), and an action from
/// there: strike a snowman in reach, heal a teammate (the snow ninja), help a stuck teammate up (from a tile next to it), or
/// play a power card. Then the turn plays out: the ninjas move, strike and heal, the power cards go off, revive cards are
/// played; then each snowman moves and strikes; then the teammates helped up get up. A ninja with no health left is stuck in
/// the snow until revived. Moves, strikes, heals and hits fill a ninja's power meter; a full meter gives a power card of its
/// element (<see cref="MaxCards"/> held at most). Three rounds of snowmen: the team wins when the third round's last snowman
/// melts, and loses when every ninja is stuck, or when nobody plans a thing for <see cref="BlockedTurns"/> turns while the ones
/// standing are behind stuck teammates no snowman can get past.
/// </summary>
public sealed partial class SummitSiege
{
    public const int Columns = 9;
    public const int Rows = 5;

    /// <summary>The rounds of snowmen the team must beat.</summary>
    public const int Rounds = 3;

    /// <summary>The most snowmen a round sends.</summary>
    public const int MostSnowmen = 3;

    /// <summary>The power meter is full at this, and gives a card.</summary>
    public const int MeterFull = 10;

    /// <summary>How much each move, strike, heal and hit taken fills the power meter.</summary>
    public const int MeterStep = 2;

    public const int MaxCards = 4;

    /// <summary>What a power card does: its damage, and the health a snow card gives (water doubles its damage).</summary>
    public const int CardValue = 10;

    /// <summary>The damage a fire combo's flames do a burning snowman at the end of each turn.</summary>
    public const int FlameDamage = 3;

    /// <summary>How many turns a fire combo's flames burn.</summary>
    public const int FlameTurns = 3;

    /// <summary>The health a teammate's help gets a stuck ninja up with.</summary>
    public const int HelpedUpWith = 1;

    /// <summary>
    /// How many turns in a row may run out of time with nothing planned by anyone while no snowman has a way to any ninja
    /// standing (one in a corner, say, its stuck teammates on both tiles beside it): then the game is lost, as nothing would
    /// ever happen in it again. Any plan starts the count anew, if only to stay and be ready; so does a ninja coming back. A
    /// turn counts only once each ninja standing has seen it end (<see cref="Seen"/>), so none is lost by one whose connection
    /// is down, and the last is told of (<see cref="LastChance"/>).
    /// </summary>
    public const int BlockedTurns = 5;

    /// <summary>The columns the snowmen come up on: the two on the right.</summary>
    public const int SpawnFrom = Columns - 2;

    /// <summary>How long the ninjas have to plan a turn.</summary>
    public static TimeSpan PlanWithin { get; } = TimeSpan.FromSeconds(10);

    /// <summary>How long a turn just played is shown before the time to plan the next one starts.</summary>
    public static TimeSpan ShowFor { get; } = TimeSpan.FromSeconds(4);

    /// <summary>How long past the time a plan already on its way still counts (the clock shows whole seconds).</summary>
    public static TimeSpan Grace { get; } = TimeSpan.FromSeconds(1.5);

    /// <summary>A game won sooner than this after it started counts for nobody: cats can't farm wins.</summary>
    public static TimeSpan CountsAfter { get; } = TimeSpan.FromSeconds(60);

    private static readonly Element[] RoleOrder = [Element.Fire, Element.Water, Element.Snow];

    private readonly Func<int, int> _random;
    private readonly Func<int, IReadOnlyList<SummitSpawn>>? _rounds;
    private readonly Func<Element, (int X, int Y)>? _starts;
    private readonly List<SummitNinja> _ninjas = [];
    private readonly List<Snowman> _snowmen = [];
    private readonly List<SummitStep> _steps = [];
    private int _nextSnowman;
    private int _blockedFor;

    /// <summary>The turn just played ran out with nothing planned and nothing to come (BlockedTurns): counted once it is seen.</summary>
    private bool _idle;

    /// <param name="random">A number from 0 up to but not including its argument: the ninjas' start rows and the snowmen of each round, and a snowman's choice between equals.</param>
    /// <param name="rounds">The snowmen of round 1 to 3; by default 1 to <see cref="MostSnowmen"/> of any kinds, on free tiles of the right-hand columns, drawn with <paramref name="random"/>.</param>
    /// <param name="starts">The tile each role starts on; by default the left edge's rows 0, 2 and 4, shuffled with <paramref name="random"/>.</param>
    public SummitSiege(Func<int, int> random, Func<int, IReadOnlyList<SummitSpawn>>? rounds = null, Func<Element, (int X, int Y)>? starts = null)
    {
        _random = random;
        _rounds = rounds;
        _starts = starts;
    }

    private SummitSiege(Func<int, int> random, Func<Element, (int X, int Y)>? starts, bool boss)
        : this(random, null, starts)
    {
        Boss = boss;
        if (boss)
        {
            _nextAttack = random(2) == 0 ? TuskAttack.Push : TuskAttack.IcicleRandom;
        }
    }

    /// <summary>The ninjas at the table, fire, water and snow in that order, as far as their roles are taken.</summary>
    public IReadOnlyList<SummitNinja> Ninjas => _ninjas;

    /// <summary>The snowmen of the round still standing.</summary>
    public IReadOnlyList<Snowman> Snowmen => _snowmen;

    public SummitState State { get; private set; }

    /// <summary>The round going, 1 to <see cref="Rounds"/>.</summary>
    public int Round { get; private set; }

    /// <summary>Turns played so far.</summary>
    public int Turns { get; private set; }

    /// <summary>The steps of the last turn played, in order.</summary>
    public IReadOnlyList<SummitStep> LastTurn => _steps;

    /// <summary>When the time to plan the turn is up (a plan on its way still counts <see cref="Grace"/> later).</summary>
    public DateTimeOffset Deadline { get; private set; }

    public DateTimeOffset StartedAt { get; private set; }

    public DateTimeOffset? EndedAt { get; private set; }

    /// <summary>Whether the team beat every round.</summary>
    public bool Won { get; private set; }

    /// <summary>Whether the win counts toward each ninja's wins: only a game that lasted <see cref="CountsAfter"/>.</summary>
    public bool Counts => Won && EndedAt is { } ended && ended - StartedAt >= CountsAfter;

    /// <summary>Whether the game is lost if this turn too runs out with nothing planned (<see cref="BlockedTurns"/>): the ninjas are told.</summary>
    public bool LastChance => State == SummitState.Playing && _blockedFor == BlockedTurns - 1 && Unplanned;

    /// <summary>The cats a win is counted for: those still at the table, stuck or not.</summary>
    public IReadOnlyList<Guid> Winners => Won ? [.. _ninjas.Where(n => !n.Left).Select(n => n.Id)] : [];

    /// <summary>
    /// The rounds the team cleared, once the game is over: every round, won; else the rounds before the one it was lost in (or
    /// left in). None while it goes on.
    /// </summary>
    public int RoundsCleared
    {
        get
        {
            if (State != SummitState.Over || Boss)
            {
                return 0;
            }

            return Won ? Rounds : Math.Max(0, Round - 1);
        }
    }

    /// <summary>
    /// Whether the game pays its cats (experience on the snow track, and coins, for the rounds cleared: <see cref="SnowSuit"/>),
    /// won or lost: only a game over that lasted <see cref="CountsAfter"/>, with a round cleared.
    /// </summary>
    public bool Pays => State == SummitState.Over && (Boss ? TuskPay.Experience > 0 : RoundsCleared > 0) && EndedAt is { } ended && ended - StartedAt >= CountsAfter;

    /// <summary>The cats a game that <see cref="Pays"/> pays: every one still at the table when it ended; none for any other.</summary>
    public IReadOnlyList<Guid> Paid => Pays ? [.. _ninjas.Where(n => !n.Left).Select(n => n.Id)] : [];

    /// <summary>Grows with every change.</summary>
    public int Version { get; private set; }

    public SummitNinja? Ninja(Guid id) => _ninjas.Find(n => n.Id == id);

    public SummitNinja? Ninja(Element role) => _ninjas.Find(n => n.Role == role);

    /// <summary>The roles nobody has taken yet, fire, water and snow in that order.</summary>
    public IReadOnlyList<Element> FreeRoles => [.. RoleOrder.Where(role => Ninja(role) is null)];

    /// <summary>
    /// A ninja's numbers, as on the mountain: fire 30 health, strikes 8 within 2 tiles, moves 2; water 40, strikes 10 next to
    /// it, moves 2; snow 25, strikes (and heals) 6 within 3 tiles, moves 3.
    /// </summary>
    public static SummitStats StatsOf(Element role) => role switch
    {
        Element.Fire => new SummitStats(30, 8, 2, 2),
        Element.Water => new SummitStats(40, 10, 1, 2),
        _ => new SummitStats(25, 6, 3, 3),
    };

    /// <summary>
    /// A snowman's numbers: a slinger 30 health, throws 3 within 3 tiles (one more for each tile past the first), moves 3; a
    /// lobber 45, throws 8 within 2 (half that on the tiles round), moves 2; a brute 60, swipes 10 next to it (half that either
    /// side), moves 1.
    /// </summary>
    public static SummitStats StatsOf(SnowmanKind kind) => kind switch
    {
        SnowmanKind.Slinger => new SummitStats(30, 3, 3, 3),
        SnowmanKind.Lobber => new SummitStats(45, 8, 2, 2),
        SnowmanKind.Tusk => new SummitStats(TuskHealthFor(3), TuskAttackDamage, TuskReach, 0),
        _ => new SummitStats(60, 10, 1, 1),
    };

    /// <summary>Steps from one tile to another, across plus up or down.</summary>
    public static int Distance(int x1, int y1, int x2, int y2) => Math.Abs(x1 - x2) + Math.Abs(y1 - y2);

    public static bool OnBoard(int x, int y) => x is >= 0 and < Columns && y is >= 0 and < Rows;

    /// <summary>The tiles a power card on <paramref name="x"/>, <paramref name="y"/> covers: it and those round it, on the mountain.</summary>
    public static IEnumerable<(int X, int Y)> CardArea(int x, int y)
    {
        for (var ax = x - 1; ax <= x + 1; ax++)
        {
            for (var ay = y - 1; ay <= y + 1; ay++)
            {
                if (OnBoard(ax, ay))
                {
                    yield return (ax, ay);
                }
            }
        }
    }

    /// <summary>Whether a ninja (not one that left) or a snowman stands on the tile.</summary>
    public bool Taken(int x, int y) =>
        _ninjas.Exists(n => !n.Left && n.X == x && n.Y == y) || _snowmen.Exists(s => s.X == x && s.Y == y) || Blocked(x, y);

    /// <summary>
    /// Takes the role <paramref name="role"/> while nobody has it; the last role taken starts the game. A cat that left a game
    /// going (its connection dropped, say) takes its own role back, where it stood, and plays on. A cat seated already, at a
    /// role taken, or at a game going, is left as it is.
    /// </summary>
    public void Join(Guid id, string name, Element role, DateTimeOffset now)
    {
        if (State == SummitState.Playing && Ninja(id) is { Left: true } back && back.Role == role)
        {
            Return(back);
            return;
        }

        if (State != SummitState.Waiting || Ninja(id) is not null || Ninja(role) is not null)
        {
            return;
        }

        _ninjas.Add(new SummitNinja(id, name, role));
        _ninjas.Sort((a, b) => a.Role.CompareTo(b.Role));
        Version++;
        if (_ninjas.Count == RoleOrder.Length)
        {
            Start(now);
        }
    }

    /// <summary>
    /// Plans the ninja's turn: a move to <paramref name="plan"/>'s tile (its own to stay), and its action from there. A plan
    /// may be changed until it is <paramref name="ready"/>; the last ninja ready plays the turn out.
    /// </summary>
    public void Plan(Guid id, SummitPlan plan, bool ready, DateTimeOffset now)
    {
        var ninja = Planning(id);
        if (ninja.Stuck)
        {
            PlanStuck(ninja, plan);
        }
        else
        {
            PlanStanding(ninja, plan);
        }

        ninja.Ready = ready;
        Version++;
        if (_ninjas.TrueForAll(n => n.Left || n.Ready))
        {
            Resolve(now);
        }
    }

    /// <summary>
    /// Plans as <see cref="Plan"/> does, for the turn <paramref name="turn"/> (<see cref="Turns"/> played before it), unless the
    /// time and its grace ran out first: then the turn played without it. A plan for a turn already played is refused, so a late
    /// Ready never lands on the next turn.
    /// </summary>
    public void PlanInTime(Guid id, SummitPlan plan, bool ready, int turn, DateTimeOffset now)
    {
        if (Hurry(now))
        {
            return;
        }

        if (turn != Turns)
        {
            throw new DomainException("That turn has been played: plan this one.");
        }

        Plan(id, plan, ready, now);
    }

    /// <summary>Once the time to plan and its <see cref="Grace"/> are up, plays the turn out with the plans made. Whether it did.</summary>
    public bool Hurry(DateTimeOffset now)
    {
        if (State != SummitState.Playing || now < Deadline + Grace)
        {
            return false;
        }

        Resolve(now, timeUp: true);
        return true;
    }

    /// <summary>
    /// The ninja <paramref name="id"/> sees the game as it stands: its browser asked, as it does when a turn has played out.
    /// Once every ninja standing has seen a turn nobody planned while the last one is shown (<see cref="ShowFor"/>), it counts
    /// toward <see cref="BlockedTurns"/>, and the last of them ends the game. One whose connection is down sees nothing, and
    /// one that comes back later than that has the count start anew.
    /// </summary>
    public void Seen(Guid id, DateTimeOffset now)
    {
        if (!_idle || State != SummitState.Playing || now > Deadline - PlanWithin || Ninja(id) is not { Standing: true } ninja)
        {
            return;
        }

        ninja.Watching = true;
        if (_ninjas.Exists(n => n.Standing && !n.Watching))
        {
            return;
        }

        _idle = false;
        _blockedFor++;
        Version++;
        if (_blockedFor >= BlockedTurns)
        {
            End(won: false, now);
        }
    }

    // Nobody at the table has planned anything this turn (a stuck ninja with nothing to plan is ready without).
    private bool Unplanned => _ninjas.TrueForAll(n => n.Left || n.Plan is null);

    /// <summary>
    /// Gets up from the table. Before the game starts, the role is free again; during one, the ninja leaves the mountain (the
    /// rest play on, and the turn plays out if every other plan is ready). After one, nothing changes.
    /// </summary>
    public void Leave(Guid id, DateTimeOffset now)
    {
        var ninja = Ninja(id);
        if (ninja is null || State == SummitState.Over)
        {
            return;
        }

        Version++;
        if (State == SummitState.Waiting)
        {
            _ninjas.Remove(ninja);
            return;
        }

        ninja.Left = true;
        ninja.Plan = null;
        foreach (var other in _ninjas.Where(n => n.AtNinja == ninja.Role))
        {
            other.AtNinja = null;
            other.Helping = false;
            other.Plan = other.Plan is null ? null : other.Plan with { Action = SummitAction.None };
        }

        if (_ninjas.TrueForAll(n => n.Left))
        {
            End(won: false, now);
            return;
        }

        if (_ninjas.TrueForAll(n => n.Left || n.Ready))
        {
            Resolve(now);
        }
    }

    /// <summary>The tiles <paramref name="ninja"/> may move to this turn: its own, and every empty tile within its move.</summary>
    public IEnumerable<(int X, int Y)> Moves(SummitNinja ninja)
    {
        for (var x = 0; x < Columns; x++)
        {
            for (var y = 0; y < Rows; y++)
            {
                if ((x, y) == (ninja.X, ninja.Y) || (Distance(ninja.X, ninja.Y, x, y) <= ninja.Stats.Move && Free(ninja, x, y)))
                {
                    yield return (x, y);
                }
            }
        }
    }

    // Back from leaving: on its tile if that is still free, else the free tile nearest it; ready for nothing yet.
    private void Return(SummitNinja ninja)
    {
        // Still left, it isn't on the board: a teammate or snowman may stand where it stood.
        if (Taken(ninja.X, ninja.Y))
        {
            (ninja.X, ninja.Y) = Enumerable.Range(0, Columns * Rows).Select(n => (X: n % Columns, Y: n / Columns))
                .Where(t => !Taken(t.X, t.Y)).MinBy(t => Distance(t.X, t.Y, ninja.X, ninja.Y));
        }

        ninja.Left = false;
        ninja.Ready = ninja.Stuck && !ninja.HasReviveCard;
        ninja.Plan = null;
        // The turns that ran out before it came back are not held against it.
        _blockedFor = 0;
        _idle = false;
        Version++;
    }

    // An empty tile nobody else plans to move to.
    private bool Free(SummitNinja ninja, int x, int y) =>
        !Taken(x, y) && !_ninjas.Exists(n => n != ninja && !n.Left && n.Plan is { } p && (p.X, p.Y) == (x, y));

    private SummitNinja Planning(Guid id)
    {
        if (State != SummitState.Playing)
        {
            throw new DomainException("The game isn't on.");
        }

        var ninja = Ninja(id) ?? throw new DomainException("You're not in this game.");
        if (ninja.Left)
        {
            throw new DomainException("You left this game.");
        }

        return ninja;
    }

    // Stuck in the snow, a ninja can't move: it may play its revive card, or wait for help.
    private static void PlanStuck(SummitNinja ninja, SummitPlan plan)
    {
        if (plan.Action == SummitAction.Revive && !ninja.HasReviveCard)
        {
            throw new DomainException("You've played your revive card.");
        }

        if (plan.Action is not (SummitAction.Revive or SummitAction.None))
        {
            throw new DomainException("You're stuck in the snow: play your revive card, or wait for a teammate.");
        }

        ninja.Plan = new SummitPlan(ninja.X, ninja.Y, plan.Action, ninja.X, ninja.Y);
    }

    private void PlanStanding(SummitNinja ninja, SummitPlan plan)
    {
        if (!Moves(ninja).Contains((plan.X, plan.Y)))
        {
            // The browser can't light a teammate's plan (it isn't shown), so that case is said.
            var planned = _ninjas.Exists(n => n != ninja && !n.Left && n.Plan is { } p && (p.X, p.Y) == (plan.X, plan.Y));
            throw new DomainException(planned ? "A teammate is moving there." : "Move to a lit tile.");
        }

        // Every check before any change: a plan refused leaves the one made before as it was.
        var aim = plan.Action switch
        {
            SummitAction.Target => Aim(ninja, plan),
            SummitAction.Card => CardAim(ninja, plan),
            SummitAction.Revive => throw new DomainException("Your revive card is for when you're stuck in the snow."),
            _ => new Aimed(null, null, false),
        };
        (ninja.AtSnowman, ninja.AtNinja, ninja.Helping) = (aim.Snowman, aim.Ninja, aim.Helping);
        ninja.Plan = plan;
    }

    // What a plan is aimed at: a snowman by ID, or a teammate to heal or (helping) to help up.
    private sealed record Aimed(int? Snowman, Element? Ninja, bool Helping);

    private static Aimed CardAim(SummitNinja ninja, SummitPlan plan)
    {
        if (ninja.Cards == 0)
        {
            throw new DomainException("You hold no power card.");
        }

        if (!OnBoard(plan.TargetX, plan.TargetY) || Distance(plan.X, plan.Y, plan.TargetX, plan.TargetY) > ninja.Stats.Range)
        {
            throw new DomainException("Play the card on a tile within your reach.");
        }

        return new Aimed(null, null, false);
    }

    // What a tile aimed at from the planned tile is: a snowman in reach to strike, a teammate in reach for the snow ninja to
    // heal, or a stuck teammate on a tile next to it to help up.
    private Aimed Aim(SummitNinja ninja, SummitPlan plan)
    {
        var reach = Distance(plan.X, plan.Y, plan.TargetX, plan.TargetY);
        if (SnowmanAt(plan.TargetX, plan.TargetY) is { } snowman)
        {
            return ReachTo(plan.X, plan.Y, snowman) <= ninja.Stats.Range ? new Aimed(snowman.Id, null, false) : throw new DomainException("That snowman is out of your reach.");
        }

        var mate = _ninjas.Find(n => n != ninja && !n.Left && (n.X, n.Y) == (plan.TargetX, plan.TargetY))
            ?? throw new DomainException("There's nothing there to aim at.");
        if (mate.Stuck)
        {
            var next = Math.Abs(plan.X - mate.X) <= 1 && Math.Abs(plan.Y - mate.Y) <= 1;
            return next ? new Aimed(null, mate.Role, true) : throw new DomainException("Stand next to a stuck teammate to help them up.");
        }

        if (ninja.Role != Element.Snow)
        {
            throw new DomainException("Only the snow ninja heals.");
        }

        if (reach > ninja.Stats.Range)
        {
            throw new DomainException("That teammate is out of your reach.");
        }

        return mate.Health < mate.Stats.Health ? new Aimed(null, mate.Role, false) : throw new DomainException("That teammate has full health.");
    }

    private void Start(DateTimeOffset now)
    {
        if (Boss)
        {
            PlaceAgainstTusk();
        }
        else
        {
            PlaceOnLeftEdge();
        }

        State = SummitState.Playing;
        StartedAt = now;
        _steps.Clear();
        NextRound();
        BeginTurn(now);
    }

    // The left edge's rows 0, 2 and 4, shuffled (or the tiles the game was given).
    private void PlaceOnLeftEdge()
    {
        var rows = new List<int> { 0, 2, 4 };
        foreach (var ninja in _ninjas)
        {
            if (_starts is not null)
            {
                (ninja.X, ninja.Y) = _starts(ninja.Role);
                continue;
            }

            var row = rows[_random(rows.Count)];
            rows.Remove(row);
            (ninja.X, ninja.Y) = (0, row);
        }
    }

    private void BeginTurn(DateTimeOffset now)
    {
        foreach (var ninja in _ninjas)
        {
            ninja.Plan = null;
            ninja.AtSnowman = null;
            ninja.AtNinja = null;
            ninja.Helping = false;
            // A stuck ninja with no revive card has nothing to plan.
            ninja.Ready = ninja.Stuck && !ninja.HasReviveCard;
        }

        Deadline = now + ShowFor + PlanWithin;
        Version++;
    }

    private void NextRound()
    {
        Round++;
        _snowmen.Clear();
        _steps.Add(new SummitStep(SummitStepKind.Round, null, -1, 0, 0, Round));
        if (Boss)
        {
            SpawnTusk();
            return;
        }

        foreach (var spawn in _rounds?.Invoke(Round) ?? DrawRound())
        {
            // A tile taken (a ninja standing where a round's snowman comes up) gives way to the first free one on the right.
            var (x, y) = Taken(spawn.X, spawn.Y) ? SpawnTiles().FirstOrDefault((-1, -1)) : (spawn.X, spawn.Y);
            if (x < 0)
            {
                break;
            }

            var snowman = new Snowman(_nextSnowman++, spawn.Kind, x, y);
            _snowmen.Add(snowman);
            _steps.Add(new SummitStep(SummitStepKind.Spawn, null, snowman.Id, snowman.X, snowman.Y, 0));
        }
    }

    // 1 to 3 snowmen of any kinds, each on a free tile of the right-hand columns.
    private List<SummitSpawn> DrawRound()
    {
        var spawns = new List<SummitSpawn>();
        var count = 1 + _random(MostSnowmen);
        for (var n = 0; n < count; n++)
        {
            var kind = (SnowmanKind)_random(3);
            var free = SpawnTiles().Where(t => !spawns.Exists(s => (s.X, s.Y) == t)).ToList();
            if (free.Count == 0)
            {
                break;
            }

            var (fx, fy) = free[_random(free.Count)];
            spawns.Add(new SummitSpawn(kind, fx, fy));
        }

        return spawns;
    }

    // The free tiles of the right-hand columns, left to right, each top to bottom.
    private IEnumerable<(int X, int Y)> SpawnTiles()
    {
        for (var x = SpawnFrom; x < Columns; x++)
        {
            for (var y = 0; y < Rows; y++)
            {
                if (!Taken(x, y))
                {
                    yield return (x, y);
                }
            }
        }
    }

    // The turn plays out: the ninjas move, strike and heal, the power cards go off, the revive cards are played; the snowmen
    // move and strike; the teammates helped up get up, and the flames burn. Then the round or the game may be over.
    private void Resolve(DateTimeOffset now, bool timeUp = false)
    {
        var unplanned = timeUp && Unplanned;
        _steps.Clear();
        Turns++;
        var standing = _ninjas.Where(n => n.Standing).ToList();
        foreach (var ninja in standing)
        {
            MoveNinja(ninja);
        }

        foreach (var ninja in standing.Where(n => n.Plan?.Action == SummitAction.Target))
        {
            Strike(ninja);
        }

        var cards = standing.Where(n => n.Plan?.Action == SummitAction.Card && n.Cards > 0).ToList();
        // Against Tusk the Sensei's beam, the turn it lands, counts in a combo, and goes off before the ninjas' cards.
        var combo = cards.Count + (Boss && SenseiPower == SenseiCharged ? 1 : 0) > 1;
        if (Boss)
        {
            SenseiTurn(anyCard: cards.Count > 0);
        }

        foreach (var ninja in cards)
        {
            PlayCard(ninja, combo);
        }

        foreach (var ninja in _ninjas.Where(n => n.Stuck && n.HasReviveCard && n.Plan?.Action == SummitAction.Revive))
        {
            ninja.HasReviveCard = false;
            ninja.Health = ninja.Stats.Health;
            _steps.Add(new SummitStep(SummitStepKind.Revive, ninja.Role, -1, ninja.X, ninja.Y, ninja.Health));
        }

        foreach (var snowman in _snowmen.ToList())
        {
            if (snowman.Kind == SnowmanKind.Tusk)
            {
                TuskTurn(snowman);
            }
            else
            {
                SnowmanTurn(snowman);
            }
        }

        HelpUp();
        Burn();
        CountIdle(unplanned);
        AfterTurn(now);
    }

    private void MoveNinja(SummitNinja ninja)
    {
        if (ninja.Plan is not { } plan || (plan.X, plan.Y) == (ninja.X, ninja.Y))
        {
            return;
        }

        (ninja.X, ninja.Y) = (plan.X, plan.Y);
        _steps.Add(new SummitStep(SummitStepKind.Move, ninja.Role, -1, ninja.X, ninja.Y, 0));
        Fill(ninja);
    }

    // A strike at a snowman still standing, or the snow ninja's heal of a teammate still standing; a help up waits for the
    // end of the turn (HelpUp).
    private void Strike(SummitNinja ninja)
    {
        if (ninja.AtSnowman is { } id && _snowmen.Find(s => s.Id == id) is { } snowman)
        {
            _steps.Add(new SummitStep(SummitStepKind.Throw, ninja.Role, -1, snowman.X, snowman.Y, 0));
            Fill(ninja);
            Harm(snowman, Raged(ninja));
            return;
        }

        // The teammate may have moved: a heal reaches it only where it is now.
        if (!ninja.Helping && ninja.AtNinja is { } role && Ninja(role) is { Standing: true } mate
            && Distance(ninja.X, ninja.Y, mate.X, mate.Y) <= ninja.Stats.Range)
        {
            _steps.Add(new SummitStep(SummitStepKind.Throw, ninja.Role, -1, mate.X, mate.Y, 0));
            Fill(ninja);
            Heal(mate, Raged(ninja));
        }
    }

    // The ninja's strike or heal, half as much again with rage, which it uses up.
    private static int Raged(SummitNinja ninja)
    {
        var amount = ninja.Stats.Attack;
        if (!ninja.Rage)
        {
            return amount;
        }

        ninja.Rage = false;
        return amount * 3 / 2;
    }

    // A power card on its tile and those round it: each snowman there takes its value (water twice that; fire stuns it), and a
    // snow card heals each standing ninja there as much. In a combo (two or more cards in a turn), snow shields every standing
    // ninja, water gives each rage, and fire sets the snowmen there burning.
    private void PlayCard(SummitNinja ninja, bool combo)
    {
        var plan = ninja.Plan ?? throw new InvalidOperationException("A card is played by plan.");
        ninja.Cards--;
        _steps.Add(new SummitStep(SummitStepKind.Card, ninja.Role, -1, plan.TargetX, plan.TargetY, combo ? 1 : 0));
        CardGoesOff(ninja.Role, plan.TargetX, plan.TargetY, combo);
    }

    // A card of <element> on <x>, <y> (a ninja's, or a landing of the Sensei's beam): as PlayCard says.
    private void CardGoesOff(Element element, int x, int y, bool combo)
    {
        var area = CardArea(x, y).ToHashSet();
        foreach (var snowman in _snowmen.Where(s => Covers(area, s)).ToList())
        {
            snowman.Stunned |= element == Element.Fire;
            if (combo && element == Element.Fire && snowman.Burning == 0)
            {
                snowman.Burning = FlameTurns;
            }

            Harm(snowman, element == Element.Water ? CardValue * 2 : CardValue);
        }

        if (element == Element.Snow)
        {
            foreach (var mate in _ninjas.Where(n => n.Standing && area.Contains((n.X, n.Y))))
            {
                Heal(mate, CardValue);
            }
        }

        if (!combo || element == Element.Fire)
        {
            return;
        }

        foreach (var mate in _ninjas.Where(n => n.Standing))
        {
            if (element == Element.Snow)
            {
                mate.Shield = true;
            }
            else
            {
                mate.Rage = true;
            }
        }
    }

    // Whether a card's tiles reach a snowman: its tile among them; Tusk's, any of them on or next to his (he fills them).
    private static bool Covers(HashSet<(int X, int Y)> area, Snowman snowman) =>
        area.Contains((snowman.X, snowman.Y))
        || (snowman.Kind == SnowmanKind.Tusk && area.Any(t => Math.Abs(t.X - snowman.X) <= 1 && Math.Abs(t.Y - snowman.Y) <= 1));

    // A snowman's turn, unless stunned: the move and target where it does the most harm, the first of equals drawn by lot;
    // with no ninja in reach from anywhere it can go, it walks towards the nearest, round whoever is in the way.
    private void SnowmanTurn(Snowman snowman)
    {
        if (snowman.Health <= 0 || snowman.Stunned)
        {
            return;
        }

        var options = SnowmanMoves(snowman)
            .SelectMany(tile => Reachable(snowman, tile).Select(target => (Tile: tile, Target: target, Harm: HarmFrom(snowman, tile, target))))
            .ToList();
        if (options.Count == 0)
        {
            if (Closest(snowman) is { } toward)
            {
                MoveSnowman(snowman, toward);
            }

            return;
        }

        var most = options.Max(o => o.Harm);
        var best = options.Where(o => o.Harm == most).ToList();
        var (tile, target, _) = best[_random(best.Count)];
        MoveSnowman(snowman, tile);
        SnowmanStrike(snowman, target);
    }

    // The tiles a snowman may stand on this turn: its own, and every empty tile within its move.
    private List<(int X, int Y)> SnowmanMoves(Snowman snowman)
    {
        var tiles = new List<(int X, int Y)>();
        for (var x = 0; x < Columns; x++)
        {
            for (var y = 0; y < Rows; y++)
            {
                if ((x, y) == (snowman.X, snowman.Y) || (Distance(snowman.X, snowman.Y, x, y) <= snowman.Stats.Move && !Taken(x, y)))
                {
                    tiles.Add((x, y));
                }
            }
        }

        return tiles;
    }

    // The standing ninjas within a snowman's reach of a tile (a brute's only straight across or up or down).
    private IEnumerable<SummitNinja> Reachable(Snowman snowman, (int X, int Y) tile) =>
        _ninjas.Where(n => n.Standing && Distance(tile.X, tile.Y, n.X, n.Y) <= snowman.Stats.Range);

    // The harm a snowman's strike from a tile would do: a slinger's more from afar, a lobber's and a brute's on the
    // ninjas round its target too.
    private int HarmFrom(Snowman snowman, (int X, int Y) tile, SummitNinja target) => snowman.Kind switch
    {
        SnowmanKind.Slinger => SlingerDamage(Distance(tile.X, tile.Y, target.X, target.Y)),
        _ => snowman.Stats.Attack + (Splashed(snowman.Kind, tile, target).Count() * (snowman.Stats.Attack / 2)),
    };

    /// <summary>A slinger's throw: 3, and one more for every tile past the first.</summary>
    public static int SlingerDamage(int distance) => StatsOf(SnowmanKind.Slinger).Attack + Math.Max(0, distance - 1);

    // The standing ninjas besides the target a strike from <tile> also hits: round it for a lobber, either side of it across
    // the swipe for a brute.
    private IEnumerable<SummitNinja> Splashed(SnowmanKind kind, (int X, int Y) tile, SummitNinja target)
    {
        if (kind == SnowmanKind.Lobber)
        {
            return _ninjas.Where(n => n != target && n.Standing && Math.Abs(n.X - target.X) <= 1 && Math.Abs(n.Y - target.Y) <= 1);
        }

        if (kind != SnowmanKind.Brute)
        {
            return [];
        }

        // Struck across (the same row), the swipe goes up and down; struck up or down (the same column), left and right.
        (int X, int Y)[] sides = tile.Y == target.Y
            ? [(target.X, target.Y - 1), (target.X, target.Y + 1)]
            : [(target.X - 1, target.Y), (target.X + 1, target.Y)];
        return _ninjas.Where(n => n.Standing && sides.Contains((n.X, n.Y)));
    }

    // The turns a snowman needs to get to each free tile's nearest place to strike a standing ninja from, that tile itself
    // being 0, landing only on free tiles; no number for a tile with no way to one.
    private Dictionary<(int X, int Y), int> TurnsToStrike(Snowman snowman)
    {
        var free = Enumerable.Range(0, Columns * Rows).Select(n => (X: n % Columns, Y: n / Columns))
            .Where(t => t == (snowman.X, snowman.Y) || !Taken(t.X, t.Y))
            .ToList();
        var turns = new Dictionary<(int X, int Y), int>();
        var edge = free.Where(t => Reachable(snowman, t).Any()).ToList();
        for (var turn = 0; edge.Count > 0; turn++)
        {
            foreach (var tile in edge)
            {
                turns[tile] = turn;
            }

            var last = edge;
            edge = [.. free.Where(t => !turns.ContainsKey(t) && last.Exists(e => Distance(e.X, e.Y, t.X, t.Y) <= snowman.Stats.Move))];
        }

        return turns;
    }

    // Of the tiles the snowman can go to, those the fewest turns from striking (all of them, when it has no way to a ninja);
    // of those, for each standing ninja, the one nearest it; of those, the nearest the snowman. By how near a ninja is alone,
    // it would walk to and fro behind a stuck one for ever.
    private (int X, int Y)? Closest(Snowman snowman)
    {
        var tiles = SnowmanMoves(snowman).Where(t => (t.X, t.Y) != (snowman.X, snowman.Y)).ToList();
        if (tiles.Count == 0)
        {
            return null;
        }

        var away = TurnsToStrike(snowman);
        var fewest = tiles.Min(t => away.GetValueOrDefault(t, int.MaxValue));
        tiles = [.. tiles.Where(t => away.GetValueOrDefault(t, int.MaxValue) == fewest)];
        var near = _ninjas.Where(n => n.Standing)
            .Select(n => tiles.MinBy(t => Distance(t.X, t.Y, n.X, n.Y)))
            .ToList();
        return near.Count == 0 ? null : near.MinBy(t => Distance(t.X, t.Y, snowman.X, snowman.Y));
    }

    private void MoveSnowman(Snowman snowman, (int X, int Y) tile)
    {
        if (tile == (snowman.X, snowman.Y))
        {
            return;
        }

        (snowman.X, snowman.Y) = tile;
        _steps.Add(new SummitStep(SummitStepKind.Move, null, snowman.Id, tile.X, tile.Y, 0));
    }

    private void SnowmanStrike(Snowman snowman, SummitNinja target)
    {
        _steps.Add(new SummitStep(SummitStepKind.Throw, null, snowman.Id, target.X, target.Y, 0));
        var splashed = Splashed(snowman.Kind, (snowman.X, snowman.Y), target).ToList();
        var damage = snowman.Kind == SnowmanKind.Slinger
            ? SlingerDamage(Distance(snowman.X, snowman.Y, target.X, target.Y))
            : snowman.Stats.Attack;
        Hurt(target, damage);
        foreach (var other in splashed)
        {
            Hurt(other, snowman.Stats.Attack / 2);
        }
    }

    // A hit on a ninja: its shield takes it if it has one; else it loses the health, and with none left is stuck in the
    // snow (any heal or help it planned, or planned for it, is off).
    private void Hurt(SummitNinja ninja, int damage)
    {
        if (!ninja.Standing)
        {
            return;
        }

        if (ninja.Shield)
        {
            ninja.Shield = false;
            _steps.Add(new SummitStep(SummitStepKind.Shielded, ninja.Role, -1, ninja.X, ninja.Y, 0));
            return;
        }

        var lost = Math.Min(damage, ninja.Health);
        ninja.Health -= lost;
        _steps.Add(new SummitStep(SummitStepKind.Hit, ninja.Role, -1, ninja.X, ninja.Y, lost));
        if (ninja.Health > 0)
        {
            Fill(ninja);
            return;
        }

        ninja.Rage = false;
        ninja.Helping = false;
        _steps.Add(new SummitStep(SummitStepKind.Stuck, ninja.Role, -1, ninja.X, ninja.Y, 0));
    }

    private void Heal(SummitNinja ninja, int amount)
    {
        var gained = Math.Min(amount, ninja.Stats.Health - ninja.Health);
        if (gained <= 0)
        {
            return;
        }

        ninja.Health += gained;
        _steps.Add(new SummitStep(SummitStepKind.Heal, ninja.Role, -1, ninja.X, ninja.Y, gained));
    }

    private void Harm(Snowman snowman, int damage)
    {
        if (snowman.Health <= 0)
        {
            return;
        }

        var lost = Math.Min(damage, snowman.Health);
        snowman.Health -= lost;
        _steps.Add(new SummitStep(SummitStepKind.Hit, null, snowman.Id, snowman.X, snowman.Y, lost));
        if (snowman.Health > 0)
        {
            return;
        }

        _snowmen.Remove(snowman);
        _steps.Add(new SummitStep(SummitStepKind.Melted, null, snowman.Id, snowman.X, snowman.Y, 0));
    }

    // A stuck ninja gets up when a teammate still standing spent its turn helping it.
    private void HelpUp()
    {
        foreach (var helper in _ninjas.Where(n => n.Standing && n.Helping))
        {
            if (helper.AtNinja is { } role && Ninja(role) is { Stuck: true } mate)
            {
                mate.Health = HelpedUpWith;
                _steps.Add(new SummitStep(SummitStepKind.Revive, mate.Role, -1, mate.X, mate.Y, mate.Health));
            }
        }
    }

    // A fire combo's flames burn each snowman they are on; and a stun lasts the snowmen's one turn.
    private void Burn()
    {
        foreach (var snowman in _snowmen.ToList())
        {
            snowman.Stunned = false;
            if (snowman.Burning > 0)
            {
                snowman.Burning--;
                Harm(snowman, FlameDamage);
            }
        }
    }

    // Whether snowmen are left and none of them has a way to a ninja standing.
    private bool StandOff() =>
        !Boss && _snowmen.Count > 0 && !_snowmen.Exists(snowman => TurnsToStrike(snowman).ContainsKey((snowman.X, snowman.Y)));

    // A turn nobody planned in a stand-off waits to be seen (Seen); any other, or one the last of which wasn't seen, starts the
    // count anew.
    private void CountIdle(bool unplanned)
    {
        var unseen = _idle;
        _idle = unplanned && StandOff();
        if (unseen || !_idle)
        {
            _blockedFor = 0;
        }

        foreach (var ninja in _ninjas)
        {
            ninja.Watching = false;
        }
    }

    // Every ninja stuck (or gone) loses the game; every snowman melted ends the round, the third the game, won.
    private void AfterTurn(DateTimeOffset now)
    {
        if (!_ninjas.Exists(n => n.Standing))
        {
            End(won: false, now);
            return;
        }

        if (_snowmen.Count == 0)
        {
            if (Boss || Round >= Rounds)
            {
                End(won: true, now);
                return;
            }

            NextRound();
        }

        BeginTurn(now);
    }

    // The power meter fills; full, it gives a card of the ninja's element, if it has room for one.
    private static void Fill(SummitNinja ninja)
    {
        ninja.Meter += MeterStep;
        if (ninja.Meter < MeterFull)
        {
            return;
        }

        ninja.Meter = 0;
        ninja.Cards = Math.Min(MaxCards, ninja.Cards + 1);
    }

    private void End(bool won, DateTimeOffset now)
    {
        State = SummitState.Over;
        Won = won;
        EndedAt = now;
        foreach (var ninja in _ninjas)
        {
            ninja.Plan = null;
            ninja.Ready = false;
        }

        Version++;
    }
}
