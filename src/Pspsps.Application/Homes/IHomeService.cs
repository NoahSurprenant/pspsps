using Pspsps.Domain.Homes;
using Pspsps.Domain.Players;

namespace Pspsps.Application.Homes;

/// <summary>
/// A home a player may go into, as it was found: whether its owner is their friend, and whether that owner is about, where that
/// is shown to anyone at all (never one who keeps their lights off).
/// </summary>
public sealed record HomeFound(Guid OwnerId, bool IsFriend, bool IsOnline);

/// <summary>A home found, with its owner's name and fur.</summary>
public sealed record HomeToVisit(Guid OwnerId, string OwnerName, FurColor FurColor, bool IsFriend, bool IsOnline);

/// <summary>
/// Players' homes: their furniture and who may visit. Each change is the <see cref="Home"/>'s rule, saved; a refused one
/// throws a <see cref="Domain.DomainException"/> whose message is for the player. Only the owner changes their home:
/// every change is from <c>ownerId</c>'s side.
/// </summary>
public interface IHomeService
{
    /// <summary>How many homes to visit are found at once: the rest are found by name.</summary>
    const int MostFound = 500;

    /// <summary>The player's home; a home of which nothing is kept is empty, and open to their friends.</summary>
    Task<HomePlan> GetAsync(Guid ownerId, CancellationToken cancellationToken);

    /// <summary>
    /// Checks <paramref name="visitorId"/> may come into <paramref name="ownerId"/>'s home (refused when the owner doesn't
    /// let them in, or muted them); returns the owner's name.
    /// </summary>
    Task<string> VisitAsync(Guid visitorId, Guid ownerId, CancellationToken cancellationToken);

    /// <summary>Which of <paramref name="ownerIds"/> would let <paramref name="visitorId"/> into their homes now.</summary>
    Task<IReadOnlySet<Guid>> OpenToAsync(
        Guid visitorId, IReadOnlyCollection<Guid> ownerIds, CancellationToken cancellationToken);

    /// <summary>
    /// Every home (up to <see cref="MostFound"/>) the player may go into, on the lane or not, with <paramref name="name"/> in its
    /// owner's if given: friends' first, then those of the owners <paramref name="online"/>, then by when their owners were last
    /// about; owners who keep their lights off last, in an order that tells nothing of when they were. Without the player's own,
    /// and those of banned cats, and of cats the player muted or who muted them.
    /// </summary>
    Task<IReadOnlyList<HomeFound>> FindToVisitAsync(
        Guid visitorId, string? name, IReadOnlyCollection<Guid> online, CancellationToken cancellationToken);

    /// <summary>These homes <paramref name="found"/>, in their order, with their owners' names; without any closed meanwhile.</summary>
    Task<IReadOnlyList<HomeToVisit>> ReadToVisitAsync(IReadOnlyList<HomeFound> found, CancellationToken cancellationToken);

    /// <summary>
    /// Puts out a piece of furniture the owner has: at (<paramref name="x"/>, <paramref name="z"/>), turned
    /// <paramref name="quarterTurns"/> quarters; or, with no spot, wherever it fits.
    /// </summary>
    Task<HomePlan> PlaceAsync(
        Guid ownerId, string itemId, double? x, double? z, int quarterTurns, CancellationToken cancellationToken);

    /// <summary>Turns a piece a quarter.</summary>
    Task<HomePlan> TurnAsync(Guid ownerId, Guid pieceId, CancellationToken cancellationToken);

    /// <summary>Puts a piece away.</summary>
    Task<HomePlan> PutAwayAsync(Guid ownerId, Guid pieceId, CancellationToken cancellationToken);

    /// <summary>Changes who may visit.</summary>
    Task<HomePlan> LetInAsync(Guid ownerId, HomeVisitors visitors, CancellationToken cancellationToken);

    /// <summary>How the player's house looks from outside.</summary>
    Task<HouseLook> LookAsync(Guid ownerId, CancellationToken cancellationToken);

    /// <summary>Gives the player's house another look, of what they have (<see cref="Home.Dress"/>); returns it as saved.</summary>
    Task<HouseLook> DressAsync(Guid ownerId, HouseLook look, CancellationToken cancellationToken);

    /// <summary>Keeps the lights of the player's house off on the lane, or no longer.</summary>
    Task<HomePlan> KeepLightsOffAsync(Guid ownerId, bool off, CancellationToken cancellationToken);

    /// <summary>Which of the cats <paramref name="here"/>, in the owner's home, may not stay there now.</summary>
    Task<IReadOnlyList<Guid>> MustLeaveAsync(
        Guid ownerId, IReadOnlyCollection<Guid> here, CancellationToken cancellationToken);
}
