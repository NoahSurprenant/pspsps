namespace Pspsps.Domain.Dojo;

/// <summary>What Tusk does on his turn.</summary>
public enum TuskAttack
{
    /// <summary>He stamps: a wave of rock pushes every ninja as far left as it can go, and hurts each standing one.</summary>
    Push,

    /// <summary>Icicles fall on tiles drawn by lot, and now and then on ninjas.</summary>
    IcicleRandom,

    /// <summary>Icicles fall along two rows side by side, the next pair down each time: rows 0 and 1, 1 and 2, 2 and 3, 3 and 4, then again.</summary>
    IciclePaired,
}

/// <summary>
/// The fight against Tusk in his ice cave (<see cref="AgainstTusk"/>): Summit Siege's field, planning, roles, power cards and
/// revives, for a team of up to three ninjas with the Sensei on their side, against one boss. Tusk stands on
/// <see cref="TuskTile"/> and fills the tiles round him on his left and above and below (<see cref="Blocked"/>), never moves,
/// and has more health the more ninjas started (<see cref="TuskHealthFor"/>). Each turn he attacks if a standing ninja is
/// within <see cref="TuskReach"/> of him and he isn't stunned: a <see cref="TuskAttack.Push"/> or random icicles first, then
/// after either a paired row of icicles, then after that random icicles again, or a push, likelier the nearer the ninja he
/// aims at (<see cref="PushChance"/>). The Sensei stands on <see cref="SenseiTile"/>; every third turn he unleashes a beam of
/// his element on three tiles across the middle row, snow first, then fire, then water, and round again; it counts in a
/// combo. Beating Tusk pays by how much of his health the team took, win or lose (<see cref="TuskPayFor"/>).
/// </summary>
public sealed partial class SummitSiege
{
    /// <summary>The damage each of Tusk's attacks does a ninja it hits.</summary>
    public const int TuskAttackDamage = 10;

    /// <summary>How far Tusk looks for a ninja to attack.</summary>
    public const int TuskReach = 9;

    /// <summary>The Sensei's power the turn before his beam: gathered (his beam counts in that turn's combo).</summary>
    public const int SenseiCharged = 2;

    /// <summary>Where Tusk stands: the middle of the right-hand column.</summary>
    public static (int X, int Y) TuskTile { get; } = (Columns - 1, Rows / 2);

    /// <summary>Where the Sensei stands: the middle of the left-hand column.</summary>
    public static (int X, int Y) SenseiTile { get; } = (0, Rows / 2);

    /// <summary>Where the ninjas start against Tusk, shuffled: round the Sensei.</summary>
    public static IReadOnlyList<(int X, int Y)> TuskStarts { get; } = [(0, 1), (1, 2), (0, 3)];

    /// <summary>The tiles the Sensei's beam lands on, left to right along the middle row.</summary>
    public static IReadOnlyList<(int X, int Y)> BeamTiles { get; } = [(1, 2), (4, 2), (7, 2)];

    /// <summary>The pairs of rows Tusk's paired icicles fall on, in turn.</summary>
    public static IReadOnlyList<(int First, int Second)> IciclePairs { get; } = [(0, 1), (1, 2), (2, 3), (3, 4)];

    /// <summary>Lets a chance be drawn with the game's whole-number draw: a share of this.</summary>
    private const int Precision = 1_000_000;

    private TuskAttack _nextAttack;
    private Func<int, int> _tuskHealth = TuskHealthFor;
    private int _nextPair;
    private Snowman? _tusk;

    /// <summary>Whether this is the fight against Tusk (<see cref="AgainstTusk"/>), not the snowmen's three rounds.</summary>
    public bool Boss { get; }

    /// <summary>Tusk, once the fight started: on the field until his health runs out, kept here after.</summary>
    public Snowman? Tusk => _tusk;

    /// <summary>What Tusk does next.</summary>
    public TuskAttack NextAttack => _nextAttack;

    /// <summary>How many ninjas started the fight against Tusk (his health is by it).</summary>
    public int Team { get; private set; }

    /// <summary>The Sensei's element: his beam's. Snow first, then fire, then water, and round again.</summary>
    public Element SenseiElement { get; private set; } = Element.Snow;

    /// <summary>
    /// The Sensei's power: up by one every turn, 1 to 3. At <see cref="SenseiCharged"/> he gathers it; at 3 his beam goes off,
    /// and the turn after he starts again at 1 with the next element. 0 before the first turn.
    /// </summary>
    public int SenseiPower { get; private set; }

    /// <summary>
    /// A fight against Tusk at his ice cave, waiting for its ninjas: it starts once every role is taken, or sooner when a cat
    /// seated asks (<see cref="Begin"/>).
    /// </summary>
    /// <param name="random">A number from 0 up to but not including its argument: the ninjas' start tiles, Tusk's first attack, the icicles' tiles, and his chances.</param>
    /// <param name="starts">The tile each role starts on; by default <see cref="TuskStarts"/>, shuffled with <paramref name="random"/>.</param>
    /// <param name="health">Tusk's health for a team of so many ninjas; by default <see cref="TuskHealthFor"/>.</param>
    public static SummitSiege AgainstTusk(Func<int, int> random, Func<Element, (int X, int Y)>? starts = null, Func<int, int>? health = null) =>
        new(random, starts, boss: true) { _tuskHealth = health ?? TuskHealthFor };

    /// <summary>Tusk's health for a team of <paramref name="ninjas"/>: 300 for one, 500 for two, 800 for three.</summary>
    public static int TuskHealthFor(int ninjas) => ninjas switch
    {
        <= 1 => 300,
        2 => 500,
        _ => 800,
    };

    /// <summary>
    /// The chance Tusk follows paired icicles with a push rather than random icicles, with the ninja he aimed at
    /// <paramref name="distance"/> tiles away: 1 - (distance - 1) / 7, as a size.
    /// </summary>
    public static double PushChance(int distance) => Math.Abs(1 - ((distance - 1) / 7.0));

    /// <summary>
    /// What a fight against Tusk pays each of its ninjas, by the share of his health left (in whole percent, a half to the
    /// even one), once he was hurt at all: beaten, 2100 experience and 660 coins; 10% or less left, 1290 and 420; 20% or less,
    /// 1050 and 300; 30% or less, 340 and 180; else 90 and 60. Never hurt, nothing.
    /// </summary>
    public static (int Experience, int Coins) TuskPayFor(int health, int maxHealth)
    {
        if (maxHealth <= 0 || health >= maxHealth)
        {
            return (0, 0);
        }

        var left = (int)Math.Round(Math.Max(0, health) * 100.0 / maxHealth, MidpointRounding.ToEven);
        return left switch
        {
            <= 0 => (2100, 660),
            <= 10 => (1290, 420),
            <= 20 => (1050, 300),
            <= 30 => (340, 180),
            _ => (90, 60),
        };
    }

    /// <summary>What the fight against Tusk pays each of its ninjas as it stands (<see cref="TuskPayFor"/>); nothing for any other game.</summary>
    public (int Experience, int Coins) TuskPay => _tusk is { } tusk ? TuskPayFor(tusk.Health, tusk.MaxHealth) : (0, 0);

    /// <summary>
    /// Starts the fight against Tusk with the ninjas seated, fewer than three, when one of them (<paramref name="id"/>) asks.
    /// Only the fight against Tusk starts short; a game going or over is left as it is.
    /// </summary>
    public void Begin(Guid id, DateTimeOffset now)
    {
        if (!Boss)
        {
            throw new DomainException("Summit Siege starts when all three ninjas are here.");
        }

        if (State != SummitState.Waiting)
        {
            return;
        }

        if (Ninja(id) is null)
        {
            throw new DomainException("Take a role first.");
        }

        Start(now);
    }

    /// <summary>Whether the tile is taken by the Sensei or by Tusk's bulk (the tiles round his, on his left and above and below).</summary>
    public bool Blocked(int x, int y)
    {
        if (!Boss)
        {
            return false;
        }

        if ((x, y) == SenseiTile)
        {
            return true;
        }

        var (tx, ty) = TuskTile;
        return (x, y) != (tx, ty) && x >= tx - 1 && x <= tx && Math.Abs(y - ty) <= 1;
    }

    /// <summary>
    /// How far a tile is from where a snowman can be struck: its own tile; for Tusk, the nearest tile of his bulk (his tile
    /// and those round it, on the field), any of which a ninja may aim at.
    /// </summary>
    public static int ReachTo(int x, int y, Snowman snowman)
    {
        ArgumentNullException.ThrowIfNull(snowman);
        return snowman.Kind != SnowmanKind.Tusk
            ? Distance(x, y, snowman.X, snowman.Y)
            : BulkOf(snowman).Min(t => Distance(x, y, t.X, t.Y));
    }

    // Tusk's bulk: his tile and the tiles round it, on the field.
    private static IEnumerable<(int X, int Y)> BulkOf(Snowman tusk) =>
        CardArea(tusk.X, tusk.Y);

    // The snowman a tile aimed at is: the one on it, or Tusk when it is a tile of his bulk.
    private Snowman? SnowmanAt(int x, int y) =>
        _snowmen.Find(s => (s.X, s.Y) == (x, y))
        ?? _snowmen.Find(s => s.Kind == SnowmanKind.Tusk && BulkOf(s).Contains((x, y)));

    // Against Tusk: the ninjas round the Sensei, on the start tiles shuffled.
    private void PlaceAgainstTusk()
    {
        Team = _ninjas.Count;
        var tiles = TuskStarts.ToList();
        foreach (var ninja in _ninjas)
        {
            if (_starts is not null)
            {
                (ninja.X, ninja.Y) = _starts(ninja.Role);
                continue;
            }

            var tile = tiles[_random(tiles.Count)];
            tiles.Remove(tile);
            (ninja.X, ninja.Y) = tile;
        }
    }

    private void SpawnTusk()
    {
        var (x, y) = TuskTile;
        var tusk = new Snowman(_nextSnowman++, SnowmanKind.Tusk, x, y);
        tusk.MaxHealth = tusk.Health = _tuskHealth(Team);
        _tusk = tusk;
        _snowmen.Add(tusk);
        _steps.Add(new SummitStep(SummitStepKind.Spawn, null, tusk.Id, x, y, 0));
    }

    // The Sensei's power goes up; at its third step his beam lands on each of BeamTiles as a card of his element (a combo's
    // too when a ninja plays a card the same turn), while Tusk stands.
    private void SenseiTurn(bool anyCard)
    {
        SenseiPower++;
        if (SenseiPower > 3)
        {
            SenseiPower = 1;
            SenseiElement = SenseiElement switch
            {
                Element.Snow => Element.Fire,
                Element.Fire => Element.Water,
                _ => Element.Snow,
            };
        }

        if (SenseiPower == SenseiCharged)
        {
            _steps.Add(new SummitStep(SummitStepKind.Charge, SenseiElement, -1, SenseiTile.X, SenseiTile.Y, 0));
            return;
        }

        if (SenseiPower != 3 || _snowmen.Count == 0)
        {
            return;
        }

        foreach (var (x, y) in BeamTiles)
        {
            _steps.Add(new SummitStep(SummitStepKind.Beam, SenseiElement, -1, x, y, anyCard ? 1 : 0));
            CardGoesOff(SenseiElement, x, y, anyCard);
        }
    }

    // Tusk's turn: the standing ninja he aims at is the first within his reach, left to right, each column top to bottom.
    // With none, or stunned, he does nothing (and his next attack stays the same).
    private void TuskTurn(Snowman tusk)
    {
        if (tusk.Health <= 0)
        {
            return;
        }

        var target = _ninjas.Where(n => n.Standing && Distance(tusk.X, tusk.Y, n.X, n.Y) <= TuskReach)
            .OrderBy(n => n.X).ThenBy(n => n.Y).FirstOrDefault();
        if (target is null || tusk.Stunned)
        {
            return;
        }

        switch (_nextAttack)
        {
            case TuskAttack.Push:
                TuskPush(tusk);
                break;
            case TuskAttack.IcicleRandom:
                IciclesAtRandom(tusk);
                break;
            default:
                IciclesPaired(tusk);
                break;
        }

        NextTuskAttack(tusk, target);
    }

    // After a push or random icicles, paired icicles; after those, random icicles, or a push by PushChance.
    private void NextTuskAttack(Snowman tusk, SummitNinja target)
    {
        if (_nextAttack is TuskAttack.Push or TuskAttack.IcicleRandom)
        {
            _nextAttack = TuskAttack.IciclePaired;
            return;
        }

        var chance = PushChance(Distance(tusk.X, tusk.Y, target.X, target.Y));
        _nextAttack = _random(Precision) <= chance * Precision ? TuskAttack.Push : TuskAttack.IcicleRandom;
    }

    // Every ninja on the field (stuck too), left to right, goes to the left-most tile of its row that was free before the
    // push and no ninja pushed earlier takes; with none to its left it stays. Then each standing one is hurt.
    private void TuskPush(Snowman tusk)
    {
        _steps.Add(new SummitStep(SummitStepKind.Push, null, tusk.Id, tusk.X, tusk.Y, 0));
        var pushed = _ninjas.Where(n => !n.Left).OrderBy(n => n.X).ToList();
        var landed = new List<(int X, int Y)>();
        var moves = new List<(SummitNinja Ninja, int X)>();
        foreach (var ninja in pushed)
        {
            var x = Enumerable.Range(0, ninja.X).Where(left => !landed.Contains((left, ninja.Y)) && !Taken(left, ninja.Y)).DefaultIfEmpty(ninja.X).First();
            landed.Add((x, ninja.Y));
            moves.Add((ninja, x));
        }

        foreach (var (ninja, x) in moves.Where(m => m.X < m.Ninja.X))
        {
            ninja.X = x;
            _steps.Add(new SummitStep(SummitStepKind.Move, ninja.Role, -1, ninja.X, ninja.Y, 0));
        }

        foreach (var ninja in pushed)
        {
            Hurt(ninja, TuskAttackDamage);
        }
    }

    // 1 to 6 less the ninjas still in tiles drawn from the whole field, and, at a chance of a tenth a ninja and a fifth, 1 to
    // as many ninjas as are still in drawn from them, each once.
    private void IciclesAtRandom(Snowman tusk)
    {
        var ninjas = _ninjas.Where(n => !n.Left).ToList();
        var field = Enumerable.Range(0, Columns * Rows).Select(n => (X: n / Rows, Y: n % Rows)).ToList();
        var tiles = Draw(field, 1 + _random(Math.Max(1, 6 - ninjas.Count)));
        if (_random(Precision) <= ((ninjas.Count / 10.0) + 0.2) * Precision)
        {
            tiles.AddRange(Draw([.. ninjas.Select(n => (n.X, n.Y))], 1 + _random(ninjas.Count)));
        }

        foreach (var (x, y) in tiles.Distinct())
        {
            Icicle(tusk, x, y);
        }
    }

    // Along the next pair of rows, from the right-hand column to the left.
    private void IciclesPaired(Snowman tusk)
    {
        var (first, second) = IciclePairs[_nextPair];
        _nextPair = (_nextPair + 1) % IciclePairs.Count;
        for (var x = Columns - 1; x >= 0; x--)
        {
            Icicle(tusk, x, first);
            Icicle(tusk, x, second);
        }
    }

    private void Icicle(Snowman tusk, int x, int y)
    {
        _steps.Add(new SummitStep(SummitStepKind.Icicle, null, tusk.Id, x, y, 0));
        if (_ninjas.Find(n => n.Standing && (n.X, n.Y) == (x, y)) is { } hit)
        {
            Hurt(hit, TuskAttackDamage);
        }
    }

    // <count> of <from>, each drawn once by lot.
    private List<(int X, int Y)> Draw(List<(int X, int Y)> from, int count)
    {
        var pool = from.ToList();
        var drawn = new List<(int X, int Y)>();
        for (var n = 0; n < count && pool.Count > 0; n++)
        {
            var at = _random(pool.Count);
            drawn.Add(pool[at]);
            pool.RemoveAt(at);
        }

        return drawn;
    }
}
