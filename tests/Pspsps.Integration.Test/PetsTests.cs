using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Time.Testing;
using NSubstitute;
using Pspsps.Application.Abstractions;
using Pspsps.Application.Pets;
using Pspsps.Application.Players;
using Pspsps.Application.Rooms;
using Pspsps.Domain;
using Pspsps.Domain.Pets;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using static Pspsps.Integration.Test.PlayerServiceTests;

namespace Pspsps.Integration.Test;

/// <summary>Pet frogs against PostgreSQL: adopted once, cared for, fed, walked, and their needs falling, all saved.</summary>
public sealed class PetsTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 25, 12, 0, 0, TimeSpan.Zero);

    private static GameFactory Game => PostgresFixture.Game;

    /// <summary>A library with the Pet Shop in it, its adoption stand and its food machine.</summary>
    private static IRoomLibrary Rooms()
    {
        var shop = new RoomDefinition("pet-shop", "Pet Shop", 14, 10, new Position(0, 0.6), 40)
        {
            Props =
            [
                new Prop(PropKinds.PetShopAdoptStand, new Position(-4.6, 2.7), 0.8),
                new Prop(PropKinds.PetShopFoodMachine, new Position(5.5, 2.28), 0.7),
            ],
        };
        var park = new RoomDefinition("pet-park", "Pet Park", 24, 16, new Position(1.2, -1.8), 40)
        {
            Props = [new Prop(PropKinds.PetParkTrough, new Position(-5.6, 6.3), 1.65)],
        };
        var rooms = Substitute.For<IRoomLibrary>();
        rooms.Find("pet-shop").Returns(shop);
        rooms.Find("pet-park").Returns(park);
        return rooms;
    }

    private static PetService Pets(FakeTimeProvider time, IApplicationDbContext? db = null) =>
        new(db ?? Game.Get<IApplicationDbContext>(), Rooms(), Game.Get<IChatFilterProvider>(), time);

    private static async Task<Guid> CatWithCoinsAsync(int coins)
    {
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        await GiveCoinsAsync(guest.Id, coins);
        return guest.Id;
    }

    [Test]
    public async Task Adopting_IsSaved_WithTheStarterKit_AndCostsTheCoins()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(450);

        var adopted = await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Yellow, "sunny", CancellationToken.None);
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(adopted.Wardrobe.Coins, Is.EqualTo(50));
            Assert.That(saved.Wardrobe.Coins, Is.EqualTo(50));
            Assert.That(saved.Pets.Select(p => (p.Colour, p.Name, p.Needs)), Is.EqualTo(new[] { (FrogColour.Yellow, "Sunny", PetNeeds.AllFull) }));
            Assert.That(saved.Supplies, Is.EquivalentTo(new Dictionary<string, int> { ["fly-crisps"] = 5, ["apple"] = 1, ["toy-paintbrush"] = 1 }));
            Assert.That(saved.Walking, Is.Null);
        });
    }

    [Test]
    public async Task TwoAdoptionsAtOnce_PayOnce_AndMakeOneFrog()
    {
        // 400 coins; another tab adopts just before this adoption saves: both read 400.
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(400);
        await using var db = RacingContext(ct => Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Blue, "First", ct));

        var refused = await Assert.ThrowsAsync<DomainException>(() =>
            Pets(time, db).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Red, "Second", CancellationToken.None));
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(refused!.Message, Is.EqualTo("Adopting a frog costs 400 coins. You have 0."), "decided again on the coins left");
            Assert.That(saved.Pets.Select(p => p.Name), Is.EqualTo(new[] { "First" }));
            Assert.That(saved.Wardrobe.Coins, Is.Zero);
        });
    }

    [Test]
    public async Task TheSameAdoptionTwiceAtOnce_IsOneFrog_PaidOnce()
    {
        // A double tap: the same adoption (its key) arrives twice, the second just before the first saves.
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(1000);
        var key = Guid.NewGuid();
        await using var db = RacingContext(ct => Pets(time).AdoptAsync(cat, key, "pet-shop", FrogColour.Blue, "Pip", ct));

        var second = await Pets(time, db).AdoptAsync(cat, key, "pet-shop", FrogColour.Blue, "Pip", CancellationToken.None);
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(second.Pets.Select(p => p.Id), Is.EqualTo(new[] { key }));
            Assert.That(saved.Pets.Select(p => p.Id), Is.EqualTo(new[] { key }));
            Assert.That(saved.Wardrobe.Coins, Is.EqualTo(600));
            Assert.That(saved.Supplies[PetCare.StarterFood], Is.EqualTo(5), "one starter kit");
        });
    }

    [Test]
    public async Task TwoActsOfCareAtOnce_AreBothKept()
    {
        // A brush in one tab saves just before a nap in another, both decided on the same needs: neither is lost.
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(400);
        var pet = (await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None)).Pets.Single();
        await using var db = RacingContext(ct => Pets(time).CareAsync(cat, pet.Id, CareAction.Brush, ct));

        await Pets(time, db).CareAsync(cat, pet.Id, CareAction.Sleep, CancellationToken.None);
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);

        Assert.That(saved.Pets.Single().Needs, Is.EqualTo(new PetNeeds(Food: 93, Play: 90, Rest: 100, Clean: 100)), "a brush, then a nap");
    }

    [Test]
    public async Task AnAdoptionWhoseKeyIsAnotherCatsFrog_IsRefused_AndPaysNothing()
    {
        var time = new FakeTimeProvider(Start);
        var owner = await CatWithCoinsAsync(400);
        var theirs = (await Pets(time).AdoptAsync(owner, Guid.NewGuid(), "pet-shop", FrogColour.Blue, "Pip", CancellationToken.None)).Pets.Single();
        var cat = await CatWithCoinsAsync(400);

        var refused = await Assert.ThrowsAsync<DomainException>(() =>
            Pets(time).AdoptAsync(cat, theirs.Id, "pet-shop", FrogColour.Red, "Pop", CancellationToken.None));
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(refused!.Message, Is.EqualTo(PetService.KeyTaken));
            Assert.That(saved.Pets, Is.Empty);
            Assert.That(saved.Wardrobe.Coins, Is.EqualTo(400));
        });
    }

    [Test]
    public async Task CareRacingTheClock_KeepsBoth()
    {
        // An hour out in the world; the clock counts it (two ticks) just before a nap saves, decided on the needs before.
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(400);
        var pet = (await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None)).Pets.Single();
        await Pets(time).OnlineAsync(cat, atHome: false, stale: true, CancellationToken.None);
        time.Advance(TimeSpan.FromHours(1));
        await using var db = RacingContext(ct => Pets(time).GetAsync(cat, ct));

        await Pets(time, db).CareAsync(cat, pet.Id, CareAction.Sleep, CancellationToken.None);
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);

        Assert.That(saved.Pets.Single().Needs, Is.EqualTo(new PetNeeds(Food: 87, Play: 82, Rest: 100, Clean: 92)), "two ticks, then the nap");
    }

    [Test]
    public async Task CareThatClashesEveryTime_GivesUpAfterTheAttempts_ChangingNothing()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(400);
        var pet = (await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None)).Pets.Single();
        // Another tab brushes the frog just before each of this tab's saves.
        await using var db = RacingContext(ct => Pets(time).CareAsync(cat, pet.Id, CareAction.Brush, ct), times: PetService.Attempts);

        var refused = await Assert.ThrowsAsync<DomainException>(() => Pets(time, db).CareAsync(cat, pet.Id, CareAction.Bath, CancellationToken.None));
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(refused!.Message, Is.EqualTo("That changed just now. Try again."));
            Assert.That(saved.Pets.Single().Needs, Is.EqualTo(new PetNeeds(Food: 90, Play: 100, Rest: 90, Clean: 100)), "five brushes, no bath");
        });
    }

    [Test]
    public async Task Walking_IsSaved_AndTheRoomsSeeItInThePlayersProfile()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(400);
        var pet = (await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None)).Pets.Single();

        var walking = await Pets(time).WalkAsync(cat, pet.Id, CancellationToken.None);
        var profile = await Game.Get<IPlayerService>().FindAsync(cat, CancellationToken.None);
        await Pets(time).StopWalkingAsync(cat, CancellationToken.None);
        var after = await Game.Get<IPlayerService>().FindAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(walking.Wardrobe.Pet, Is.EqualTo(new PetTag(pet.Id, FrogColour.Green, "Pip")));
            Assert.That(profile!.Pet, Is.EqualTo(new PetTag(pet.Id, FrogColour.Green, "Pip")), "what a room is told when the cat arrives");
            Assert.That(after!.Pet, Is.Null);
            Assert.That(after.OutfitVersion, Is.EqualTo(profile.OutfitVersion + 1));
        });
    }

    [Test]
    public async Task AFrogMovedToTheBackyard_IsSaved_AndTheHomeNoLongerShowsIt()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(800);
        var pip = (await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None)).Pets.Single();
        await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Red, "Pop", CancellationToken.None);

        var moved = await Pets(time).MoveAsync(cat, pip.Id, toBackyard: true, CancellationToken.None);
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);
        var home = await Pets(time).AtHomeAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(moved.Pets.Single(p => p.Id == pip.Id).InBackyard, Is.True);
            Assert.That(saved.Pets.Single(p => p.Id == pip.Id).InBackyard, Is.True);
            Assert.That(saved.Pets.Single(p => p.Id != pip.Id).InBackyard, Is.False);
            Assert.That(home.Select(p => p.Name), Is.EqualTo(new[] { "Pop" }));
        });
    }

    [Test]
    public async Task AFrogLetGo_IsGoneForGood_TheWalkEnded_AndItsFoodAndToyKept()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(800);
        var pip = (await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None)).Pets.Single();
        await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Red, "Pop", CancellationToken.None);
        await Pets(time).WalkAsync(cat, pip.Id, CancellationToken.None);

        var after = await Pets(time).LetGoAsync(cat, pip.Id, CancellationToken.None);
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);
        var profile = await Game.Get<IPlayerService>().FindAsync(cat, CancellationToken.None);
        var again = await Assert.ThrowsAsync<DomainException>(() => Pets(time).LetGoAsync(cat, pip.Id, CancellationToken.None));

        Assert.Multiple(() =>
        {
            Assert.That(after.WalkEnded, Is.True);
            Assert.That(saved.Pets.Select(p => p.Name), Is.EqualTo(new[] { "Pop" }));
            Assert.That(saved.Walking, Is.Null);
            Assert.That(saved.Supplies["toy-unicycle"], Is.EqualTo(1));
            Assert.That(saved.Wardrobe.Coins, Is.Zero, "nothing paid back");
            Assert.That(profile!.Pet, Is.Null, "what a room is told when the cat arrives");
            Assert.That(again?.Message, Is.EqualTo("That isn't one of your pets."));
        });
    }

    [Test]
    public async Task AFrogWalkedInOneTab_WhileAnotherLetsItGo_IsNotWalked_AndNoFrogIsLeftAtTheCatsSide()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(400);
        var pip = (await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None)).Pets.Single();
        // Tab B lets Pip go just before tab A's walk, decided on Pip still there, is saved.
        await using var db = RacingContext(ct => Pets(time).LetGoAsync(cat, pip.Id, ct));

        var walk = await Assert.ThrowsAsync<DomainException>(() => Pets(time, db).WalkAsync(cat, pip.Id, CancellationToken.None));
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);
        var profile = await Game.Get<IPlayerService>().FindAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(walk?.Message, Is.EqualTo("That isn't one of your pets."));
            Assert.That(saved.Pets, Is.Empty);
            Assert.That(saved.Walking, Is.Null);
            Assert.That(profile!.Pet, Is.Null, "no ghost frog beside the cat");
        });
    }

    [Test]
    public async Task FrogFurnitureBought_AtThePetShop_IsSaved_AndCostsItsPrice()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(600);

        var bought = await Pets(time).BuyFurnitureAsync(cat, "pet-shop", PropKinds.FrogBed, CancellationToken.None);
        await Pets(time).BuyFurnitureAsync(cat, "pet-shop", PropKinds.FrogWaterDish, CancellationToken.None);
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);
        var elsewhere = await Assert.ThrowsAsync<DomainException>(() => Pets(time).BuyFurnitureAsync(cat, "pet-park", PropKinds.FrogBed, CancellationToken.None));

        Assert.Multiple(() =>
        {
            Assert.That(bought.Furniture, Is.EqualTo(new Dictionary<string, int> { [PropKinds.FrogBed] = 1 }));
            Assert.That(saved.Furniture, Is.EqualTo(new Dictionary<string, int> { [PropKinds.FrogBed] = 1, [PropKinds.FrogWaterDish] = 1 }));
            Assert.That(saved.Wardrobe.Coins, Is.EqualTo(600 - 250 - 50));
            Assert.That(elsewhere?.Message, Is.EqualTo("Frog furniture comes from the machine in the Pet Shop."));
        });
    }

    [Test]
    public async Task AHatBought_AndWornByTheWalkedFrog_IsSaved_AndTheRoomsSeeIt()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(400 + PetCare.HatPrice);
        var pet = (await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None)).Pets.Single();
        await Pets(time).WalkAsync(cat, pet.Id, CancellationToken.None);

        await Pets(time).BuyHatAsync(cat, "pet-shop", "frog-hat-cowboy", CancellationToken.None);
        var worn = await Pets(time).PutHatOnAsync(cat, pet.Id, "frog-hat-cowboy", CancellationToken.None);
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);
        var profile = await Game.Get<IPlayerService>().FindAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(worn.Wardrobe.Pet?.Hat, Is.EqualTo("frog-hat-cowboy"));
            Assert.That(saved.Pets.Single().Hat, Is.EqualTo("frog-hat-cowboy"));
            Assert.That(saved.Supplies["frog-hat-cowboy"], Is.EqualTo(1));
            Assert.That(profile!.Pet?.Hat, Is.EqualTo("frog-hat-cowboy"), "what a room is told when the cat arrives");
        });
    }

    [Test]
    public async Task CareAndFood_AreSaved()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(450);
        var pet = (await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None)).Pets.Single();

        await Pets(time).CareAsync(cat, pet.Id, CareAction.Sleep, CancellationToken.None);
        await Pets(time).BuyFoodAsync(cat, "pet-shop", "cookie", ten: false, CancellationToken.None);
        await Pets(time).FeedAsync(cat, pet.Id, "apple", CancellationToken.None);
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(saved.Pets.Single().Needs, Is.EqualTo(new PetNeeds(Food: 100, Play: 85, Rest: 95, Clean: 100)));
            Assert.That(saved.Supplies.ContainsKey("apple"), Is.False, "the only apple was eaten");
            Assert.That(saved.Supplies["cookie"], Is.EqualTo(1));
            Assert.That(saved.Wardrobe.Coins, Is.EqualTo(40));
        });
    }

    [Test]
    public async Task ACareStation_IsSaved_ForTheWalkedFrog_InTheRoomThatHasIt()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(400);
        var pet = (await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None)).Pets.Single();
        await Pets(time).CareAsync(cat, pet.Id, CareAction.Sleep, CancellationToken.None);
        await Pets(time).WalkAsync(cat, pet.Id, CancellationToken.None);

        var refused = await Assert.ThrowsAsync<DomainException>(() => Pets(time).UseStationAsync(cat, "pet-shop", CareStation.Eat, CancellationToken.None));
        var fed = await Pets(time).UseStationAsync(cat, "pet-park", CareStation.Eat, CancellationToken.None);
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(refused?.Message, Is.EqualTo(Player.NoSuchStationHere));
            Assert.That(fed.Celebrating, Is.False);
            Assert.That(saved.Pets.Single().Needs, Is.EqualTo(new PetNeeds(Food: 100, Play: 90, Rest: 100, Clean: 100)));
            Assert.That(saved.Wardrobe.Coins, Is.Zero, "free");
        });
    }

    [Test]
    public async Task ADig_IsSaved_ItsCoinsPaid_AndTheNextWaitsTwoMinutes()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(400);
        var pet = (await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None)).Pets.Single();
        await Pets(time).WalkAsync(cat, pet.Id, CancellationToken.None);
        // Unlucky, then 90 coins over the least.
        var dice = new PetService(Game.Get<IApplicationDbContext>(), Rooms(), Game.Get<IChatFilterProvider>(), time,
            n => n == PetCare.DigLuckOutOf ? n - 1 : 90);

        var dug = await dice.DigAsync(cat, CancellationToken.None);
        var again = await Assert.ThrowsAsync<DomainException>(() => Pets(time).DigAsync(cat, CancellationToken.None));
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(dug.Dug, Is.EqualTo(new PetDig(PetFind.Coins, 100, null)));
            Assert.That(saved.Wardrobe.Coins, Is.EqualTo(100));
            Assert.That(again?.Message, Is.EqualTo("Pip is tired of digging. Ask again in a moment."));
        });
    }

    [Test]
    public async Task ADigFromTwoTabsAtOnce_FindsOneThing_TheOtherTabToldToWait()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(400);
        var pet = (await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None)).Pets.Single();
        await Pets(time).WalkAsync(cat, pet.Id, CancellationToken.None);
        // The other tab's frog is lucky and finds food; this tab's would find coins.
        var lucky = new PetService(Game.Get<IApplicationDbContext>(), Rooms(), Game.Get<IChatFilterProvider>(), time, n => n == 5 ? 1 : 0);
        await using var db = RacingContext(ct => lucky.DigAsync(cat, ct));
        var unlucky = new PetService(db, Rooms(), Game.Get<IChatFilterProvider>(), time, n => n == PetCare.DigLuckOutOf ? n - 1 : 90);

        var refused = await Assert.ThrowsAsync<DomainException>(() => unlucky.DigAsync(cat, CancellationToken.None));
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(refused?.Message, Is.EqualTo("Pip is tired of digging. Ask again in a moment."));
            Assert.That(saved.Wardrobe.Coins, Is.Zero, "no coins from the second dig");
            Assert.That(saved.Supplies.Keys.Count(id => PetCare.FoundFoods.Any(f => f.Id == id)), Is.EqualTo(1), "the food the first dig found");
        });
    }

    [Test]
    public async Task TheLastAppleFedFromTwoTabsAtOnce_IsEatenOnce()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(400);
        var pet = (await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None)).Pets.Single();
        await Pets(time).CareAsync(cat, pet.Id, CareAction.Bath, CancellationToken.None);
        await using var db = RacingContext(ct => Pets(time).FeedAsync(cat, pet.Id, "apple", ct));

        var refused = await Assert.ThrowsAsync<DomainException>(() => Pets(time, db).FeedAsync(cat, pet.Id, "apple", CancellationToken.None));
        var saved = await Pets(time).GetAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(refused!.Message, Is.EqualTo("You have no Apple left. The Pet Shop's machine sells more."));
            Assert.That(saved.Pets.Single().Needs.Rest, Is.EqualTo(90), "a bath (-5), then one apple (-5), not two");
        });
    }

    [Test]
    public async Task NeedsFall_ByTheOnlineTimeAwayFromHome_CountedAcrossReads()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(400);
        await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None);

        await Pets(time).OnlineAsync(cat, atHome: false, stale: true, CancellationToken.None);
        time.Advance(TimeSpan.FromMinutes(70));
        var online = await Pets(time).GetAsync(cat, CancellationToken.None);
        time.Advance(TimeSpan.FromMinutes(20));
        await Pets(time).OfflineAsync(cat, CancellationToken.None);
        time.Advance(TimeSpan.FromDays(3));
        var offline = await Pets(time).GetAsync(cat, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(online.Pets.Single().Needs, Is.EqualTo(new PetNeeds(92, 92, 92, 92)), "two ticks; ten minutes carried");
            Assert.That(offline.Pets.Single().Needs, Is.EqualTo(new PetNeeds(88, 88, 88, 88)), "the ten and the twenty made a third");
        });
    }

    [Test]
    public async Task APlayerWithoutPets_HasNoClockToMove()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(10);

        await Pets(time).OnlineAsync(cat, atHome: false, stale: true, CancellationToken.None);
        var player = await Game.Get<IApplicationDbContext>().Players.AsNoTracking().SingleAsync(p => p.Id == cat);

        Assert.That(player.PetsCountedFrom, Is.Null);
    }

    [Test]
    public async Task TheHome_ShowsItsFrogs_ButNotTheOneOnAWalk()
    {
        var time = new FakeTimeProvider(Start);
        var cat = await CatWithCoinsAsync(800);
        var first = (await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Green, "Pip", CancellationToken.None)).Pets.Single();
        time.Advance(TimeSpan.FromMinutes(1));
        var both = await Pets(time).AdoptAsync(cat, Guid.NewGuid(), "pet-shop", FrogColour.Pink, "Pop", CancellationToken.None);
        var second = both.Pets.Single(p => p.Id != first.Id);
        await Pets(time).WalkAsync(cat, first.Id, CancellationToken.None);

        var home = await Pets(time).AtHomeAsync(cat, CancellationToken.None);
        var nobody = await Pets(time).AtHomeAsync(Guid.NewGuid(), CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(home, Is.EqualTo(new[] { new PetTag(second.Id, FrogColour.Pink, "Pop") }));
            Assert.That(nobody, Is.Empty);
        });
    }
}
