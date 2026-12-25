using Pspsps.Domain.Pets;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

/// <summary>Pet frogs: adopting one, their needs falling, care, food, and walking one.</summary>
public sealed class PetTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 25, 12, 0, 0, TimeSpan.Zero);

    private static readonly ChatFilter Filter = ChatFilter.Create([new ChatWordList(ChatFilterAction.Refuse, ["heck"])]);

    /// <summary>The Pet Shop: its adoption stand and its food machine.</summary>
    private static readonly RoomDefinition PetShop = new("pet-shop", "Pet Shop", 14, 10, new Position(0, 0.6), 40)
    {
        Props =
        [
            new Prop(PropKinds.PetShopAdoptStand, new Position(-4.6, 2.7), 0.8),
            new Prop(PropKinds.PetShopFoodMachine, new Position(5.5, 2.28), 0.7),
        ],
    };

    private static readonly RoomDefinition Elsewhere = RoomCatalog.Find(RoomCatalog.ShopId)!;

    private static Player CatWith(int coins)
    {
        var player = Player.CreateGuest("Whiskers", FurColor.Grey, Now);
        if (coins > 0)
        {
            player.EarnCoins(coins);
        }

        return player;
    }

    private static (Player Player, Pet Pet) CatWithFrog(int coinsLeft = 0, FrogColour colour = FrogColour.Green)
    {
        var player = CatWith(PetCare.AdoptionPrice + coinsLeft);
        return (player, player.AdoptPet(colour, "Ribbit", PetShop, Filter, Now));
    }

    [Test]
    public void Adopting_CostsFourHundredCoinsOnce_AndTheFrogStartsWithEveryNeedMet()
    {
        var player = CatWith(500);

        var pet = player.AdoptPet(FrogColour.Pink, "ribbit", PetShop, Filter, Now);

        Assert.Multiple(() =>
        {
            Assert.That(player.Coins, Is.EqualTo(100));
            Assert.That(player.Pets, Is.EqualTo(new[] { pet }));
            Assert.That(pet.Colour, Is.EqualTo(FrogColour.Pink));
            Assert.That(pet.Name, Is.EqualTo("Ribbit"), "title-cased");
            Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(100, 100, 100, 100)));
            Assert.That(pet.AdoptedAt, Is.EqualTo(Now));
        });
    }

    [Test]
    public void Adopting_ComesWithFiveFlyCrisps_AnApple_AndTheColoursOwnToy()
    {
        var (player, _) = CatWithFrog(colour: FrogColour.Purple);

        Assert.Multiple(() =>
        {
            Assert.That(player.PetSupplyCount(PetCare.StarterFood), Is.EqualTo(5));
            Assert.That(player.PetSupplyCount("apple"), Is.EqualTo(1));
            Assert.That(player.PetSupplyCount("toy-bubbles"), Is.EqualTo(1));
            Assert.That(player.PetSupplies.Select(s => s.ItemId), Is.EquivalentTo(new[] { "fly-crisps", "apple", "toy-bubbles" }));
        });
    }

    [Test]
    public void ASecondFrogOfTheSameColour_AddsFood_ButNotASecondToy()
    {
        var player = CatWith(PetCare.AdoptionPrice * 2);
        player.AdoptPet(FrogColour.Red, "Pip", PetShop, Filter, Now);

        player.AdoptPet(FrogColour.Red, "Pop", PetShop, Filter, Now);

        Assert.Multiple(() =>
        {
            Assert.That(player.PetSupplyCount(PetCare.StarterFood), Is.EqualTo(10));
            Assert.That(player.PetSupplyCount("apple"), Is.EqualTo(2));
            Assert.That(player.PetSupplyCount("toy-skittles"), Is.EqualTo(1));
            Assert.That(player.Coins, Is.Zero);
        });
    }

    [TestCase("")]
    [TestCase("ThirteenChars")]
    [TestCase("Mr Frog")]
    [TestCase("Frog2")]
    [TestCase("Frög")]
    [TestCase("Fro-g")]
    public void Adopting_RefusesANameThatIsNotOneToTwelveLetters(string name)
    {
        var player = CatWith(1000);

        var refused = Assert.Throws<DomainException>(() => player.AdoptPet(FrogColour.Blue, name, PetShop, Filter, Now));

        Assert.Multiple(() =>
        {
            Assert.That(refused?.Message, Is.EqualTo("A frog's name is 1 to 12 letters, with no spaces, digits or marks."));
            Assert.That(player.Pets, Is.Empty);
            Assert.That(player.Coins, Is.EqualTo(1000));
        });
    }

    [Test]
    public void Adopting_AcceptsOneAndTwelveLetters()
    {
        var player = CatWith(1000);

        Assert.Multiple(() =>
        {
            Assert.That(player.AdoptPet(FrogColour.Blue, "q", PetShop, Filter, Now).Name, Is.EqualTo("Q"));
            Assert.That(player.AdoptPet(FrogColour.Blue, "TWELVELETTER", PetShop, Filter, Now).Name, Is.EqualTo("Twelveletter"));
        });
    }

    [Test]
    public void Adopting_RefusesANameTheChatFilterKeepsOut()
    {
        var player = CatWith(1000);

        var refused = Assert.Throws<DomainException>(() => player.AdoptPet(FrogColour.Blue, "HECK", PetShop, Filter, Now));

        Assert.That(refused?.Message, Is.EqualTo(Player.UnfriendlyPetName));
        Assert.That(player.Pets, Is.Empty);
    }

    [Test]
    public void Adopting_IsOnlyAtThePetShopsStand()
    {
        var player = CatWith(1000);

        var elsewhere = Assert.Throws<DomainException>(() => player.AdoptPet(FrogColour.Blue, "Pip", Elsewhere, Filter, Now));
        var nowhere = Assert.Throws<DomainException>(() => player.AdoptPet(FrogColour.Blue, "Pip", null, Filter, Now));

        Assert.Multiple(() =>
        {
            Assert.That(elsewhere?.Message, Is.EqualTo(Player.AdoptAtThePetShop));
            Assert.That(nowhere?.Message, Is.EqualTo(Player.AdoptAtThePetShop));
            Assert.That(player.Coins, Is.EqualTo(1000));
        });
    }

    [Test]
    public void Adopting_RefusesAColourThatIsNoFrog_AndACatThatCantAffordIt()
    {
        var poor = CatWith(399);
        var rich = CatWith(1000);

        var noCoins = Assert.Throws<DomainException>(() => poor.AdoptPet(FrogColour.Blue, "Pip", PetShop, Filter, Now));
        var noColour = Assert.Throws<DomainException>(() => rich.AdoptPet((FrogColour)42, "Pip", PetShop, Filter, Now));

        Assert.Multiple(() =>
        {
            Assert.That(noCoins?.Message, Is.EqualTo("Adopting a frog costs 400 coins. You have 399."));
            Assert.That(noColour?.Message, Is.EqualTo("There is no frog of that colour."));
            Assert.That(poor.Coins, Is.EqualTo(399));
            Assert.That(rich.Coins, Is.EqualTo(1000));
        });
    }

    [Test]
    public void ACatKeepsAtMostSeventyFivePets()
    {
        var player = CatWith(PetCare.AdoptionPrice * 76);
        for (var i = 0; i < PetCare.MaxPets; i++)
        {
            player.AdoptPet((FrogColour)(i % 10), "Pip", PetShop, Filter, Now.AddMinutes(i));
        }

        var refused = Assert.Throws<DomainException>(() => player.AdoptPet(FrogColour.Blue, "Pip", PetShop, Filter, Now));

        Assert.Multiple(() =>
        {
            Assert.That(refused?.Message, Is.EqualTo("You have 75 pets: that's as many as a cat can look after."));
            Assert.That(player.Pets, Has.Count.EqualTo(75));
            Assert.That(player.Coins, Is.EqualTo(PetCare.AdoptionPrice));
        });
    }

    [Test]
    public void TheHomeShowsTheNewestTen_ButNotTheOneOutOnAWalk()
    {
        var player = CatWith(PetCare.AdoptionPrice * 12);
        var pets = Enumerable.Range(0, 12)
            .Select(i => player.AdoptPet(FrogColour.Blue, "Pip", PetShop, Filter, Now.AddMinutes(i))).ToList();
        player.WalkPet(pets[11].Id, Now);

        Assert.That(player.PetsShownAtHome, Is.EqualTo(pets.Take(11).Skip(1).Reverse()));
    }

    [Test]
    public void TheFrogsToys_AreOnePerColour_WithTheirOwnNames()
    {
        Assert.Multiple(() =>
        {
            Assert.That(PetCare.Toys.Keys, Is.EquivalentTo(Enum.GetValues<FrogColour>()));
            Assert.That(PetCare.Toys.Values.Select(t => t.Id), Is.Unique);
            Assert.That(PetCare.Toys.Values.Select(t => t.Name), Is.Unique);
            Assert.That(PetCare.ToyOf(FrogColour.Blue).Name, Is.EqualTo("Bouncy ball"));
            Assert.That(PetCare.ToyOf(FrogColour.Brown).Name, Is.EqualTo("Spark globe"));
        });
    }

    // --- Needs falling ---

    [Test]
    public void AtHome_EveryNeedFallsByFourATick_DownToZero()
    {
        var needs = new PetNeeds(100, 50, 10, 3);

        Assert.Multiple(() =>
        {
            Assert.That(needs.Decayed(1, walked: false), Is.EqualTo(new PetNeeds(96, 46, 6, 0)));
            Assert.That(needs.Decayed(3, walked: false), Is.EqualTo(new PetNeeds(88, 38, 0, 0)));
            Assert.That(needs.Decayed(25, walked: false), Is.EqualTo(new PetNeeds(0, 0, 0, 0)), "100 to 0 in 12.5 hours");
            Assert.That(needs.Decayed(0, walked: false), Is.EqualTo(needs));
        });
    }

    [Test]
    public void OnAWalk_FoodRestAndCleanFallByEightATick_NeverBelowTen_AndPlayNotAtAll()
    {
        var needs = new PetNeeds(Food: 100, Play: 50, Rest: 20, Clean: 5);

        Assert.Multiple(() =>
        {
            Assert.That(needs.Decayed(1, walked: true), Is.EqualTo(new PetNeeds(92, 50, 12, 10)), "one below ten is brought up to it");
            Assert.That(needs.Decayed(2, walked: true), Is.EqualTo(new PetNeeds(84, 50, 10, 10)));
            Assert.That(needs.Decayed(100, walked: true), Is.EqualTo(new PetNeeds(10, 50, 10, 10)));
        });
    }

    [Test]
    public void ManyTicksAtOnce_AreTheSameAsOneAfterAnother()
    {
        var needs = new PetNeeds(97, 61, 23, 8);
        foreach (var walked in new[] { false, true })
        {
            var stepwise = needs;
            for (var tick = 1; tick <= 14; tick++)
            {
                stepwise = stepwise.Decayed(1, walked);
                Assert.That(needs.Decayed(tick, walked), Is.EqualTo(stepwise), $"{tick} ticks, walked: {walked}");
            }
        }
    }

    [Test]
    public void TicksAreWholeHalfHours_WithTheRestCarriedOver()
    {
        Assert.Multiple(() =>
        {
            Assert.That(PetCare.TicksIn(TimeSpan.Zero, TimeSpan.FromMinutes(29)), Is.EqualTo((0, TimeSpan.FromMinutes(29))));
            Assert.That(PetCare.TicksIn(TimeSpan.FromMinutes(29), TimeSpan.FromMinutes(2)), Is.EqualTo((1, TimeSpan.FromMinutes(1))));
            Assert.That(PetCare.TicksIn(TimeSpan.FromMinutes(10), TimeSpan.FromMinutes(95)), Is.EqualTo((3, TimeSpan.FromMinutes(15))));
            Assert.That(PetCare.TicksIn(TimeSpan.FromMinutes(10), TimeSpan.FromMinutes(-5)), Is.EqualTo((0, TimeSpan.FromMinutes(10))), "a clock that went back counts nothing");
        });
    }

    [Test]
    public void NeedsFallOnlyWhileTheOwnerIsOnline_AndAwayFromHome()
    {
        var (player, pet) = CatWithFrog();

        // Offline since adopting: a day later, nothing has fallen.
        player.SettlePets(Now.AddDays(1));
        Assert.That(pet.Needs, Is.EqualTo(PetNeeds.AllFull), "offline");

        // An hour out in the world: two ticks.
        player.PetsOnline(Now.AddDays(1), atHome: false, newSession: true);
        player.SettlePets(Now.AddDays(1).AddHours(1));
        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(92, 92, 92, 92)), "online, away from home");

        // Twenty minutes more, then home for three hours: nothing more, and the twenty minutes are kept.
        player.PetsOnline(Now.AddDays(1).AddMinutes(80), atHome: true, newSession: false);
        player.SettlePets(Now.AddDays(1).AddMinutes(260));
        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(92, 92, 92, 92)), "at home");

        // Out again for ten minutes: with the twenty carried, a third tick.
        player.PetsOnline(Now.AddDays(1).AddMinutes(260), atHome: false, newSession: false);
        player.PetsOffline(Now.AddDays(1).AddMinutes(270));
        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(88, 88, 88, 88)), "the carried time counts");

        // Offline for a week.
        player.SettlePets(Now.AddDays(8));
        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(88, 88, 88, 88)), "offline again");
    }

    [Test]
    public void ASessionThatEndedWithoutSaying_LeavesItsUncountedTimeUncounted()
    {
        var (player, pet) = CatWithFrog();
        player.PetsOnline(Now, atHome: false, newSession: true);

        // Its server stopped; the cat comes back on another tab a day later.
        player.PetsOnline(Now.AddDays(1), atHome: false, newSession: true);
        player.SettlePets(Now.AddDays(1).AddMinutes(30));

        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(96, 96, 96, 96)), "only the half hour since it came back");
    }

    [Test]
    public void TheWalkedFrogFallsTheWalksWay_AndTheOthersTheHomesWay()
    {
        var player = CatWith(PetCare.AdoptionPrice * 2);
        var walked = player.AdoptPet(FrogColour.Blue, "Pip", PetShop, Filter, Now);
        var home = player.AdoptPet(FrogColour.Red, "Pop", PetShop, Filter, Now);
        player.WalkPet(walked.Id, Now);
        player.PetsOnline(Now, atHome: false, newSession: true);

        player.SettlePets(Now.AddHours(2));

        Assert.Multiple(() =>
        {
            Assert.That(walked.Needs, Is.EqualTo(new PetNeeds(Food: 68, Play: 100, Rest: 68, Clean: 68)));
            Assert.That(home.Needs, Is.EqualTo(new PetNeeds(84, 84, 84, 84)));
        });
    }

    [Test]
    public void WalkingChangesCountTheTimeBefore_TheWayItWasThen()
    {
        var (player, pet) = CatWithFrog();
        player.PetsOnline(Now, atHome: false, newSession: true);

        player.WalkPet(pet.Id, Now.AddHours(1));
        player.StopWalkingPet(Now.AddHours(2));

        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(Food: 76, Play: 92, Rest: 76, Clean: 76)), "an hour at home's rate, then an hour walked");
    }

    [Test]
    public void PetsNeverRunAway()
    {
        var (player, pet) = CatWithFrog();
        player.PetsOnline(Now, atHome: false, newSession: true);

        player.SettlePets(Now.AddDays(30));

        Assert.That(player.Pets, Is.EqualTo(new[] { pet }));
        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(0, 0, 0, 0)));
    }

    // --- Care ---

    [TestCase(CareAction.Brush, -2, 5, -2, 5)]
    [TestCase(CareAction.Bath, -5, 10, -5, 100)]
    [TestCase(CareAction.Sleep, -5, -10, 80, 0)]
    [TestCase(CareAction.Play, -2, 30, -2, -5)]
    public void FreeCare_DoesWhatTheTableSays(CareAction action, int food, int play, int rest, int clean)
    {
        var (player, pet) = CatWithFrog();
        player.PetsOnline(Now, atHome: false, newSession: true);
        player.SettlePets(Now.AddHours(5));

        player.CareForPet(pet.Id, action, Now.AddHours(5));

        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(60 + food, 60 + play, Math.Min(100, 60 + rest), Math.Min(100, 60 + clean))));
    }

    [TestCase("fly-crisps", 50, -5, -5, -1)]
    [TestCase("apple", 50, -5, -5, 0)]
    [TestCase("carrot", 50, -5, -5, 0)]
    [TestCase("cookie", 15, -20, -7, -1)]
    [TestCase("pizza", 30, -10, -8, -1)]
    [TestCase("cake", 30, -20, -9, -1)]
    [TestCase("cheese", 30, -8, -5, -1)]
    public void Food_DoesWhatTheTableSays_AndIsEaten(string foodId, int food, int play, int rest, int clean)
    {
        var (player, pet) = CatWithFrog(coinsLeft: 100);
        player.PetsOnline(Now, atHome: false, newSession: true);
        player.SettlePets(Now.AddHours(5));
        player.BuyPetFood(foodId, ten: true, PetShop);
        var had = player.PetSupplyCount(foodId);

        player.FeedPet(pet.Id, foodId, Now.AddHours(5));

        Assert.Multiple(() =>
        {
            Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(Math.Min(100, 60 + food), 60 + play, 60 + rest, 60 + clean)));
            Assert.That(player.PetSupplyCount(foodId), Is.EqualTo(had - 1));
        });
    }

    [Test]
    public void NeedsStayBetweenZeroAndAHundred()
    {
        var (player, pet) = CatWithFrog();

        player.CareForPet(pet.Id, CareAction.Bath, Now);
        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(95, 100, 95, 100)));

        for (var i = 0; i < 12; i++)
        {
            player.CareForPet(pet.Id, CareAction.Sleep, Now);
        }

        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(35, 0, 100, 100)));
    }

    [Test]
    public void FeedingTheLastOne_LeavesNoneOfThatFood_AndNoneCantBeFed()
    {
        var (player, pet) = CatWithFrog();

        var fullNow = player.FeedPet(pet.Id, "apple", Now);
        var refused = Assert.Throws<DomainException>(() => player.FeedPet(pet.Id, "apple", Now));

        Assert.Multiple(() =>
        {
            Assert.That(fullNow, Is.False);
            Assert.That(player.PetSupplyCount("apple"), Is.Zero);
            Assert.That(player.PetSupplies.Select(s => s.ItemId), Does.Not.Contain("apple"));
            Assert.That(refused?.Message, Is.EqualTo("You have no Apple left. The Pet Shop's machine sells more."));
        });
    }

    [Test]
    public void CareThatLeavesEveryNeedMet_IsACelebration()
    {
        var almost = new PetNeeds(95, 100, 100, 100);

        Assert.Multiple(() =>
        {
            Assert.That(almost.After(new PetEffect(Food: 10, Play: 0, Rest: 0, Clean: 0)).IsFull, Is.True);
            Assert.That(almost.After(new PetEffect(Food: 4, Play: 0, Rest: 0, Clean: 0)).IsFull, Is.False);
            Assert.That(PetNeeds.AllFull.IsFull, Is.True);
        });
    }

    [Test]
    public void EveryActOfCareSoFar_CostsSomeNeed_SoNoneOfThemAloneIsACelebration()
    {
        // As in the rules copied: only care that costs nothing (a favourite food, a care station; not in yet) can leave
        // every need met.
        var (player, pet) = CatWithFrog(coinsLeft: 1000);
        foreach (var food in PetCare.Foods)
        {
            player.BuyPetFood(food.Id, ten: true, PetShop);
        }

        var celebrations = Enum.GetValues<CareAction>().Select(action => player.CareForPet(pet.Id, action, Now))
            .Concat(PetCare.Foods.Select(food => player.FeedPet(pet.Id, food.Id, Now)));

        Assert.That(celebrations, Has.All.False);
    }

    [Test]
    public void OnlyTheOwnerCaresForFeedsOrWalksAPet()
    {
        var (owner, pet) = CatWithFrog();
        var (other, _) = CatWithFrog();

        Assert.Multiple(() =>
        {
            Assert.That(Assert.Throws<DomainException>(() => other.CareForPet(pet.Id, CareAction.Brush, Now))?.Message, Is.EqualTo("That isn't one of your pets."));
            Assert.That(Assert.Throws<DomainException>(() => other.FeedPet(pet.Id, "apple", Now))?.Message, Is.EqualTo("That isn't one of your pets."));
            Assert.That(Assert.Throws<DomainException>(() => other.WalkPet(pet.Id, Now))?.Message, Is.EqualTo("That isn't one of your pets."));
            Assert.That(other.WalkingPetId, Is.Null);
            Assert.That(owner.WalkingPetId, Is.Null);
        });
    }

    // --- Food ---

    [Test]
    public void Food_IsBoughtAtThePetShopsMachine_ByOneOrByTen()
    {
        var player = CatWith(100);

        player.BuyPetFood("cookie", ten: false, PetShop);
        player.BuyPetFood("cookie", ten: true, PetShop);
        player.BuyPetFood("pizza", ten: true, PetShop);

        Assert.Multiple(() =>
        {
            Assert.That(player.Coins, Is.EqualTo(100 - 10 - 30 - 40));
            Assert.That(player.PetSupplyCount("cookie"), Is.EqualTo(11));
            Assert.That(player.PetSupplyCount("pizza"), Is.EqualTo(10));
            Assert.That(Assert.Throws<DomainException>(() => player.BuyPetFood("cookie", ten: false, Elsewhere))?.Message, Is.EqualTo(Player.BuyFoodAtThePetShop));
            Assert.That(Assert.Throws<DomainException>(() => player.BuyPetFood("cookie", ten: false, null))?.Message, Is.EqualTo(Player.BuyFoodAtThePetShop));
            Assert.That(Assert.Throws<DomainException>(() => player.BuyPetFood("fly-crisps", ten: false, PetShop))?.Message, Is.EqualTo("Fly crisps come in tens."));
            Assert.That(Assert.Throws<DomainException>(() => player.BuyPetFood("fish", ten: false, PetShop))?.Message, Is.EqualTo("That isn't pet food."));
            Assert.That(Assert.Throws<DomainException>(() => player.BuyPetFood("cake", ten: true, PetShop))?.Message, Is.EqualTo("That costs 40 coins. You have 20."));
            Assert.That(player.Coins, Is.EqualTo(20));
        });
    }

    [Test]
    public void Food_StacksUpToAHundred()
    {
        var player = CatWith(1000);
        for (var i = 0; i < 9; i++)
        {
            player.BuyPetFood("apple", ten: true, PetShop);
        }

        player.BuyPetFood("apple", ten: false, PetShop);
        var pack = Assert.Throws<DomainException>(() => player.BuyPetFood("apple", ten: true, PetShop));
        for (var i = 0; i < 9; i++)
        {
            player.BuyPetFood("apple", ten: false, PetShop);
        }

        var one = Assert.Throws<DomainException>(() => player.BuyPetFood("apple", ten: false, PetShop));

        Assert.Multiple(() =>
        {
            Assert.That(pack?.Message, Is.EqualTo("You have 91 of the Apple: a cat can keep 100 of a food."));
            Assert.That(one?.Message, Is.EqualTo("You have 100 of the Apple: a cat can keep 100 of a food."));
            Assert.That(player.PetSupplyCount("apple"), Is.EqualTo(100));
            Assert.That(player.Coins, Is.EqualTo(1000 - 9 * 50 - 10 * 4));
        });
    }

    [Test]
    public void TheStarterKit_FillsFoodUpToAHundredAtMost()
    {
        var player = CatWith(10_000);
        for (var i = 0; i < 9; i++)
        {
            player.BuyPetFood(PetCare.StarterFood, ten: true, PetShop);
        }

        player.BuyPetFood(PetCare.StarterFood, ten: true, PetShop);
        player.AdoptPet(FrogColour.Blue, "Pip", PetShop, Filter, Now);

        Assert.That(player.PetSupplyCount(PetCare.StarterFood), Is.EqualTo(100));
    }

    [Test]
    public void TheFoods_AreTheSevenOfTheMachine_WithPricesAboveZero()
    {
        Assert.Multiple(() =>
        {
            Assert.That(PetCare.Foods.Select(f => f.Id), Is.EqualTo(new[] { "fly-crisps", "apple", "carrot", "cookie", "pizza", "cake", "cheese" }));
            Assert.That(PetCare.Foods, Has.All.Property(nameof(PetFood.PriceOfTen)).GreaterThan(0));
            Assert.That(PetCare.Foods.Where(f => !f.SoldSingly).Select(f => f.Id), Is.EqualTo(new[] { "fly-crisps" }));
            Assert.That(PetCare.Foods.Select(f => f.Name), Is.Unique);
        });
    }

    // --- Walking ---

    [Test]
    public void WalkingAFrog_IsOneAtATime_AndShowsAsAChangeOfOutfit()
    {
        var player = CatWith(PetCare.AdoptionPrice * 2);
        var first = player.AdoptPet(FrogColour.Blue, "Pip", PetShop, Filter, Now);
        var second = player.AdoptPet(FrogColour.Red, "Pop", PetShop, Filter, Now);
        var version = player.OutfitVersion;

        player.WalkPet(first.Id, Now);
        var twice = Assert.Throws<DomainException>(() => player.WalkPet(first.Id, Now));
        player.WalkPet(second.Id, Now);

        Assert.Multiple(() =>
        {
            Assert.That(twice?.Message, Is.EqualTo("Pip is out with you already."));
            Assert.That(player.WalkingPetId, Is.EqualTo(second.Id), "the first went home");
            Assert.That(player.WalkedPet, Is.SameAs(second));
            Assert.That(player.OutfitVersion, Is.EqualTo(version + 2));
        });

        player.StopWalkingPet(Now);
        Assert.Multiple(() =>
        {
            Assert.That(player.WalkingPetId, Is.Null);
            Assert.That(player.OutfitVersion, Is.EqualTo(version + 3));
            Assert.That(Assert.Throws<DomainException>(() => player.StopWalkingPet(Now))?.Message, Is.EqualTo("You aren't walking a pet."));
        });
    }
}
