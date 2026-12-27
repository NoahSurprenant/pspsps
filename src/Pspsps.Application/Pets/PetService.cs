using Microsoft.EntityFrameworkCore;
using Pspsps.Application.Abstractions;
using Pspsps.Application.Players;
using Pspsps.Application.Rooms;
using Pspsps.Domain;
using Pspsps.Domain.Pets;
using Pspsps.Domain.Players;

namespace Pspsps.Application.Pets;

internal sealed class PetService(IApplicationDbContext db, IRoomLibrary rooms, IChatFilterProvider chatFilters, TimeProvider time, Func<int, int>? dice = null)
    : IPetService
{
    // The dice digs are rolled with: a whole number below the one given (a test gives its own).
    private readonly Func<int, int> random = dice ?? Random.Shared.Next;

    /// <summary>How many times a change is decided again when the player changed meanwhile, before giving up.</summary>
    internal const int Attempts = 5;

    private const string NotFound = "Your cat wasn't found. Sign in again.";

    public Task<PetBook> GetAsync(Guid playerId, CancellationToken cancellationToken) =>
        ChangeAsync(playerId, player => { player.SettlePets(time.GetUtcNow()); return false; }, cancellationToken);

    /// <summary>What an adoption whose key is another cat's frog is told.</summary>
    internal const string KeyTaken = "That adoption can't be made. Open the stand again and try again.";

    public async Task<PetBook> AdoptAsync(Guid playerId, Guid key, string? roomId, FrogColour colour, string name, CancellationToken cancellationToken)
    {
        // A key that is another cat's frog (a browser sending one it saw) is refused: its insert would clash for good.
        if (await db.Players.AnyAsync(p => p.Id != playerId && p.Pets.Any(pet => pet.Id == key), cancellationToken))
        {
            throw new DomainException(KeyTaken);
        }

        var room = roomId is null ? null : rooms.Find(roomId);
        return await ChangeAsync(
            playerId,
            player => { player.AdoptPet(key, colour, name, room, chatFilters.Current, time.GetUtcNow()); return false; },
            cancellationToken);
    }

    public Task<PetBook> BuyFoodAsync(Guid playerId, string? roomId, string foodId, bool ten, CancellationToken cancellationToken)
    {
        var room = roomId is null ? null : rooms.Find(roomId);
        return ChangeAsync(
            playerId,
            player => { player.SettlePets(time.GetUtcNow()); player.BuyPetFood(foodId, ten, room); return false; },
            cancellationToken);
    }

    public Task<PetBook> UseStationAsync(Guid playerId, string? roomId, CareStation station, CancellationToken cancellationToken)
    {
        var room = roomId is null ? null : rooms.Find(roomId);
        return ChangeAsync(playerId, player => player.UseCareStation(station, room, time.GetUtcNow()), cancellationToken);
    }

    public Task<PetBook> BuySuperToyAsync(Guid playerId, string? roomId, FrogColour colour, CancellationToken cancellationToken)
    {
        var room = roomId is null ? null : rooms.Find(roomId);
        return ChangeAsync(
            playerId,
            player => { player.SettlePets(time.GetUtcNow()); player.BuySuperToy(colour, room); return false; },
            cancellationToken);
    }

    public Task<PetBook> BuyFurnitureAsync(Guid playerId, string? roomId, string itemId, CancellationToken cancellationToken)
    {
        var room = roomId is null ? null : rooms.Find(roomId);
        return ChangeAsync(playerId, player => { player.BuyPetFurniture(itemId, room, time.GetUtcNow()); return false; }, cancellationToken);
    }

    public Task<PetBook> BuyHatAsync(Guid playerId, string? roomId, string hatId, CancellationToken cancellationToken)
    {
        var room = roomId is null ? null : rooms.Find(roomId);
        return ChangeAsync(playerId, player => { player.BuyPetHat(hatId, room); return false; }, cancellationToken);
    }

    public Task<PetBook> PutHatOnAsync(Guid playerId, Guid petId, string? hatId, CancellationToken cancellationToken) =>
        ChangeAsync(playerId, player => { player.PutHatOnPet(petId, hatId); return false; }, cancellationToken);

    public async Task<PetBook> DigAsync(Guid playerId, CancellationToken cancellationToken)
    {
        PetDig? dug = null;
        var book = await ChangeAsync(playerId, player => { dug = player.DigWithPet(random, time.GetUtcNow()); return false; }, cancellationToken);
        return book with { Dug = dug };
    }

    public Task<PetBook> CareAsync(Guid playerId, Guid petId, CareAction action, CancellationToken cancellationToken) =>
        ChangeAsync(playerId, player => player.CareForPet(petId, action, time.GetUtcNow()), cancellationToken);

    public Task<PetBook> FeedAsync(Guid playerId, Guid petId, string foodId, CancellationToken cancellationToken) =>
        ChangeAsync(playerId, player => player.FeedPet(petId, foodId, time.GetUtcNow()), cancellationToken);

    public Task<PetBook> WalkAsync(Guid playerId, Guid petId, CancellationToken cancellationToken) =>
        ChangeAsync(playerId, player => { player.WalkPet(petId, time.GetUtcNow()); return false; }, cancellationToken);

    public Task<PetBook> MoveAsync(Guid playerId, Guid petId, bool toBackyard, CancellationToken cancellationToken) =>
        ChangeAsync(playerId, player => { player.MovePet(petId, toBackyard, time.GetUtcNow()); return false; }, cancellationToken);

    public async Task<PetBook> LetGoAsync(Guid playerId, Guid petId, CancellationToken cancellationToken)
    {
        var walkEnded = false;
        var book = await ChangeAsync(
            playerId,
            player => { walkEnded = player.WalkingPetId == petId; player.LetPetGo(petId, time.GetUtcNow()); return false; },
            cancellationToken);
        return book with { WalkEnded = walkEnded };
    }

    public Task<PetBook> StopWalkingAsync(Guid playerId, CancellationToken cancellationToken) =>
        ChangeAsync(playerId, player => { player.StopWalkingPet(time.GetUtcNow()); return false; }, cancellationToken);

    public Task OnlineAsync(Guid playerId, bool atHome, bool stale, CancellationToken cancellationToken) =>
        ClockAsync(playerId, player => player.PetsOnline(time.GetUtcNow(), atHome, stale), cancellationToken);

    public Task OfflineAsync(Guid playerId, CancellationToken cancellationToken) =>
        ClockAsync(playerId, player => player.PetsOffline(time.GetUtcNow()), cancellationToken);

    public async Task<IReadOnlyList<PetTag>> AtHomeAsync(Guid ownerId, CancellationToken cancellationToken)
    {
        var owner = await db.Players.AsNoTracking().FirstOrDefaultAsync(p => p.Id == ownerId && p.Pets.Any(), cancellationToken);
        return owner is null ? [] : [.. owner.PetsShownAtHome.Select(pet => new PetTag(pet.Id, pet.Colour, pet.Name, pet.Hat))];
    }

    // The clock of a player with pets (one without has none to count): read, moved on, saved; decided again on a clash.
    private async Task ClockAsync(Guid playerId, Action<Player> move, CancellationToken cancellationToken)
    {
        for (var attempt = 1; attempt <= Attempts; attempt++)
        {
            var player = await db.Players.FirstOrDefaultAsync(p => p.Id == playerId && p.Pets.Any(), cancellationToken);
            if (player is null)
            {
                return;
            }

            try
            {
                move(player);
                await db.SaveChangesAsync(cancellationToken);
                return;
            }
            catch (DbUpdateException saving) when (saving is DbUpdateConcurrencyException || db.IsUniqueViolation(saving))
            {
                db.Forget(player);
            }
        }
    }

    // Reads the player, applies the change (whether it was a celebration), saves. Coins, the outfit's version, each
    // pet's version and each food's count are concurrency tokens: a change decided on what another tab changed meanwhile is decided again on the
    // player as they are now, so a frog is paid for once and the last apple eaten once.
    private async Task<PetBook> ChangeAsync(Guid playerId, Func<Player, bool> change, CancellationToken cancellationToken)
    {
        for (var attempt = 1; ; attempt++)
        {
            var player = await db.Players.FirstOrDefaultAsync(p => p.Id == playerId, cancellationToken)
                ?? throw new DomainException(NotFound);
            try
            {
                var celebrating = change(player);
                await db.SaveChangesAsync(cancellationToken);
                return PetBook.Of(player, celebrating);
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
