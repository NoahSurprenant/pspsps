using Pspsps.Domain;
using Pspsps.Domain.Dojo;

namespace Pspsps.Server.Game;

internal sealed class DojoDuelGrain([FromKeyedServices(TimeProviderNames.Grains)] TimeProvider time) : Grain, IDojoDuelGrain
{
    /// <summary>The computer players' IDs: no cat has them.</summary>
    private static readonly Guid Student = new("00000000-0000-0000-0000-00000000d001");
    private static readonly Guid Sensei = new("00000000-0000-0000-0000-00000000d002");

    /// <summary>A duel left alone this long past a round's time is cleared for the next to sit.</summary>
    private static readonly TimeSpan Abandoned = TimeSpan.FromMinutes(1);

    private Duel? _duel;
    private bool _counted;

    // blackBelt: whether the Sensei will duel the player (named when he fought only black belts; see Belt.MayChallengeSensei).
    public Task<DuelAnswer> Sit(Guid playerId, string name, string kind, bool blackBelt) => Act(playerId, now =>
    {
        var wanted = kind switch
        {
            "practice" => DuelKind.Practice,
            "sensei" => DuelKind.Sensei,
            _ => DuelKind.Mat,
        };
        if (wanted == DuelKind.Sensei && !blackBelt)
        {
            throw new DomainException("Come back when you are ready.");
        }

        if (_duel is null || _duel.Over || (_duel.Started && _duel.Player(playerId) is null && now > _duel.Deadline + Abandoned))
        {
            _duel = new Duel(wanted, System.Security.Cryptography.RandomNumberGenerator.GetInt32);
            _counted = false;
        }

        _duel.Join(playerId, name, now);
        if (wanted != DuelKind.Mat)
        {
            _duel.Join(wanted == DuelKind.Sensei ? Sensei : Student, wanted == DuelKind.Sensei ? "Sensei" : "Student", now, computer: true);
        }
    });

    public Task<DuelAnswer> Look(Guid playerId) => Act(playerId, now => _duel?.Hurry(now));

    public Task<DuelAnswer> Play(Guid playerId, int cardId) => Act(playerId, now =>
    {
        if (_duel is null)
        {
            throw new DomainException("There's no duel here.");
        }

        _duel.PickInTime(playerId, cardId, now);
    });

    /// <summary>Leaving gives a duel going to the other, or calls one at the mat off before its third round (no win counted).</summary>
    public Task<DuelAnswer> Leave(Guid playerId) => Act(playerId, now => _duel?.Leave(playerId, now));

    private Task<DuelAnswer> Act(Guid playerId, Action<DateTimeOffset> act)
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

        // A win is handed out to be counted once, whichever call saw the duel end; a quick one at the mat isn't (Duel.Counts).
        Guid? won = null;
        var overSensei = false;
        if (_duel is { Winner: { } winner } && !_counted)
        {
            _counted = true;
            if (winner != Student && winner != Sensei && _duel.Counts)
            {
                won = winner;
                overSensei = _duel.Kind == DuelKind.Sensei;
            }
        }

        return Task.FromResult(new DuelAnswer(DuelView.From(_duel, playerId, now), won, overSensei));
    }
}
