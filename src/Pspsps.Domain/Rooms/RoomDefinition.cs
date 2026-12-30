using Pspsps.Domain.Pets;

namespace Pspsps.Domain.Rooms;

/// <summary>
/// A room's layout: a rectangular floor centred on the origin, where cats arrive, how many fit, a pond to fish in if it
/// has one, the doors out of it, and its props.
/// </summary>
public sealed record RoomDefinition(
    string Id, string Name, double Width, double Depth, Position Spawn, int Capacity, Pond? Pond = null)
{
    /// <summary>The doors out of this room, each to a door of another room.</summary>
    public IReadOnlyList<Door> Doors { get; init; } = [];

    /// <summary>The room's decoration, which cats walk through (<see cref="PropPlacement"/> has where props may stand).</summary>
    public IReadOnlyList<Prop> Props { get; init; } = [];

    /// <summary>The ID of the look the browser paints the room in (an overlay's season, say); null for the room's own.</summary>
    public string? Look { get; init; }

    /// <summary>Where an outdoor room sits on the world grid (<see cref="WorldSpace"/>); null for an indoor room.</summary>
    public WorldPlace? Place { get; init; }

    /// <summary>The narrow paths out of this room's edges, to rooms that don't touch it (<see cref="WorldSpace"/>).</summary>
    public IReadOnlyList<RoomPath> Paths { get; init; } = [];

    /// <summary>The raised stretches of ground in this room (only for a placed room).</summary>
    public IReadOnlyList<RoomTerrace> Terraces { get; init; } = [];

    /// <summary>
    /// The outlines of the ground cats may walk on, as polygons in metres from the room's middle: with none, the whole
    /// rectangle (<see cref="RoomFloor"/>).
    /// </summary>
    public IReadOnlyList<IReadOnlyList<Position>> Walkable { get; init; } = [];

    /// <summary>The outlines of what stands in a cat's way on that ground (a wall, a rock, water), as polygons.</summary>
    public IReadOnlyList<IReadOnlyList<Position>> Blocked { get; init; } = [];

    /// <summary>The plots players' houses stand on (<see cref="HomePlot"/>); which player's, and how the house looks, is no part of the room.</summary>
    public IReadOnlyList<HomePlot> Plots { get; init; } = [];

    /// <summary>Whether houses stand here: Cat Homes Lane.</summary>
    public bool HasPlots => Plots.Count > 0;

    /// <summary>Whether this is the same room as <paramref name="other"/> to a cat in it: the same floor, doors, props and look.</summary>
    public bool SameAs(RoomDefinition other)
    {
        ArgumentNullException.ThrowIfNull(other);
        return Equals(Bare(this), Bare(other))
            && Doors.SequenceEqual(other.Doors) && Props.SequenceEqual(other.Props) && Paths.SequenceEqual(other.Paths) && Terraces.SequenceEqual(other.Terraces) && Plots.SequenceEqual(other.Plots)
            && SameOutlines(Walkable, other.Walkable) && SameOutlines(Blocked, other.Blocked);
    }

    private static RoomDefinition Bare(RoomDefinition room) =>
        room with { Doors = [], Props = [], Paths = [], Terraces = [], Plots = [], Walkable = [], Blocked = [] };

    private static bool SameOutlines(IReadOnlyList<IReadOnlyList<Position>> mine, IReadOnlyList<IReadOnlyList<Position>> theirs) =>
        mine.Count == theirs.Count && mine.Zip(theirs).All(pair => pair.First.SequenceEqual(pair.Second));

    /// <summary>How far inside its edge a door stands, unless it is a hatch further in (<see cref="DoorLayout.Inset"/>).</summary>
    public const double DoorInset = 1;

    /// <summary>Places each exit one metre inside its edge. Offsets run across the edge from its midpoint.</summary>
    public RoomDefinition WithDoors(params (string Id, RoomEdge Edge, double Offset, string ToRoom, string ToDoor)[] exits)
    {
        ArgumentNullException.ThrowIfNull(exits);
        return WithDoorLayouts([.. exits.Select(exit => new DoorLayout(exit.Id, exit.Edge, exit.Offset, exit.ToRoom, exit.ToDoor))]);
    }

    /// <summary>
    /// Places each exit inside its edge: one metre in, or as far as its <see cref="DoorLayout.Inset"/> says (a hatch out
    /// on the floor). Offsets run across the edge from its midpoint. A door may also stand out past the floor's edge, on one
    /// of the room's paths (the Plaza's park gate): its offset and inset say where all the same.
    /// </summary>
    public RoomDefinition WithDoorLayouts(IReadOnlyList<DoorLayout> exits)
    {
        ArgumentNullException.ThrowIfNull(exits);
        const double radius = 0.8;
        if (!double.IsFinite(Width) || !double.IsFinite(Depth) || Width < 2 * DoorInset || Depth < 2 * DoorInset)
        {
            throw new ArgumentOutOfRangeException(nameof(exits), $"The floor of {Id} is too small for an exit.");
        }

        var doors = new List<Door>(exits.Count);
        foreach (var exit in exits)
        {
            var halfWidth = (exit.Width ?? 2 * radius) / 2;
            if (!double.IsFinite(halfWidth) || halfWidth < radius)
            {
                throw new ArgumentOutOfRangeException(nameof(exits), $"Exit {exit.Id} of {Id} is narrower than a door.");
            }

            var inset = exit.Inset ?? DoorInset;
            var spot = PointOnEdge(exit.Edge, exit.Offset, inset, Width, Depth);
            var onPath = RoomFloor.OnPath(this, spot);
            var halfEdge = exit.Edge is RoomEdge.North or RoomEdge.South ? Width / 2 : Depth / 2;
            if (!double.IsFinite(exit.Offset) || (Math.Abs(exit.Offset) + halfWidth > halfEdge && !onPath))
            {
                throw new ArgumentOutOfRangeException(nameof(exits), $"Exit {exit.Id} does not fit on the {exit.Edge} edge of {Id}.");
            }

            var across = exit.Edge is RoomEdge.North or RoomEdge.South ? Depth : Width;
            if (!double.IsFinite(inset) || ((inset < DoorInset || inset > across - DoorInset) && !onPath))
            {
                throw new ArgumentOutOfRangeException(nameof(exits), $"Exit {exit.Id} stands off the floor of {Id}.");
            }

            if (exit.Hatch is { } hatch && (string.IsNullOrWhiteSpace(hatch.Kind) || !double.IsFinite(hatch.Facing)))
            {
                throw new ArgumentException($"Exit {exit.Id} of {Id} is drawn as nothing.", nameof(exits));
            }

            if (doors.Any(door => door.Spot.DistanceTo(spot) <= door.HalfWidth + halfWidth))
            {
                throw new ArgumentException($"Exit {exit.Id} overlaps another exit in {Id}.", nameof(exits));
            }

            var door = new Door(exit.Id, spot, radius, exit.ToRoom, exit.ToDoor) { Edge = exit.Edge, Width = exit.Width, Hatch = exit.Hatch, Stairs = exit.Stairs == true, Requires = exit.Requires };
            door = door with { Back = exit.Hatch?.IsSecret == true ? null : RoomFloor.BehindDoor(this, door) };
            if (Clamp(door.Arrival) != door.Arrival && !RoomFloor.OnPath(this, door.Arrival))
            {
                throw new ArgumentOutOfRangeException(nameof(exits), $"No landing inside {Id}/{exit.Id}.");
            }

            doors.Add(door);
        }

        return this with { Doors = doors };
    }

    private static Position PointOnEdge(RoomEdge edge, double offset, double inset, double width, double depth) => edge switch
    {
        RoomEdge.North => new Position(offset, depth / 2 - inset),
        RoomEdge.East => new Position(width / 2 - inset, offset),
        RoomEdge.South => new Position(offset, -depth / 2 + inset),
        RoomEdge.West => new Position(-width / 2 + inset, offset),
        _ => throw new ArgumentOutOfRangeException(nameof(edge)),
    };

    /// <summary>
    /// Whether the shop's catalogue stands here (a <see cref="PropKinds.CatalogueStand"/> among the props): the only kind
    /// of room where things are bought (<see cref="Players.Player.Buy"/>).
    /// </summary>
    public bool HasCatalogue => Props.Any(p => p.Kind == PropKinds.CatalogueStand);

    /// <summary>Whether the Pet Shop's adoption stand is here (a <see cref="PropKinds.PetShopAdoptStand"/>): where frogs are adopted (<see cref="Players.Player.AdoptPet"/>).</summary>
    public bool HasAdoptionStand => Props.Any(p => p.Kind == PropKinds.PetShopAdoptStand);

    /// <summary>Whether the Pet Shop's food machine is here (a <see cref="PropKinds.PetShopFoodMachine"/>): where pet food is bought (<see cref="Players.Player.BuyPetFood"/>).</summary>
    public bool HasPetFoodMachine => Props.Any(p => p.Kind == PropKinds.PetShopFoodMachine);

    /// <summary>The care stations here (<see cref="Rooms.CareStations"/>): what a walked frog can use (<see cref="Players.Player.UseCareStation"/>).</summary>
    public IReadOnlyCollection<CareStation> CareStations =>
        [.. Props.Select(p => Rooms.CareStations.Of(p.Kind)).OfType<CareStation>().Distinct()];

    /// <summary>Whether a mine cart to ride stands here (a <see cref="PropKinds.TunnelCart"/> among the props).</summary>
    public bool HasMineCart => Props.Any(p => p.Kind == PropKinds.TunnelCart);

    /// <summary>
    /// How many tables for Paw Four stand here (the <see cref="PropKinds.Books2GameTable"/> props, the Agents' Command
    /// Room's <see cref="PropKinds.AgentsBriefingTable"/> or <see cref="PropKinds.AgentsGridTable"/> and the Wildpaw Glade's <see cref="PropKinds.GladeFeastTable"/>), numbered in the order the room lists them.
    /// </summary>
    public int GameTables => Props.Count(p => p.Kind is PropKinds.Books2GameTable or PropKinds.AgentsBriefingTable or PropKinds.AgentsGridTable or PropKinds.GladeFeastTable);

    /// <summary>Whether the Dojo's gate to its card duels stands here (a <see cref="PropKinds.DojoNewGate"/> among the props).</summary>
    public bool HasDuelGate => Props.Any(p => p.Kind == PropKinds.DojoNewGate);

    /// <summary>Whether the tour booth, where cats take the tour guide quiz, stands here (a <see cref="PropKinds.Village2TourBooth"/> among the props).</summary>
    public bool HasTourBooth => Props.Any(p => p.Kind == PropKinds.Village2TourBooth);

    /// <summary>Whether the fire dojo's Sensei sits here, on his dais (a <see cref="PropKinds.FireSenseiDais"/> among the props).</summary>
    public bool HasFireSensei => Props.Any(p => p.Kind == PropKinds.FireSenseiDais);

    /// <summary>Whether the water dojo's Sensei sits here, on the cushion of its dais under the torii (a <see cref="PropKinds.WaterCaveDais"/> among the props).</summary>
    public bool HasWaterSensei => Props.Any(p => p.Kind == PropKinds.WaterCaveDais);

    /// <summary>
    /// The tables of Fire Stones here, in the order the room lists them: how many cats each seats (the
    /// <see cref="PropKinds.FireStonesBoard2"/>, <see cref="PropKinds.FireStonesBoard3"/> and <see cref="PropKinds.FireStonesBoard4"/> props, and the
    /// older <see cref="PropKinds.FireStonesTable2"/>, <see cref="PropKinds.FireStonesTable3"/> and <see cref="PropKinds.FireStonesTable4"/>).
    /// </summary>
    public IReadOnlyList<int> FireTables => [.. Props.Select(p => FireTableSeats(p.Kind)).Where(seats => seats > 0)];

    /// <summary>How many cats a table of Fire Stones of <paramref name="kind"/> seats, or 0 for a kind that is none.</summary>
    public static int FireTableSeats(string kind) => kind switch
    {
        PropKinds.FireStonesTable2 or PropKinds.FireStonesBoard2 => 2,
        PropKinds.FireStonesTable3 or PropKinds.FireStonesBoard3 => 3,
        PropKinds.FireStonesTable4 or PropKinds.FireStonesBoard4 => 4,
        _ => 0,
    };

    /// <summary>
    /// The tables of Cascade Run here, in the order the room lists them: how many cats each seats (the
    /// <see cref="PropKinds.CascadeTable2"/>, <see cref="PropKinds.CascadeTable3"/> and <see cref="PropKinds.CascadeTable4"/> props).
    /// </summary>
    public IReadOnlyList<int> WaterTables => [.. Props.Select(p => WaterTableSeats(p.Kind)).Where(seats => seats > 0)];

    /// <summary>How many cats a table of Cascade Run of <paramref name="kind"/> seats, or 0 for a kind that is none.</summary>
    public static int WaterTableSeats(string kind) => kind switch
    {
        PropKinds.CascadeTable2 => 2,
        PropKinds.CascadeTable3 => 3,
        PropKinds.CascadeTable4 => 4,
        _ => 0,
    };

    /// <summary>
    /// How many tables of Summit Siege are here (the <see cref="PropKinds.SummitTable"/> props), numbered in the order the room
    /// lists them: each seats a team of three, a fire, a water and a snow ninja.
    /// </summary>
    public int SnowTables => Props.Count(p => p.Kind == PropKinds.SummitTable);

    /// <summary>How many places to start the fight against Tusk are here (the <see cref="PropKinds.TuskTable"/> props), numbered as <see cref="SnowTables"/> are.</summary>
    public int TuskTables => Props.Count(p => p.Kind == PropKinds.TuskTable);

    /// <summary>
    /// The runs of the Alpine Slide that start here (1 to 4: the <see cref="PropKinds.PeaksSlideStart1"/> to
    /// <see cref="PropKinds.PeaksSlideStart4"/> props, or the <see cref="PropKinds.Peaks3Start1"/> to <see cref="PropKinds.Peaks3Start4"/> ones between their low bars), in the order the room lists them.
    /// </summary>
    public IReadOnlyList<int> SlideRuns => [.. Props.Select(p => SlideRunOf(p.Kind)).Where(run => run > 0)];

    /// <summary>Which run of the Alpine Slide starts at a prop of <paramref name="kind"/>, or 0 for a kind that is no start.</summary>
    public static int SlideRunOf(string kind) => kind switch
    {
        PropKinds.PeaksSlideStart1 or PropKinds.Peaks3Start1 => 1,
        PropKinds.PeaksSlideStart2 or PropKinds.Peaks3Start2 => 2,
        PropKinds.PeaksSlideStart3 or PropKinds.Peaks3Start3 => 3,
        PropKinds.PeaksSlideStart4 or PropKinds.Peaks3Start4 => 4,
        _ => 0,
    };

    /// <summary>Whether the surf spot, where the surfing starts, stands here (a <see cref="PropKinds.CoveSurfSpot"/> among the props).</summary>
    public bool HasSurfSpot => Props.Any(p => p.Kind == PropKinds.CoveSurfSpot);

    /// <summary>Whether the jetpack to fly round the island with stands here (a <see cref="PropKinds.BeaconJetpack"/> among the props).</summary>
    public bool HasJetpack => Props.Any(p => p.Kind == PropKinds.BeaconJetpack);

    /// <summary>Whether a speedboat to ride behind is moored here (a <see cref="PropKinds.Dock2Speedboat"/> among the props).</summary>
    public bool HasSpeedboat => Props.Any(p => p.Kind == PropKinds.Dock2Speedboat);

    /// <summary>Whether a pizza conveyor to work at stands here (a <see cref="PropKinds.PizzaConveyor"/> among the props).</summary>
    public bool HasPizzaBelt => Props.Any(p => p.Kind == PropKinds.PizzaConveyor);

    /// <summary>Whether the herding pen is here (a <see cref="PropKinds.PetParkHerdingPen"/> among the props): where frogs are herded.</summary>
    public bool HasHerdingPen => Props.Any(p => p.Kind == PropKinds.PetParkHerdingPen);

    /// <summary>Whether sacks to unload stand here (a <see cref="PropKinds.Cafe2SackTrolley"/> among the props).</summary>
    public bool HasCatnipSacks => Props.Any(p => p.Kind == PropKinds.Cafe2SackTrolley);

    /// <summary>Whether a DJ booth to mix a song at stands here (a <see cref="PropKinds.ClubDjStage"/> among the props).</summary>
    public bool HasDjBooth => Props.Any(p => p.Kind == PropKinds.ClubDjStage);

    /// <summary>The nearest spot on the floor to <paramref name="target"/>.</summary>
    public Position Clamp(Position target) => new(
        Math.Clamp(target.X, -Width / 2, Width / 2),
        Math.Clamp(target.Z, -Depth / 2, Depth / 2));

    /// <summary>The door with this ID; a <see cref="DomainException"/> when the room has none such.</summary>
    public Door GetDoor(string doorId) =>
        Doors.FirstOrDefault(d => d.Id == doorId) ?? throw new DomainException("There's no such door here.");
}
