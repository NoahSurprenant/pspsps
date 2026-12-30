using Pspsps.Domain.Dojo;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Players;

/// <summary>A cat: the aggregate root for everything a player keeps between visits.</summary>
public sealed partial class Player
{
    private readonly List<PlayerLogin> _logins = [];
    private readonly List<OwnedItem> _items = [];

    private Player()
    {
        DisplayName = null!;
    }

    private Player(string displayName, FurColor furColor, bool isGuest, DateTimeOffset now)
    {
        Id = Guid.CreateVersion7(now);
        DisplayName = DisplayNameRules.Normalize(displayName);
        FurColor = furColor;
        IsGuest = isGuest;
        CreatedAt = now;
        LastSeen = now;
        // The coat a cat is born with is its own: wearing another one later, it can always go back to it.
        _items.Add(new OwnedItem(ShopCatalog.FurOf(furColor).Id, now));
        // And so is its bed, for its home: no home starts with nothing to put in it.
        _items.Add(new OwnedItem(ShopCatalog.StarterFurniture, now));
    }

    public Guid Id { get; private set; }

    public string DisplayName { get; private set; }

    public FurColor FurColor { get; private set; }

    public int Coins { get; private set; }

    /// <summary>Duels of cards won at the Dojo, which earn its belts (<see cref="Dojo.Belt"/>).</summary>
    public int DuelWins { get; private set; }

    /// <summary>Whether the cat has beaten the Sensei, which is the black belt (<see cref="Dojo.Belt"/>).</summary>
    public bool IsNinja { get; private set; }

    /// <summary>Games of Fire Stones won at the fire dojo (<see cref="Dojo.FireStones"/>): its own count, apart from the duels.</summary>
    public int FireWins { get; private set; }

    /// <summary>
    /// The experience earned toward the fire suit at Fire Stones (<see cref="FireSuit"/>): its pieces are the player's as it
    /// reaches their thresholds, never bought.
    /// </summary>
    public int FireSuitXp { get; private set; }

    /// <summary>
    /// Whether the cat beat the Sensei at Fire Stones, owning the whole fire suit: it has the fire gem, set in its amulet
    /// (<see cref="Gems"/>), and is a fire ninja. Once, for good.
    /// </summary>
    public bool HasFireGem { get; private set; }

    /// <summary>
    /// Whether the cat beat the Sensei at Cascade Run, owning the whole water suit: it has the water gem, set in its amulet
    /// (<see cref="Gems"/>), and is a water ninja. Once, for good.
    /// </summary>
    public bool HasWaterGem { get; private set; }

    /// <summary>
    /// Whether the cat reached the snow track's gem level at Summit Siege (<see cref="SnowSuit.GemLevel"/>): it has the snow gem,
    /// set in its amulet (<see cref="Gems"/>). Once, for good.
    /// </summary>
    public bool HasSnowGem { get; private set; }

    /// <summary>The gems in the cat's amulet, drawn on it when it is worn (<see cref="GemsOf"/>).</summary>
    public string? Gems => GemsOf(HasFireGem, HasWaterGem, HasSnowGem);

    /// <summary>The fire gem, as <see cref="Gems"/> names it.</summary>
    public const string FireGem = "fire";

    /// <summary>The water gem, as <see cref="Gems"/> names it.</summary>
    public const string WaterGem = "water";

    /// <summary>The snow gem, as <see cref="Gems"/> names it.</summary>
    public const string SnowGem = "snow";

    /// <summary>
    /// The gems in an amulet, as the browser draws them: the elements' names, fire then water then snow, joined by commas
    /// ("fire", "water", "fire,water", "fire,water,snow"); none for an amulet without any.
    /// </summary>
    public static string? GemsOf(bool fire, bool water, bool snow)
    {
        string[] held = [.. new[] { (fire, FireGem), (water, WaterGem), (snow, SnowGem) }.Where(g => g.Item1).Select(g => g.Item2)];
        return held.Length == 0 ? null : string.Join(',', held);
    }

    /// <summary>Races of Cascade Run won at the water dojo (<see cref="Dojo.CascadeRun"/>): its own count, apart from the duels.</summary>
    public int WaterWins { get; private set; }

    /// <summary>
    /// The experience earned toward the water suit at Cascade Run (<see cref="WaterSuit"/>): its pieces are the player's as
    /// it reaches their thresholds, without being bought.
    /// </summary>
    public int WaterSuitXp { get; private set; }

    /// <summary>Games of Summit Siege won at the snow dojo (<see cref="Dojo.SummitSiege"/>), with its team: its own count, apart from the duels.</summary>
    public int SnowWins { get; private set; }

    /// <summary>
    /// The experience earned on the snow track at Summit Siege, in all (<see cref="SnowSuit"/>): its pieces are the player's as
    /// the levels it reaches bring them, without being bought. Never more than <see cref="SnowSuit.Full"/>.
    /// </summary>
    public int SnowXp { get; private set; }

    /// <summary>The level <see cref="SnowXp"/> reaches on the snow track (0 to <see cref="SnowSuit.TopLevel"/>), kept beside it.</summary>
    public int SnowRank { get; private set; }

    /// <summary>A guest has no login: the account lasts as long as the browser keeps its cookie.</summary>
    public bool IsGuest { get; private set; }

    public DateTimeOffset CreatedAt { get; private set; }

    /// <summary>
    /// When the player was last in the game, to within a few minutes: saved as a tab of theirs connects and closes, and now
    /// and then while one is open, at most once every <see cref="SeenEvery"/>. Null for a cat not seen since this was kept.
    /// </summary>
    public DateTimeOffset? LastSeen { get; private set; }

    /// <summary>A player seen again sooner than this isn't saved again.</summary>
    public static readonly TimeSpan SeenEvery = TimeSpan.FromMinutes(1);

    public IReadOnlyCollection<PlayerLogin> Logins => _logins.AsReadOnly();

    /// <summary>When the player last renamed themself (<see cref="Rename"/>); null before their first. Not set by
    /// <see cref="RenameByAdmin"/>: an admin fixing a rude name doesn't start or reset the player's own cooldown.</summary>
    public DateTimeOffset? RenamedAt { get; private set; }

    /// <summary>The hat the cat wears (a <see cref="ShopCatalog"/> item ID), if any.</summary>
    public string? Hat { get; private set; }

    /// <summary>The collar the cat wears (a <see cref="ShopCatalog"/> item ID), if any.</summary>
    public string? Collar { get; private set; }

    /// <summary>What the cat wears on its feet (an item ID), if anything.</summary>
    public string? Feet { get; private set; }

    /// <summary>What the cat wears on its body (an item ID), if anything.</summary>
    public string? Body { get; private set; }

    /// <summary>What the cat wears on its face (an item ID), if anything.</summary>
    public string? Face { get; private set; }

    /// <summary>What the cat wears on or holds in its front paws (an item ID), if anything: one thing at a time.</summary>
    public string? Hand { get; private set; }

    /// <summary>
    /// Counts every change to what the cat wears (fur, hat, collar, feet, body, face, hand), so a room told of two changes out of order (or told
    /// one by a tab that read the player before the other) keeps the newer.
    /// </summary>
    public int OutfitVersion { get; private set; }

    /// <summary>
    /// What the player has from the shop: what they bought, and the coat they were born with (the plain coats, and the
    /// fire suit's pieces earned, are theirs without being listed here: <see cref="Owns"/>).
    /// </summary>
    public IReadOnlyCollection<OwnedItem> Items => _items.AsReadOnly();

    public static Player CreateGuest(string displayName, FurColor furColor, DateTimeOffset now) =>
        new(displayName, furColor, isGuest: true, now);

    public static Player CreateWithLogin(
        LoginProvider provider, string providerKey, string displayName, FurColor furColor, DateTimeOffset now)
    {
        var player = new Player(displayName, furColor, isGuest: false, now);
        player._logins.Add(new PlayerLogin(provider, providerKey, now));
        return player;
    }

    /// <summary>
    /// Adds a Discord or Google login to this cat. A guest who gains one stops being a guest: the cat, its coins and
    /// everything else stay as they are. A cat has at most one login per provider.
    /// </summary>
    public void LinkLogin(LoginProvider provider, string providerKey, DateTimeOffset now)
    {
        if (!Enum.IsDefined(provider))
        {
            throw new DomainException("That sign-in provider doesn't exist.");
        }

        if (HasLoginFrom(provider))
        {
            throw new DomainException($"This cat already has a {provider} login.");
        }

        _logins.Add(new PlayerLogin(provider, providerKey, now));
        IsGuest = false;
    }

    /// <summary>
    /// The player signed in with their login from <paramref name="provider"/> at <paramref name="now"/>, which calls the
    /// account <paramref name="name"/> (and gave <paramref name="email"/>, if it gives one): kept for the admins.
    /// </summary>
    public void SignedInWith(LoginProvider provider, string? name, string? email, DateTimeOffset now)
    {
        var login = _logins.Find(l => l.Provider == provider) ?? throw new DomainException($"This cat has no {provider} login.");
        login.Used(name, email, now);
        LastSeen = now;
    }

    /// <summary>Whether the cat already signs in with an account from <paramref name="provider"/> (one per provider).</summary>
    public bool HasLoginFrom(LoginProvider provider) => _logins.Any(l => l.Provider == provider);

    /// <summary>How often a player may rename themself (<see cref="Rename"/>); admins are exempt (<see cref="RenameByAdmin"/>
    /// skips it entirely, for themself or another cat).</summary>
    public static TimeSpan RenameCooldown { get; } = TimeSpan.FromHours(24);

    /// <summary>
    /// Renames the cat: the rules (<see cref="DisplayNameRules.Normalize"/>, <see cref="DisplayNameRules.EnsureAllowed"/>),
    /// and at most once every <see cref="RenameCooldown"/> (from the player's own card). Checks <paramref name="chatFilter"/>
    /// the room's chat does, so a name gets the same lists and look-alike handling as a chat line would.
    /// </summary>
    public void Rename(string displayName, ChatFilter chatFilter, DateTimeOffset now)
    {
        if (RenamedAt is { } last && now - last < RenameCooldown)
        {
            throw new DomainException(
                $"You can rename your cat once every {RenameCooldown.TotalHours:0} hours. Try again later.");
        }

        DisplayName = Renamed(displayName, chatFilter);
        RenamedAt = now;
    }

    /// <summary>
    /// An admin renames the cat, from its card's Moderate section (to fix a rude name): the same rules as <see cref="Rename"/>
    /// except the cooldown, which doesn't apply. Doesn't touch <see cref="RenamedAt"/>: the player's own cooldown is
    /// neither started nor reset by it.
    /// </summary>
    public void RenameByAdmin(string displayName, ChatFilter chatFilter) => DisplayName = Renamed(displayName, chatFilter);

    private static string Renamed(string displayName, ChatFilter chatFilter)
    {
        var normalized = DisplayNameRules.Normalize(displayName);
        DisplayNameRules.EnsureAllowed(normalized, chatFilter);
        return normalized;
    }

    /// <summary>Whether the player has the shop item <paramref name="itemId"/>.</summary>
    public bool Owns(string itemId) => _items.Any(i => i.ItemId == itemId) || HasWithoutBuying(itemId);

    /// <summary>How many of the shop item <paramref name="itemId"/> the player has (0 when none).</summary>
    public int CountOf(string itemId) => _items.FirstOrDefault(i => i.ItemId == itemId)?.Count ?? (HasWithoutBuying(itemId) ? 1 : 0);

    // What every cat has (the plain furs), and the suits' pieces it earned.
    private bool HasWithoutBuying(string itemId) =>
        ShopCatalog.IsPlainFur(itemId) || HouseCatalog.IsFree(itemId) || FireSuit.Owns(FireSuitXp, itemId) || WaterSuit.Owns(WaterSuitXp, itemId)
        || SnowSuit.Owns(SnowXp, itemId);

    /// <summary>What a purchase from anywhere but the shop is told.</summary>
    public const string BuyInTheShop = "Things are bought from the catalogue in the Cat Shop, off Town Square.";

    /// <summary>
    /// Buys the shop item <paramref name="itemId"/>: the player pays its price from their coins, and has it from then on.
    /// Only from the shop's catalogue: <paramref name="room"/>, the room the player's cat is in (null when in none), must
    /// have it (<see cref="RoomDefinition.HasCatalogue"/>). Refused when they can't afford it, or have it already: one of
    /// anything a cat wears, and up to <see cref="ShopCatalog.MaxOfEachFurniture"/> of a piece of furniture. Buying
    /// doesn't put it on, or out. While the Mall is open (<paramref name="mallOpen"/>), each thing is bought only from the
    /// catalogue that sells it (<see cref="ShopCatalog.SoldIn"/>).
    /// </summary>
    public ShopItem Buy(string itemId, RoomDefinition? room, DateTimeOffset now, bool mallOpen = false)
    {
        if (room is not { HasCatalogue: true })
        {
            throw new DomainException(BuyInTheShop);
        }

        var item = ShopCatalog.Find(itemId) ?? throw new DomainException("That isn't in the shop.");
        if (item.Earned)
        {
            throw new DomainException(NotSold(item));
        }

        if (item.ForPets)
        {
            throw new DomainException(BuyPetFurnitureAtThePetShop);
        }

        if (item.IsForTheYard)
        {
            throw new DomainException(BuyInTheYard);
        }

        if (!ShopCatalog.SoldIn(item, room.Id, mallOpen))
        {
            // Worded so the name's number doesn't matter ("the Table and chairs").
            throw new DomainException($"You can buy the {item.Name} at {(item.AtTheMall ? "the Mall" : "the Cat Shop, off Town Square")}.");
        }

        return Acquire(item, now);
    }

    /// <summary>What buying frog furniture anywhere but at the Pet Shop's machine is told.</summary>
    public const string BuyPetFurnitureAtThePetShop = "Frog furniture comes from the machine in the Pet Shop.";

    /// <summary>
    /// Buys the frog furniture <paramref name="itemId"/> (<see cref="ShopItem.ForPets"/>) at the Pet Shop's machine
    /// (<paramref name="room"/>, the room the cat is in), up to <see cref="ShopCatalog.MaxOfEachFurniture"/> of a piece, as
    /// any furniture is bought; it goes out at home as any does.
    /// </summary>
    public ShopItem BuyPetFurniture(string itemId, RoomDefinition? room, DateTimeOffset now)
    {
        if (room is not { HasPetFoodMachine: true })
        {
            throw new DomainException(BuyPetFurnitureAtThePetShop);
        }

        var item = ShopCatalog.Find(itemId);
        return item is { ForPets: true } ? Acquire(item, now) : throw new DomainException("That isn't frog furniture.");
    }

    /// <summary>What buying something for the outside of a house from anywhere but the lane is told.</summary>
    public const string BuyInTheYard = "That is for the outside of your house: buy it in your front yard, on Cat Homes Lane.";

    /// <summary>
    /// Buys a style, a fence or a yard thing (<see cref="HouseCatalog"/>), once and for good, on the lane: where houses stand
    /// (<paramref name="room"/>, the room the cat is in, <see cref="RoomDefinition.HasPlots"/>).
    /// </summary>
    public ShopItem BuyForTheYard(string itemId, RoomDefinition? room, DateTimeOffset now)
    {
        if (room is not { HasPlots: true })
        {
            throw new DomainException(BuyInTheYard);
        }

        return HouseCatalog.Find(itemId) is { } item ? Acquire(item, now) : throw new DomainException("There is no such thing for a house.");
    }

    // Pays for <item> and has it: one of anything worn, and up to a few of a piece of furniture.
    private ShopItem Acquire(ShopItem item, DateTimeOffset now)
    {
        var owned = _items.FirstOrDefault(i => i.ItemId == item.Id);
        if (!item.IsFurniture && Owns(item.Id))
        {
            throw new DomainException($"You already have the {item.Name}.");
        }

        if (owned is not null && owned.Count >= ShopCatalog.MaxOfEachFurniture)
        {
            throw new DomainException(
                $"You have {ShopCatalog.MaxOfEachFurniture} of the {item.Name} already: that's as many as a cat can keep.");
        }

        if (item.Price > Coins)
        {
            throw new DomainException($"The {item.Name} costs {item.Price} coins. You have {Coins}.");
        }

        SpendCoins(item.Price);
        if (owned is null)
        {
            _items.Add(new OwnedItem(item.Id, now));
        }
        else
        {
            owned.AddOne();
        }

        return item;
    }

    /// <summary>
    /// Puts on an item the player has: a hat in place of the one worn, a collar in place of the collar, and so on for the
    /// feet, body, face and front paws, a fur in place of the coat.
    /// </summary>
    public ShopItem Wear(string itemId)
    {
        var item = ShopCatalog.Find(itemId) ?? throw new DomainException("That isn't in the shop.");
        if (!Owns(item.Id))
        {
            throw new DomainException(item.Earned ? NotYetEarned(item) : $"Buy the {item.Name} first.");
        }

        switch (item.Kind)
        {
            case ItemKind.Hat:
                Hat = item.Id;
                break;
            case ItemKind.Collar:
                Collar = item.Id;
                break;
            case ItemKind.Fur:
                FurColor = item.Fur ?? throw new InvalidOperationException($"Fur item '{item.Id}' has no fur.");
                break;
            case ItemKind.Feet:
                Feet = item.Id;
                break;
            case ItemKind.Body:
                Body = item.Id;
                break;
            case ItemKind.Face:
                Face = item.Id;
                break;
            case ItemKind.Hand:
                Hand = item.Id;
                break;
            case ItemKind.HouseStyle or ItemKind.Fence or ItemKind.YardThing:
                throw new DomainException($"The {item.Name} goes on your plot, not on your cat.");
            case ItemKind.Furniture:
                throw new DomainException($"The {item.Name} goes in your home, not on your cat.");
            default:
                throw new InvalidOperationException($"Item '{item.Id}' is of no known kind.");
        }

        OutfitVersion++;
        return item;
    }

    private static string NotYetEarned(ShopItem item) => item.Id switch
    {
        ShopCatalog.AmuletId => ShopCatalog.AmuletFromTheSensei,
        ShopCatalog.TourGuideHatId => ShopCatalog.TourGuideHatFromTheBooth,
        _ => $"Earn the {item.Name} at {GameOf(item)} first.",
    };

    // What a cat asking to buy something earned is told: where it is earned.
    private static string NotSold(ShopItem item) => item.Id switch
    {
        ShopCatalog.AmuletId => ShopCatalog.AmuletFromTheSensei,
        ShopCatalog.TourGuideHatId => ShopCatalog.TourGuideHatFromTheBooth,
        _ => $"The {item.Name} isn't sold: it's earned at {EarnedAt(item)}.",
    };

    // The dojo game a suit's piece is earned at.
    private static string GameOf(ShopItem item) => DojoOf(item).Game;

    // Where a suit's piece is earned: its game, in its dojo.
    private static string EarnedAt(ShopItem item) => $"{DojoOf(item).Game}, in the {DojoOf(item).Dojo}";

    private static (string Game, string Dojo) DojoOf(ShopItem item)
    {
        if (item.Id == ShopCatalog.TuskCloakId)
        {
            return ("the fight against Tusk", "ice cave");
        }

        if (WaterSuit.Pieces.Contains(item.Id))
        {
            return ("Cascade Run", "water dojo");
        }

        return SnowSuit.Items.Contains(item.Id) ? ("Summit Siege", "snow dojo") : ("Fire Stones", "fire dojo");
    }

    /// <summary>
    /// Takes off the hat, collar or what is on the feet, body, face or front paws, <paramref name="itemId"/>. A cat always wears a fur:
    /// that is changed, not taken off.
    /// </summary>
    public void TakeOff(string itemId)
    {
        // Nothing named is nothing worn: an empty slot (null) must never be taken for it.
        if (string.IsNullOrWhiteSpace(itemId))
        {
            throw new DomainException("You aren't wearing that.");
        }

        if (Hat == itemId)
        {
            Hat = null;
            OutfitVersion++;
        }
        else if (Collar == itemId)
        {
            Collar = null;
            OutfitVersion++;
        }
        else if (Feet == itemId)
        {
            Feet = null;
            OutfitVersion++;
        }
        else if (Body == itemId)
        {
            Body = null;
            OutfitVersion++;
        }
        else if (Face == itemId)
        {
            Face = null;
            OutfitVersion++;
        }
        else if (Hand == itemId)
        {
            Hand = null;
            OutfitVersion++;
        }
        else if (ShopCatalog.Find(itemId) is { Kind: ItemKind.Fur })
        {
            throw new DomainException("A cat always has its fur. Put on another to change it.");
        }
        else
        {
            throw new DomainException("You aren't wearing that.");
        }
    }

    /// <summary>
    /// Counts a game of Fire Stones that counted (<see cref="FireStones.Counts"/>), at a table that started with
    /// <paramref name="cats"/>, which the cat finished in <paramref name="place"/> (1 the winner, <see cref="FireStones.PlacesOf"/>): a win for the
    /// winner, and the fire suit's experience for its place (<see cref="FireSuit.PointsFor"/>). The database adds the same in
    /// one statement (PlayerService), so two games ending at once both count.
    /// </summary>
    public void PlaceAtFireStones(int place, int cats)
    {
        if (place == 1)
        {
            FireWins++;
        }

        FireSuitXp = FireSuit.Add(FireSuitXp, FireSuit.PointsFor(cats, place));
    }

    /// <summary>
    /// Counts a race of Cascade Run that counted (<see cref="CascadeRun.Counts"/>), which started with <paramref name="cats"/>,
    /// and which the cat finished in <paramref name="place"/> (1 the winner, <see cref="CascadeRun.PlacesOf"/>), swept off by
    /// the waterfall or not (<paramref name="swept"/>): a win for the winner, and the water suit's experience for its place
    /// (<see cref="WaterSuit.PointsFor"/>). The database adds the same in one statement (PlayerService), so two races ending
    /// at once both count.
    /// </summary>
    public void PlaceAtCascadeRun(int place, int cats, bool swept = false)
    {
        if (place == 1)
        {
            WaterWins++;
        }

        WaterSuitXp = WaterSuit.Add(WaterSuitXp, WaterSuit.PointsFor(cats, place, swept));
    }

    /// <summary>
    /// Counts a game of Summit Siege that paid (<see cref="SummitSiege.Pays"/>), whose team cleared <paramref name="rounds"/>
    /// rounds, for a cat still at the table: a win when <paramref name="won"/>, and the snow track's experience for the rounds
    /// (<see cref="SnowSuit.ExperienceFor"/>), its level kept in step. The database adds the same in one statement
    /// (PlayerService), so two games ending at once both count. The coins are paid apart (<see cref="EarnCoins"/>).
    /// </summary>
    public void PlayAtSummitSiege(int rounds, bool won) => GainSnow(SnowSuit.ExperienceFor(rounds), won);

    /// <summary>
    /// Counts a fight against Tusk that paid (<see cref="SummitSiege.Pays"/>) for a cat still at it: a win when
    /// <paramref name="won"/>, and <paramref name="experience"/> on the snow track (<see cref="SummitSiege.TuskPay"/>), its
    /// level kept in step, as <see cref="PlayAtSummitSiege"/> counts a game. The coins and the cloak are given apart.
    /// </summary>
    public void FightTusk(int experience, bool won) => GainSnow(experience, won);

    private void GainSnow(int experience, bool won)
    {
        if (won)
        {
            SnowWins++;
        }

        SnowXp = SnowSuit.AtLeastForWins(SnowSuit.Add(SnowXp, experience), SnowWins);
        SnowRank = SnowSuit.LevelOf(SnowXp);
    }

    /// <summary>
    /// The cat's team beat Tusk (<see cref="SummitSiege.AgainstTusk"/>): Tusk's cloak (<see cref="ShopCatalog.TuskCloakId"/>), once.
    /// Only a cat holding the snow gem fights him. Whether it was given now (false for a cat that has it).
    /// </summary>
    public bool EarnTuskCloak(DateTimeOffset now)
    {
        if (!HasSnowGem)
        {
            throw new DomainException("Only a cat holding the snow gem fights Tusk.");
        }

        if (_items.Exists(owned => owned.ItemId == ShopCatalog.TuskCloakId))
        {
            return false;
        }

        _items.Add(new OwnedItem(ShopCatalog.TuskCloakId, now));
        return true;
    }

    /// <summary>
    /// An element dojo's Sensei (the fire dojo's or the water dojo's) gives the cat its amulet (<see cref="ShopCatalog.AmuletId"/>),
    /// the first time it comes to either: whether it was given now (false for a cat that has it).
    /// </summary>
    public bool ReceiveAmulet(DateTimeOffset now)
    {
        if (_items.Exists(owned => owned.ItemId == ShopCatalog.AmuletId))
        {
            return false;
        }

        _items.Add(new OwnedItem(ShopCatalog.AmuletId, now));
        return true;
    }

    /// <summary>
    /// The cat beat the Sensei at Fire Stones: the fire gem, set in its amulet (given too, if it had none), once. Only a cat
    /// that owns the whole fire suit can: against any other the Sensei always holds the winning card. Whether the gem was
    /// earned now (false for a cat that had it). A new look for its amulet, so <see cref="OutfitVersion"/> counts it.
    /// </summary>
    public bool EarnFireGem(DateTimeOffset now)
    {
        var earned = EarnGem(FireSuit.Of(FireSuitXp).Complete, HasFireGem, "fire", now);
        HasFireGem = true;
        return earned;
    }

    /// <summary>
    /// The cat beat the Sensei at Cascade Run: the water gem, set in its amulet (given too, if it had none), once. Only a cat
    /// that owns the whole water suit can: against any other the Sensei always gets to the gong first. Whether the gem was
    /// earned now (false for a cat that had it). A new look for its amulet, so <see cref="OutfitVersion"/> counts it.
    /// </summary>
    public bool EarnWaterGem(DateTimeOffset now)
    {
        var earned = EarnGem(WaterSuit.Of(WaterSuitXp).Complete, HasWaterGem, "water", now);
        HasWaterGem = true;
        return earned;
    }

    /// <summary>
    /// The cat reached the snow track's gem level (<see cref="SnowSuit.GemLevel"/>): the snow gem, set in its amulet (given too,
    /// if it had none), once. Refused before the level. Whether the gem was earned now (false for a cat that had it). A new look
    /// for its amulet, so <see cref="OutfitVersion"/> counts it.
    /// </summary>
    public bool EarnSnowGem(DateTimeOffset now)
    {
        if (SnowRank < SnowSuit.GemLevel)
        {
            throw new DomainException($"The snow gem comes at level {SnowSuit.GemLevel} of Summit Siege.");
        }

        ReceiveAmulet(now);
        if (HasSnowGem)
        {
            return false;
        }

        HasSnowGem = true;
        OutfitVersion++;
        return true;
    }

    // An element's gem won from its Sensei, by a cat whose <suitComplete> (else refused): the amulet with it, if the cat had
    // none; whether it is new (not <had>), which the amulet's new look counts.
    private bool EarnGem(bool suitComplete, bool had, string element, DateTimeOffset now)
    {
        if (!suitComplete)
        {
            throw new DomainException($"Only a cat with the whole {element} suit can win the {element} gem.");
        }

        ReceiveAmulet(now);
        if (had)
        {
            return false;
        }

        OutfitVersion++;
        return true;
    }

    public void EarnCoins(int amount) => Coins = checked(Coins + Earning(amount));

    /// <summary>
    /// What earning <paramref name="amount"/> adds to a player's coins: the rule for an earning that the database applies
    /// in one statement (coins = coins + this), so two earnings at once can't overwrite each other.
    /// </summary>
    public static int Earning(int amount) =>
        amount > 0 ? amount : throw new DomainException("Coins earned must be more than zero.");

    public void SpendCoins(int amount)
    {
        if (amount <= 0)
        {
            throw new DomainException("Coins spent must be more than zero.");
        }

        if (amount > Coins)
        {
            throw new DomainException("Not enough coins.");
        }

        Coins -= amount;
    }
}
