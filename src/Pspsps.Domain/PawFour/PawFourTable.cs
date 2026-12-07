namespace Pspsps.Domain.PawFour;

/// <summary>Where a game at a table stands.</summary>
public enum PawFourState
{
    /// <summary>Fewer than two cats sit here.</summary>
    Waiting,
    Playing,
    Won,
    Drawn,
}

/// <summary>What a finished game pays one player.</summary>
public sealed record PawFourPay(Guid PlayerId, int Coins);

/// <summary>
/// A table for Paw Four, the two-player game of dropping pieces into a standing board seven across and six high until one
/// player has four in a line: its two seats, the board, whose turn it is and how the game ended. Red moves first in the
/// first game; each rematch the other colour starts. A cat sitting alone may ask the table's own cat (<see cref="House"/>)
/// to play: it answers each piece at once, takes a win, blocks one, and otherwise likes the middle; it goes when the cat does.
/// </summary>
public sealed class PawFourTable
{
    public const int Columns = 7;
    public const int Rows = 6;
    public const char Empty = '.';
    public const char Red = 'r';
    public const char Yellow = 'y';

    public const int WinCoins = 10;
    public const int DrawCoins = 5;

    /// <summary>The table's own cat, who plays a cat sitting alone.</summary>
    public static readonly Guid House = new("7ab1eca7-0000-4000-8000-000000000004");
    public const string HouseName = "Table Cat";

    /// <summary>What beating the table cat pays, and drawing with it: less than against a cat.</summary>
    public const int HouseWinCoins = 5;
    public const int HouseDrawCoins = 2;

    // The columns the table cat likes, the middle first.
    private static readonly int[] Liked = [3, 2, 4, 1, 5, 0, 6];

    /// <summary>A game shorter than this, in pieces or time, pays nothing: two cats can't mint coins by throwing games.</summary>
    public const int PaidAfterPieces = 7;

    public static TimeSpan PaidAfter { get; } = TimeSpan.FromSeconds(20);

    /// <summary>After this long without a move, the player waiting may claim the game.</summary>
    public static TimeSpan ClaimAfter { get; } = TimeSpan.FromSeconds(60);

    /// <summary>After this long without a move, a newcomer finds the table free.</summary>
    public static TimeSpan AbandonedAfter { get; } = TimeSpan.FromMinutes(3);

    private readonly char[] _cells = new char[Columns * Rows];
    private DateTimeOffset _startedAt;
    private char _starts = Red;

    private readonly Func<int, int> _random;

    /// <param name="random">A whole number from 0 up to, not including, the one given: the table cat's choice among the columns it likes.</param>
    public PawFourTable(Func<int, int>? random = null)
    {
        _random = random ?? Random.Shared.Next;
        Array.Fill(_cells, Empty);
    }

    public (Guid Id, string Name)? RedSeat { get; private set; }

    public (Guid Id, string Name)? YellowSeat { get; private set; }

    /// <summary>The board, row by row from the bottom, left to right: <see cref="Empty"/>, <see cref="Red"/> or <see cref="Yellow"/>.</summary>
    public string Cells => new(_cells);

    public char Turn { get; private set; } = Red;

    public PawFourState State { get; private set; }

    public Guid? Winner { get; private set; }

    /// <summary>The cells of the four in a line that won, if a line did.</summary>
    public IReadOnlyList<int> Line { get; private set; } = [];

    public DateTimeOffset MovedAt { get; private set; }

    /// <summary>Grows with every change, so a browser told of two out of order keeps the newer.</summary>
    public int Version { get; private set; }

    public bool Has(Guid player) => SeatOf(player) is not null;

    /// <summary>
    /// Sits down, or acts from a seat already held: takes a free seat (the game starts when both are taken); after a game,
    /// asks for another; during one, claims it from an opponent idle past <see cref="ClaimAfter"/>. With both seats taken
    /// by others, the cat only watches. What the game then pays, if this ended it.
    /// </summary>
    public IReadOnlyList<PawFourPay> Sit(Guid player, string name, DateTimeOffset now)
    {
        if (State == PawFourState.Playing && !Has(player) && now - MovedAt >= AbandonedAfter)
        {
            RedSeat = YellowSeat = null;
            Clear();
        }

        if (SeatOf(player) is { } seat)
        {
            if (State is PawFourState.Won or PawFourState.Drawn && RedSeat is not null && YellowSeat is not null)
            {
                _starts = Other(_starts);
                Begin(now);
                return HouseMoves(now);
            }
            else if (State == PawFourState.Playing && Turn != seat && now - MovedAt >= ClaimAfter)
            {
                return End(player, now);
            }

            return [];
        }

        if (RedSeat is null)
        {
            RedSeat = (player, name);
        }
        else if (YellowSeat is null)
        {
            YellowSeat = (player, name);
        }
        else
        {
            return [];
        }

        if (RedSeat is not null && YellowSeat is not null)
        {
            Begin(now);
        }
        else
        {
            Clear();
        }

        return [];
    }

    /// <summary>A cat sitting alone at a table with no game asks the table cat to play: it takes the other seat and the game starts.</summary>
    public IReadOnlyList<PawFourPay> Invite(Guid player, DateTimeOffset now)
    {
        if (SeatOf(player) is not { } seat || OtherSeat(seat) is not null || State == PawFourState.Playing)
        {
            throw new DomainException("The table cat only plays a cat sitting alone.");
        }

        if (seat == Red)
        {
            YellowSeat = (House, HouseName);
        }
        else
        {
            RedSeat = (House, HouseName);
        }

        Begin(now);
        return HouseMoves(now);
    }

    /// <summary>Drops a piece into <paramref name="column"/>, on the player's turn; what the game pays, if this ended it.</summary>
    public IReadOnlyList<PawFourPay> Drop(Guid player, int column, DateTimeOffset now)
    {
        if (State != PawFourState.Playing)
        {
            throw new DomainException("There's no game going at this table.");
        }

        if (SeatOf(player) is not { } seat)
        {
            throw new DomainException("You're only watching this game.");
        }

        if (seat != Turn)
        {
            throw new DomainException("It's not your turn.");
        }

        if (column is < 0 or >= Columns)
        {
            throw new DomainException("There's no such column.");
        }

        if (HeightOf(column) == Rows)
        {
            throw new DomainException("That column is full.");
        }

        var pays = Place(seat, column, now);
        return State == PawFourState.Playing ? HouseMoves(now) : pays;
    }

    // Puts <seat>'s piece in <column> (which has room): what the game pays, if that ended it; else the turn passes.
    private IReadOnlyList<PawFourPay> Place(char seat, int column, DateTimeOffset now)
    {
        var player = (seat == Red ? RedSeat : YellowSeat)!.Value.Id;
        var placed = (HeightOf(column) * Columns) + column;
        _cells[placed] = seat;
        MovedAt = now;
        Version++;
        Line = LineThrough(placed);
        if (Line.Count > 0)
        {
            return End(player, now);
        }

        if (!_cells.Contains(Empty))
        {
            State = PawFourState.Drawn;
            var each = WithHouse ? HouseDrawCoins : DrawCoins;
            return Pays(now, (RedSeat!.Value.Id, each), (YellowSeat!.Value.Id, each));
        }

        Turn = Other(Turn);
        return [];
    }

    /// <summary>Leaves the table. Leaving a game going loses it; what that pays the one who stayed.</summary>
    public IReadOnlyList<PawFourPay> Stand(Guid player, DateTimeOffset now)
    {
        if (SeatOf(player) is not { } seat)
        {
            return [];
        }

        var pays = State == PawFourState.Playing ? End(OtherSeat(seat)!.Value.Id, now) : [];
        if (seat == Red)
        {
            RedSeat = null;
        }
        else
        {
            YellowSeat = null;
        }

        // The table cat doesn't sit alone.
        if (WithHouse)
        {
            RedSeat = YellowSeat = null;
        }

        // The board of a game just lost stays up for the one still seated to see.
        if (State == PawFourState.Waiting || (RedSeat is null && YellowSeat is null))
        {
            Clear();
        }

        Version++;
        return pays;
    }

    private char? SeatOf(Guid player) => RedSeat?.Id == player ? Red : YellowSeat?.Id == player ? Yellow : null;

    private (Guid Id, string Name)? OtherSeat(char seat) => seat == Red ? YellowSeat : RedSeat;

    private static char Other(char seat) => seat == Red ? Yellow : Red;

    private void Begin(DateTimeOffset now)
    {
        Clear();
        State = PawFourState.Playing;
        Turn = _starts;
        _startedAt = MovedAt = now;
    }

    private void Clear()
    {
        Array.Fill(_cells, Empty);
        State = PawFourState.Waiting;
        Winner = null;
        Line = [];
        Version++;
    }

    private IReadOnlyList<PawFourPay> End(Guid winner, DateTimeOffset now)
    {
        State = PawFourState.Won;
        Winner = winner;
        Version++;
        return Pays(now, (winner, WithHouse ? HouseWinCoins : WinCoins));
    }

    private bool WithHouse => RedSeat?.Id == House || YellowSeat?.Id == House;

    private int HeightOf(int column)
    {
        var row = 0;
        while (row < Rows && _cells[(row * Columns) + column] != Empty)
        {
            row++;
        }

        return row;
    }

    // The table cat's answer, when it is its turn in a game going: what the game pays, if that ended it.
    private IReadOnlyList<PawFourPay> HouseMoves(DateTimeOffset now)
    {
        if (State != PawFourState.Playing || SeatOf(House) is not { } seat || seat != Turn)
        {
            return [];
        }

        return Place(seat, HouseColumn(seat), now);
    }

    // A column that wins; else one that stops the cat winning next; else one of the three it likes best that have room.
    private int HouseColumn(char seat)
    {
        int[] open = [.. Liked.Where(column => HeightOf(column) < Rows)];
        foreach (var whose in new[] { seat, Other(seat) })
        {
            foreach (var column in open)
            {
                if (WouldWin(whose, column))
                {
                    return column;
                }
            }
        }

        return open[_random(Math.Min(3, open.Length))];
    }

    private bool WouldWin(char seat, int column)
    {
        var cell = (HeightOf(column) * Columns) + column;
        // Tried on the board itself, then taken off again.
        Put(cell, seat);
        var wins = LineThrough(cell).Count > 0;
        Put(cell, Empty);
        return wins;
    }

    private void Put(int cell, char piece) => _cells[cell] = piece;

    private IReadOnlyList<PawFourPay> Pays(DateTimeOffset now, params (Guid Id, int Coins)[] pays) =>
        _cells.Count(c => c != Empty) >= PaidAfterPieces && now - _startedAt >= PaidAfter
            ? [.. pays.Where(p => p.Id != House).Select(p => new PawFourPay(p.Id, p.Coins))]
            : [];

    // The first four or more in a line through the cell just filled: across, up, and the two slants.
    private IReadOnlyList<int> LineThrough(int cell)
    {
        var (row, column, seat) = (cell / Columns, cell % Columns, _cells[cell]);
        foreach (var (dr, dc) in new[] { (0, 1), (1, 0), (1, 1), (1, -1) })
        {
            var line = new List<int> { cell };
            foreach (var way in new[] { 1, -1 })
            {
                var (r, c) = (row + (dr * way), column + (dc * way));
                while (r is >= 0 and < Rows && c is >= 0 and < Columns && _cells[(r * Columns) + c] == seat)
                {
                    line.Add((r * Columns) + c);
                    (r, c) = (r + (dr * way), c + (dc * way));
                }
            }

            if (line.Count >= 4)
            {
                return [.. line.Order()];
            }
        }

        return [];
    }
}
