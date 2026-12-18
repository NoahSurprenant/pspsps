using System.Globalization;
using Pspsps.Domain;
using Pspsps.Domain.Dojo;

namespace Pspsps.Server.Game;

/// <summary>
/// What a table of Cascade Run (<see cref="CascadeRunGrain"/>) keeps between calls: the race going or last run, on its clock,
/// and whether its win was handed out to be counted. A new race for so many seats comes from <c>newRace</c>. Each call lets the waterfall take the rows whose time came first.
/// </summary>
internal sealed class CascadeTable(int table, TimeProvider time, Func<int, CascadeRun> newRace)
{
    private CascadeRun? _game;
    private bool _counted;

    /// <summary>Which of its room's tables a grain key ("{room}#water{n}") is.</summary>
    public static int NumberOf(string key) =>
        int.Parse(key[(key.LastIndexOf("#water", StringComparison.Ordinal) + 6)..], CultureInfo.InvariantCulture);

    public WaterAnswer Sit(Guid playerId, string name, int seats) => Act(playerId, now =>
    {
        _game?.Flow(now);
        if (_game is null || _game.State == CascadeRunState.Over || _game.Seats != seats)
        {
            _game = newRace(seats);
            _counted = false;
        }

        _game.Join(playerId, name, now);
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

        // A win is handed out to be counted once, whichever call saw the race end; a race won within a minute isn't (CascadeRun.Counts).
        Guid? won = null;
        if (_game is { State: CascadeRunState.Over } over && !_counted)
        {
            _counted = true;
            won = over.Counts ? over.Winner : null;
        }

        return new WaterAnswer(WaterView.From(table, _game, playerId, now), won);
    }
}
