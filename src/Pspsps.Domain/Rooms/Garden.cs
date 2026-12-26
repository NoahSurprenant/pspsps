namespace Pspsps.Domain.Rooms;

/// <summary>How far a garden's crop has grown. One set of sprinklers waters every plant in the bed, so they grow in step.</summary>
public enum CropStage
{
    /// <summary>Sown: seeds in the soil, growing only while watered, and never wilting.</summary>
    Seed = 0,

    Seedling = 1,

    MidGrowth = 2,

    /// <summary>Fully grown: the next stretch of watering harvests it.</summary>
    Adult = 3,

    /// <summary>Picked (gone to the shed) or dead of thirst: bare soil until it is sown again.</summary>
    Harvested = 4,
}

/// <summary>
/// What cats see of a garden: the water in its tank (<see cref="Level"/>: 0 empty, one more for each throw, more again while
/// it overflows), whether it overflows into the pipes (<see cref="Flowing"/>), whether the sprinklers spray, how far the crop
/// has grown, whether it droops for want of water (<see cref="Wilted"/>), and how many crops went to the shed.
/// </summary>
public readonly record struct GardenLook(int Level, bool Flowing, bool Spraying, CropStage Stage, bool Wilted, int Harvests);

/// <summary>
/// A room's community garden, shared by every cat in it. Throws that land in its tank (<see cref="PropKinds.GardenTank"/>)
/// fill it, one step each; the fifth makes it overflow, and the water runs down the pipes to the sprinklers over the bed
/// (<see cref="PropKinds.GardenBed"/>). The tank drains a step every <see cref="DrainEvery"/> ticks, counted from the first
/// throw into an empty tank and again from the overflow, so the same throws always do the same: five in quick succession
/// keep it overflowing for five seconds, long enough to reach the sprinklers, and while it overflows every throw keeps it
/// going five seconds more, so one cat throwing every four seconds keeps the water running. While the sprinklers spray, the crop grows a stage every ten seconds or so, and a
/// fully grown crop is harvested to the shed, which fills up after three harvests; the bare soil is sown again ten seconds
/// later. A sprouted crop left dry wilts after ten seconds and dies after twenty. Nothing is paid, and nothing is kept: the
/// garden lives as long as its room does. Time moves in ticks of <see cref="Tick"/>, from when the garden started.
/// </summary>
public sealed class Garden
{
    /// <summary>How often the garden changes: everything below counts in these.</summary>
    public static TimeSpan Tick { get; } = TimeSpan.FromMilliseconds(500);

    /// <summary>
    /// The tank loses a step of water every this many ticks (two and a half seconds), counted from the first throw into
    /// an empty tank and again from the moment it overflows.
    /// </summary>
    public const int DrainEvery = 5;

    /// <summary>The water level at which the tank overflows: five throws in quick succession.</summary>
    public const int OverflowLevel = 5;

    /// <summary>The most water a throw brings the tank to (one more again while it overflows).</summary>
    public const int LevelCap = 7;

    /// <summary>Ticks from the overflow until the water reaches the sprinklers (about four seconds).</summary>
    public const int SprayDelay = 8;

    /// <summary>Ticks the sprinklers keep spraying once the tank stops overflowing, while the pipes empty.</summary>
    public const int SprayTail = 7;

    /// <summary>Ticks of spray from one stage to the next (ten seconds).</summary>
    public const int TicksPerStage = 20;

    /// <summary>Ticks without water before a sprouted crop wilts (ten seconds), and before it dies (twenty).</summary>
    public const int WiltAfter = 20;

    public const int DieAfter = 40;

    /// <summary>Ticks the bed lies bare after a harvest or a death before it is sown again (ten seconds).</summary>
    public const int FallowTicks = 20;

    /// <summary>How many harvests fill the shed: it shows one stage fuller for each, up to this.</summary>
    public const int ShedStages = 3;

    /// <summary>How near a tank's middle a throw must land to go in, as a share of its radius: the browser's target rule.</summary>
    public const double TankHitShare = 0.85;

    private readonly IReadOnlyList<Prop> _tanks;
    private DateTimeOffset _next;
    private int _drainTicks;
    private int _level;
    private bool _flowing;
    private int _flowTicks;
    private int _tail;
    private CropStage _stage;
    private int _growth;
    private int _wither;
    private bool _wilted;
    private int _fallow;
    private int _harvests;

    private Garden(IReadOnlyList<Prop> tanks, DateTimeOffset start)
    {
        _tanks = tanks;
        _next = start + Tick;
    }

    /// <summary>The garden of <paramref name="room"/>, started at <paramref name="now"/>; null for a room without both a tank and a bed.</summary>
    public static Garden? Of(RoomDefinition room, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(room);
        var tanks = room.Props.Where(prop => prop.Kind == PropKinds.GardenTank).ToList();
        return tanks.Count > 0 && room.Props.Any(prop => prop.Kind == PropKinds.GardenBed) ? new Garden(tanks, now) : null;
    }

    public GardenLook Look => new(_level, _flowing, Spraying, _stage, _wilted, _harvests);

    /// <summary>How full the shed is: one stage for each harvest, up to <see cref="ShedStages"/>.</summary>
    public int ShedStage => Math.Min(_harvests, ShedStages);

    /// <summary>Whether nothing changes until something lands in the tank: an empty tank and a sown bed.</summary>
    public bool Idle => _level == 0 && !_flowing && _tail == 0 && _stage == CropStage.Seed;

    private bool Spraying => (_flowing && _flowTicks >= SprayDelay) || _tail > 0;

    /// <summary>Moves the garden on to <paramref name="now"/>; true when what cats see of it changed.</summary>
    public bool Step(DateTimeOffset now)
    {
        var before = Look;
        while (_next <= now)
        {
            if (Idle)
            {
                // Nothing to do until a throw: skip to now (the first throw starts the drain's count again).
                var behind = ((now - _next).Ticks / Tick.Ticks) + 1;
                _next += Tick * behind;
                break;
            }

            TickOnce();
            _next += Tick;
        }

        return Look != before;
    }

    /// <summary>
    /// A throw landed at <paramref name="spot"/> (in the room's own frame) at <paramref name="now"/>: in a tank, it brings
    /// the water up a step. True when what cats see of the garden changed (a tank already as full as it gets is not).
    /// </summary>
    public bool Landed(Position spot, DateTimeOffset now)
    {
        var before = Look;
        Step(now);
        if (_tanks.Any(tank => tank.Spot.DistanceTo(spot) <= tank.Radius * TankHitShare))
        {
            Fill();
        }

        return Look != before;
    }

    private void Fill()
    {
        if (_level == 0 && !_flowing)
        {
            _drainTicks = 0;
        }

        _level = Math.Min(_level + 1, LevelCap);
        if (!_flowing && _level == OverflowLevel)
        {
            _flowing = true;
            _flowTicks = 0;
            _drainTicks = 0;
        }

        // Overflowing, every throw keeps the water running a step longer.
        if (_flowing)
        {
            _level++;
        }
    }

    private void TickOnce()
    {
        if (_tail > 0)
        {
            _tail--;
        }

        if (++_drainTicks >= DrainEvery)
        {
            _drainTicks = 0;
            Drain();
        }

        if (_flowing)
        {
            _flowTicks++;
        }

        var spraying = Spraying;
        if (!spraying)
        {
            Wither();
        }

        Grow();
        Sow();
        if (spraying && _stage != CropStage.Harvested)
        {
            _wither = 0;
            _growth++;
        }
    }

    private void Drain()
    {
        _level = Math.Max(0, _level - 1);
        if (_flowing && _level == OverflowLevel - 1)
        {
            // It stops overflowing and empties; the pipes still carry what was in them to the sprinklers.
            _tail = _flowTicks >= SprayDelay ? SprayTail : 0;
            _flowing = false;
            _level = 0;
        }
    }

    private void Wither()
    {
        if (_stage is CropStage.Seed or CropStage.Harvested)
        {
            return;
        }

        if (_wither == WiltAfter)
        {
            _wilted = true;
            _wither++;
        }
        else if (_wither >= DieAfter)
        {
            Clear();
        }
        else
        {
            _wither++;
        }
    }

    private void Grow()
    {
        if (_stage == CropStage.Harvested)
        {
            return;
        }

        if (_growth >= TicksPerStage * 4)
        {
            _harvests++;
            Clear();
        }
        else if (_growth == TicksPerStage * ((int)_stage + 1))
        {
            // A new stage grows fresh: a wilted crop perks up only by growing.
            _stage++;
            _growth++;
            _wilted = false;
        }
    }

    private void Sow()
    {
        if (_stage == CropStage.Harvested && ++_fallow >= FallowTicks)
        {
            _stage = CropStage.Seed;
            _fallow = 0;
        }
    }

    private void Clear()
    {
        _stage = CropStage.Harvested;
        _growth = 0;
        _wither = 0;
        _wilted = false;
        _fallow = 0;
    }
}
