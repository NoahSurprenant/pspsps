using System.Globalization;
using Pspsps.Domain;
using Pspsps.Domain.Dojo;

namespace Pspsps.Server.Game;

internal sealed class FireStonesGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, IFireStonesGrain
{
    /// <summary>A game left alone this long past its clock is cleared for a newcomer to sit.</summary>
    internal static TimeSpan Abandoned { get; } = TimeSpan.FromMinutes(1);

    private FireStones? _game;
    private bool _counted;

    public Task<FireAnswer> Sit(Guid playerId, string name, int seats) => Act(playerId, now =>
    {
        if (_game is null || _game.State == FireStonesState.Over || _game.Seats != seats
            || (_game.State == FireStonesState.Playing && _game.Cat(playerId) is null && now > _game.Deadline + Abandoned))
        {
            _game = new FireStones(seats, System.Security.Cryptography.RandomNumberGenerator.GetInt32);
            _counted = false;
        }

        _game.Join(playerId, name, now);
    });

    public Task<FireAnswer> Look(Guid playerId) => Act(playerId, now => _game?.Hurry(now));

    public Task<FireAnswer> Move(Guid playerId, int stone) => Act(playerId, now => Going.MoveInTime(playerId, stone, now));

    public Task<FireAnswer> Play(Guid playerId, int cardId) => Act(playerId, now => Going.PickInTime(playerId, cardId, now));

    public Task<FireAnswer> PickStone(Guid playerId, int stone) => Act(playerId, now => Going.PickStoneInTime(playerId, stone, now));

    public Task<FireAnswer> ChooseElement(Guid playerId, string element) =>
        Act(playerId, now => Going.ChooseElementInTime(playerId, ElementNamed(element), now));

    public Task<FireAnswer> ChooseOpponent(Guid playerId, int seat) => Act(playerId, now => Going.ChooseOpponentInTime(playerId, seat, now));

    public Task<FireAnswer> Leave(Guid playerId) => Act(playerId, now => _game?.Leave(playerId, now));

    // "fire", "water" or "snow", as the browser names them (CardView.Word).
    private static Element ElementNamed(string name) => name switch
    {
        "fire" => Element.Fire,
        "water" => Element.Water,
        "snow" => Element.Snow,
        _ => throw new DomainException("Choose fire, water or snow."),
    };

    private FireStones Going => _game ?? throw new DomainException("There's no game at this table.");

    private Task<FireAnswer> Act(Guid playerId, Action<DateTimeOffset> act)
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

        // A win, and the cats second to it, are handed out to be counted once, whichever call saw the game end; a game won
        // within a minute isn't (FireStones.Counts).
        Guid? won = null;
        IReadOnlyList<Guid> seconds = [];
        if (_game is { State: FireStonesState.Over } over && !_counted)
        {
            _counted = true;
            won = over.Counts ? over.Winner : null;
            seconds = over.Counts ? over.Seconds : [];
        }

        var key = this.GetPrimaryKeyString();
        var table = int.Parse(key[(key.LastIndexOf("#fire", StringComparison.Ordinal) + 5)..], CultureInfo.InvariantCulture);
        return Task.FromResult(new FireAnswer(FireView.From(table, _game, playerId, now), won, seconds));
    }
}
