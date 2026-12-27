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
        return (player, player.AdoptPet(Guid.NewGuid(), colour, "Ribbit", PetShop, Filter, Now));
    }

    [Test]
    public void Adopting_CostsFourHundredCoinsOnce_AndTheFrogStartsWithEveryNeedMet()
    {
        var player = CatWith(500);

        var pet = player.AdoptPet(Guid.NewGuid(), FrogColour.Pink, "ribbit", PetShop, Filter, Now);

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
        player.AdoptPet(Guid.NewGuid(), FrogColour.Red, "Pip", PetShop, Filter, Now);

        player.AdoptPet(Guid.NewGuid(), FrogColour.Red, "Pop", PetShop, Filter, Now);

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

        var refused = Assert.Throws<DomainException>(() => player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, name, PetShop, Filter, Now));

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
            Assert.That(player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "q", PetShop, Filter, Now).Name, Is.EqualTo("Q"));
            Assert.That(player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "TWELVELETTER", PetShop, Filter, Now).Name, Is.EqualTo("Twelveletter"));
        });
    }

    [Test]
    public void Adopting_RefusesANameTheChatFilterKeepsOut()
    {
        var player = CatWith(1000);

        var refused = Assert.Throws<DomainException>(() => player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "HECK", PetShop, Filter, Now));

        Assert.That(refused?.Message, Is.EqualTo(Player.UnfriendlyPetName));
        Assert.That(player.Pets, Is.Empty);
    }

    [Test]
    public void Adopting_IsOnlyAtThePetShopsStand()
    {
        var player = CatWith(1000);

        var elsewhere = Assert.Throws<DomainException>(() => player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "Pip", Elsewhere, Filter, Now));
        var nowhere = Assert.Throws<DomainException>(() => player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "Pip", null, Filter, Now));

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

        var noCoins = Assert.Throws<DomainException>(() => poor.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "Pip", PetShop, Filter, Now));
        var noColour = Assert.Throws<DomainException>(() => rich.AdoptPet(Guid.NewGuid(), (FrogColour)42, "Pip", PetShop, Filter, Now));

        Assert.Multiple(() =>
        {
            Assert.That(noCoins?.Message, Is.EqualTo("Adopting a frog costs 400 coins. You have 399."));
            Assert.That(noColour?.Message, Is.EqualTo("There is no frog of that colour."));
            Assert.That(poor.Coins, Is.EqualTo(399));
            Assert.That(rich.Coins, Is.EqualTo(1000));
        });
    }

    [Test]
    public void ACatKeepsAtMostSeventyFiveFrogs()
    {
        var player = CatWith(PetCare.AdoptionPrice * 76);
        for (var i = 0; i < 75; i++)
        {
            player.AdoptPet(Guid.NewGuid(), (FrogColour)(i % 10), "Pip", PetShop, Filter, Now.AddMinutes(i));
        }

        var refused = Assert.Throws<DomainException>(() => player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "Pip", PetShop, Filter, Now));

        Assert.Multiple(() =>
        {
            Assert.That(PetCare.MaxPets, Is.EqualTo(75));
            Assert.That(refused?.Message, Is.EqualTo("You have 75 frogs: that's as many as a cat may keep."));
            Assert.That(player.Pets, Has.Count.EqualTo(75));
            Assert.That(player.PetsShownAtHome, Has.Count.EqualTo(PetCare.ShownAtHome));
            Assert.That(player.Pets.Count(p => p.InBackyard), Is.EqualTo(65));
            Assert.That(player.Coins, Is.EqualTo(PetCare.AdoptionPrice));
        });
    }

    [Test]
    public void TheEleventhFrogAdopted_GoesToTheBackyard()
    {
        var player = CatWith(PetCare.AdoptionPrice * 11);
        var pets = Enumerable.Range(0, 11)
            .Select(i => player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "Pip", PetShop, Filter, Now.AddMinutes(i))).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(pets[10].InBackyard, Is.True, "the newest");
            Assert.That(pets.Take(10).Any(p => p.InBackyard), Is.False);
            Assert.That(player.PetsShownAtHome, Is.EquivalentTo(pets.Take(10)));
        });
    }

    [Test]
    public void AFrogGoesToTheBackyardWhenAsked_AndHomeOnlyWhileTheHomeHasRoom()
    {
        var player = CatWith(PetCare.AdoptionPrice * 11);
        var pets = Enumerable.Range(0, 11)
            .Select(i => player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "Pip", PetShop, Filter, Now.AddMinutes(i))).ToList();

        var full = Assert.Throws<DomainException>(() => player.MovePet(pets[10].Id, toBackyard: false, Now));
        player.MovePet(pets[5].Id, toBackyard: true, Now);
        var twice = Assert.Throws<DomainException>(() => player.MovePet(pets[5].Id, toBackyard: true, Now));
        player.MovePet(pets[10].Id, toBackyard: false, Now);

        Assert.Multiple(() =>
        {
            Assert.That(full?.Message, Is.EqualTo("Your home shows 10 frogs already: Pip stays in the backyard."));
            Assert.That(twice?.Message, Is.EqualTo("Pip is in the backyard already."));
            Assert.That(pets[10].InBackyard, Is.False);
            Assert.That(pets[5].InBackyard, Is.True);
            Assert.That(player.PetsShownAtHome, Has.Count.EqualTo(10));
        });
    }

    [Test]
    public void TheHomesTenCountTheWalkedFrogThatLivesThere_SoNoEleventhIsBroughtHomeWhileItIsOut()
    {
        var player = CatWith(PetCare.AdoptionPrice * 11);
        var pets = Enumerable.Range(0, 11)
            .Select(i => player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "Pip", PetShop, Filter, Now.AddMinutes(i))).ToList();

        player.WalkPet(pets[10].Id, Now);
        Assert.That(player.PetsShownAtHome, Has.Count.EqualTo(10), "the ten at home, the backyard one out");
        player.StopWalkingPet(Now);
        player.WalkPet(pets[1].Id, Now);
        var full = Assert.Throws<DomainException>(() => player.MovePet(pets[10].Id, toBackyard: false, Now));
        player.StopWalkingPet(Now);

        Assert.Multiple(() =>
        {
            Assert.That(pets[10].InBackyard, Is.True, "went back to the backyard");
            Assert.That(full?.Message, Is.EqualTo("Your home shows 10 frogs already: Pip stays in the backyard."));
            Assert.That(player.WalkedPet, Is.Null, "taken home");
            Assert.That(player.PetsShownAtHome, Has.Count.EqualTo(10));
        });
    }

    [Test]
    public void AFrogInTheBackyard_KeepsItsNeedsAsTheyAre_UnlessItIsOutOnAWalk()
    {
        var player = CatWith(PetCare.AdoptionPrice * 12);
        var pets = Enumerable.Range(0, 12)
            .Select(i => player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "Pip", PetShop, Filter, Now.AddMinutes(i))).ToList();
        player.WalkPet(pets[11].Id, Now);
        player.PetsOnline(Now, atHome: false, stale: true);

        player.SettlePets(Now.AddHours(5));

        Assert.Multiple(() =>
        {
            Assert.That(pets[10].InBackyard && pets[11].InBackyard, Is.True);
            Assert.That(pets[10].Needs, Is.EqualTo(PetNeeds.AllFull), "frozen in the backyard");
            Assert.That(pets[11].Needs, Is.Not.EqualTo(PetNeeds.AllFull), "out on a walk");
            Assert.That(pets[0].Needs, Is.Not.EqualTo(PetNeeds.AllFull), "at home");
        });
    }

    [Test]
    public void EveryFrogStaysWithinReach_AtHomeOrOutOnAWalk_HoweverTheyAreWalked()
    {
        var player = CatWith(PetCare.AdoptionPrice * 10);
        var pets = Enumerable.Range(0, 10)
            .Select(i => player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "Pip", PetShop, Filter, Now.AddMinutes(i))).ToList();
        IEnumerable<Pet> Reachable() => player.PetsShownAtHome.Concat(player.WalkedPet is { } walked ? [walked] : []);

        Assert.That(Reachable(), Is.EquivalentTo(pets), "none walked");
        foreach (var pet in pets)
        {
            player.WalkPet(pet.Id, Now);
            Assert.That(Reachable(), Is.EquivalentTo(pets), "one walked, the one before it sent home");
        }

        player.StopWalkingPet(Now);
        Assert.That(Reachable(), Is.EquivalentTo(pets), "all home again");
        Assert.That(player.PetsShownAtHome, Is.EqualTo(pets.AsEnumerable().Reverse()), "newest first");
    }

    [Test]
    public void AdoptingAgainWithTheSameKey_IsTheSameFrog_PaidOnce()
    {
        var player = CatWith(1000);
        var key = Guid.NewGuid();

        var first = player.AdoptPet(key, FrogColour.Pink, "Pip", PetShop, Filter, Now);
        var again = player.AdoptPet(key, FrogColour.Pink, "Pip", PetShop, Filter, Now);
        var empty = Assert.Throws<DomainException>(() => player.AdoptPet(Guid.Empty, FrogColour.Pink, "Pip", PetShop, Filter, Now));

        Assert.Multiple(() =>
        {
            Assert.That(again, Is.SameAs(first));
            Assert.That(first.Id, Is.EqualTo(key));
            Assert.That(player.Pets, Has.Count.EqualTo(1));
            Assert.That(player.Coins, Is.EqualTo(600));
            Assert.That(player.PetSupplyCount(PetCare.StarterFood), Is.EqualTo(5), "one starter kit");
            Assert.That(empty?.Message, Is.EqualTo("That adoption has no ID. Try again."));
        });
    }

    [TestCase("Admin")]
    [TestCase("Moderator")]
    [TestCase("Mod")]
    [TestCase("Heckfrog")]
    [TestCase("Froggyheck")]
    public void Adopting_RefusesAStaffTitle_OrAListedWordHiddenInTheName(string name)
    {
        var player = CatWith(1000);

        var refused = Assert.Throws<DomainException>(() => player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, name, PetShop, Filter, Now));

        Assert.That(refused?.Message, Is.EqualTo(Player.UnfriendlyPetName));
    }

    [TestCase("Modesty")]
    [TestCase("Badminton")]
    public void Adopting_AllowsANameThatOnlyStartsLikeAStaffTitle(string name)
    {
        var player = CatWith(1000);

        Assert.That(player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, name, PetShop, Filter, Now).Name, Is.EqualTo(name));
    }

    [TestCase("Cassie")]
    [TestCase("Glass")]
    [TestCase("Titan")]
    [TestCase("Sussex")]
    public void Adopting_AllowsANameWithAShortListedWordInsideIt(string name)
    {
        // Short listed words are found only as whole words: inside a name they are mostly innocent.
        var filter = ChatFilter.Create([new ChatWordList(ChatFilterAction.Refuse, ["heck", "ass", "tit", "sex"])]);
        var player = CatWith(1000);

        Assert.That(player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, name, PetShop, filter, Now).Name, Is.EqualTo(name));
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
        player.PetsOnline(Now.AddDays(1), atHome: false, stale: true);
        player.SettlePets(Now.AddDays(1).AddHours(1));
        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(92, 92, 92, 92)), "online, away from home");

        // Twenty minutes more, then home for three hours: nothing more, and the twenty minutes are kept.
        player.PetsOnline(Now.AddDays(1).AddMinutes(80), atHome: true, stale: false);
        player.SettlePets(Now.AddDays(1).AddMinutes(260));
        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(92, 92, 92, 92)), "at home");

        // Out again for ten minutes: with the twenty carried, a third tick.
        player.PetsOnline(Now.AddDays(1).AddMinutes(260), atHome: false, stale: false);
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
        player.PetsOnline(Now, atHome: false, stale: true);

        // Its server stopped; the cat comes back on another tab a day later.
        player.PetsOnline(Now.AddDays(1), atHome: false, stale: true);
        player.SettlePets(Now.AddDays(1).AddMinutes(30));

        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(96, 96, 96, 96)), "only the half hour since it came back");
    }

    [Test]
    public void AReconnectThatTakesOverALiveTab_CountsTheWholeTime()
    {
        var (player, pet) = CatWithFrog();
        player.PetsOnline(Now, atHome: false, stale: true);

        // Two hours later the phone's connection drops and a new one takes the cat over before the old one closes.
        player.PetsOnline(Now.AddHours(2), atHome: false, stale: false);

        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(84, 84, 84, 84)), "four ticks: nothing lost to the reconnect");
    }

    [Test]
    public void AStaleClock_IsCountedUpToWhenThePlayerWasLastSeen_AndNoFurther()
    {
        var (player, pet) = CatWithFrog();
        player.PetsOnline(Now, atHome: false, stale: true);
        player.CareForPet(pet.Id, CareAction.Brush, Now.AddMinutes(50));

        // Its server stopped; the player comes back a day later with nothing counted past the brush.
        player.PetsOnline(Now.AddDays(1), atHome: false, stale: true);

        Assert.Multiple(() =>
        {
            Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(94, 100, 94, 100)), "one tick before the brush, none after");
            Assert.That(player.PetsSeenAt, Is.EqualTo(Now.AddDays(1)));
            Assert.That(player.PetsCarried, Is.EqualTo(TimeSpan.FromMinutes(20)), "the 20 minutes before the brush are kept");
        });
    }

    [Test]
    public void TheWalkedFrogFallsTheWalksWay_AndTheOthersTheHomesWay()
    {
        var player = CatWith(PetCare.AdoptionPrice * 2);
        var walked = player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "Pip", PetShop, Filter, Now);
        var home = player.AdoptPet(Guid.NewGuid(), FrogColour.Red, "Pop", PetShop, Filter, Now);
        player.WalkPet(walked.Id, Now);
        player.PetsOnline(Now, atHome: false, stale: true);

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
        player.PetsOnline(Now, atHome: false, stale: true);

        player.WalkPet(pet.Id, Now.AddHours(1));
        player.StopWalkingPet(Now.AddHours(2));

        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(Food: 76, Play: 92, Rest: 76, Clean: 76)), "an hour at home's rate, then an hour walked");
    }

    [Test]
    public void PetsNeverRunAway()
    {
        var (player, pet) = CatWithFrog();
        player.PetsOnline(Now, atHome: false, stale: true);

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
        player.PetsOnline(Now, atHome: false, stale: true);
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
        player.PetsOnline(Now, atHome: false, stale: true);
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
        // As in the rules copied: only care that costs nothing (a favourite food, a care station) can leave
        // every need met.
        var (player, pet) = CatWithFrog(coinsLeft: 1000);
        foreach (var food in PetCare.Foods)
        {
            player.BuyPetFood(food.Id, ten: true, PetShop);
        }

        player.BuySuperToy(pet.Colour, PetShop);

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
            Assert.That(player.Coins, Is.EqualTo(1000 - 9 * 40 - 10 * 4));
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
        player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "Pip", PetShop, Filter, Now);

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
            Assert.That(PetCare.Foods.Where(f => f.SoldSingly && f.PriceOfTen > f.Price * PetCare.PackSize), Is.Empty, "ten never cost more than ten singly");
        });
    }

    // --- Walking ---

    [Test]
    public void WalkingAFrog_IsOneAtATime_AndShowsAsAChangeOfOutfit()
    {
        var player = CatWith(PetCare.AdoptionPrice * 2);
        var first = player.AdoptPet(Guid.NewGuid(), FrogColour.Blue, "Pip", PetShop, Filter, Now);
        var second = player.AdoptPet(Guid.NewGuid(), FrogColour.Red, "Pop", PetShop, Filter, Now);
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

    // --- Care stations ---

    /// <summary>The Pet Park: its trough, slide, zip line, hydrant and hollow tree are care stations.</summary>
    private static readonly RoomDefinition PetPark = new("pet-park", "Pet Park", 24, 16, new Position(1.2, -1.8), 40)
    {
        Props =
        [
            new Prop(PropKinds.PetParkTrough, new Position(-5.6, 6.3), 1.65),
            new Prop(PropKinds.PetParkSlide, new Position(-8.2, -4.2), 3.74),
            new Prop(PropKinds.PetParkZipTower, new Position(-2.5, 1), 3.6),
            new Prop(PropKinds.PetParkHydrant, new Position(-6.6, 3.2), 0.55),
            new Prop(PropKinds.PetParkTreeHouse, new Position(5.6, 2.75), 4.68),
        ],
    };

    // A walked frog whose needs are all 60: five hours away from home before it was taken out.
    private static (Player Player, Pet Pet) CatWalkingATiredFrog()
    {
        var (player, pet) = CatWithFrog();
        player.PetsOnline(Now, atHome: false, stale: true);
        player.SettlePets(Now.AddHours(5));
        player.WalkPet(pet.Id, Now.AddHours(5));
        return (player, pet);
    }

    [TestCase(CareStation.Eat, 15, 0, 0, 0)]
    [TestCase(CareStation.Play, 0, 20, 0, 0)]
    [TestCase(CareStation.Rest, 0, 0, 50, 0)]
    [TestCase(CareStation.Clean, 0, 0, 0, 50)]
    public void ACareStation_RaisesItsOneNeed_LowersNone_AndCostsNothing(CareStation station, int food, int play, int rest, int clean)
    {
        var (player, pet) = CatWalkingATiredFrog();
        var coins = player.Coins;

        player.UseCareStation(station, PetPark, Now.AddHours(5));

        Assert.Multiple(() =>
        {
            Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(60 + food, 60 + play, Math.Min(100, 60 + rest), Math.Min(100, 60 + clean))));
            Assert.That(player.Coins, Is.EqualTo(coins));
        });
    }

    [Test]
    public void TheParksStations_AreItsTroughSlideZipLineHollowTreeAndHydrant()
    {
        Assert.Multiple(() =>
        {
            Assert.That(CareStations.Of(PropKinds.PetParkTrough), Is.EqualTo(CareStation.Eat));
            Assert.That(CareStations.Of(PropKinds.PetParkSlide), Is.EqualTo(CareStation.Play));
            Assert.That(CareStations.Of(PropKinds.PetParkZipTower), Is.EqualTo(CareStation.Play));
            Assert.That(CareStations.Of(PropKinds.PetParkTreeHouse), Is.EqualTo(CareStation.Rest));
            Assert.That(CareStations.Of(PropKinds.PetParkHydrant), Is.EqualTo(CareStation.Clean));
            Assert.That(CareStations.Of(PropKinds.PetParkBeachBall), Is.Null);
            Assert.That(PetPark.CareStations, Is.EquivalentTo(Enum.GetValues<CareStation>()));
            Assert.That(PetShop.CareStations, Is.Empty);
        });
    }

    [Test]
    public void TheHotelsStations_FloorByFloor()
    {
        static CareStation?[] Of(params string[] kinds) => [.. kinds.Select(CareStations.Of)];

        Assert.Multiple(() =>
        {
            Assert.That(Of(PropKinds.HotelSnackTable, PropKinds.HotelPetBed), Is.EqualTo(new CareStation?[] { CareStation.Eat, CareStation.Rest }), "the lobby");
            Assert.That(Of(PropKinds.HotelStepBoard, PropKinds.HotelTreadmill), Has.All.EqualTo(CareStation.Play), "the gym");
            Assert.That(Of(PropKinds.HotelGroomingChair, PropKinds.HotelGroomingRecliner), Has.All.EqualTo(CareStation.Clean), "the spa");
            Assert.That(Of(PropKinds.HotelRoofBooth, PropKinds.HotelRoofBench), Has.All.EqualTo(CareStation.Eat), "the roof's tables");
            Assert.That(
                Of(PropKinds.HotelRoofDaybed, PropKinds.HotelRoofPool, PropKinds.HotelRoofDjTable),
                Is.EqualTo(new CareStation?[] { CareStation.Rest, CareStation.Clean, CareStation.Play }), "the rest of the roof");
            Assert.That(CareStations.Of(PropKinds.HotelJuiceBar), Is.Null);
        });
    }

    [Test]
    public void ACareStation_IsForTheFrogOutOnAWalk_InARoomThatHasIt()
    {
        var (player, pet) = CatWithFrog();
        var noFrog = Assert.Throws<DomainException>(() => player.UseCareStation(CareStation.Eat, PetPark, Now));
        player.WalkPet(pet.Id, Now);
        var notHere = Assert.Throws<DomainException>(() => player.UseCareStation(CareStation.Eat, PetShop, Now));
        var nowhere = Assert.Throws<DomainException>(() => player.UseCareStation(CareStation.Eat, null, Now));
        var noStation = Assert.Throws<DomainException>(() => player.UseCareStation((CareStation)42, PetPark, Now));

        Assert.Multiple(() =>
        {
            Assert.That(noFrog?.Message, Is.EqualTo(Player.BringAFrogToTheStation));
            Assert.That(notHere?.Message, Is.EqualTo(Player.NoSuchStationHere));
            Assert.That(nowhere?.Message, Is.EqualTo(Player.NoSuchStationHere));
            Assert.That(noStation?.Message, Is.EqualTo(Player.NoSuchStationHere));
        });
    }

    [Test]
    public void CareStations_MakeACelebrationReachable()
    {
        // A nap fills rest and costs some food and play; the trough and the slide fill those again, costing nothing.
        var (player, pet) = CatWalkingATiredFrog();
        var at = Now.AddHours(5);
        player.CareForPet(pet.Id, CareAction.Bath, at);
        player.CareForPet(pet.Id, CareAction.Sleep, at);
        var celebrations = new List<bool>();
        while (pet.Food < PetNeeds.Full)
        {
            celebrations.Add(player.UseCareStation(CareStation.Eat, PetPark, at));
        }

        while (pet.Play < PetNeeds.Full)
        {
            celebrations.Add(player.UseCareStation(CareStation.Play, PetPark, at));
        }

        Assert.Multiple(() =>
        {
            Assert.That(pet.Needs, Is.EqualTo(PetNeeds.AllFull));
            Assert.That(celebrations[^1], Is.True, "the last one met every need");
            Assert.That(celebrations.SkipLast(1), Has.All.False);
        });
    }

    // --- Favourite foods ---

    [TestCase(FrogColour.Blue, "pretzel")]
    [TestCase(FrogColour.Pink, "watermelon")]
    [TestCase(FrogColour.Black, "fish-burger")]
    [TestCase(FrogColour.Green, "tacos")]
    [TestCase(FrogColour.Purple, "hummus")]
    [TestCase(FrogColour.Red, "stinky-cheese")]
    [TestCase(FrogColour.Yellow, "popcorn")]
    [TestCase(FrogColour.White, "yogurt-parfait")]
    [TestCase(FrogColour.Orange, "sock")]
    [TestCase(FrogColour.Brown, "ice-cream-sandwich")]
    public void EachColour_HasAFavouriteFood_ThatMeetsEveryNeed(FrogColour colour, string foodId)
    {
        var (player, pet) = CatWithFrog(colour: colour);
        player.PetsOnline(Now, atHome: false, stale: true);
        player.SettlePets(Now.AddHours(5));
        DigUp(player, foodId, Now.AddHours(5));

        var celebrating = player.FeedPet(pet.Id, foodId, Now.AddHours(5));

        Assert.Multiple(() =>
        {
            Assert.That(PetCare.FavouriteFoodOf(colour).Id, Is.EqualTo(foodId));
            Assert.That(pet.Needs, Is.EqualTo(PetNeeds.AllFull));
            Assert.That(celebrating, Is.True);
            Assert.That(player.PetSupplyCount(foodId), Is.Zero, "eaten");
        });
    }

    [TestCase("pretzel", 30, -5, -3, -3)]
    [TestCase("stinky-cheese", 20, -10, -2, -5)]
    [TestCase("watermelon", 50, -1, -1, -10)]
    [TestCase("sock", 40, -10, -1, -10)]
    [TestCase("tacos", 40, -5, -3, -5)]
    [TestCase("hummus", 20, -1, -5, -1)]
    [TestCase("yogurt-parfait", 10, -2, -3, -2)]
    [TestCase("fish-burger", 50, -5, -5, -10)]
    [TestCase("ice-cream-sandwich", 20, -5, -3, -1)]
    [TestCase("popcorn", 10, -3, -1, -1)]
    [TestCase("rainbow-lollipop", 20, 5, -10, -1)]
    [TestCase("chocolate-coin", 30, -20, -9, -1)]
    public void AFoundFood_ThatIsntTheFrogsFavourite_DoesWhatTheTableSays(string foodId, int food, int play, int rest, int clean)
    {
        // A green frog's favourite is tacos: fed anything else, it is a food like any other.
        var (player, pet) = CatWithFrog(colour: foodId == "tacos" ? FrogColour.Blue : FrogColour.Green);
        player.PetsOnline(Now, atHome: false, stale: true);
        player.SettlePets(Now.AddHours(5));
        DigUp(player, foodId, Now.AddHours(5));

        player.FeedPet(pet.Id, foodId, Now.AddHours(5));

        Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(Math.Min(100, 60 + food), 60 + play, 60 + rest, 60 + clean)));
    }

    [Test]
    public void FoundFoods_AreNotSoldAtTheMachine_AndStackUpToAHundred_ThenCoinsAreFoundInstead()
    {
        var (player, pet) = CatWithFrog(coinsLeft: 1000);
        player.WalkPet(pet.Id, Now);
        var refused = Assert.Throws<DomainException>(() => player.BuyPetFood("tacos", ten: true, PetShop));
        var at = Now;
        foreach (var found in PetCare.FoundFoods)
        {
            for (var i = 0; i < PetCare.MaxOfEachFood; i++)
            {
                at = at.Add(PetCare.DigCooldown);
                DigUp(player, found.Id, at);
            }
        }

        var coins = player.Coins;
        var last = player.DigWithPet(Dice(kind: 1, coins: 5), at.Add(PetCare.DigCooldown));

        Assert.Multiple(() =>
        {
            Assert.That(refused?.Message, Is.EqualTo("That isn't pet food."));
            Assert.That(PetCare.FoundFoods.Select(f => f.Id).Intersect(PetCare.Foods.Select(f => f.Id)), Is.Empty);
            Assert.That(PetCare.FoundFoods.Concat(PetCare.Foods).Select(f => f.Name), Is.Unique);
            Assert.That(PetCare.FoundFoods.Select(f => player.PetSupplyCount(f.Id)), Has.All.EqualTo(PetCare.MaxOfEachFood));
            Assert.That(last, Is.EqualTo(new PetDig(PetFind.Coins, 15, null)), "no more food can be kept: coins instead");
            Assert.That(player.Coins, Is.EqualTo(coins + 15));
            Assert.That(Enum.GetValues<FrogColour>().Select(c => PetCare.FavouriteFoodOf(c).Id), Is.Unique);
        });
    }

    // --- Digging ---

    // Dice for a dig: <lucky> out of DigLuckOutOf (below the frog's odds: any treasure may be found), then which kind (of
    // five, when lucky: coins, food, furniture, clothes, nothing), which food, and how many coins over the least.
    private static Func<int, int> Dice(int lucky = 0, int kind = 0, int food = 0, int coins = 0)
    {
        var rolled = 0;
        return n =>
        {
            if (n == PetCare.DigCoinsMost - PetCare.DigCoinsLeast + 1)
            {
                return coins;
            }

            return ++rolled switch
            {
                1 => lucky,
                2 => kind,
                _ => food,
            };
        };
    }

    // Digs up <foodId> with the walked frog (walked first if none is) at <at>.
    private static void DigUp(Player player, string foodId, DateTimeOffset at)
    {
        if (player.WalkedPet is null)
        {
            player.WalkPet(player.Pets.First().Id, at);
        }

        var diggable = PetCare.FoundFoods.Where(f => player.PetSupplyCount(f.Id) < PetCare.MaxOfEachFood).ToList();
        var found = player.DigWithPet(Dice(kind: 1, food: diggable.FindIndex(f => f.Id == foodId)), at);
        Assert.That(found.FoodId, Is.EqualTo(foodId));
    }

    [Test]
    public void Digging_FindsTenTo249Coins_PaidToTheCat()
    {
        var (player, pet) = CatWithFrog();
        player.WalkPet(pet.Id, Now);

        var least = player.DigWithPet(Dice(lucky: PetCare.DigLuckOutOf - 1, kind: 0, coins: 0), Now);
        var most = player.DigWithPet(Dice(lucky: PetCare.DigLuckOutOf - 1, kind: 0, coins: 239), Now.Add(PetCare.DigCooldown));

        Assert.Multiple(() =>
        {
            Assert.That(least, Is.EqualTo(new PetDig(PetFind.Coins, 10, null)));
            Assert.That(most, Is.EqualTo(new PetDig(PetFind.Coins, 249, null)));
            Assert.That(player.Coins, Is.EqualTo(259));
        });
    }

    [TestCase(0, 0)]
    [TestCase(2, 0)]
    [TestCase(3, 0)]
    [TestCase(4, 0)]
    [TestCase(1, 1)]
    public void Digging_OnCommand_AlwaysFindsSomething_CoinsForAnythingButFood(int kind, int unlucky)
    {
        // Lucky: coins, food, furniture, clothes or nothing; there are no furniture or clothes to find, and asked to dig, a
        // frog that would find nothing finds coins. Unlucky: coins or nothing, nothing again being coins.
        var (player, pet) = CatWithFrog();
        player.WalkPet(pet.Id, Now);

        var found = player.DigWithPet(Dice(lucky: unlucky == 1 ? PetCare.DigLuckOutOf - 1 : 0, kind: kind, coins: 40), Now);

        Assert.That(found, Is.EqualTo(new PetDig(PetFind.Coins, 50, null)));
    }

    [Test]
    public void Digging_FindsAFoundFood_OnlyWhenLucky()
    {
        var (player, pet) = CatWithFrog();
        player.WalkPet(pet.Id, Now);

        var found = player.DigWithPet(Dice(lucky: 0, kind: 1, food: 3), Now);

        Assert.Multiple(() =>
        {
            Assert.That(found, Is.EqualTo(new PetDig(PetFind.Food, 0, PetCare.FoundFoods[3].Id)));
            Assert.That(player.PetSupplyCount(PetCare.FoundFoods[3].Id), Is.EqualTo(1));
            Assert.That(player.Coins, Is.Zero);
        });
    }

    [TestCase(0, 400, 2.0 / 3)]
    [TestCase(365, 400, 1.0)]
    [TestCase(0, 0, 0.0)]
    [TestCase(365, 0, 1.0 / 3)]
    [TestCase(730, 200, 1.0)]
    public void ALuckyDig_IsLikelierForAnOlderFrog_AndOneWellCaredFor(int daysOld, int needs, double odds)
    {
        Assert.That(PetCare.DigLuck(TimeSpan.FromDays(daysOld), needs), Is.EqualTo(odds).Within(1e-9));
    }

    [Test]
    public void AFrogNeverCaredFor_AndJustAdopted_IsNeverLucky()
    {
        var (player, pet) = CatWithFrog();
        player.PetsOnline(Now, atHome: false, stale: true);
        player.SettlePets(Now.AddDays(3));
        player.WalkPet(pet.Id, Now.AddDays(3));

        // Every need at 0, three days old: odds of 0.0027, and dice of 0.003.
        var found = player.DigWithPet(Dice(lucky: 3000, kind: 1, coins: 0), Now.AddDays(3));

        Assert.That(found, Is.EqualTo(new PetDig(PetFind.Coins, 10, null)), "unlucky: coins only");
    }

    [Test]
    public void Digging_IsForTheWalkedFrog_OnceEveryTwoMinutes()
    {
        var (player, pet) = CatWithFrog();
        var noFrog = Assert.Throws<DomainException>(() => player.DigWithPet(Dice(), Now));
        player.WalkPet(pet.Id, Now);
        player.DigWithPet(Dice(), Now);
        var soon = Assert.Throws<DomainException>(() => player.DigWithPet(Dice(), Now.Add(PetCare.DigCooldown).AddSeconds(-1)));
        var coins = player.Coins;
        player.DigWithPet(Dice(), Now.Add(PetCare.DigCooldown));

        Assert.Multiple(() =>
        {
            Assert.That(PetCare.DigCooldown, Is.EqualTo(TimeSpan.FromSeconds(119)));
            Assert.That(noFrog?.Message, Is.EqualTo(Player.NoFrogToDig));
            Assert.That(soon?.Message, Is.EqualTo("Ribbit is tired of digging. Ask again in a moment."));
            Assert.That(player.Coins, Is.EqualTo(coins + 10), "paid once the two minutes were up");
            Assert.That(player.PetDugAt, Is.EqualTo(Now.Add(PetCare.DigCooldown)));
        });
    }

    // --- Super toys ---

    [Test]
    public void EachColour_HasASuperToy_OfItsOwn_ForTwoHundredCoins()
    {
        Assert.Multiple(() =>
        {
            Assert.That(PetCare.SuperToyPrice, Is.EqualTo(200));
            Assert.That(Enum.GetValues<FrogColour>().Select(c => PetCare.SuperToyOf(c).Id), Is.Unique);
            Assert.That(Enum.GetValues<FrogColour>().Select(c => PetCare.SuperToyOf(c).Name), Is.Unique);
            Assert.That(Enum.GetValues<FrogColour>().Select(c => PetCare.SuperToyOf(c).Id)
                .Intersect(Enum.GetValues<FrogColour>().Select(c => PetCare.ToyOf(c).Id)), Is.Empty);
        });
    }

    [Test]
    public void ASuperToy_IsBoughtOnce_AtThePetShopsMachine()
    {
        var player = CatWith(PetCare.SuperToyPrice * 2 + 50);
        var toy = PetCare.SuperToyOf(FrogColour.Purple);

        player.BuySuperToy(FrogColour.Purple, PetShop);
        var twice = Assert.Throws<DomainException>(() => player.BuySuperToy(FrogColour.Purple, PetShop));
        var elsewhere = Assert.Throws<DomainException>(() => player.BuySuperToy(FrogColour.Red, Elsewhere));
        var noColour = Assert.Throws<DomainException>(() => player.BuySuperToy((FrogColour)42, PetShop));
        player.BuySuperToy(FrogColour.Red, PetShop);
        var poor = Assert.Throws<DomainException>(() => player.BuySuperToy(FrogColour.Blue, PetShop));

        Assert.Multiple(() =>
        {
            Assert.That(player.PetSupplyCount(toy.Id), Is.EqualTo(1));
            Assert.That(twice?.Message, Is.EqualTo($"You have the {toy.Name} already."));
            Assert.That(elsewhere?.Message, Is.EqualTo(Player.BuyToysAtThePetShop));
            Assert.That(noColour?.Message, Is.EqualTo("There is no frog of that colour."));
            Assert.That(poor?.Message, Is.EqualTo("That costs 200 coins. You have 50."));
            Assert.That(player.Coins, Is.EqualTo(50));
        });
    }

    [Test]
    public void PlayingWithItsSuperToy_DoesWhatTheTableSays_AndKeepsTheToy()
    {
        var (player, pet) = CatWithFrog(coinsLeft: PetCare.SuperToyPrice, colour: FrogColour.Pink);
        player.PetsOnline(Now, atHome: false, stale: true);
        player.SettlePets(Now.AddHours(5));
        var none = Assert.Throws<DomainException>(() => player.CareForPet(pet.Id, CareAction.SuperPlay, Now.AddHours(5)));
        player.BuySuperToy(FrogColour.Pink, PetShop);

        player.CareForPet(pet.Id, CareAction.SuperPlay, Now.AddHours(5));

        Assert.Multiple(() =>
        {
            Assert.That(none?.Message, Is.EqualTo($"Ribbit has no {PetCare.SuperToyOf(FrogColour.Pink).Name} to play with."));
            Assert.That(pet.Needs, Is.EqualTo(new PetNeeds(Food: 55, Play: 100, Rest: 55, Clean: 50)));
            Assert.That(player.PetSupplyCount(PetCare.SuperToyOf(FrogColour.Pink).Id), Is.EqualTo(1));
        });
    }

    [Test]
    public void AFrogPlaysOnlyWithItsOwnColoursSuperToy()
    {
        var (player, pet) = CatWithFrog(coinsLeft: PetCare.SuperToyPrice, colour: FrogColour.Pink);
        player.BuySuperToy(FrogColour.Red, PetShop);

        var refused = Assert.Throws<DomainException>(() => player.CareForPet(pet.Id, CareAction.SuperPlay, Now));

        Assert.That(refused?.Message, Is.EqualTo($"Ribbit has no {PetCare.SuperToyOf(FrogColour.Pink).Name} to play with."));
    }

    // --- Hats ---

    [Test]
    public void TheMachineSellsEightHats_ForTwoHundredCoinsEach()
    {
        Assert.Multiple(() =>
        {
            Assert.That(PetCare.HatPrice, Is.EqualTo(200));
            Assert.That(PetCare.Hats.Select(h => h.Name), Is.EqualTo(new[]
            {
                "Party hat", "Top hat", "Crown", "Flower", "Beanie", "Cowboy hat", "Pirate hat", "Headphones",
            }));
            Assert.That(PetCare.Hats.Select(h => h.Id), Is.Unique);
            Assert.That(PetCare.Hats.All(h => h.Id.StartsWith("frog-hat-", StringComparison.Ordinal)), Is.True);
        });
    }

    [Test]
    public void AHatIsBoughtOnce_AtThePetShopsMachine()
    {
        var player = CatWith(PetCare.HatPrice * 2 + 50);

        player.BuyPetHat("frog-hat-crown", PetShop);
        var twice = Assert.Throws<DomainException>(() => player.BuyPetHat("frog-hat-crown", PetShop));
        var elsewhere = Assert.Throws<DomainException>(() => player.BuyPetHat("frog-hat-top", Elsewhere));
        var unknown = Assert.Throws<DomainException>(() => player.BuyPetHat("sombrero", PetShop));
        player.BuyPetHat("frog-hat-top", PetShop);
        var poor = Assert.Throws<DomainException>(() => player.BuyPetHat("frog-hat-beanie", PetShop));

        Assert.Multiple(() =>
        {
            Assert.That(player.PetSupplyCount("frog-hat-crown"), Is.EqualTo(1));
            Assert.That(twice?.Message, Is.EqualTo("You have the Crown already."));
            Assert.That(elsewhere?.Message, Is.EqualTo(Player.BuyHatsAtThePetShop));
            Assert.That(unknown?.Message, Is.EqualTo("That isn't a frog hat."));
            Assert.That(poor?.Message, Is.EqualTo("That costs 200 coins. You have 50."));
            Assert.That(player.Coins, Is.EqualTo(50));
        });
    }

    [Test]
    public void AFrogWearsAHatThePlayerHas_OneAtATime_AndAnyOfTheirFrogsMayWearTheSameOne()
    {
        var player = CatWith(PetCare.AdoptionPrice * 2 + PetCare.HatPrice);
        var pip = player.AdoptPet(Guid.NewGuid(), FrogColour.Green, "Pip", PetShop, Filter, Now);
        var pop = player.AdoptPet(Guid.NewGuid(), FrogColour.Pink, "Pop", PetShop, Filter, Now);
        var none = Assert.Throws<DomainException>(() => player.PutHatOnPet(pip.Id, "frog-hat-crown"));
        player.BuyPetHat("frog-hat-crown", PetShop);

        player.PutHatOnPet(pip.Id, "frog-hat-crown");
        player.PutHatOnPet(pop.Id, "frog-hat-crown");
        player.PutHatOnPet(pop.Id, null);

        Assert.Multiple(() =>
        {
            Assert.That(none?.Message, Is.EqualTo("You don't have the Crown."));
            Assert.That(pip.Hat, Is.EqualTo("frog-hat-crown"));
            Assert.That(pop.Hat, Is.Null, "taken off");
            Assert.That(player.PetSupplyCount("frog-hat-crown"), Is.EqualTo(1), "wearing it uses nothing up");
        });
    }

    [Test]
    public void AHatOnTheWalkedFrog_IsAChangeOfOutfit_SoTheRoomSeesIt()
    {
        var player = CatWith(PetCare.AdoptionPrice + PetCare.HatPrice);
        var pip = player.AdoptPet(Guid.NewGuid(), FrogColour.Green, "Pip", PetShop, Filter, Now);
        player.BuyPetHat("frog-hat-pirate", PetShop);
        player.WalkPet(pip.Id, Now);
        var before = player.OutfitVersion;

        player.PutHatOnPet(pip.Id, "frog-hat-pirate");

        Assert.Multiple(() =>
        {
            Assert.That(player.OutfitVersion, Is.EqualTo(before + 1));
            Assert.That(PetTag.Of(player), Is.EqualTo(new PetTag(pip.Id, FrogColour.Green, "Pip", "frog-hat-pirate")));
        });
    }

    [Test]
    public void LettingAFrogGo_TakesItAway_WithNoCoinsBack_AndKeepsItsHatToysAndFood()
    {
        var player = CatWith(PetCare.AdoptionPrice + PetCare.HatPrice);
        var pip = player.AdoptPet(Guid.NewGuid(), FrogColour.Green, "Pip", PetShop, Filter, Now);
        player.BuyPetHat("frog-hat-crown", PetShop);
        player.PutHatOnPet(pip.Id, "frog-hat-crown");

        var gone = player.LetPetGo(pip.Id, Now);

        Assert.Multiple(() =>
        {
            Assert.That(gone, Is.SameAs(pip));
            Assert.That(player.Pets, Is.Empty);
            Assert.That(player.Coins, Is.Zero, "nothing is paid back");
            Assert.That(player.PetSupplyCount("frog-hat-crown"), Is.EqualTo(1), "its hat stays the player's");
            Assert.That(player.PetSupplyCount("toy-unicycle"), Is.EqualTo(1), "its toy too");
            Assert.That(player.PetSupplyCount(PetCare.StarterFood), Is.EqualTo(PetCare.StarterFoodCount), "and the food");
        });
    }

    [Test]
    public void LettingTheWalkedFrogGo_EndsTheWalk_AsAChangeOfOutfit()
    {
        var (player, pip) = CatWithFrog();
        player.WalkPet(pip.Id, Now);
        var before = player.OutfitVersion;

        player.LetPetGo(pip.Id, Now);

        Assert.Multiple(() =>
        {
            Assert.That(player.WalkingPetId, Is.Null);
            Assert.That(player.OutfitVersion, Is.EqualTo(before + 1));
            Assert.That(PetTag.Of(player), Is.Null);
        });
    }

    [Test]
    public void LettingGo_IsOnlyForTheOwnersOwnFrog_AndCountsTheTimeBeforeFirst()
    {
        var (player, pip) = CatWithFrog();
        var (other, _) = CatWithFrog();
        player.PetsOnline(Now, atHome: false, stale: false);

        var refused = Assert.Throws<DomainException>(() => other.LetPetGo(pip.Id, Now));
        player.LetPetGo(pip.Id, Now + PetCare.Tick);

        Assert.Multiple(() =>
        {
            Assert.That(refused?.Message, Is.EqualTo("That isn't one of your pets."));
            Assert.That(player.PetsCountedFrom, Is.EqualTo(Now + PetCare.Tick), "the clock was moved on to now");
        });
    }

    [Test]
    public void LettingAFrogAtHomeGo_IsAChangeOfOutfitToo_SoAWalkDecidedOnItMeanwhileIsDecidedAgain()
    {
        var (player, pip) = CatWithFrog();
        var before = player.OutfitVersion;

        player.LetPetGo(pip.Id, Now);

        Assert.That(player.OutfitVersion, Is.EqualTo(before + 1));
    }
}
