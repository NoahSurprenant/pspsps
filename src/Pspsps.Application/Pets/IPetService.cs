using Pspsps.Domain.Pets;

namespace Pspsps.Application.Pets;

/// <summary>
/// Adopting, feeding, caring for and walking pets, and counting the time their needs fall. Each change is the
/// <see cref="Domain.Players.Player"/>'s rule, saved; a refused one throws a <see cref="Domain.DomainException"/> whose
/// message is for the player. Every answer counts the needs' fall up to now first.
/// </summary>
public interface IPetService
{
    Task<PetBook> GetAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>
    /// Adopts a frog, from the room <paramref name="roomId"/> (the room the cat is in; null in none or in a home): only at
    /// the Pet Shop's stand. Its price is paid once, however many tabs ask at once, and however often the same adoption
    /// (<paramref name="key"/>, the frog's ID-to-be) is asked again.
    /// </summary>
    Task<PetBook> AdoptAsync(Guid playerId, Guid key, string? roomId, FrogColour colour, string name, CancellationToken cancellationToken);

    /// <summary>Buys one or ten of a food, from the room <paramref name="roomId"/>: only at the Pet Shop's machine.</summary>
    Task<PetBook> BuyFoodAsync(Guid playerId, string? roomId, string foodId, bool ten, CancellationToken cancellationToken);

    /// <summary>
    /// The frog out on a walk uses a care station of the room <paramref name="roomId"/> (the room the cat is in; null in none or
    /// in a home): one need up, free.
    /// </summary>
    Task<PetBook> UseStationAsync(Guid playerId, string? roomId, CareStation station, CancellationToken cancellationToken);

    /// <summary>The frog out on a walk digs, asked to: what it found is <see cref="PetBook.Dug"/>, coins paid at once.</summary>
    Task<PetBook> DigAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>Buys a piece of frog furniture, from the room <paramref name="roomId"/>: only at the Pet Shop's machine.</summary>
    Task<PetBook> BuyFurnitureAsync(Guid playerId, string? roomId, string itemId, CancellationToken cancellationToken);

    /// <summary>Buys the frog hat <paramref name="hatId"/>, from the room <paramref name="roomId"/>: only at the Pet Shop's machine.</summary>
    Task<PetBook> BuyHatAsync(Guid playerId, string? roomId, string hatId, CancellationToken cancellationToken);

    /// <summary>Puts a hat the player has on one of their pets, or takes its hat off (<paramref name="hatId"/> none).</summary>
    Task<PetBook> PutHatOnAsync(Guid playerId, Guid petId, string? hatId, CancellationToken cancellationToken);

    /// <summary>Buys a colour's super toy, from the room <paramref name="roomId"/>: only at the Pet Shop's machine.</summary>
    Task<PetBook> BuySuperToyAsync(Guid playerId, string? roomId, FrogColour colour, CancellationToken cancellationToken);

    /// <summary>A free act of care for one of the player's own pets.</summary>
    Task<PetBook> CareAsync(Guid playerId, Guid petId, CareAction action, CancellationToken cancellationToken);

    /// <summary>Feeds one of the player's own pets a food they have.</summary>
    Task<PetBook> FeedAsync(Guid playerId, Guid petId, string foodId, CancellationToken cancellationToken);

    /// <summary>Takes one of the player's own pets out on a walk (one out already goes home).</summary>
    Task<PetBook> WalkAsync(Guid playerId, Guid petId, CancellationToken cancellationToken);

    /// <summary>Takes the pet out on a walk home.</summary>
    Task<PetBook> StopWalkingAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>
    /// The player is online and has just moved (<see cref="Domain.Players.Player.PetsOnline"/>): nothing to do for a player
    /// without pets.
    /// </summary>
    Task OnlineAsync(Guid playerId, bool atHome, bool stale, CancellationToken cancellationToken);

    /// <summary>The player went offline (<see cref="Domain.Players.Player.PetsOffline"/>).</summary>
    Task OfflineAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>Moves one of the player's pets to the backyard (<paramref name="toBackyard"/>) or home.</summary>
    Task<PetBook> MoveAsync(Guid playerId, Guid petId, bool toBackyard, CancellationToken cancellationToken);

    /// <summary>
    /// Lets one of the player's pets go, for good, with nothing paid back (<see cref="PetBook.WalkEnded"/>: it was out on
    /// a walk).
    /// </summary>
    Task<PetBook> LetGoAsync(Guid playerId, Guid petId, CancellationToken cancellationToken);

    /// <summary>The pets <paramref name="ownerId"/>'s home shows (<see cref="Domain.Players.Player.PetsShownAtHome"/>).</summary>
    Task<IReadOnlyList<PetTag>> AtHomeAsync(Guid ownerId, CancellationToken cancellationToken);
}
