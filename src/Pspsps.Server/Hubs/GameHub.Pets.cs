using Microsoft.AspNetCore.SignalR;
using Pspsps.Application.Pets;
using Pspsps.Domain.Pets;
using Pspsps.Server.Game;

namespace Pspsps.Server.Hubs;

// The player's pet frogs: adopting at the Pet Shop, food from its machine, care, walking one, and the frogs in a home.
public sealed partial class GameHub
{
    /// <summary>The player's pets, with their needs as of now.</summary>
    public async Task<PetsView> GetPets() =>
        PetsView.From(await PlayersRule(() => pets.GetAsync(PlayerId, Context.ConnectionAborted)));

    /// <summary>
    /// Adopts a frog of <paramref name="colour"/> (<paramref name="key"/>: the adoption's own ID, which the browser makes
    /// once per sheet, so a second tap or a retry adopts nothing more) (a <see cref="FrogColour"/>: "Green") named <paramref name="name"/>, at
    /// the adoption stand of the room this tab's cat is in: the Pet Shop's, or it is refused (the Domain's rule).
    /// </summary>
    public async Task<PetsView> AdoptPet(string colour, string name, Guid key)
    {
        var frog = ColourOf(colour);
        var roomId = await PetShopHereAsync();
        return PetsView.From(await PlayersRule(() => pets.AdoptAsync(PlayerId, key, roomId, frog, name, CancellationToken.None)));
    }

    /// <summary>Buys one (or ten) of a food from the machine in the room this tab's cat is in: the Pet Shop's only.</summary>
    public async Task<PetsView> BuyPetFood(string foodId, bool ten)
    {
        var roomId = await PetShopHereAsync();
        return PetsView.From(await PlayersRule(() => pets.BuyFoodAsync(PlayerId, roomId, foodId, ten, CancellationToken.None)));
    }

    /// <summary>Buys a piece of frog furniture from the machine in the room this tab's cat is in: the Pet Shop's only.</summary>
    public async Task<PetsView> BuyPetFurniture(string itemId)
    {
        var roomId = await PetShopHereAsync();
        return PetsView.From(await PlayersRule(() => pets.BuyFurnitureAsync(PlayerId, roomId, itemId, CancellationToken.None)));
    }

    /// <summary>Buys a frog hat from the machine in the room this tab's cat is in: the Pet Shop's only.</summary>
    public async Task<PetsView> BuyPetHat(string hatId)
    {
        var roomId = await PetShopHereAsync();
        return PetsView.From(await PlayersRule(() => pets.BuyHatAsync(PlayerId, roomId, hatId, CancellationToken.None)));
    }

    /// <summary>
    /// Puts a hat the player has on one of their pets, or takes its hat off (none); on the frog out on a walk, shows the
    /// room the cat with its frog so.
    /// </summary>
    public async Task<PetsView> PutHatOnPet(Guid petId, string? hatId)
    {
        var book = await PlayersRule(() => pets.PutHatOnAsync(PlayerId, petId, hatId, CancellationToken.None));
        if (book.Walking == petId)
        {
            await ShowOutfitAsync(book.Wardrobe);
        }

        return PetsView.From(book);
    }

    /// <summary>Buys the super toy of a colour ("Green") from the machine in the room this tab's cat is in: the Pet Shop's only.</summary>
    public async Task<PetsView> BuySuperToy(string colour)
    {
        var frog = ColourOf(colour);
        var roomId = await PetShopHereAsync();
        return PetsView.From(await PlayersRule(() => pets.BuySuperToyAsync(PlayerId, roomId, frog, CancellationToken.None)));
    }

    /// <summary>
    /// An act of care ("Brush", "Bath", "Sleep", "Play", or "SuperPlay" with its colour's super toy) for one of the player's
    /// own pets.
    /// </summary>
    public async Task<PetsView> CarePet(Guid petId, string action)
    {
        var care = Enum.TryParse<CareAction>(action, ignoreCase: false, out var parsed) && Enum.IsDefined(parsed)
            ? parsed
            : throw new HubException("That isn't a way to look after a pet.");
        return PetsView.From(await PlayersRule(() => pets.CareAsync(PlayerId, petId, care, CancellationToken.None)));
    }

    /// <summary>
    /// The frog out on a walk uses a care station ("Eat", "Play", "Rest" or "Clean") of the room this tab's cat is in:
    /// one need up, free.
    /// </summary>
    public async Task<PetsView> UseCareStation(string station)
    {
        var care = Enum.TryParse<CareStation>(station, ignoreCase: false, out var parsed) && Enum.IsDefined(parsed)
            ? parsed
            : throw new HubException(Domain.Players.Player.NoSuchStationHere);
        var roomId = await PetShopHereAsync();
        return PetsView.From(await PlayersRule(() => pets.UseStationAsync(PlayerId, roomId, care, CancellationToken.None)));
    }

    /// <summary>
    /// The frog out on a walk digs, asked to, once every two minutes at most: what it found is the answer's
    /// <see cref="PetsView.Dug"/>, its coins paid at once.
    /// </summary>
    public async Task<PetsView> DigWithPet() =>
        PetsView.From(await PlayersRule(() => pets.DigAsync(PlayerId, CancellationToken.None)));

    /// <summary>Feeds one of the player's own pets a food they have.</summary>
    public async Task<PetsView> FeedPet(Guid petId, string foodId) =>
        PetsView.From(await PlayersRule(() => pets.FeedAsync(PlayerId, petId, foodId, CancellationToken.None)));

    /// <summary>
    /// Takes one of the player's own pets out on a walk (one out already goes home): saved, then shown in the room the cat
    /// is in as a change of what it wears, so every cat there sees it hop along.
    /// </summary>
    public async Task<PetsView> WalkPet(Guid petId)
    {
        // Not the connection's token: a change saved must be shown, even if this tab's connection closes meanwhile.
        var book = await PlayersRule(() => pets.WalkAsync(PlayerId, petId, CancellationToken.None));
        await ShowOutfitAsync(book.Wardrobe);
        return PetsView.From(book);
    }

    /// <summary>Takes the pet out on a walk home, and shows the room the cat is in.</summary>
    public async Task<PetsView> StopWalkingPet()
    {
        var book = await PlayersRule(() => pets.StopWalkingAsync(PlayerId, CancellationToken.None));
        await ShowOutfitAsync(book.Wardrobe);
        return PetsView.From(book);
    }

    /// <summary>
    /// Lets one of the player's pets go, for good, nothing paid back; one out on a walk leaves the cat's side, shown to the
    /// room the cat is in.
    /// </summary>
    public async Task<PetsView> LetPetGo(Guid petId)
    {
        var book = await PlayersRule(() => pets.LetGoAsync(PlayerId, petId, CancellationToken.None));
        if (book.WalkEnded)
        {
            await ShowOutfitAsync(book.Wardrobe);
        }

        return PetsView.From(book);
    }

    /// <summary>Moves one of the player's pets to the backyard (<paramref name="toBackyard"/>) or home, which holds ten.</summary>
    public async Task<PetsView> MovePet(Guid petId, bool toBackyard) =>
        PetsView.From(await PlayersRule(() => pets.MoveAsync(PlayerId, petId, toBackyard, CancellationToken.None)));

    /// <summary>
    /// The frogs at home in <paramref name="ownerId"/>'s home, for a tab whose cat is in it (anyone else is told none): the
    /// ones that live there (not in the backyard), but for the one out on a walk.
    /// </summary>
    public async Task<IReadOnlyList<PetView>> HomePets(Guid ownerId)
    {
        if (Here?.RoomKey != RoomKey.ForHome(ownerId))
        {
            return [];
        }

        var home = await pets.AtHomeAsync(ownerId, Context.ConnectionAborted);
        return [.. home.Select(tag => PetView.From(tag))];
    }

    // The room this tab's cat is in, for the Pet Shop's stand and machine and the care stations: only the tab that
    // plays the cat (a replaced one may still think it is there).
    private async Task<string?> PetShopHereAsync()
    {
        if (Here?.RoomKey is not null)
        {
            await EnsureCurrentTab();
        }

        return await RoomIdHereAsync();
    }

    // Whether the player's cat is in a room now, as that room confirms (IPlayerSessionGrain.Locate): false when it
    // can't be told.
    private async Task<bool> CatIsPlayingAsync()
    {
        try
        {
            return await Session.Locate().WaitAsync(AskSessionFor, time) is not null;
        }
        catch (Exception e)
        {
            LogPetClockNotMoved(logger, e, PlayerId);
            return false;
        }
    }

    private static FrogColour ColourOf(string colour) =>
        Enum.TryParse<FrogColour>(colour, ignoreCase: false, out var frog) && Enum.IsDefined(frog)
            ? frog
            : throw new HubException("There is no frog of that colour.");

    // Whether this connection has had its cat in a room yet: the first time is a new session for the pets' clock.
    private const string PetsCounted = "pets-counted";

    // Whether this connection took the cat over from a tab still open (set as it enters a world).
    private const string TookOverALiveTab = "took-over-a-live-tab";

    // How long a closing tab waits to learn whether it still played the cat, before leaving the clock running.
    private static readonly TimeSpan AskSessionFor = TimeSpan.FromSeconds(2);

    // How long a closing tab gives the save that stops the pets' clock.
    private static readonly TimeSpan SaveOfflineFor = TimeSpan.FromSeconds(5);

    // The cat arrived in the room <key>: its pets' needs fall from now unless it is at home. Never in the way of arriving.
    private async Task PetsArrivedAsync(string key)
    {
        var newSession = Context.Items.TryAdd(PetsCounted, true);
        var stale = newSession && !(Context.Items.TryGetValue(TookOverALiveTab, out var tookOver) && tookOver is true);
        try
        {
            await pets.OnlineAsync(PlayerId, atHome: RoomKey.HomeOwner(key) == PlayerId, stale, CancellationToken.None);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogPetClockNotMoved(logger, e, PlayerId);
        }
    }

    // The tab closed, its cat out of its room already: if it still played the cat (not replaced by a newer tab, a phone's
    // reconnect), its pets' needs stop falling until it is back. The session is asked as every move asks it (IsCurrent:
    // with no tab recorded, this one, which Release then forgets), and neither it nor the save is waited on long:
    // unfinished, the clock runs on, and the next arrival counts it, bounded by when the player was last seen.
    private async Task PetsOfflineAsync(ConnectionPlace? place)
    {
        if (place is null)
        {
            return;
        }

        using var limit = new CancellationTokenSource(SaveOfflineFor, time);
        try
        {
            if (await Session.IsCurrent(Context.ConnectionId).WaitAsync(AskSessionFor, time))
            {
                await pets.OfflineAsync(PlayerId, limit.Token).WaitAsync(SaveOfflineFor, time);
            }
        }
        catch (Exception e)
        {
            LogPetClockNotMoved(logger, e, PlayerId);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't count the time player {PlayerId}'s pets' needs fall; counted from their next move")]
    private static partial void LogPetClockNotMoved(ILogger logger, Exception exception, Guid playerId);
}
