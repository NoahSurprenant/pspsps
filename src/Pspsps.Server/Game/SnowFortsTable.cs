using Pspsps.Domain;
using Pspsps.Domain.Dojo;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Game;

/// <summary>
/// A player's Snow Forts table, as <see cref="SnowFortsGrain"/> keeps it: the game, the tab (connection) playing it, the
/// wait after a game left, and the game's payment. A game is left only by the tab playing it, never by a tab closing: one
/// left alone finishes by the clock. Its win and coins are handed out once and stay owed until the payment is settled:
/// a payment that failed is handed out again, one that went through never.
/// </summary>
internal sealed class SnowFortsTable(Func<int, int> random)
{
    /// <summary>The computer's ID: no cat has it.</summary>
    internal static readonly Guid Computer = new("00000000-0000-0000-0000-00000000f001");

    /// <summary>Who the player faces at each level.</summary>
    private static readonly string[] Opponents = ["Snow Student", "Frost Guard", "Snow Sensei"];

    private SnowForts? _game;
    private int _number;
    private string? _seat;
    private DateTimeOffset _started = DateTimeOffset.MinValue;
    private DateTimeOffset _rebuilt = DateTimeOffset.MinValue;
    private Payment _payment;
    private int _paid;

    private enum Payment
    {
        /// <summary>Nothing owed yet: no game, or one going.</summary>
        None,

        /// <summary>Over, and its win and coins to be handed out.</summary>
        Owed,

        /// <summary>Handed out, and not yet settled.</summary>
        Paying,

        /// <summary>Saved, or nothing to save.</summary>
        Settled,
    }

    /// <summary>
    /// Sits down from tab <paramref name="seat"/>: back to the game going (the tab becomes the one playing it), else a new
    /// game, refused to a cat that is no ninja, within <see cref="SnowForts.StartsEvery"/> of the last start, and while the
    /// fort is rebuilt after a game left.
    /// </summary>
    public FortsAnswer Sit(Guid playerId, string name, int wins, bool ninja, string seat, DateTimeOffset now)
    {
        // The Frost Pavilion is sealed to all but ninjas; its game asks the same of a cat that is there all the same.
        if (!ninja)
        {
            throw new DomainException(DoorGates.SealedMessage);
        }

        if (_game is { Over: false } going && going.Player(playerId) is not null)
        {
            _seat = seat;
            return Answer(playerId, now);
        }

        if (now < _rebuilt)
        {
            throw new DomainException($"The fort is being rebuilt, please wait {Math.Ceiling((_rebuilt - now).TotalSeconds)} s.");
        }

        if (now - _started < SnowForts.StartsEvery)
        {
            throw new DomainException("Wait a moment before the next game.");
        }

        var level = SnowForts.LevelFor(wins);
        _game = new SnowForts(level, random);
        _number++;
        _seat = seat;
        _started = now;
        _payment = Payment.None;
        _paid = 0;
        _game.Join(playerId, name, now);
        _game.Join(Computer, Opponents[level - 1], now, computer: true);
        return Answer(playerId, now);
    }

    /// <summary>The game as the player may see it, the clock placing for anyone out of time.</summary>
    public FortsAnswer Look(Guid playerId, DateTimeOffset now)
    {
        _game?.Hurry(now);
        return Answer(playerId, now);
    }

    public FortsAnswer Place(Guid playerId, int cardId, int lane, DateTimeOffset now)
    {
        if (_game is null)
        {
            throw new DomainException("There's no game here.");
        }

        _game.PlaceInTime(playerId, cardId, lane, now);
        return Answer(playerId, now);
    }

    /// <summary>
    /// Leaves the game going from tab <paramref name="seat"/>, if it is the one playing it: a forfeit, paid nothing, and the
    /// fort is rebuilt for <see cref="SnowForts.RebuildFor"/>. From any other tab, nothing.
    /// </summary>
    public FortsAnswer Leave(Guid playerId, string seat, DateTimeOffset now)
    {
        if (_game is { Over: false } going && going.Player(playerId) is not null && seat == _seat)
        {
            going.Leave(playerId, now);
            _rebuilt = now + SnowForts.RebuildFor;
        }

        return Answer(playerId, now);
    }

    /// <summary>
    /// The payment of game <paramref name="game"/> was saved (<paramref name="paid"/>), or failed: then it is owed again, and
    /// handed out with the next answer.
    /// </summary>
    public void Settle(int game, bool paid)
    {
        if (game == _number && _payment == Payment.Paying)
        {
            _payment = paid ? Payment.Settled : Payment.Owed;
        }
    }

    private FortsAnswer Answer(Guid playerId, DateTimeOffset now)
    {
        if (_game is { Over: true } over && _payment == Payment.None)
        {
            _paid = FortsPay.Coins(over, playerId);
            var won = !over.Forfeited && over.OutcomeFor(playerId) == FortsOutcome.Won;
            _payment = won || _paid > 0 ? Payment.Owed : Payment.Settled;
        }

        var view = FortsView.From(_game, playerId, now, _paid);
        if (_payment != Payment.Owed || _game is not { } game)
        {
            return new FortsAnswer(view, 0, false, false, _number);
        }

        _payment = Payment.Paying;
        return new FortsAnswer(view, _paid, game.OutcomeFor(playerId) == FortsOutcome.Won && !game.Forfeited, true, _number);
    }
}
