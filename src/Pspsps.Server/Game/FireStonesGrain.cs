using System.Globalization;
using Pspsps.Domain;
using Pspsps.Domain.Dojo;

namespace Pspsps.Server.Game;

internal sealed class FireStonesGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, IFireStonesGrain
{
    /// <summary>The Sensei's ID at the table: no cat has it.</summary>
    internal static readonly Guid Sensei = new("00000000-0000-0000-0000-00000000f002");

    /// <summary>
    /// The key of a player's own game against the Sensei, from one tab (<paramref name="session"/>, its connection), beside
    /// the tables' "{room}#fire{n}": another tab of the player's, closing or sitting elsewhere, never ends it.
    /// </summary>
    internal static string SenseiKeyOf(Guid playerId, string session) => $"fire-sensei:{playerId}/{session}";

    /// <summary>Which of its room's tables the game keyed <paramref name="key"/> is: the n of "{room}#fire{n}", or -1 for a game against the Sensei.</summary>
    internal static int TableOf(string key)
    {
        ArgumentNullException.ThrowIfNull(key);
        var at = key.LastIndexOf("#fire", StringComparison.Ordinal);
        return at >= 0 ? int.Parse(key[(at + 5)..], CultureInfo.InvariantCulture) : -1;
    }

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

    // Wins against him count however quick (nobody farms the Sensei), and he wins nothing that is counted.
    public Task<FireAnswer> SitWithSensei(Guid playerId, string name, bool suitComplete) => Act(playerId, now =>
    {
        // A game going is the cat's to go on with, unless the suit was completed (or lost) since it began.
        if (_game is null || _game.State == FireStonesState.Over || _game.Cat(playerId) is null || _game.Rigged == suitComplete)
        {
            _game = new FireStones(2, System.Security.Cryptography.RandomNumberGenerator.GetInt32, rigged: !suitComplete);
            _counted = false;
            _game.Join(playerId, name, now);
            _game.Join(Sensei, "Sensei", now, computer: true);
        }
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
        // Against the Sensei, only a win over him, however quick, and nobody second.
        Guid? won = null;
        IReadOnlyList<Guid> seconds = [];
        var cats = 0;
        IReadOnlyList<FirePlaced> places = [];
        var table = TableOf(this.GetPrimaryKeyString());
        if (_game is { State: FireStonesState.Over } over && !_counted)
        {
            _counted = true;
            won = over.WinToCount;
            seconds = over.SecondsToCount;
            cats = over.Cats.Count;
            places = [.. over.PlacesToCount.Select(p => new FirePlaced(p.Id, p.Place))];
        }

        return Task.FromResult(new FireAnswer(FireView.From(table, _game, playerId, now), won, seconds, cats, places));
    }
}
