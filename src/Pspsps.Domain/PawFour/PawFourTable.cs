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
/// first game; each rematch the other colour starts.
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

    public PawFourTable() => Array.Fill(_cells, Empty);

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

        var row = 0;
        while (row < Rows && _cells[(row * Columns) + column] != Empty)
        {
            row++;
        }

        if (row == Rows)
        {
            throw new DomainException("That column is full.");
        }

        var placed = (row * Columns) + column;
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
            return Pays(now, (RedSeat!.Value.Id, DrawCoins), (YellowSeat!.Value.Id, DrawCoins));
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
        return Pays(now, (winner, WinCoins));
    }

    private IReadOnlyList<PawFourPay> Pays(DateTimeOffset now, params (Guid Id, int Coins)[] pays) =>
        _cells.Count(c => c != Empty) >= PaidAfterPieces && now - _startedAt >= PaidAfter
            ? [.. pays.Select(p => new PawFourPay(p.Id, p.Coins))]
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
