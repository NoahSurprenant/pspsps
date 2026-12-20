using System.Globalization;
using Pspsps.Domain;
using Pspsps.Domain.Dojo;

namespace Pspsps.Server.Game;

/// <summary>
/// What a table of Cascade Run (<see cref="CascadeRunGrain"/>) keeps between calls: the race going or last run, on its clock,
/// and whether its win and places were handed out to be counted. A new race for so many seats comes from <c>newRace</c>; a
/// player's own race against the Sensei, rigged or not, from <c>senseiRace</c> (table -1). Each call lets the waterfall take
/// the rows whose time came first (and the Sensei his steps).
/// </summary>
internal sealed class CascadeTable(int table, TimeProvider time, Func<int, CascadeRun> newRace, Func<bool, CascadeRun>? senseiRace = null)
{
    /// <summary>The Sensei's ID in the race: no cat has it.</summary>
    internal static readonly Guid Sensei = new("00000000-0000-0000-0000-00000000a002");

    private CascadeRun? _game;
    private bool _counted;

    /// <summary>The places a race ended in (the winner first), set aside to be handed out with the call that saw it end.</summary>
    private IReadOnlyList<Guid> _owed = [];

    /// <summary>Of <see cref="_owed"/>, the cats the waterfall swept off (CascadeRun.SweptPlaces).</summary>
    private IReadOnlyList<Guid> _owedSwept = [];

    /// <summary>How many cats the race <see cref="_owed"/> is from started with.</summary>
    private int _owedCats;

    /// <summary>Which of its room's tables a grain key ("{room}#water{n}") is; -1 for a player's own race against the Sensei.</summary>
    public static int NumberOf(string key)
    {
        ArgumentNullException.ThrowIfNull(key);
        var at = key.LastIndexOf("#water", StringComparison.Ordinal);
        return at >= 0 ? int.Parse(key[(at + 6)..], CultureInfo.InvariantCulture) : -1;
    }

    public WaterAnswer Sit(Guid playerId, string name, int seats) => Act(playerId, now =>
    {
        // The waterfall may end the race now, unseen till this call: its places are set aside before a new race replaces it.
        _game?.Flow(now);
        Settle();
        if (_game is null || _game.State == CascadeRunState.Over || _game.Seats != seats)
        {
            _game = newRace(seats);
            _counted = false;
        }

        _game.Join(playerId, name, now);
    });

    /// <summary>
    /// Sits down to a race against the Sensei, the player's own: a new one unless theirs is going, rigged (he always gets to
    /// the gong first) unless the player owns the whole water suit, <paramref name="suitComplete"/>. A race going is a new
    /// one once the suit is completed (or lost) since it began.
    /// </summary>
    public WaterAnswer SitWithSensei(Guid playerId, string name, bool suitComplete) => Act(playerId, now =>
    {
        _game?.Flow(now);
        if (_game is null || _game.State == CascadeRunState.Over || _game.Cat(playerId) is null || _game.Rigged == suitComplete)
        {
            _game = (senseiRace ?? throw new InvalidOperationException("This table has no Sensei."))(!suitComplete);
            _counted = false;
            _game.Join(playerId, name, now);
            _game.Join(Sensei, "Sensei", now, computer: true);
        }
    });

    public WaterAnswer Look(Guid playerId) => Act(playerId, now => _game?.Flow(now));

    public WaterAnswer Move(Guid playerId, int row, int column) => Act(playerId, now => Going.Move(playerId, row, column, now));

    public WaterAnswer Throw(Guid playerId, int cardId, int row, int column) => Act(playerId, now => Going.Throw(playerId, cardId, row, column, now));

    public WaterAnswer Leave(Guid playerId) => Act(playerId, now => _game?.Leave(playerId, now));

    private CascadeRun Going => _game ?? throw new DomainException("There's no race at this table.");

    private WaterAnswer Act(Guid playerId, Action<DateTimeOffset> act)
    {
        var now = time.GetUtcNow();
        act(now);
        Settle();
        var (places, swept, cats) = (_owed, _owedSwept, _owedCats);
        _owed = [];
        _owedSwept = [];
        _owedCats = 0;
        return new WaterAnswer(WaterView.From(table, _game, playerId, now), places.Count > 0 ? places[0] : null, places, cats, swept);
    }

    // A race's places (its win first) are handed out to be counted once, whichever call saw the race end; a race won within
    // a minute has none (CascadeRun.PlacesToCount).
    private void Settle()
    {
        if (_game is { State: CascadeRunState.Over } over && !_counted)
        {
            _counted = true;
            _owed = over.PlacesToCount;
            _owedSwept = _owed.Count > 0 ? over.SweptPlaces : [];
            _owedCats = _owed.Count > 0 ? over.Cats.Count : 0;
        }
    }
}
