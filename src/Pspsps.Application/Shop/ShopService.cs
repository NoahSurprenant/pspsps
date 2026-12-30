using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Abstractions;
using Pspsps.Application.Rooms;
using Pspsps.Domain;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;
using Pspsps.Domain.Tours;

namespace Pspsps.Application.Shop;

internal sealed class ShopService(IApplicationDbContext db, IRoomLibrary rooms, TimeProvider time) : IShopService
{
    /// <summary>How many times a change is decided again when the player changed meanwhile, before giving up.</summary>
    internal const int Attempts = 5;

    private const string NotFound = "Your cat wasn't found. Sign in again.";

    public async Task<Wardrobe> GetAsync(Guid playerId, CancellationToken cancellationToken)
    {
        var player = await db.Players.AsNoTracking().FirstOrDefaultAsync(p => p.Id == playerId, cancellationToken)
            ?? throw new DomainException(NotFound);
        return Wardrobe.Of(player);
    }

    public Task<Wardrobe> BuyAsync(Guid playerId, string? roomId, string itemId, CancellationToken cancellationToken)
    {
        var room = roomId is null ? null : rooms.Find(roomId);
        var mallOpen = MallOpen();
        return ChangeAsync(playerId, player => player.Buy(itemId, room, time.GetUtcNow(), mallOpen), cancellationToken);
    }

    public Task<Wardrobe> BuyForTheYardAsync(Guid playerId, string? roomId, string itemId, CancellationToken cancellationToken)
    {
        var room = roomId is null ? null : rooms.Find(roomId);
        return ChangeAsync(playerId, player => player.BuyForTheYard(itemId, room, time.GetUtcNow()), cancellationToken);
    }

    public Func<ShopItem, bool> SoldIn(string? roomId)
    {
        if (roomId is null || rooms.Find(roomId) is not { HasCatalogue: true } room)
        {
            return _ => false;
        }

        var mallOpen = MallOpen();
        return item => ShopCatalog.SoldIn(item, room.Id, mallOpen);
    }

    private bool MallOpen() => rooms.Find(RoomCatalog.MallId) is { HasCatalogue: true };

    public Task<Wardrobe> WearAsync(Guid playerId, string itemId, CancellationToken cancellationToken) =>
        ChangeAsync(playerId, player => player.Wear(itemId), cancellationToken);

    public Task<Wardrobe> TakeOffAsync(Guid playerId, string itemId, CancellationToken cancellationToken) =>
        ChangeAsync(playerId, player => player.TakeOff(itemId), cancellationToken);

    public async Task<(Wardrobe Wardrobe, bool Given)> ReceiveAmuletAsync(Guid playerId, CancellationToken cancellationToken)
    {
        // Decided again with the change, if it is: the last time is the one saved.
        var given = false;
        var wardrobe = await ChangeAsync(playerId, player => { given = player.ReceiveAmulet(time.GetUtcNow()); }, cancellationToken);
        return (wardrobe, given);
    }

    public Task<(Wardrobe Wardrobe, bool Earned)> EarnFireGemAsync(Guid playerId, CancellationToken cancellationToken) =>
        EarnGemAsync(playerId, player => player.EarnFireGem(time.GetUtcNow()), cancellationToken);

    public Task<(Wardrobe Wardrobe, bool Earned)> EarnWaterGemAsync(Guid playerId, CancellationToken cancellationToken) =>
        EarnGemAsync(playerId, player => player.EarnWaterGem(time.GetUtcNow()), cancellationToken);

    public Task<(Wardrobe Wardrobe, bool Earned)> EarnSnowGemAsync(Guid playerId, CancellationToken cancellationToken) =>
        EarnGemAsync(playerId, player => player.EarnSnowGem(time.GetUtcNow()), cancellationToken);

    public Task<(Wardrobe Wardrobe, bool Earned)> EarnTuskCloakAsync(Guid playerId, CancellationToken cancellationToken) =>
        EarnGemAsync(playerId, player => player.EarnTuskCloak(time.GetUtcNow()), cancellationToken);

    public async Task<(bool IsGuide, int DaysLeft)> TourBoothAsync(Guid playerId, CancellationToken cancellationToken)
    {
        var player = await db.Players.AsNoTracking().FirstOrDefaultAsync(p => p.Id == playerId, cancellationToken)
            ?? throw new DomainException(NotFound);
        return (player.IsTourGuide, player.TourQuizDaysLeft(time.GetUtcNow()));
    }

    public async Task<(Wardrobe Wardrobe, TourQuizResult Result)> TakeTourQuizAsync(
        Guid playerId, DealtTourQuiz? dealt, IReadOnlyList<TourAnswer?> answers, CancellationToken cancellationToken)
    {
        // Decided again with the change, if it is: the last time is the one saved.
        TourQuizResult? result = null;
        var wardrobe = await ChangeAsync(playerId, player => { result = player.TakeTourQuiz(dealt, answers, time.GetUtcNow()); }, cancellationToken);
        return (wardrobe, result ?? throw new InvalidOperationException("The quiz wasn't marked."));
    }

    // An element's gem (or Tusk's cloak), earned by <earn> (whether it is new), decided again with the change if it is.
    private async Task<(Wardrobe Wardrobe, bool Earned)> EarnGemAsync(Guid playerId, Func<Player, bool> earn, CancellationToken cancellationToken)
    {
        var earned = false;
        var wardrobe = await ChangeAsync(playerId, player => { earned = earn(player); }, cancellationToken);
        return (wardrobe, earned);
    }

    // Reads the player, applies the change, saves. Coins are a concurrency token: when they changed between the read and
    // the save (a catch, a purchase in another tab), the save is refused and the change decided again on the player as
    // they are now, so a purchase never spends coins that are gone, nor saves over coins just earned. The same item
    // bought twice at once is refused by the database's key, and decided again too (the second finds it owned).
    private async Task<Wardrobe> ChangeAsync(Guid playerId, Action<Player> change, CancellationToken cancellationToken)
    {
        for (var attempt = 1; ; attempt++)
        {
            var player = await db.Players.FirstOrDefaultAsync(p => p.Id == playerId, cancellationToken)
                ?? throw new DomainException(NotFound);
            try
            {
                change(player);
                await db.SaveChangesAsync(cancellationToken);
                return Wardrobe.Of(player);
            }
            catch (DomainException)
            {
                db.Forget(player);
                throw;
            }
            catch (DbUpdateException saving) when (saving is DbUpdateConcurrencyException || db.IsUniqueViolation(saving))
            {
                db.Forget(player);
                if (attempt == Attempts)
                {
                    throw new DomainException("That changed just now. Try again.");
                }
            }
        }
    }
}
