using Pspsps.Domain.Shop;
using Pspsps.Domain.Tours;

namespace Pspsps.Application.Shop;

/// <summary>
/// Buying from the shop and dressing the cat. Each change is the <see cref="Domain.Players.Player"/>'s rule, saved; a
/// refused one throws a <see cref="Domain.DomainException"/> whose message is for the player.
/// </summary>
public interface IShopService
{
    Task<Wardrobe> GetAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>
    /// Buys the item with the player's coins, from the catalogue in the room <paramref name="roomId"/> (of the world's
    /// rooms; null when the cat is in none, or in a home): anywhere but the shop is refused. Their coins never go below
    /// zero, however many purchases and catches land at once: a purchase decided on coins that changed meanwhile is
    /// decided again.
    /// </summary>
    Task<Wardrobe> BuyAsync(Guid playerId, string? roomId, string itemId, CancellationToken cancellationToken);

    /// <summary>
    /// Buys a style, fence or yard thing for the player's house, in the room <paramref name="roomId"/> the cat is in: only where
    /// houses stand (<see cref="Domain.Players.Player.BuyForTheYard"/>).
    /// </summary>
    Task<Wardrobe> BuyForTheYardAsync(Guid playerId, string? roomId, string itemId, CancellationToken cancellationToken);

    /// <summary>
    /// What the catalogue in the room <paramref name="roomId"/> sells: nothing in a room without one (or in none).
    /// </summary>
    Func<ShopItem, bool> SoldIn(string? roomId);

    /// <summary>Puts on a hat, collar or fur the player has.</summary>
    Task<Wardrobe> WearAsync(Guid playerId, string itemId, CancellationToken cancellationToken);

    /// <summary>Takes off the hat or collar the player's cat wears.</summary>
    Task<Wardrobe> TakeOffAsync(Guid playerId, string itemId, CancellationToken cancellationToken);

    /// <summary>An element dojo's Sensei gives the player's cat its amulet, if it has none (<see cref="Domain.Players.Player.ReceiveAmulet"/>): whether he did now.</summary>
    Task<(Wardrobe Wardrobe, bool Given)> ReceiveAmuletAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>The player's cat beat the Sensei at Fire Stones: the fire gem, once (<see cref="Domain.Players.Player.EarnFireGem"/>), and whether it was earned now.</summary>
    Task<(Wardrobe Wardrobe, bool Earned)> EarnFireGemAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>The player's cat beat the Sensei at Cascade Run: the water gem, once (<see cref="Domain.Players.Player.EarnWaterGem"/>), and whether it was earned now.</summary>
    Task<(Wardrobe Wardrobe, bool Earned)> EarnWaterGemAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>The player's cat reached the snow track's gem level at Summit Siege: the snow gem, once (<see cref="Domain.Players.Player.EarnSnowGem"/>), and whether it was earned now.</summary>
    Task<(Wardrobe Wardrobe, bool Earned)> EarnSnowGemAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>The player's team beat Tusk: his cloak, once (<see cref="Domain.Players.Player.EarnTuskCloak"/>), and whether it was given now.</summary>
    Task<(Wardrobe Wardrobe, bool Earned)> EarnTuskCloakAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>
    /// The player at the tour booth: whether their cat is a tour guide (it passed the quiz), and how many more days it waits
    /// before it may take the quiz (0 when it may: <see cref="Domain.Players.Player.TourQuizDaysLeft"/>).
    /// </summary>
    Task<(bool IsGuide, int DaysLeft)> TourBoothAsync(Guid playerId, CancellationToken cancellationToken);

    /// <summary>
    /// The player's cat takes the tour guide quiz <paramref name="dealt"/> to it with <paramref name="answers"/> (<see cref="Domain.Players.Player.TakeTourQuiz"/>):
    /// how it went, the hat given (once) when it passed, saved.
    /// </summary>
    Task<(Wardrobe Wardrobe, TourQuizResult Result)> TakeTourQuizAsync(
        Guid playerId, DealtTourQuiz? dealt, IReadOnlyList<TourAnswer?> answers, CancellationToken cancellationToken);
}
