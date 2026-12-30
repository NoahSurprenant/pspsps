using Pspsps.Domain.Players;

namespace Pspsps.Application.Players;

public interface IPlayerService
{
    /// <summary>The player behind an external login, created on its first sign-in.</summary>
    Task<PlayerProfile> SignInWithLoginAsync(
        LoginProvider provider, string providerKey, string? profileName, CancellationToken cancellationToken);

    /// <summary>
    /// Adds an external login to an existing player ("Save your cat" for a guest), keeping their cat and coins. A login
    /// that already belongs to another player is refused, not merged.
    /// </summary>
    Task<LinkLoginOutcome> LinkLoginAsync(
        Guid playerId, LoginProvider provider, string providerKey, CancellationToken cancellationToken);

    /// <summary>
    /// The player signed in with their login from <paramref name="provider"/> just now (or linked it): when, and what the
    /// provider calls the account, are kept for the admins. A player changed meanwhile over and over is left as they were. A
    /// database that fails is the caller's to catch: this must never cost anyone their sign-in.
    /// </summary>
    Task SignedInAsync(Guid playerId, LoginProvider provider, string? name, string? email, CancellationToken cancellationToken);

    /// <summary>
    /// The players are in the game now: when they were last seen is saved, in one statement, for each not saved within
    /// <see cref="Player.SeenEvery"/>.
    /// </summary>
    Task SeenAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken cancellationToken);

    /// <summary>A new guest player with a generated name.</summary>
    Task<PlayerProfile> CreateGuestAsync(CancellationToken cancellationToken);

    Task<PlayerProfile?> FindAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>The ID of the player behind an external login, if it has one yet (none is made).</summary>
    Task<Guid?> FindByLoginAsync(LoginProvider provider, string providerKey, CancellationToken cancellationToken);

    /// <summary>The player's duels won at the Dojo, and whether they have beaten the Sensei.</summary>
    Task<DojoRecord> DojoRecordAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>Counts a duel the player won; <paramref name="overSensei"/> makes them a ninja. Their record after.</summary>
    Task<DojoRecord> WinDuelAsync(Guid playerId, bool overSensei, CancellationToken cancellationToken);

    /// <summary>The player's games of Fire Stones won, and whether they are a ninja (only ninjas play).</summary>
    Task<FireRecord> FireRecordAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>
    /// Counts a game of Fire Stones the player won, at a table that started with <paramref name="cats"/>: a win, and the
    /// winner's experience toward the fire suit. Their record after.
    /// </summary>
    Task<FireRecord> WinFireAsync(Guid playerId, int cats, CancellationToken cancellationToken);

    /// <summary>
    /// Counts a game of Fire Stones the player finished in <paramref name="place"/> behind the winner (2 second), at a table
    /// that started with <paramref name="cats"/>: the place's experience toward the fire suit, no win. Their record after.
    /// </summary>
    Task<FireRecord> PlaceInFireAsync(Guid playerId, int place, int cats, CancellationToken cancellationToken);

    /// <summary>The player's races of Cascade Run won, whether they are a ninja (only ninjas play), and their experience toward the water suit.</summary>
    Task<WaterRecord> WaterRecordAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>
    /// Counts a race of Cascade Run that started with <paramref name="cats"/>, which the player finished in
    /// <paramref name="place"/> (1 the winner), swept off by the waterfall or not (<paramref name="swept"/>): a win for the
    /// winner, and the place's experience toward the water suit. Their record after.
    /// </summary>
    Task<WaterRecord> PlaceInWaterAsync(Guid playerId, int place, int cats, bool swept, CancellationToken cancellationToken);

    /// <summary>
    /// The player's games of Summit Siege won, whether they are a ninja (only ninjas play), their way along the snow track, and
    /// whether they have the snow gem.
    /// </summary>
    Task<SnowRecord> SnowRecordAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>
    /// Counts a game of Summit Siege that paid the player (<see cref="Domain.Dojo.SummitSiege.Pays"/>), whose team cleared
    /// <paramref name="rounds"/> rounds: a win when <paramref name="won"/>, and the snow track's experience for the rounds, the
    /// level kept in step (<see cref="Domain.Players.Player.PlayAtSummitSiege"/>). Their record after. The coins are paid apart.
    /// </summary>
    Task<SnowRecord> PlaySnowAsync(Guid playerId, int rounds, bool won, CancellationToken cancellationToken);

    /// <summary>
    /// Counts a fight against Tusk that paid the player (<see cref="Domain.Dojo.SummitSiege.Pays"/>): a win when
    /// <paramref name="won"/>, and <paramref name="experience"/> on the snow track (<see cref="Domain.Dojo.SummitSiege.TuskPay"/>),
    /// the level kept in step (<see cref="Domain.Players.Player.FightTusk"/>). Their record after. The coins and the cloak are
    /// given apart.
    /// </summary>
    Task<SnowRecord> PlayTuskAsync(Guid playerId, int experience, bool won, CancellationToken cancellationToken);

    /// <summary>
    /// Pays the player <paramref name="coins"/>, and reads nothing after: once they are saved this doesn't fail, for a caller
    /// that would pay again.
    /// </summary>
    Task PayAsync(Guid playerId, int coins, CancellationToken cancellationToken);

    /// <summary>Pays the player <paramref name="coins"/> (a catch, a game's prize); the player as saved after.</summary>
    Task<PlayerProfile> EarnCoinsAsync(Guid playerId, int coins, CancellationToken cancellationToken);

    /// <summary>
    /// Renames the player's own cat, from their own card (<see cref="Domain.Players.Player.Rename"/>): the name rules, the
    /// chat filter's lists, no staff impersonation, and at most once a day, unless the player is an admin (configured),
    /// who is exempt. The player as saved after.
    /// </summary>
    Task<PlayerProfile> RenameAsync(Guid playerId, string displayName, CancellationToken cancellationToken);
}
