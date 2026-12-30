using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Homes;

/// <summary>
/// A player's home: a room of their own, not in any world's catalogue, with the furniture they put in it and who may
/// visit. An aggregate of its own, keyed by its owner. Every home has the same floor plan (<see cref="Layout"/>), with
/// a door out to Town Square. Furniture goes only where the owner has it to put (each piece out at most as many times
/// as they have it), on the floor, out of the way of the door, the spawn point and the walks between them, off the
/// other furniture (<see cref="PropPlacement"/>, the rooms' own rules), and faces one of four ways.
/// </summary>
public sealed class Home
{
    /// <summary>How many pieces of furniture a home holds.</summary>
    public const int MaxPieces = 40;

    /// <summary>How many ways a piece can face: it turns a quarter at a time.</summary>
    public const int Turns = 4;

    /// <summary>The door out of every home: to the spawn point of Town Square, in the world the cat came from.</summary>
    public const string DoorOut = "out";

    private readonly List<PlacedFurniture> _furniture = [];

    private Home()
    {
    }

    private Home(Guid ownerId, HomeVisitors visitors)
    {
        OwnerId = ownerId;
        Visitors = visitors;
    }

    /// <summary>
    /// Every home's floor: a cosy room, a door out by the back wall on the left, and the spot cats arrive at just in
    /// front of it, which leaves the rest of the floor for furniture.
    /// </summary>
    public static RoomDefinition Layout { get; } = WithDoorOut(new("home", "Home", Width: 12, Depth: 9, Spawn: new Position(-3, 1.6), Capacity: 20));

    // The door out, entered from its mat up to the back wall, as any room's is.
    private static RoomDefinition WithDoorOut(RoomDefinition floor)
    {
        var door = new Door(DoorOut, new Position(-4.4, 3.7), Radius: 0.8, ToRoom: "town-square", ToDoor: null);
        return floor with { Doors = [door with { Back = RoomFloor.BehindDoor(floor, door) }] };
    }

    // The placement rules for the layout, its door and spawn point worked out once.
    private static readonly Func<Prop, IEnumerable<Prop>, IReadOnlyList<PropProblem>> Check =
        PropPlacement.CheckerFor(Layout);

    public Guid OwnerId { get; private set; }

    public HomeVisitors Visitors { get; private set; }

    /// <summary>The look the owner gave the outside of their house; null while they never changed it (<see cref="Look"/>).</summary>
    public HouseLook? OwnLook { get; private set; }

    /// <summary>How the house looks from outside, on the lane.</summary>
    public HouseLook Look => OwnLook ?? HouseLook.DefaultFor(OwnerId);

    /// <summary>Whether the owner keeps the lights off: the house looks as when nobody is home, so it tells nobody that they are online.</summary>
    public bool LightsOff { get; private set; }

    /// <summary>Counts every change: two changes decided at once on the same home can't both be saved.</summary>
    public int Version { get; private set; }

    public IReadOnlyCollection<PlacedFurniture> Furniture => _furniture.AsReadOnly();

    /// <summary>A player's home as it is before they change anything: no furniture out, and open to their friends.</summary>
    public static Home Create(Guid ownerId) =>
        ownerId == Guid.Empty ? throw new DomainException("That cat doesn't exist.") : new Home(ownerId, DefaultVisitors);

    /// <summary>The home a cat is born with, open to any cat until its owner says otherwise.</summary>
    public static Home OfNewCat(Guid ownerId) =>
        ownerId == Guid.Empty ? throw new DomainException("That cat doesn't exist.") : new Home(ownerId, HomeVisitors.Anyone);

    /// <summary>The way a piece turned <paramref name="quarterTurns"/> quarters faces, in radians (a prop's facing).</summary>
    public static double FacingOf(int quarterTurns) => quarterTurns * Math.PI / 2;

    /// <summary>
    /// A piece of the furniture <paramref name="itemId"/> as the room's decoration: the one way furniture becomes a prop
    /// (its kind, its spot, the circle its shop item takes up, and its facing).
    /// </summary>
    public static Prop PropOf(string itemId, Position spot, int quarterTurns) =>
        new(itemId, spot, ShopCatalog.Find(itemId)?.Radius ?? 0, FacingOf(quarterTurns));

    /// <summary>What a home is called: after its owner (<paramref name="ownerName"/>).</summary>
    public static string NameOf(string ownerName) => $"{ownerName}'s home";

    /// <summary>A home as a room: called after its owner (<paramref name="ownerName"/>), with <paramref name="furniture"/>.</summary>
    public static RoomDefinition RoomOf(string ownerName, IEnumerable<PlacedFurniture> furniture)
    {
        ArgumentNullException.ThrowIfNull(furniture);
        return Layout with { Name = NameOf(ownerName), Props = [.. furniture.Select(piece => piece.AsProp())] };
    }

    /// <summary>
    /// Puts out a piece of the furniture <paramref name="itemId"/>, of which the owner has <paramref name="owned"/>, at
    /// <paramref name="spot"/>, turned <paramref name="quarterTurns"/> quarters.
    /// </summary>
    public PlacedFurniture Place(string itemId, int owned, Position spot, int quarterTurns, DateTimeOffset now)
    {
        var item = EnsureCanPutOut(itemId, owned);
        EnsureTurns(quarterTurns);

        var problems = Check(PropOf(item.Id, spot, quarterTurns), Props());
        if (problems.Count > 0)
        {
            throw new DomainException(Says(problems[0]));
        }

        return Add(item, spot, quarterTurns, now);
    }

    /// <summary>
    /// Puts out a piece of the furniture <paramref name="itemId"/> wherever it fits, nearest the middle of the room: for
    /// a player who can't point at the floor (the keyboard), turned <paramref name="quarterTurns"/> quarters.
    /// </summary>
    public PlacedFurniture PlaceAnywhere(string itemId, int owned, int quarterTurns, DateTimeOffset now)
    {
        var item = EnsureCanPutOut(itemId, owned);
        EnsureTurns(quarterTurns);
        var props = Props();
        const double step = 0.25;
        var (halfWidth, halfDepth) = (Layout.Width / 2 - item.Radius, Layout.Depth / 2 - item.Radius);
        var spots = new List<Position>();
        for (var x = -Math.Floor(halfWidth / step) * step; x <= halfWidth; x += step)
        {
            for (var z = -Math.Floor(halfDepth / step) * step; z <= halfDepth; z += step)
            {
                spots.Add(new Position(Math.Round(x, 2), Math.Round(z, 2)));
            }
        }

        var middle = new Position(0, 0);
        var spot = spots
            .OrderBy(s => s.DistanceTo(middle))
            .ThenBy(s => s.X)
            .ThenBy(s => s.Z)
            .Where(s => Check(PropOf(item.Id, s, quarterTurns), props).Count == 0)
            .Select(s => (Position?)s)
            .FirstOrDefault()
            ?? throw new DomainException($"There's no room left for the {item.Name}. Put something away first.");
        return Add(item, spot, quarterTurns, now);
    }

    /// <summary>Turns a piece a quarter (it takes up the same floor whichever way it faces).</summary>
    public PlacedFurniture Turn(Guid pieceId)
    {
        var piece = Get(pieceId);
        piece.Turn();
        Version++;
        return piece;
    }

    /// <summary>Puts a piece away: the owner still has it, to put out again.</summary>
    public void PutAway(Guid pieceId)
    {
        _furniture.Remove(Get(pieceId));
        Version++;
    }

    /// <summary>Changes who may visit. Cats already here who no longer may are sent out (<see cref="MayVisit"/>).</summary>
    public void LetIn(HomeVisitors visitors)
    {
        if (!Enum.IsDefined(visitors))
        {
            throw new DomainException("That isn't a choice.");
        }

        Visitors = visitors;
        Version++;
    }

    /// <summary>Gives the outside of the house another look, of what the owner has (<paramref name="owns"/>).</summary>
    public void Dress(HouseLook look, Func<string, bool> owns)
    {
        ArgumentNullException.ThrowIfNull(look);
        look.Check(owns);
        OwnLook = look;
        Version++;
    }

    /// <summary>Keeps the lights off whether or not the owner is about, or has them lit while they are again.</summary>
    public void KeepLightsOff(bool off)
    {
        LightsOff = off;
        Version++;
    }

    /// <summary>
    /// Whether <paramref name="playerId"/> may come in (or stay) to <paramref name="ownerId"/>'s home, which lets in
    /// <paramref name="visitors"/>: the owner always; anyone else as the owner chose, where <paramref name="areFriends"/>
    /// says whether they are the owner's friends; but nobody the owner muted. Read without the home's furniture.
    /// </summary>
    public static bool MayVisit(Guid ownerId, HomeVisitors visitors, Guid playerId, bool areFriends, bool isMuted = false) =>
        playerId == ownerId || (!isMuted && visitors switch
        {
            HomeVisitors.Anyone => true,
            HomeVisitors.Friends => areFriends,
            _ => false,
        });

    /// <summary>Checks the visiting rule (<see cref="MayVisit(Guid, HomeVisitors, Guid, bool, bool)"/>), saying why not; a muted cat is told what one is of a closed home.</summary>
    public static void EnsureCanVisit(Guid ownerId, HomeVisitors visitors, Guid playerId, bool areFriends, bool isMuted = false)
    {
        if (MayVisit(ownerId, visitors, playerId, areFriends, isMuted))
        {
            return;
        }

        throw new DomainException(isMuted || visitors == HomeVisitors.Nobody
            ? "That home isn't open to visitors right now."
            : "Only friends can visit that home.");
    }

    /// <summary>
    /// Who may visit the home of a cat from before homes were open from the start (<see cref="OfNewCat"/>), while its owner
    /// never changed anything in it (none is kept): their friends, as it always was.
    /// </summary>
    public const HomeVisitors DefaultVisitors = HomeVisitors.Friends;

    private ShopItem EnsureCanPutOut(string itemId, int owned)
    {
        var item = ShopCatalog.Find(itemId);
        if (item is not { IsFurniture: true })
        {
            throw new DomainException("Only furniture goes in a home.");
        }

        if (owned <= 0)
        {
            throw new DomainException($"Buy the {item.Name} first.");
        }

        if (_furniture.Count(piece => piece.ItemId == item.Id) >= owned)
        {
            throw new DomainException($"Every {item.Name} you have is out already.");
        }

        if (_furniture.Count >= MaxPieces)
        {
            throw new DomainException("Your home is full. Put something away first.");
        }

        return item;
    }

    private PlacedFurniture Add(ShopItem item, Position spot, int quarterTurns, DateTimeOffset now)
    {
        var piece = new PlacedFurniture(Guid.CreateVersion7(now), item.Id, spot, quarterTurns);
        _furniture.Add(piece);
        Version++;
        return piece;
    }

    private List<Prop> Props() => [.. _furniture.Select(piece => piece.AsProp())];

    private static void EnsureTurns(int quarterTurns)
    {
        if (quarterTurns is < 0 or >= Turns)
        {
            throw new DomainException("Furniture turns a quarter at a time.");
        }
    }

    private PlacedFurniture Get(Guid pieceId) =>
        _furniture.FirstOrDefault(piece => piece.Id == pieceId)
        ?? throw new DomainException("That isn't in your home any more.");

    private static string Says(PropProblem problem) => problem.Kind switch
    {
        PropProblemKind.OffFloor => "That won't fit there: it would stick out of the room.",
        PropProblemKind.InTheWay => "Keep the way to the door clear.",
        PropProblemKind.Overlaps => "There's something in the way there.",
        _ => throw new InvalidOperationException($"A shop item can't be put out: {problem.Says}."),
    };
}
