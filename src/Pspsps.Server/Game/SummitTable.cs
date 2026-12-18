using System.Globalization;
using Pspsps.Domain;
using Pspsps.Domain.Dojo;

namespace Pspsps.Server.Game;

/// <summary>
/// What a table of Summit Siege (<see cref="SummitSiegeGrain"/>) keeps between calls: the game going or last played, on its
/// clock, and whether its win was handed out to be counted. A new game comes from <c>newGame</c>. Each call plays the turn out
/// first if its time and grace are up.
/// </summary>
internal sealed class SummitTable(int table, TimeProvider time, Func<SummitSiege> newGame)
{
    /// <summary>A game left alone this long past its clock is cleared for a newcomer to sit.</summary>
    internal static TimeSpan Abandoned { get; } = TimeSpan.FromMinutes(1);

    private SummitSiege? _game;
    private bool _counted;

    /// <summary>A win the game ended in, set aside to be handed out with the call that saw it end.</summary>
    private IReadOnlyList<Guid> _owed = [];

    /// <summary>Which of its room's tables a grain key ("{room}#snow{n}") is.</summary>
    public static int NumberOf(string key) =>
        int.Parse(key[(key.LastIndexOf("#snow", StringComparison.Ordinal) + 5)..], CultureInfo.InvariantCulture);

    /// <summary>The role a word names ("fire", "water" or "snow"), or none.</summary>
    public static Element? RoleOf(string role) => role switch
    {
        "fire" => Element.Fire,
        "water" => Element.Water,
        "snow" => Element.Snow,
        _ => null,
    };

    public SnowAnswer Sit(Guid playerId, string name, string role) => Act(playerId, now =>
    {
        var wanted = RoleOf(role);
        var abandoned = wanted is not null && _game is { State: SummitState.Playing } going && going.Ninja(playerId) is null
            && now > going.Deadline + Abandoned;
        if (!abandoned)
        {
            // A turn may be due now, unseen till this call: a win it ends in is set aside before a new game replaces it.
            _game?.Hurry(now);
        }

        Settle();
        if (wanted is not { } taking)
        {
            return;
        }

        if (_game is null || _game.State == SummitState.Over || abandoned)
        {
            _game = newGame();
            _counted = false;
        }
        else if (_game.State == SummitState.Waiting && _game.Ninja(playerId) is { } seated && seated.Role != taking && _game.FreeRoles.Contains(taking))
        {
            // A cat waiting in one role may change to another still free.
            _game.Leave(playerId, now);
        }

        _game.Join(playerId, name, taking, now);
    });

    public SnowAnswer Look(Guid playerId) => Act(playerId, now => _game?.Hurry(now));

    public SnowAnswer Plan(Guid playerId, int x, int y, string action, int targetX, int targetY, bool ready) => Act(playerId, now =>
    {
        var what = action switch
        {
            "target" => SummitAction.Target,
            "card" => SummitAction.Card,
            "revive" => SummitAction.Revive,
            "none" => SummitAction.None,
            _ => throw new DomainException("There's no such action."),
        };
        Going.PlanInTime(playerId, new SummitPlan(x, y, what, targetX, targetY), ready, now);
    });

    public SnowAnswer Leave(Guid playerId) => Act(playerId, now =>
    {
        _game?.Hurry(now);
        _game?.Leave(playerId, now);
    });

    private SummitSiege Going => _game ?? throw new DomainException("There's no game at this table.");

    private SnowAnswer Act(Guid playerId, Action<DateTimeOffset> act)
    {
        var now = time.GetUtcNow();
        act(now);
        Settle();
        var won = _owed;
        _owed = [];
        return new SnowAnswer(SnowView.From(table, _game, playerId, now), won);
    }

    // A win is handed out to be counted once, whichever call saw the game end; a game won within a minute isn't (SummitSiege.Counts).
    private void Settle()
    {
        if (_game is { State: SummitState.Over } over && !_counted)
        {
            _counted = true;
            _owed = over.Counts ? over.Winners : [];
        }
    }
}
