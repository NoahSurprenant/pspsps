namespace Pspsps.Domain.Flight;

/// <summary>What a flight is doing.</summary>
public enum FlightPhase
{
    Flying,
    Landed,
    Chute,
    Over,
}

/// <summary>One change of what the player holds, from a tick on.</summary>
public readonly record struct FlightMove(int Tick, int Buttons);

/// <summary>A spot in a level, in ten-thousandths of a metre.</summary>
public readonly record struct FlightSpot(int X, int Y);

/// <summary>
/// Island Flight, tick by tick (client/src/flight.ts flies the same steps, so the browser shows at once what the server will
/// count): a cat with a jetpack flies round the island seen from the side, five levels from landing pad to landing pad.
/// Thrust burns fuel; a dry tank means falling until a can is caught or the spare jetpack is on, and with no spare left a
/// parachute ends the flight. Everything is whole numbers, so every pod and browser flies a flight alike from the same moves
/// (tests/Pspsps.Domain.Test/flight-cases.json). A tick is a thirtieth of a second, a length a ten-thousandth of a metre.
/// </summary>
public sealed class IslandFlight
{
    public const int TicksPerSecond = 30;

    /// <summary>No flight lasts longer than twenty minutes.</summary>
    public const int MostTicks = 20 * 60 * TicksPerSecond;

    public const int Up = 1;
    public const int Left = 2;
    public const int Right = 4;
    public const int Down = 8;

    /// <summary>Pressed on a pad: on to the next level.</summary>
    public const int GoOn = 16;

    /// <summary>Held while the player is away: nothing moves.</summary>
    public const int Pause = 32;

    /// <summary>Every button a move can hold.</summary>
    public const int AllButtons = 63;

    /// <summary>A full tank, what a can adds, and what a bump, a splash or a hard landing spills.</summary>
    public const int Tank = 3000;
    public const int CanFuel = 1500;
    public const int BumpCost = 200;
    public const int SplashCost = 200;
    public const int ThudCost = 100;

    public const int SpareAtStart = 1;
    public const int MostSpares = 3;
    public const int GemPoints = 5;

    /// <summary>What a full tank would add to the score at a landing.</summary>
    public const int FuelPoints = 10;

    private const int Metre = 10000;
    private const int Tenth = 1000;
    private const int UpBurn = 4;
    private const int SideBurn = 2;
    private const int Gravity = 50;
    private const int Dive = 40;
    private const int Thrust = 110;
    private const int SideThrust = 50;
    private const int MostUp = 1500;
    private const int MostDown = 1500;
    private const int MostDive = 2300;
    private const int MostSide = 1900;
    private const int HardLanding = 1300;
    private const int ChuteFall = 700;
    private const int ChuteSide = 500;

    /// <summary>How long a cat falls with a dry tank before the spare is on, or the parachute opens.</summary>
    private const int DryTicks = 45;

    /// <summary>How long after a bump nothing bumps again.</summary>
    private const int ShieldTicks = 45;
    private const int SettleTicks = 12;

    /// <summary>The top of the sky, how far in from a level's ends the cat stays, how high a step it goes up without a bump.</summary>
    private const int Ceiling = 17 * Metre;
    private const int Inset = 8 * Tenth;
    private const int Step = 4 * Tenth;

    /// <summary>Half the cat's width against walls, its middle over its feet, how near a pickup is taken, how wide it is to a thing that bumps it.</summary>
    private const int Half = 4 * Tenth;
    private const int Middle = 7 * Tenth;
    private const int Reach = 11 * Tenth;
    private const int Body = 5 * Tenth;

    private readonly IReadOnlyList<FlightLevel> _levels;
    private readonly HashSet<int> _coins = [];
    private readonly HashSet<int> _gems = [];
    private readonly HashSet<int> _cans = [];
    private readonly HashSet<int> _spares = [];
    private IReadOnlyList<FlightSpot> _coinSpots = [];
    private IReadOnlyList<FlightSpot> _gemSpots = [];
    private IReadOnlyList<FlightSpot> _canSpots = [];
    private IReadOnlyList<FlightSpot> _spareSpots = [];
    private int _held;
    private int _settled;
    private int _dryFor;
    private int _shield;
    private bool _onGround = true;

    public IslandFlight(IReadOnlyList<FlightLevel>? levels = null)
    {
        _levels = levels ?? FlightLevels.All;
        Begin(0);
    }

    public int Tick { get; private set; }

    public FlightPhase Phase { get; private set; }

    /// <summary>Which level is flown, from 0, and how long its things have been moving.</summary>
    public int Level { get; private set; }

    public int LevelTick { get; private set; }

    /// <summary>The cat's feet, and how far they go a tick.</summary>
    public int X { get; private set; }

    public int Y { get; private set; }

    public int Vx { get; private set; }

    public int Vy { get; private set; }

    public int Fuel { get; private set; }

    public int Spares { get; private set; } = SpareAtStart;

    public int Points { get; private set; }

    /// <summary>The score, and the ticks flown, when the last level was finished: all a flight left part-way is paid for.</summary>
    public int Banked { get; private set; }

    public int BankedTicks { get; private set; }

    /// <summary>Ticks spent flying: not on a pad between levels, nor paused.</summary>
    public int Flown { get; private set; }

    /// <summary>How many levels were finished.</summary>
    public int Finished { get; private set; }

    /// <summary>Whether every level was finished.</summary>
    public bool Completed { get; private set; }

    public bool Over => Phase == FlightPhase.Over;

    /// <summary>The points a flight is paid for: all of them once it is over, only the finished levels' while it isn't.</summary>
    public int PaidPoints => Over ? Points : Banked;

    public int PaidTicks => Over ? Flown : BankedTicks;

    private FlightLevel Place => _levels[Level];

    /// <summary>Flies <paramref name="moves"/> through <paramref name="ticks"/> ticks: each move holds from its tick until the next.</summary>
    public static IslandFlight Fly(IReadOnlyList<FlightMove> moves, int ticks)
    {
        ArgumentNullException.ThrowIfNull(moves);
        var flight = new IslandFlight();
        var next = 0;
        var buttons = 0;
        while (flight.Tick < ticks && !flight.Over)
        {
            while (next < moves.Count && moves[next].Tick <= flight.Tick)
            {
                buttons = moves[next++].Buttons;
            }

            flight.Advance(buttons);
        }

        return flight;
    }

    /// <summary>Where <paramref name="thing"/> is <paramref name="tick"/> ticks into its level; null while it is away.</summary>
    public static FlightSpot? ThingAt(FlightThing thing, int tick)
    {
        ArgumentNullException.ThrowIfNull(thing);
        var x = thing.X * Tenth;
        var y = thing.Y * Tenth;
        var dx = thing.Dx * Tenth;
        var dy = thing.Dy * Tenth;
        var at = (tick + thing.From) % (thing.Every + thing.Rest);
        if (at >= thing.Every)
        {
            return null;
        }

        if (thing.Move == FlightMotion.Sway)
        {
            // Out and back, slower at either end.
            var there = at * 2 < thing.Every ? at * 2000 / thing.Every : 2000 - (at * 2000 / thing.Every);
            var eased = Div((long)there * there * (3000 - (2 * there)), 1_000_000);
            return new FlightSpot(x + Div((long)dx * eased, 1000), y + Div((long)dy * eased, 1000));
        }

        var along = at * 1000 / thing.Every;
        var across = x + Div((long)dx * along, 1000);
        // A pass goes straight across; a hop goes up and down again on the way.
        var risen = thing.Move == FlightMotion.Pass ? along : 4 * along * (1000 - along) / 1000;
        return new FlightSpot(across, y + Div((long)dy * risen, 1000));
    }

    private static int Div(long a, long b) => (int)(a / b);

    private static IReadOnlyList<FlightSpot> CoinsOf(FlightLevel level) =>
    [
        .. level.Coins.SelectMany(row => Enumerable.Range(0, row[4]).Select(n =>
        {
            var last = Math.Max(1, row[4] - 1);
            return new FlightSpot(
                (row[0] * Tenth) + Div((long)(row[2] - row[0]) * Tenth * n, last),
                (row[1] * Tenth) + Div((long)(row[3] - row[1]) * Tenth * n, last) + Div(4L * row[5] * Tenth * n * (last - n), last * last));
        })),
    ];

    private static IReadOnlyList<FlightSpot> SpotsOf(IReadOnlyList<IReadOnlyList<int>> spots) =>
        [.. spots.Select(spot => new FlightSpot(spot[0] * Tenth, spot[1] * Tenth))];

    private static int GroundAt(FlightLevel level, int x)
    {
        var ground = level.Ground;
        var at = 0;
        while (at < ground.Count - 1 && ground[at][0] * Tenth < x)
        {
            at++;
        }

        // Before the first place or past the last, the ground goes on level.
        if (at == 0 || ground[at][0] * Tenth < x)
        {
            return ground[at][1] * Tenth;
        }

        var (x0, h0, x1, h1) = (ground[at - 1][0], ground[at - 1][1], ground[at][0], ground[at][1]);
        var along = Div((x - ((long)x0 * Tenth)) * 1000, (x1 - x0) * Tenth);
        return (h0 * Tenth) + Div((long)(h1 - h0) * Tenth * along, 1000);
    }

    private static int FloorAt(FlightLevel level, int x)
    {
        var floor = GroundAt(level, x);
        foreach (var solid in level.Solids.Append(level.Pad))
        {
            if (x > (solid[0] * Tenth) - Half && x < (solid[1] * Tenth) + Half)
            {
                floor = Math.Max(floor, solid[2] * Tenth);
            }
        }

        return floor;
    }

    private static int Side(int buttons) => ((buttons & Right) != 0 ? 1 : 0) - ((buttons & Left) != 0 ? 1 : 0);

    private void Begin(int level)
    {
        Level = level;
        LevelTick = 0;
        X = Place.Start[0] * Tenth;
        Y = Place.Start[1] * Tenth;
        Vx = 0;
        Vy = 0;
        Fuel = Tank;
        _dryFor = 0;
        _shield = 0;
        _settled = 0;
        _onGround = true;
        Phase = FlightPhase.Flying;
        _coins.Clear();
        _gems.Clear();
        _cans.Clear();
        _spares.Clear();
        _coinSpots = CoinsOf(Place);
        _gemSpots = SpotsOf(Place.Gems);
        _canSpots = SpotsOf(Place.Cans);
        _spareSpots = SpotsOf(Place.Spares);
    }

    /// <summary>A tick of the flight, <paramref name="buttons"/> held.</summary>
    private void Advance(int buttons)
    {
        Tick++;
        var pressed = buttons & ~_held;
        _held = buttons;
        if (Tick >= MostTicks)
        {
            Phase = FlightPhase.Over;
            return;
        }

        if ((buttons & Pause) != 0)
        {
            return;
        }

        if (Phase == FlightPhase.Landed)
        {
            if ((pressed & GoOn) != 0)
            {
                Begin(Level + 1);
            }

            return;
        }

        Flown++;
        LevelTick++;
        _shield = Math.Max(0, _shield - 1);
        if (Phase == FlightPhase.Chute)
        {
            Drift(buttons);
        }
        else
        {
            FlyOn(buttons);
        }
    }

    private void FlyOn(int buttons)
    {
        Push(buttons);
        Move();
        PickUp();
        Bump();
        if (Fuel <= 0)
        {
            Dry();
        }
        else
        {
            _dryFor = 0;
        }

        if (Phase == FlightPhase.Flying)
        {
            Settle();
        }
    }

    private void Push(int buttons)
    {
        var lit = Fuel > 0;
        var rising = lit && (buttons & Up) != 0;
        var side = lit ? Side(buttons) : 0;
        Spill((rising ? UpBurn : 0) + (side == 0 ? 0 : SideBurn));
        var diving = !rising && (buttons & Down) != 0;
        var pull = diving ? Gravity + Dive : Gravity;
        Vy = Math.Clamp(Vy + (rising ? Thrust - Gravity : -pull), diving ? -MostDive : -MostDown, MostUp);
        if (side == 0)
        {
            Vx = _onGround ? Vx * 3 / 4 : Vx * 23 / 24;
        }
        else
        {
            Vx = Math.Clamp(Vx + (side * SideThrust), -MostSide, MostSide);
        }
    }

    private void Spill(int fuel) => Fuel = Math.Max(0, Fuel - fuel);

    private void Move()
    {
        var level = Place;
        var toX = Math.Clamp(X + Vx, Inset, (level.Length * Tenth) - Inset);
        if (FloorAt(level, toX) > Y + Step)
        {
            Vx = -Vx / 3;
        }
        else
        {
            X = toX;
        }

        var floor = FloorAt(level, X);
        var toY = Math.Min(Ceiling, Y + Vy);
        _onGround = toY <= floor;
        if (!_onGround)
        {
            Y = toY;
            Vy = toY == Ceiling ? Math.Min(0, Vy) : Vy;
            return;
        }

        Y = floor;
        Touch(level);
    }

    /// <summary>The feet are on something: the sea throws the cat up again, a hard landing bounces, a soft one stands.</summary>
    private void Touch(FlightLevel level)
    {
        var wet = level.Water.Any(sea => X > sea[0] * Tenth && X < sea[1] * Tenth) && Y <= GroundAt(level, X);
        if (wet && Phase == FlightPhase.Flying)
        {
            Vy = 1000;
            _onGround = false;
            Hurt(SplashCost);
        }
        else if (Vy < -HardLanding)
        {
            Vy = -Vy / 3;
            _onGround = false;
            Hurt(ThudCost);
        }
        else
        {
            Vy = 0;
        }
    }

    private void Hurt(int cost)
    {
        if (_shield > 0)
        {
            return;
        }

        Spill(cost);
        _shield = ShieldTicks;
    }

    private bool Near(FlightSpot spot, int distance)
    {
        long dx = X - spot.X;
        long dy = Y + Middle - spot.Y;
        return (dx * dx) + (dy * dy) <= (long)distance * distance;
    }

    /// <summary>How many of <paramref name="spots"/> the cat takes this tick, noted in <paramref name="taken"/>.</summary>
    private int Take(IReadOnlyList<FlightSpot> spots, HashSet<int> taken)
    {
        var count = 0;
        for (var n = 0; n < spots.Count; n++)
        {
            if (!taken.Contains(n) && Near(spots[n], Reach))
            {
                taken.Add(n);
                count++;
            }
        }

        return count;
    }

    private void PickUp()
    {
        Points += Take(_coinSpots, _coins) + (Take(_gemSpots, _gems) * GemPoints);
        Fuel = Math.Min(Tank, Fuel + (Take(_canSpots, _cans) * CanFuel));
        Spares = Math.Min(MostSpares, Spares + Take(_spareSpots, _spares));
    }

    private void Bump()
    {
        if (_shield > 0)
        {
            return;
        }

        foreach (var thing in Place.Things)
        {
            if (ThingAt(thing, LevelTick) is not { } at || !Near(at, Body + (thing.R * Tenth)))
            {
                continue;
            }

            Vx = X < at.X ? -1100 : 1100;
            Vy = Y + Middle < at.Y ? -700 : 700;
            Hurt(BumpCost);
            return;
        }
    }

    /// <summary>The tank is dry: a moment's fall, then the spare jetpack, or with none left the parachute.</summary>
    private void Dry()
    {
        _dryFor++;
        if (_dryFor < DryTicks && !_onGround)
        {
            return;
        }

        _dryFor = 0;
        if (Spares > 0)
        {
            Spares--;
            Fuel = Tank;
        }
        else
        {
            Phase = FlightPhase.Chute;
        }
    }

    private void Settle()
    {
        var pad = Place.Pad;
        var there = _onGround && Vy == 0 && Y == pad[2] * Tenth && X >= pad[0] * Tenth && X <= pad[1] * Tenth;
        _settled = there ? _settled + 1 : 0;
        if (_settled < SettleTicks)
        {
            return;
        }

        Points += Fuel * FuelPoints / Tank;
        Finished++;
        Banked = Points;
        BankedTicks = Flown;
        Vx = 0;
        Completed = Level + 1 == _levels.Count;
        Phase = Completed ? FlightPhase.Over : FlightPhase.Landed;
    }

    /// <summary>Under the parachute: slowly down, steered a little, until something is underfoot.</summary>
    private void Drift(int buttons)
    {
        Vx = Side(buttons) * ChuteSide;
        Vy = -ChuteFall;
        Move();
        if (_onGround)
        {
            Phase = FlightPhase.Over;
        }
    }
}
