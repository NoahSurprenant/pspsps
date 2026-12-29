using System.Globalization;
using Pspsps.Domain;
using Pspsps.Domain.Dojo;

namespace Pspsps.Server.Game;

/// <summary>
/// What a table of Summit Siege (<see cref="SummitSiegeGrain"/>) keeps between calls: the game going or last played, on its
/// clock, and whether its win and pay were handed out to be counted. A new game comes from <c>newGame</c>. Each call plays the turn out
/// first if its time and grace are up.
/// </summary>
internal sealed class SummitTable(int table, TimeProvider time, Func<SummitSiege> newGame)
{
    /// <summary>A game left alone this long past its clock is cleared for a newcomer to sit.</summary>
    internal static TimeSpan Abandoned { get; } = TimeSpan.FromMinutes(1);

    /// <summary>A table waiting this long since a cat last sat down at it is cleared for a newcomer.</summary>
    internal static TimeSpan WaitingAbandoned { get; } = TimeSpan.FromMinutes(10);

    /// <summary>When a cat last took a role at the game waiting.</summary>
    private DateTimeOffset _seatedAt;

    private SummitSiege? _game;
    private bool _counted;

    /// <summary>A win the game ended in, set aside to be handed out with the call that saw it end.</summary>
    private IReadOnlyList<Guid> _owed = [];

    /// <summary>
    /// The cats a game that ended pays, the rounds their team cleared, and against Tusk the experience and coins each gets
    /// (SummitSiege.TuskPay), set aside as its win is.
    /// </summary>
    private (IReadOnlyList<Guid> Cats, int Rounds, int Experience, int Coins) _pay = ([], 0, 0, 0);

    /// <summary>Which of its room's tables a grain key ("{room}#snow{n}", or "{room}#tusk{n}" for Tusk's) is.</summary>
    public static int NumberOf(string key)
    {
        var at = key.LastIndexOf('#');
        var digits = key.AsSpan(at + 1).IndexOfAnyInRange('0', '9');
        return int.Parse(key.AsSpan(at + 1 + digits), CultureInfo.InvariantCulture);
    }

    /// <summary>Whether a grain key is a table of the fight against Tusk ("{room}#tusk{n}"), not of Summit Siege.</summary>
    public static bool IsTusk(string key)
    {
        var at = key.LastIndexOf('#');
        return at >= 0 && key.AsSpan(at).StartsWith("#tusk", StringComparison.Ordinal);
    }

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
        // Left alone, judged before the overdue turn plays (which moves the clock on).
        var abandoned = wanted is not null && IsAbandoned(playerId, now);
        // A turn may be due now, unseen till this call: it plays out first, and a win it ends in is set aside before a new game
        // replaces it.
        _game?.Hurry(now);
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

        var version = _game.Version;
        _game.Join(playerId, name, taking, now);
        if (_game.Version != version)
        {
            _seatedAt = now;
        }
    });

    // A game going, its clock run out a while ago, or a table waiting with nobody sitting down for long, that this cat isn't at:
    // its cats are gone (their pod with them), and a newcomer may start afresh.
    private bool IsAbandoned(Guid playerId, DateTimeOffset now) => _game switch
    {
        { State: SummitState.Playing } going => going.Ninja(playerId) is null && now > going.Deadline + Abandoned,
        { State: SummitState.Waiting } waiting => waiting.Ninja(playerId) is null && now > _seatedAt + WaitingAbandoned,
        _ => false,
    };

    public SnowAnswer Look(Guid playerId) => Act(playerId, now =>
    {
        _game?.Hurry(now);
        _game?.Seen(playerId, now);
    });

    public SnowAnswer Plan(Guid playerId, int x, int y, string action, int targetX, int targetY, bool ready, int turn) => Act(playerId, now =>
    {
        var what = action switch
        {
            "target" => SummitAction.Target,
            "card" => SummitAction.Card,
            "revive" => SummitAction.Revive,
            "none" => SummitAction.None,
            _ => throw new DomainException("There's no such action."),
        };
        Going.PlanInTime(playerId, new SummitPlan(x, y, what, targetX, targetY), ready, turn, now);
    });

    /// <summary>Starts the fight against Tusk waiting, short of three ninjas, at the ask of a cat seated at it.</summary>
    public SnowAnswer Begin(Guid playerId) => Act(playerId, now =>
    {
        _game?.Hurry(now);
        Going.Begin(playerId, now);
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
        var (game, version) = (_game, _game?.Version);
        act(now);
        Settle();
        var won = _owed;
        var pay = _pay;
        _owed = [];
        _pay = ([], 0, 0, 0);
        return new SnowAnswer(SnowView.From(table, _game, playerId, now), won, pay.Cats, pay.Rounds, pay.Experience, pay.Coins, _game?.Boss == true, _game != game || _game?.Version != version);
    }

    // A win and the pay are handed out to be counted once, whichever call saw the game end; a game that ended within a minute
    // counts for nothing (SummitSiege.Counts, SummitSiege.Pays).
    private void Settle()
    {
        if (_game is { State: SummitState.Over } over && !_counted)
        {
            _counted = true;
            _owed = over.Counts ? over.Winners : [];
            var (experience, coins) = over.Pays ? over.TuskPay : (0, 0);
            _pay = (over.Paid, over.Pays ? over.RoundsCleared : 0, experience, coins);
        }
    }
}
