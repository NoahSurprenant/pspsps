using Pspsps.Domain;
using Pspsps.Domain.Dojo;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Game;

internal sealed class SnowFortsGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, ISnowFortsGrain
{
    /// <summary>The computer's ID: no cat has it.</summary>
    internal static readonly Guid Computer = new("00000000-0000-0000-0000-00000000f001");

    /// <summary>The least time between two games started: a page can't start games as fast as it can ask.</summary>
    internal static readonly TimeSpan StartsEvery = TimeSpan.FromSeconds(2);

    /// <summary>Who the player faces at each level.</summary>
    private static readonly string[] Opponents = ["Snow Student", "Frost Guard", "Snow Sensei"];

    private SnowForts? _game;
    private DateTimeOffset _started = DateTimeOffset.MinValue;
    private bool _counted;
    private int _paid;

    public Task<FortsAnswer> Sit(Guid playerId, string name, int wins, bool ninja) => Act(playerId, now =>
    {
        // The Frost Pavilion is sealed to all but ninjas; its game asks the same of a cat that is there all the same.
        if (!ninja)
        {
            throw new DomainException(DoorGates.SealedMessage);
        }

        if (_game is { Over: false } going && going.Player(playerId) is not null)
        {
            return;
        }

        if (now - _started < StartsEvery)
        {
            throw new DomainException("Wait a moment before the next game.");
        }

        var level = SnowForts.LevelFor(wins);
        _game = new SnowForts(level, System.Security.Cryptography.RandomNumberGenerator.GetInt32);
        _started = now;
        _counted = false;
        _paid = 0;
        _game.Join(playerId, name, now);
        _game.Join(Computer, Opponents[level - 1], now, computer: true);
    });

    public Task<FortsAnswer> Look(Guid playerId) => Act(playerId, now => _game?.Hurry(now));

    public Task<FortsAnswer> Place(Guid playerId, int cardId, int lane) => Act(playerId, now =>
    {
        if (_game is null)
        {
            throw new DomainException("There's no game here.");
        }

        _game.PlaceInTime(playerId, cardId, lane, now);
    });

    public Task<FortsAnswer> Leave(Guid playerId) => Act(playerId, now => _game?.Leave(playerId, now));

    private Task<FortsAnswer> Act(Guid playerId, Action<DateTimeOffset> act)
    {
        var now = time.GetUtcNow();
        try
        {
            act(now);
        }
        catch (DomainException e)
        {
            throw new GameRuleException(e.Message);
        }

        // A game's coins and win are handed out once, whichever call saw it end; a forfeit pays nothing (FortsPay).
        var ended = false;
        var won = false;
        if (_game is { Over: true } game && !_counted && game.Player(playerId) is not null)
        {
            _counted = ended = true;
            _paid = FortsPay.Coins(game, playerId);
            won = !game.Forfeited && game.OutcomeFor(playerId) == FortsOutcome.Won;
        }

        return Task.FromResult(new FortsAnswer(FortsView.From(_game, playerId, now, _paid), ended ? _paid : 0, won, ended));
    }
}
