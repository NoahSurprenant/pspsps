using Pspsps.Domain.Pets;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Players;

// A cat's pet frogs: adopting them, feeding and caring for them, walking one, and their needs falling while the owner
// plays away from home.
public sealed partial class Player
{
    /// <summary>What adopting from anywhere but the Pet Shop is told.</summary>
    public const string AdoptAtThePetShop = "Frogs are adopted at the stand in the Pet Shop.";

    /// <summary>What buying pet food from anywhere but the Pet Shop is told.</summary>
    public const string BuyFoodAtThePetShop = "Pet food comes from the machine in the Pet Shop.";

    /// <summary>What buying a frog hat from anywhere but the Pet Shop is told.</summary>
    public const string BuyHatsAtThePetShop = "Frog hats come from the machine in the Pet Shop.";

    /// <summary>What buying a super toy from anywhere but the Pet Shop is told.</summary>
    public const string BuyToysAtThePetShop = "Super toys come from the machine in the Pet Shop.";

    /// <summary>What a name with a word the chat filter keeps out is told.</summary>
    public const string UnfriendlyPetName = "Keep it friendly: pick another name for your frog.";

    /// <summary>What using a care station without a frog out on a walk is told.</summary>
    public const string BringAFrogToTheStation = "Take a frog out on a walk to bring it here.";

    /// <summary>What using a care station the room doesn't have is told.</summary>
    public const string NoSuchStationHere = "There's nothing like that for frogs here.";

    /// <summary>What asking a frog to dig with none out on a walk is told.</summary>
    public const string NoFrogToDig = "Take a frog out on a walk to dig for treasure.";

    private readonly List<Pet> _pets = [];
    private readonly List<PetSupply> _petSupplies = [];

    /// <summary>The player's pets, oldest first.</summary>
    public IReadOnlyCollection<Pet> Pets => _pets.AsReadOnly();

    /// <summary>The food and toys the player has for their pets.</summary>
    public IReadOnlyCollection<PetSupply> PetSupplies => _petSupplies.AsReadOnly();

    /// <summary>The pet out on a walk with the cat, if one is: everyone sees it hop beside it.</summary>
    public Guid? WalkingPetId { get; private set; }

    /// <summary>
    /// Since when the pets' needs have been falling uncounted: the owner is online and away from their own home. Null while
    /// they don't fall (offline, or at home).
    /// </summary>
    public DateTimeOffset? PetsCountedFrom { get; private set; }

    /// <summary>
    /// When the player was last known online with their pets' needs falling: a session that ended without saying (its
    /// server stopped) is counted up to here, no further.
    /// </summary>
    public DateTimeOffset? PetsSeenAt { get; private set; }

    /// <summary>What adopting past <see cref="PetCare.MaxPets"/> is told.</summary>
    public static string HomeFull => $"You have {PetCare.MaxPets} frogs: that's as many as a cat may keep.";

    /// <summary>Online time away from home counted already, short of a whole tick (<see cref="PetCare.Tick"/>).</summary>
    public TimeSpan PetsCarried { get; private set; }

    /// <summary>When the frog out on a walk last dug (<see cref="DigWithPet"/>), if one ever did.</summary>
    public DateTimeOffset? PetDugAt { get; private set; }

    /// <summary>The pet out on a walk, if one is.</summary>
    public Pet? WalkedPet => WalkingPetId is { } id ? _pets.FirstOrDefault(p => p.Id == id) : null;

    /// <summary>The pets the home shows, newest first: those that live there (not in the backyard), but for the one out on a walk.</summary>
    public IReadOnlyList<Pet> PetsShownAtHome =>
        [.. _pets.Where(p => p.Id != WalkingPetId && !p.InBackyard).OrderByDescending(p => p.AdoptedAt).ThenByDescending(p => p.Id)];

    // How many pets live at home (not in the backyard), but for <except>.
    private int LivingAtHome(Guid? except) => _pets.Count(p => !p.InBackyard && p.Id != except);

    /// <summary>How many of the pet food or toy <paramref name="itemId"/> the player has.</summary>
    public int PetSupplyCount(string itemId) => _petSupplies.FirstOrDefault(s => s.ItemId == itemId)?.Count ?? 0;

    /// <summary>
    /// Adopts a frog of <paramref name="colour"/> named <paramref name="name"/> (1 to 12 letters, which the chat filter
    /// lets through, kept title-cased), at the Pet Shop's adoption stand (<paramref name="room"/>, the room the cat is in),
    /// for <see cref="PetCare.AdoptionPrice"/> coins. It comes with five fly crisps, an apple and its own toy (none past
    /// <see cref="PetCare.MaxOfEachFood"/> of a food, and a toy had already isn't had twice), and every need met. At most
    /// <see cref="PetCare.MaxPets"/> pets. <paramref name="key"/> is the adoption's own ID, the frog's: asked again
    /// (a second tap, a retry), the frog adopted already is the answer, and nothing is paid twice.
    /// </summary>
    public Pet AdoptPet(Guid key, FrogColour colour, string name, RoomDefinition? room, ChatFilter chatFilter, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(chatFilter);
        if (_pets.FirstOrDefault(p => p.Id == key) is { } adopted)
        {
            return adopted;
        }

        if (key == Guid.Empty)
        {
            throw new DomainException("That adoption has no ID. Try again.");
        }

        if (room is not { HasAdoptionStand: true })
        {
            throw new DomainException(AdoptAtThePetShop);
        }

        if (!Enum.IsDefined(colour))
        {
            throw new DomainException("There is no frog of that colour.");
        }

        var named = PetName(name, chatFilter);
        if (_pets.Count >= PetCare.MaxPets)
        {
            throw new DomainException(HomeFull);
        }

        if (PetCare.AdoptionPrice > Coins)
        {
            throw new DomainException($"Adopting a frog costs {PetCare.AdoptionPrice} coins. You have {Coins}.");
        }

        SettlePets(now);
        SpendCoins(PetCare.AdoptionPrice);
        var pet = new Pet(key, colour, named, now);
        // A full home: the new frog lives in the backyard.
        if (LivingAtHome(except: null) >= PetCare.ShownAtHome)
        {
            pet.LiveInBackyard(true);
        }

        _pets.Add(pet);

        GivePetSupply(PetCare.StarterFood, PetCare.StarterFoodCount);
        GivePetSupply(PetCare.StarterTreat, 1);
        var toy = PetCare.ToyOf(colour);
        if (PetSupplyCount(toy.Id) == 0)
        {
            GivePetSupply(toy.Id, 1);
        }

        return pet;
    }

    // A pet's name as typed, checked and title-cased.
    private static string PetName(string? name, ChatFilter chatFilter)
    {
        if (!PetCare.IsNameShaped(name))
        {
            throw new DomainException($"A frog's name is 1 to {PetCare.MaxNameLength} letters, with no spaces, digits or marks.");
        }

        var named = PetCare.TitleCased(name);
        string applied;
        try
        {
            applied = chatFilter.Apply(named);
        }
        catch (DomainException)
        {
            throw new DomainException(UnfriendlyPetName);
        }

        // One word: a listed word hidden inside it counts too ("Heckfrog"), and so does a staff title.
        if (!string.Equals(applied, named, StringComparison.Ordinal) || chatFilter.HasListedWordInside(named) || DisplayNameRules.SoundsLikeStaff(named))
        {
            throw new DomainException(UnfriendlyPetName);
        }

        return named;
    }

    /// <summary>
    /// Buys one of the pet food <paramref name="foodId"/>, or ten (<paramref name="ten"/>), from the Pet Shop's machine
    /// (<paramref name="room"/>, the room the cat is in). Fly crisps come only in tens. Refused past
    /// <see cref="PetCare.MaxOfEachFood"/> of a food, or when the player can't afford it.
    /// </summary>
    public PetFood BuyPetFood(string foodId, bool ten, RoomDefinition? room)
    {
        if (room is not { HasPetFoodMachine: true })
        {
            throw new DomainException(BuyFoodAtThePetShop);
        }

        var food = PetCare.Foods.FirstOrDefault(f => f.Id == foodId) ?? throw new DomainException("That isn't pet food.");
        if (!ten && !food.SoldSingly)
        {
            throw new DomainException($"{food.Name} come in tens.");
        }

        var count = ten ? PetCare.PackSize : 1;
        var price = ten ? food.PriceOfTen : food.Price;
        var have = PetSupplyCount(food.Id);
        if (have + count > PetCare.MaxOfEachFood)
        {
            throw new DomainException($"You have {have} of the {food.Name}: a cat can keep {PetCare.MaxOfEachFood} of a food.");
        }

        if (price > Coins)
        {
            throw new DomainException($"That costs {price} coins. You have {Coins}.");
        }

        SpendCoins(price);
        GivePetSupply(food.Id, count);
        return food;
    }

    /// <summary>
    /// Buys the super toy of frogs of <paramref name="colour"/> (<see cref="PetCare.SuperToyOf"/>), at the Pet Shop's
    /// machine (<paramref name="room"/>, the room the cat is in), for <see cref="PetCare.SuperToyPrice"/> coins: once.
    /// </summary>
    public PetToy BuySuperToy(FrogColour colour, RoomDefinition? room)
    {
        if (room is not { HasPetFoodMachine: true })
        {
            throw new DomainException(BuyToysAtThePetShop);
        }

        var toy = PetCare.SuperToyOf(colour);
        if (PetSupplyCount(toy.Id) > 0)
        {
            throw new DomainException($"You have the {toy.Name} already.");
        }

        if (PetCare.SuperToyPrice > Coins)
        {
            throw new DomainException($"That costs {PetCare.SuperToyPrice} coins. You have {Coins}.");
        }

        SpendCoins(PetCare.SuperToyPrice);
        GivePetSupply(toy.Id, 1);
        return toy;
    }

    /// <summary>
    /// Buys the frog hat <paramref name="hatId"/> (<see cref="PetCare.Hats"/>) at the Pet Shop's machine
    /// (<paramref name="room"/>, the room the cat is in), for <see cref="PetCare.HatPrice"/> coins: once, kept for good.
    /// </summary>
    public PetHat BuyPetHat(string hatId, RoomDefinition? room)
    {
        if (room is not { HasPetFoodMachine: true })
        {
            throw new DomainException(BuyHatsAtThePetShop);
        }

        var hat = PetCare.HatOf(hatId) ?? throw new DomainException("That isn't a frog hat.");
        if (PetSupplyCount(hat.Id) > 0)
        {
            throw new DomainException($"You have the {hat.Name} already.");
        }

        if (PetCare.HatPrice > Coins)
        {
            throw new DomainException($"That costs {PetCare.HatPrice} coins. You have {Coins}.");
        }

        SpendCoins(PetCare.HatPrice);
        GivePetSupply(hat.Id, 1);
        return hat;
    }

    /// <summary>
    /// Puts the hat <paramref name="hatId"/>, one the player has, on their pet <paramref name="petId"/> (in place of any
    /// other), or takes its hat off (none). Wearing uses nothing up: any of their frogs may wear the same hat. On the
    /// frog out on a walk it is a change of what the cat shows (<see cref="OutfitVersion"/>), so every cat there sees it.
    /// </summary>
    public Pet PutHatOnPet(Guid petId, string? hatId)
    {
        var pet = PetOf(petId);
        if (hatId is not null)
        {
            var hat = PetCare.HatOf(hatId) ?? throw new DomainException("That isn't a frog hat.");
            if (PetSupplyCount(hat.Id) == 0)
            {
                throw new DomainException($"You don't have the {hat.Name}.");
            }
        }

        pet.Wear(hatId);
        if (pet.Id == WalkingPetId)
        {
            OutfitVersion++;
        }

        return pet;
    }

    /// <summary>
    /// Looks after the player's pet <paramref name="petId"/>: a brush, a bath, a nap or a game with its own toy, all free,
    /// or a game with its colour's super toy, if the player has it. Whether that met every need (a celebration). Refused
    /// for anyone else's pet.
    /// </summary>
    public bool CareForPet(Guid petId, CareAction action, DateTimeOffset now)
    {
        var pet = PetOf(petId);
        var effect = PetCare.EffectOf(action);
        var toy = action switch
        {
            CareAction.Play => PetCare.ToyOf(pet.Colour),
            CareAction.SuperPlay => PetCare.SuperToyOf(pet.Colour),
            _ => null,
        };
        if (toy is not null && PetSupplyCount(toy.Id) == 0)
        {
            throw new DomainException($"{pet.Name} has no {toy.Name} to play with.");
        }

        SettlePets(now);
        return pet.Take(effect);
    }

    /// <summary>
    /// Feeds the player's pet <paramref name="petId"/> one of the food <paramref name="foodId"/> they have: it is eaten,
    /// and does what that food does (<see cref="PetCare.Foods"/>). Whether that met every need (a celebration).
    /// </summary>
    public bool FeedPet(Guid petId, string foodId, DateTimeOffset now)
    {
        var pet = PetOf(petId);
        var food = PetCare.FoodOf(foodId) ?? throw new DomainException("That isn't pet food.");
        var supply = _petSupplies.FirstOrDefault(s => s.ItemId == food.Id)
            ?? throw new DomainException(PetCare.IsFound(food)
                ? $"You have no {food.Name} left. A frog out on a walk digs some up now and then."
                : $"You have no {food.Name} left. The Pet Shop's machine sells more.");
        SettlePets(now);
        supply.TakeOne();
        if (supply.Count == 0)
        {
            _petSupplies.Remove(supply);
        }

        return pet.Take(food.Id == PetCare.FavouriteFoodOf(pet.Colour).Id ? PetCare.FavouriteEffect : food.Effect);
    }

    /// <summary>
    /// The frog out on a walk digs, asked to, at most once every <see cref="PetCare.DigCooldown"/>, and always finds
    /// something. A lucky dig (<see cref="PetCare.DigLuck"/> against <paramref name="random"/>'s roll) finds, one chance in
    /// five each, coins, a food only found by digging (any not kept a hundred of already), furniture, clothes or nothing;
    /// an unlucky one coins or nothing, even odds. There is no furniture or clothes to find, and a food the cat can't keep
    /// any more of can't be found: anything but food is coins, <see cref="PetCare.DigCoinsLeast"/> to
    /// <see cref="PetCare.DigCoinsMost"/>, paid at once. <paramref name="random"/> gives a whole number below the one
    /// it is given.
    /// </summary>
    public PetDig DigWithPet(Func<int, int> random, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(random);
        var pet = WalkedPet ?? throw new DomainException(NoFrogToDig);
        if (PetDugAt is { } dug && now - dug < PetCare.DigCooldown)
        {
            throw new DomainException($"{pet.Name} is tired of digging. Ask again in a moment.");
        }

        SettlePets(now);
        var needs = pet.Needs;
        var lucky = PetCare.DigLuck(now - pet.AdoptedAt, needs.Food + needs.Play + needs.Rest + needs.Clean)
            > random(PetCare.DigLuckOutOf) / (double)PetCare.DigLuckOutOf;
        // Lucky: 0 coins, 1 food, 2 furniture, 3 clothes, 4 nothing. Unlucky: coins or nothing, which is coins alike.
        var food = lucky && random(5) == 1 ? FoodToDig(random) : null;

        PetDugAt = now;
        if (food is not null)
        {
            GivePetSupply(food.Id, 1);
            return new PetDig(PetFind.Food, 0, food.Id);
        }

        var coins = PetCare.DigCoinsLeast + random(PetCare.DigCoinsMost - PetCare.DigCoinsLeast + 1);
        EarnCoins(coins);
        return new PetDig(PetFind.Coins, coins, null);
    }

    // A food only found by digging, of those the cat keeps fewer than a hundred of; none when it keeps a hundred of each.
    private PetFood? FoodToDig(Func<int, int> random)
    {
        var diggable = PetCare.FoundFoods.Where(f => PetSupplyCount(f.Id) < PetCare.MaxOfEachFood).ToList();
        return diggable.Count == 0 ? null : diggable[random(diggable.Count)];
    }

    /// <summary>
    /// The frog out on a walk uses the care station <paramref name="station"/> of the room the cat is in
    /// (<paramref name="room"/>): one need up, free (<see cref="PetCare.EffectOf(CareStation)"/>). Whether that met every
    /// need (a celebration).
    /// </summary>
    public bool UseCareStation(CareStation station, RoomDefinition? room, DateTimeOffset now)
    {
        var pet = WalkedPet ?? throw new DomainException(BringAFrogToTheStation);
        if (room is null || !room.CareStations.Contains(station))
        {
            throw new DomainException(NoSuchStationHere);
        }

        SettlePets(now);
        return pet.Take(PetCare.EffectOf(station));
    }

    /// <summary>
    /// Takes the player's pet <paramref name="petId"/> out on a walk: it goes wherever the cat goes, and every cat sees it.
    /// One at a time: one out already goes home. Shown as a change of what the cat wears (<see cref="OutfitVersion"/>).
    /// </summary>
    public Pet WalkPet(Guid petId, DateTimeOffset now)
    {
        var pet = PetOf(petId);
        if (WalkingPetId == pet.Id)
        {
            throw new DomainException($"{pet.Name} is out with you already.");
        }

        SettlePets(now);
        WalkingPetId = pet.Id;
        OutfitVersion++;
        return pet;
    }

    /// <summary>
    /// Takes the pet out on a walk back where it lives: the backyard, or the home; refused for the home when it holds as
    /// many frogs as it can already (one was brought home while this one was out).
    /// </summary>
    public Pet StopWalkingPet(DateTimeOffset now)
    {
        var pet = WalkedPet ?? throw new DomainException("You aren't walking a pet.");
        if (!pet.InBackyard && LivingAtHome(except: pet.Id) >= PetCare.ShownAtHome)
        {
            throw new DomainException($"Your home shows {PetCare.ShownAtHome} frogs already: {pet.Name} stays out with you.");
        }

        SettlePets(now);
        WalkingPetId = null;
        OutfitVersion++;
        return pet;
    }

    /// <summary>
    /// Moves the player's pet <paramref name="petId"/> to the backyard (<paramref name="toBackyard"/>), or home, which is
    /// refused when <see cref="PetCare.ShownAtHome"/> frogs live at home already (the one out on a walk counted, if it lives
    /// there: it comes back to it).
    /// </summary>
    public Pet MovePet(Guid petId, bool toBackyard, DateTimeOffset now)
    {
        var pet = PetOf(petId);
        if (pet.InBackyard == toBackyard)
        {
            throw new DomainException(toBackyard ? $"{pet.Name} is in the backyard already." : $"{pet.Name} lives at home already.");
        }

        if (!toBackyard && LivingAtHome(except: null) >= PetCare.ShownAtHome)
        {
            throw new DomainException($"Your home shows {PetCare.ShownAtHome} frogs already: {pet.Name} stays in the backyard.");
        }

        SettlePets(now);
        pet.LiveInBackyard(toBackyard);
        return pet;
    }

    /// <summary>
    /// Lets the player's pet <paramref name="petId"/> go, for good: it is no longer theirs, and nothing is paid back. The
    /// hats, toys and food stay the player's. Let go while out on a walk, the walk ends. Always a change of what the cat
    /// shows (<see cref="OutfitVersion"/>): a walk of the same frog decided meanwhile (another tab) is decided again, and
    /// finds it gone, instead of walking a frog that no longer is.
    /// </summary>
    public Pet LetPetGo(Guid petId, DateTimeOffset now)
    {
        var pet = PetOf(petId);
        SettlePets(now);
        if (WalkingPetId == pet.Id)
        {
            WalkingPetId = null;
        }

        OutfitVersion++;

        _pets.Remove(pet);
        return pet;
    }

    /// <summary>
    /// The player came online, or moved: their pets' needs fall from now while they are away from home
    /// (<paramref name="atHome"/>: in their own home, where they don't). <paramref name="stale"/>: a tab just came and no
    /// other was playing (not a reconnect taking over a live tab): a clock still running is a session that ended without
    /// saying (its server stopped), counted up to when the player was last seen, no further.
    /// </summary>
    public void PetsOnline(DateTimeOffset now, bool atHome, bool stale)
    {
        if (stale && PetsSeenAt is { } seen && seen < now)
        {
            SettlePets(seen);
        }

        SettlePets(now, seen: !stale);
        PetsCountedFrom = atHome ? null : now;
        PetsSeenAt = now;
    }

    /// <summary>The player went offline: their pets' needs stop falling until they are back.</summary>
    public void PetsOffline(DateTimeOffset now)
    {
        SettlePets(now);
        PetsCountedFrom = null;
    }

    /// <summary>
    /// Counts the online time away from home up to <paramref name="now"/>: each whole tick of it (<see cref="PetCare.Tick"/>)
    /// lowers every pet's needs (<see cref="PetNeeds.Decayed"/>, the walked pet's the walk's way); what is short of a tick
    /// is kept for the next count.
    /// </summary>
    public void SettlePets(DateTimeOffset now) => SettlePets(now, seen: true);

    // <seen>: the player is known to be online at <now>; a stale clock is moved on without counting the time it missed.
    private void SettlePets(DateTimeOffset now, bool seen)
    {
        if (PetsCountedFrom is not { } from)
        {
            return;
        }

        var (ticks, left) = seen ? PetCare.TicksIn(PetsCarried, now - from) : (0, PetsCarried);
        PetsCountedFrom = now;
        PetsCarried = left;
        if (seen)
        {
            PetsSeenAt = now;
        }

        foreach (var pet in _pets)
        {
            pet.Decay(ticks, pet.Id == WalkingPetId);
        }
    }

    private Pet PetOf(Guid petId) =>
        _pets.FirstOrDefault(p => p.Id == petId) ?? throw new DomainException("That isn't one of your pets.");

    private void GivePetSupply(string itemId, int count)
    {
        var supply = _petSupplies.FirstOrDefault(s => s.ItemId == itemId);
        if (supply is null)
        {
            _petSupplies.Add(new PetSupply(itemId, Math.Min(count, PetCare.MaxOfEachFood)));
        }
        else
        {
            supply.Add(Math.Max(0, Math.Min(count, PetCare.MaxOfEachFood - supply.Count)));
        }
    }
}
