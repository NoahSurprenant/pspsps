using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Pspsps.Application.Abstractions;
using Pspsps.Application.Moderation;
using Pspsps.Application.Players;
using Pspsps.Application.Shop;
using Pspsps.Domain;
using Pspsps.Domain.Dojo;
using Pspsps.Domain.Players;
using Pspsps.Domain.Shop;
using Pspsps.Infrastructure.Persistence;

namespace Pspsps.Integration.Test;

public sealed class PlayerServiceTests
{
    private static GameFactory Game => PostgresFixture.Game;

    [Test]
    public async Task SignInWithLogin_CreatesThePlayerOnceAndFindsThemAfter()
    {
        var first = await Game.Get<IPlayerService>()
            .SignInWithLoginAsync(LoginProvider.Discord, "1001", "Mr. Whiskers!", CancellationToken.None);
        var second = await Game.Get<IPlayerService>()
            .SignInWithLoginAsync(LoginProvider.Discord, "1001", "renamed on discord", CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(first.DisplayName, Is.EqualTo("Mr Whiskers"));
            Assert.That(first.IsGuest, Is.False);
            Assert.That(second.Id, Is.EqualTo(first.Id));
            Assert.That(second.DisplayName, Is.EqualTo("Mr Whiskers"));
        });
    }

    // Review of #268: one new cat in four was born calico or tuxedo, coats that are bought. It was not the cat's own:
    // the fur choice had no button for it, and once changed it could not be put back on.
    [Test]
    public async Task NewCats_AreBornInAPlainCoat_NeverOneThatIsBought()
    {
        var furs = new List<FurColor>();
        for (var i = 0; i < 40; i++)
        {
            furs.Add((await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None)).FurColor);
        }

        furs.Add((await Game.Get<IPlayerService>().SignInWithLoginAsync(LoginProvider.Discord, "born-plain", "Plain", CancellationToken.None)).FurColor);

        Assert.That(furs, Is.All.Matches<FurColor>(fur => ShopCatalog.PlainFurs.Contains(fur)));
        Assert.That(ShopCatalog.PlainFurs, Is.EquivalentTo(new[] { FurColor.Orange, FurColor.Black, FurColor.White, FurColor.Grey, FurColor.Cream, FurColor.Brown }));
    }

    [Test]
    public async Task SignInWithLogin_TheSameKeyFromAnotherProviderIsAnotherPlayer()
    {
        var discord = await Game.Get<IPlayerService>()
            .SignInWithLoginAsync(LoginProvider.Discord, "2002", "Tom", CancellationToken.None);
        var google = await Game.Get<IPlayerService>()
            .SignInWithLoginAsync(LoginProvider.Google, "2002", "Tom", CancellationToken.None);

        Assert.That(google.Id, Is.Not.EqualTo(discord.Id));
    }

    [Test]
    public async Task CreateGuest_IsSavedWithAGeneratedName()
    {
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        var found = await Game.Get<IPlayerService>().FindAsync(guest.Id, CancellationToken.None);

        Assert.That(guest.IsGuest, Is.True);
        Assert.That(guest.DisplayName, Does.Match(@"^Kitty \d{4}$"));
        Assert.That(found, Is.EqualTo(guest));
    }

    [Test]
    public async Task LinkLogin_KeepsTheGuestsIdAndCoinsAndMakesThemAnAccount()
    {
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        await GiveCoinsAsync(guest.Id, 40);
        var key = NewKey();

        var linked = await Game.Get<IPlayerService>()
            .LinkLoginAsync(guest.Id, LoginProvider.Google, key, CancellationToken.None);
        var signedIn = await Game.Get<IPlayerService>()
            .SignInWithLoginAsync(LoginProvider.Google, key, "Someone Else", CancellationToken.None);
        var found = await Game.Get<IPlayerService>().FindAsync(guest.Id, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(linked, Is.EqualTo(LinkLoginOutcome.Linked));
            Assert.That(found, Is.EqualTo(guest with { Coins = 40, IsGuest = false }));
            // Signing in with the login from anywhere now finds the same cat.
            Assert.That(signedIn, Is.EqualTo(found));
        });
    }

    [Test]
    public async Task LinkLogin_RefusesALoginAnotherPlayerHasAndChangesNothing()
    {
        var key = NewKey();
        var owner = await Game.Get<IPlayerService>()
            .SignInWithLoginAsync(LoginProvider.Discord, key, "Tom", CancellationToken.None);
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);

        var result = await Game.Get<IPlayerService>()
            .LinkLoginAsync(guest.Id, LoginProvider.Discord, key, CancellationToken.None);
        var guestAfter = await Game.Get<IPlayerService>().FindAsync(guest.Id, CancellationToken.None);
        var ownerAfter = await Game.Get<IPlayerService>()
            .SignInWithLoginAsync(LoginProvider.Discord, key, "Tom", CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(result, Is.EqualTo(LinkLoginOutcome.TakenByAnotherPlayer));
            Assert.That(guestAfter, Is.EqualTo(guest));
            Assert.That(ownerAfter, Is.EqualTo(owner));
        });
    }

    [Test]
    public async Task LinkLogin_ALoginThePlayerAlreadyHasIsLinked()
    {
        var key = NewKey();
        var player = await Game.Get<IPlayerService>()
            .SignInWithLoginAsync(LoginProvider.Discord, key, "Tom", CancellationToken.None);

        var result = await Game.Get<IPlayerService>()
            .LinkLoginAsync(player.Id, LoginProvider.Discord, key, CancellationToken.None);

        Assert.That(result, Is.EqualTo(LinkLoginOutcome.Linked));
    }

    [Test]
    public async Task LinkLogin_RefusesASecondLoginFromTheSameProvider()
    {
        var player = await Game.Get<IPlayerService>()
            .SignInWithLoginAsync(LoginProvider.Discord, NewKey(), "Tom", CancellationToken.None);

        var result = await Game.Get<IPlayerService>()
            .LinkLoginAsync(player.Id, LoginProvider.Discord, NewKey(), CancellationToken.None);

        Assert.That(result, Is.EqualTo(LinkLoginOutcome.Refused));
    }

    [TestCase(" ")]
    [TestCase("")]
    public async Task LinkLogin_AnEmptyProviderKeyIsInvalidNotRefused(string key)
    {
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);

        var result = await Game.Get<IPlayerService>()
            .LinkLoginAsync(guest.Id, LoginProvider.Google, key, CancellationToken.None);

        Assert.That(result, Is.EqualTo(LinkLoginOutcome.InvalidLogin));
        Assert.That(await Game.Get<IPlayerService>().FindAsync(guest.Id, CancellationToken.None), Is.EqualTo(guest));
    }

    [Test]
    public async Task LinkLogin_ToAPlayerThatDoesNotExistIsNotFound()
    {
        var result = await Game.Get<IPlayerService>()
            .LinkLoginAsync(Guid.NewGuid(), LoginProvider.Google, NewKey(), CancellationToken.None);

        Assert.That(result, Is.EqualTo(LinkLoginOutcome.PlayerNotFound));
    }

    [Test]
    public async Task RenameAsync_PersistsTheNewName_ThenRefusesASecondWithinTheCooldown()
    {
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);

        var renamed = await Game.Get<IPlayerService>().RenameAsync(guest.Id, "  Sir   Fluff  ", CancellationToken.None);

        Assert.That(renamed.DisplayName, Is.EqualTo("Sir Fluff"));
        var found = await Game.Get<IPlayerService>().FindAsync(guest.Id, CancellationToken.None);
        Assert.That(found?.DisplayName, Is.EqualTo("Sir Fluff"), "persisted");

        var refused = await Assert.ThrowsAsync<DomainException>(() =>
            Game.Get<IPlayerService>().RenameAsync(guest.Id, "Lady Fluff", CancellationToken.None));
        Assert.That(refused!.Message, Does.Contain("once every"));
        Assert.That((await Game.Get<IPlayerService>().FindAsync(guest.Id, CancellationToken.None))?.DisplayName,
            Is.EqualTo("Sir Fluff"), "the refused rename wasn't saved");
    }

    [Test]
    public async Task RenameAsync_AnAdmin_IsExemptFromTheCooldown()
    {
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        await Game.Get<IPlayerService>().RenameAsync(guest.Id, "Sir Fluff", CancellationToken.None);
        Game.Admins.Add(guest.Id);

        // Moments later, well within the ordinary 24-hour cooldown.
        var renamed = await Game.Get<IPlayerService>().RenameAsync(guest.Id, "Lady Fluff", CancellationToken.None);

        Assert.That(renamed.DisplayName, Is.EqualTo("Lady Fluff"));
    }

    [Test]
    public async Task RenameAsync_RefusesAFilteredOrImpersonatingName()
    {
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);

        var refused = await Assert.ThrowsAsync<DomainException>(() =>
            Game.Get<IPlayerService>().RenameAsync(guest.Id, "Admin Joe", CancellationToken.None));

        Assert.That(refused!.Message, Does.Contain("admin or moderator"));
    }

    [Test]
    public async Task LinkLogin_ALoginTakenWhileLinking_IsTakenAndOnlyTheLinkIsForgotten()
    {
        // Another browser signs in with the same account between the owner check and the save: the save hits the
        // login's primary key. The interceptor puts that sign-in exactly there.
        var key = NewKey();
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        var bystander = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        await using var db = RacingContext(ct =>
            Game.Get<IPlayerService>().SignInWithLoginAsync(LoginProvider.Discord, key, "Quick Cat", ct));
        // Another change waiting in the same scope: the refused link mustn't take it with it.
        (await db.Players.SingleAsync(p => p.Id == bystander.Id)).EarnCoins(7);

        var result = await new PlayerService(db, TimeProvider.System, Random.Shared, Game.Get<IAdmins>(), Game.Get<IChatFilterProvider>())
            .LinkLoginAsync(guest.Id, LoginProvider.Discord, key, CancellationToken.None);
        var leftToSave = db.ChangeTracker.Entries().Where(e => e.State != EntityState.Unchanged)
            .Select(e => e.Entity).ToList();
        await db.SaveChangesAsync();
        var guestAfter = await Game.Get<IPlayerService>().FindAsync(guest.Id, CancellationToken.None);
        var bystanderAfter = await Game.Get<IPlayerService>().FindAsync(bystander.Id, CancellationToken.None);
        var owner = await Game.Get<IPlayerService>()
            .SignInWithLoginAsync(LoginProvider.Discord, key, "Quick Cat", CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(result, Is.EqualTo(LinkLoginOutcome.TakenByAnotherPlayer));
            Assert.That(leftToSave, Has.Count.EqualTo(1).And.All.InstanceOf<Player>()
                .And.All.Property(nameof(Player.Id)).EqualTo(bystander.Id));
            Assert.That(guestAfter, Is.EqualTo(guest));
            Assert.That(bystanderAfter?.Coins, Is.EqualTo(7));
            Assert.That(owner.Id, Is.Not.EqualTo(guest.Id));
        });
    }

    [Test]
    public async Task LinkLogin_TheSameLinkWonByItsOwnTwin_IsLinked()
    {
        // The same callback twice at once (a double request): the other one saves first.
        var key = NewKey();
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        await using var db = RacingContext(async ct =>
            await Game.Get<IPlayerService>().LinkLoginAsync(guest.Id, LoginProvider.Google, key, ct));

        var result = await new PlayerService(db, TimeProvider.System, Random.Shared, Game.Get<IAdmins>(), Game.Get<IChatFilterProvider>())
            .LinkLoginAsync(guest.Id, LoginProvider.Google, key, CancellationToken.None);
        var guestAfter = await Game.Get<IPlayerService>().FindAsync(guest.Id, CancellationToken.None);

        Assert.That(result, Is.EqualTo(LinkLoginOutcome.Linked));
        Assert.That(guestAfter, Is.EqualTo(guest with { IsGuest = false }));
    }

    [Test]
    public async Task LinkLogin_TwoAccountsFromOneProviderAtOnce_OnlyOneIsLinked()
    {
        // Two tabs link the same guest to two different Discord accounts: both pass the in-memory rule, and the
        // database's one-login-per-provider index decides.
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        var first = NewKey();
        var second = NewKey();
        await using var db = RacingContext(async ct =>
            await Game.Get<IPlayerService>().LinkLoginAsync(guest.Id, LoginProvider.Discord, first, ct));

        var result = await new PlayerService(db, TimeProvider.System, Random.Shared, Game.Get<IAdmins>(), Game.Get<IChatFilterProvider>())
            .LinkLoginAsync(guest.Id, LoginProvider.Discord, second, CancellationToken.None);
        var withFirst = await Game.Get<IPlayerService>()
            .SignInWithLoginAsync(LoginProvider.Discord, first, "Tom", CancellationToken.None);
        var withSecond = await Game.Get<IPlayerService>()
            .SignInWithLoginAsync(LoginProvider.Discord, second, "Tom", CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(result, Is.EqualTo(LinkLoginOutcome.Refused));
            Assert.That(withFirst.Id, Is.EqualTo(guest.Id));
            Assert.That(withSecond.Id, Is.Not.EqualTo(guest.Id), "the second account was linked as well");
        });
    }

    [Test]
    public async Task SignInWithLogin_ALoginLinkedWhileSigningIn_SignsInToThatCat()
    {
        // A guest links the account while another browser signs in with it for the first time.
        var key = NewKey();
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        await using var db = RacingContext(async ct =>
            await Game.Get<IPlayerService>().LinkLoginAsync(guest.Id, LoginProvider.Google, key, ct));

        var signedIn = await new PlayerService(db, TimeProvider.System, Random.Shared, Game.Get<IAdmins>(), Game.Get<IChatFilterProvider>())
            .SignInWithLoginAsync(LoginProvider.Google, key, "Tom", CancellationToken.None);

        Assert.That(signedIn, Is.EqualTo(guest with { IsGuest = false }));
        Assert.That(db.ChangeTracker.HasChanges(), Is.False, "the new player is still waiting to be saved");
    }

    /// <summary>A payment that had to be read back after it was saved could fail once paid, and be made again.</summary>
    [Test]
    public async Task Pay_SavesTheCoins_AndReadsNothingAfter()
    {
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        var reads = new System.Collections.Concurrent.ConcurrentQueue<string>();
        await using var db = new PspspsDbContext(new DbContextOptionsBuilder<PspspsDbContext>()
            .UseNpgsql(PostgresFixture.ConnectionString)
            .UseSnakeCaseNamingConvention()
            .AddInterceptors(new ShopTests.Statements(reads))
            .Options);

        await new PlayerService(db, TimeProvider.System, Random.Shared, Game.Get<IAdmins>(), Game.Get<IChatFilterProvider>())
            .PayAsync(guest.Id, 7, CancellationToken.None);

        Assert.That(reads, Is.Empty);
        Assert.That((await Game.Get<IPlayerService>().FindAsync(guest.Id, CancellationToken.None))?.Coins, Is.EqualTo(guest.Coins + 7));
    }

    [Test]
    public async Task EarnCoins_TwoEarningsForOnePlayerAtOnce_BothCount()
    {
        // Another tab (on another pod, say) pays the same cat just before this earning writes.
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        await GiveCoinsAsync(guest.Id, 3);
        await using var db = RacingContext(async ct =>
            await Game.Get<IPlayerService>().EarnCoinsAsync(guest.Id, 5, ct));

        var paid = await new PlayerService(db, TimeProvider.System, Random.Shared, Game.Get<IAdmins>(), Game.Get<IChatFilterProvider>())
            .EarnCoinsAsync(guest.Id, 7, CancellationToken.None);
        var saved = await Game.Get<IPlayerService>().FindAsync(guest.Id, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(paid.Coins, Is.EqualTo(15));
            Assert.That(saved?.Coins, Is.EqualTo(15), "one earning overwrote the other");
        });
    }

    [Test]
    public async Task WinFire_TwoGamesWonAtOnce_BothCount_ApartFromTheDuels()
    {
        // Another tab's game ends just before this one's win is counted.
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        await using var db = RacingContext(async ct => await Game.Get<IPlayerService>().WinFireAsync(guest.Id, 4, ct));

        var record = await new PlayerService(db, TimeProvider.System, Random.Shared, Game.Get<IAdmins>(), Game.Get<IChatFilterProvider>())
            .WinFireAsync(guest.Id, 4, CancellationToken.None);
        var duels = await Game.Get<IPlayerService>().DojoRecordAsync(guest.Id, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(record, Is.EqualTo(new FireRecord(2, IsNinja: false, SuitPoints: 30)), "each win at a table of four is 15 toward the fire suit");
            Assert.That(duels.Wins, Is.Zero, "the fire dojo keeps its own count");
        });
    }

    [Test]
    public async Task SecondInFire_TwoAtOnce_BothCount_AsSecondPlacesNotWins()
    {
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        await using var db = RacingContext(async ct => await Game.Get<IPlayerService>().PlaceInFireAsync(guest.Id, 2, 3, ct));

        var record = await new PlayerService(db, TimeProvider.System, Random.Shared, Game.Get<IAdmins>(), Game.Get<IChatFilterProvider>())
            .PlaceInFireAsync(guest.Id, 2, 3, CancellationToken.None);

        Assert.That(record, Is.EqualTo(new FireRecord(0, IsNinja: false, SuitPoints: 12)), "second at a table of three is 6");
    }

    [Test]
    public async Task PlaceInFire_ThirdAndFourth_AddTheirPointsButNoWin()
    {
        var players = Game.Get<IPlayerService>();
        var guest = await players.CreateGuestAsync(CancellationToken.None);

        var third = await players.PlaceInFireAsync(guest.Id, 3, 4, CancellationToken.None);
        var fourth = await players.PlaceInFireAsync(guest.Id, 4, 4, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(third, Is.EqualTo(new FireRecord(0, IsNinja: false, SuitPoints: 6)), "third at a table of four");
            Assert.That(fourth, Is.EqualTo(new FireRecord(0, IsNinja: false, SuitPoints: 9)), "and 3 for fourth");
        });
    }

    [Test]
    public async Task TheFireSuitsPoints_StopAtTheWholeSuit_AndItsPiecesAreTheCatsToWear()
    {
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        for (var game = 0; game < 22; game++)
        {
            await Game.Get<IPlayerService>().WinFireAsync(guest.Id, 4, CancellationToken.None);
        }

        var record = await Game.Get<IPlayerService>().PlaceInFireAsync(guest.Id, 2, 4, CancellationToken.None);
        var shop = await Game.Get<IShopService>().WearAsync(guest.Id, "fire-helmet", CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(record, Is.EqualTo(new FireRecord(22, IsNinja: false, SuitPoints: 325)));
            Assert.That(shop.Hat, Is.EqualTo("fire-helmet"));
            Assert.That(shop.Owned, Is.SupersetOf(new[] { "fire-sandals", "fire-robe", "fire-mask", "fire-helmet" }));
        });
    }

    [Test]
    public async Task TheSensei_GivesTheAmuletOnce_AndTheFireGemOnlyForTheWholeSuit_SavedForGood()
    {
        var players = Game.Get<IPlayerService>();
        var shop = Game.Get<IShopService>();
        var guest = await players.CreateGuestAsync(CancellationToken.None);

        var (first, given) = await shop.ReceiveAmuletAsync(guest.Id, CancellationToken.None);
        var (_, givenAgain) = await shop.ReceiveAmuletAsync(guest.Id, CancellationToken.None);
        var refused = await Assert.ThrowsAsync<DomainException>(() => shop.EarnFireGemAsync(guest.Id, CancellationToken.None));
        for (var game = 0; game < 22; game++)
        {
            await players.WinFireAsync(guest.Id, 4, CancellationToken.None);
        }

        var (gemmed, earned) = await shop.EarnFireGemAsync(guest.Id, CancellationToken.None);
        var (_, earnedAgain) = await shop.EarnFireGemAsync(guest.Id, CancellationToken.None);
        await shop.WearAsync(guest.Id, ShopCatalog.AmuletId, CancellationToken.None);
        var profile = await players.FindAsync(guest.Id, CancellationToken.None);
        var record = await players.FireRecordAsync(guest.Id, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That((given, givenAgain), Is.EqualTo((true, false)));
            Assert.That(first.Owned, Does.Contain(ShopCatalog.AmuletId));
            Assert.That(first.Gems, Is.Null, "an empty socket");
            Assert.That(refused?.Message, Does.Contain("whole fire suit"));
            Assert.That((earned, earnedAgain), Is.EqualTo((true, false)));
            Assert.That(gemmed.Gems, Is.EqualTo(Player.FireGem));
            Assert.That((profile?.Collar, profile?.Gems), Is.EqualTo((ShopCatalog.AmuletId, Player.FireGem)));
            Assert.That(record, Is.EqualTo(new FireRecord(22, IsNinja: false, SuitPoints: 325, HasFireGem: true)), "no win counted for the Sensei");
        });
    }

    [Test]
    public async Task TheWaterSensei_GivesTheWaterGemOnlyForTheWholeWaterSuit_BesideTheFireGem_SavedForGood()
    {
        var players = Game.Get<IPlayerService>();
        var shop = Game.Get<IShopService>();
        var guest = await players.CreateGuestAsync(CancellationToken.None);

        var refused = await Assert.ThrowsAsync<DomainException>(() => shop.EarnWaterGemAsync(guest.Id, CancellationToken.None));
        for (var race = 0; race < 56; race++)
        {
            await players.PlaceInWaterAsync(guest.Id, 1, 4, false, CancellationToken.None);
        }

        var (gemmed, earned) = await shop.EarnWaterGemAsync(guest.Id, CancellationToken.None);
        var (_, earnedAgain) = await shop.EarnWaterGemAsync(guest.Id, CancellationToken.None);
        for (var game = 0; game < 22; game++)
        {
            await players.WinFireAsync(guest.Id, 4, CancellationToken.None);
        }

        // A shop of its own, as each call of the game's has: the first one's cat is as it was before the fire wins.
        var later = Game.Get<IShopService>();
        await later.EarnFireGemAsync(guest.Id, CancellationToken.None);
        await later.WearAsync(guest.Id, ShopCatalog.AmuletId, CancellationToken.None);
        var profile = await players.FindAsync(guest.Id, CancellationToken.None);
        var record = await players.WaterRecordAsync(guest.Id, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(refused?.Message, Does.Contain("whole water suit"));
            Assert.That((earned, earnedAgain), Is.EqualTo((true, false)));
            Assert.That((gemmed.Gems, gemmed.Owned.Contains(ShopCatalog.AmuletId)), Is.EqualTo((Player.WaterGem, true)), "the amulet with it");
            Assert.That((profile?.Collar, profile?.Gems), Is.EqualTo((ShopCatalog.AmuletId, "fire,water")));
            Assert.That(record, Is.EqualTo(new WaterRecord(56, IsNinja: false, SuitPoints: 3584, HasWaterGem: true)), "no race counted for the Sensei");
        });
    }

    [Test]
    public async Task PlaceInWater_TwoRacesWonAtOnce_BothCount_ApartFromTheDuelsAndFireStones()
    {
        // Another tab's race ends just before this one's win is counted.
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        await using var db = RacingContext(async ct => await Game.Get<IPlayerService>().PlaceInWaterAsync(guest.Id, 1, 2, false, ct));

        var record = await new PlayerService(db, TimeProvider.System, Random.Shared, Game.Get<IAdmins>(), Game.Get<IChatFilterProvider>())
            .PlaceInWaterAsync(guest.Id, 1, 2, false, CancellationToken.None);
        var duels = await Game.Get<IPlayerService>().DojoRecordAsync(guest.Id, CancellationToken.None);
        var fire = await Game.Get<IPlayerService>().FireRecordAsync(guest.Id, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(record, Is.EqualTo(new WaterRecord(2, IsNinja: false, SuitPoints: 96)), "each win of a race of two is 48 toward the water suit");
            Assert.That(duels.Wins, Is.Zero, "the water dojo keeps its own count");
            Assert.That((fire.Wins, fire.SuitPoints), Is.EqualTo((0, 0)));
        });
    }

    [Test]
    public async Task PlaceInWater_SecondAndThird_AddTheirPointsButNoWin_ASweptThirdFiveEighths_AndFourthOfFourNothing()
    {
        var players = Game.Get<IPlayerService>();
        var guest = await players.CreateGuestAsync(CancellationToken.None);

        var second = await players.PlaceInWaterAsync(guest.Id, 2, 3, false, CancellationToken.None);
        var third = await players.PlaceInWaterAsync(guest.Id, 3, 3, true, CancellationToken.None);
        var fourth = await players.PlaceInWaterAsync(guest.Id, 4, 4, false, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(second, Is.EqualTo(new WaterRecord(0, IsNinja: false, SuitPoints: 40)), "second of three");
            Assert.That(third, Is.EqualTo(new WaterRecord(0, IsNinja: false, SuitPoints: 50)), "third of three, swept off: 10 of 16");
            Assert.That(fourth, Is.EqualTo(third));
        });
    }

    [Test]
    public async Task PlaceInWater_AddsOnlyThePlacesExperience_WhateverWinsWereCountedBefore()
    {
        // Three wins counted without experience (as a server from before the suit counted them): they add nothing now.
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        await using (var db = RacingContext(_ => Task.CompletedTask))
        {
            await db.Players.Where(p => p.Id == guest.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.WaterWins, 3));
        }

        var second = await Game.Get<IPlayerService>().PlaceInWaterAsync(guest.Id, 2, 2, false, CancellationToken.None);
        var won = await Game.Get<IPlayerService>().PlaceInWaterAsync(guest.Id, 1, 2, false, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(second, Is.EqualTo(new WaterRecord(3, IsNinja: false, SuitPoints: 16)), "second place's 16 alone");
            Assert.That(won, Is.EqualTo(new WaterRecord(4, IsNinja: false, SuitPoints: 64)));
        });
    }

    [Test]
    public async Task TheWaterSuitsPoints_StopAtTheWholeSuit_AndItsPiecesAreTheCatsToWear()
    {
        var players = Game.Get<IPlayerService>();
        var guest = await players.CreateGuestAsync(CancellationToken.None);
        for (var race = 0; race < 56; race++)
        {
            await players.PlaceInWaterAsync(guest.Id, 1, 4, false, CancellationToken.None);
        }

        var record = await players.PlaceInWaterAsync(guest.Id, 3, 3, false, CancellationToken.None);
        var shop = await Game.Get<IShopService>().WearAsync(guest.Id, "water-coat", CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(record, Is.EqualTo(new WaterRecord(56, IsNinja: false, SuitPoints: 3584)));
            Assert.That(shop.Body, Is.EqualTo("water-coat"));
            Assert.That(shop.Owned, Is.SupersetOf(new[] { "water-sandals", "water-coat", "water-mask", "water-helmet" }));
            Assert.That(shop.Owned, Has.No.Member("fire-sandals"));
        });
    }

    [Test]
    public async Task PlaySnow_TwoGamesEndingAtOnce_BothCount_TheLevelInStep_ApartFromTheOtherDojos()
    {
        // Another tab's game (won, every round cleared) ends just before this one (lost after two rounds) is counted.
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        await using var db = RacingContext(async ct => await Game.Get<IPlayerService>().PlaySnowAsync(guest.Id, 3, true, ct));

        var record = await new PlayerService(db, TimeProvider.System, Random.Shared, Game.Get<IAdmins>(), Game.Get<IChatFilterProvider>())
            .PlaySnowAsync(guest.Id, 2, false, CancellationToken.None);
        var water = await Game.Get<IPlayerService>().WaterRecordAsync(guest.Id, CancellationToken.None);
        var fire = await Game.Get<IPlayerService>().FireRecordAsync(guest.Id, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(record with { Coins = 0 }, Is.EqualTo(new SnowRecord(1, IsNinja: false, Xp: 900, Rank: 1)), "600 and 300, level 1");
            Assert.That(record.Coins, Is.EqualTo(guest.Coins), "the coins are paid apart");
            Assert.That(water.Wins, Is.Zero, "the snow dojo keeps its own count");
            Assert.That(fire.Wins, Is.Zero);
        });
    }

    [Test]
    public async Task PlaySnow_LevelsRollOver_AsTheDomainCountsThem_AndStopAtTheTop()
    {
        var players = Game.Get<IPlayerService>();
        var guest = await players.CreateGuestAsync(CancellationToken.None);
        var domain = Player.CreateGuest("Same", FurColor.Grey, DateTimeOffset.UtcNow);
        var seen = new List<(int Xp, int Rank)>();
        for (var game = 0; game < 120; game++)
        {
            var (rounds, won) = (game % 4 == 3 ? 1 : 3, game % 4 != 3);
            var record = await players.PlaySnowAsync(guest.Id, rounds, won, CancellationToken.None);
            domain.PlayAtSummitSiege(rounds, won);
            seen.Add((record.Xp, record.Rank));
            Assert.That((record.Xp, record.Rank, record.Wins), Is.EqualTo((domain.SnowXp, domain.SnowRank, domain.SnowWins)), $"game {game}");
        }

        var shop = await Game.Get<IShopService>().WearAsync(guest.Id, "snow-helmet", CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(seen[^1], Is.EqualTo((SnowSuit.Full, SnowSuit.TopLevel)), "the top, no further");
            Assert.That(shop.Hat, Is.EqualTo("snow-helmet"));
            Assert.That(shop.Owned, Is.SupersetOf(SnowSuit.Items));
        });
    }

    [Test]
    public async Task AThingForTheFrontPaws_IsKeptOnTheCat_AndPutDown()
    {
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        var full = SnowSuit.Full;
        await using (var db = RacingContext(_ => Task.CompletedTask))
        {
            await db.Players.Where(p => p.Id == guest.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.SnowXp, full).SetProperty(p => p.SnowRank, SnowSuit.TopLevel));
        }

        var shop = Game.Get<IShopService>();
        await shop.WearAsync(guest.Id, "tide-hammer", CancellationToken.None);
        var held = await shop.GetAsync(guest.Id, CancellationToken.None);
        await shop.TakeOffAsync(guest.Id, "tide-hammer", CancellationToken.None);
        var down = await shop.GetAsync(guest.Id, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(held.Hand, Is.EqualTo("tide-hammer"));
            Assert.That(down.Hand, Is.Null);
        });
    }

    [Test]
    public async Task ACatPastLevel20_BeforeItBroughtAnything_HasTheLaterThingsOnItsNextLoad_OnceEach_AndWearsThem()
    {
        // Saved at level 20 by a server whose levels past the gem brought nothing: no game more is needed.
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        var xp = SnowSuit.ExperienceAt(20);
        await using (var db = RacingContext(_ => Task.CompletedTask))
        {
            await db.Players.Where(p => p.Id == guest.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.SnowXp, xp).SetProperty(p => p.SnowRank, 20));
        }

        var upTo20 = SnowSuit.Items.Where((_, i) => SnowSuit.ItemLevels[i] <= 20).ToList();
        var shop = Game.Get<IShopService>();
        var loaded = await shop.GetAsync(guest.Id, CancellationToken.None);
        var again = await shop.GetAsync(guest.Id, CancellationToken.None);
        var worn = await shop.WearAsync(guest.Id, "blizzard-gi", CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(loaded.Owned, Is.SupersetOf(upTo20));
            Assert.That(upTo20.Select(id => again.Counts[id]), Has.All.EqualTo(1));
            Assert.That(loaded.Owned, Does.Not.Contain("thundercloud-bracers"), "level 21 not reached");
            Assert.That(worn.Body, Is.EqualTo("blizzard-gi"));
        });
    }

    [Test]
    public async Task TheSnowGem_IsSetOnceItsLevelIsReached_WithTheAmulet()
    {
        var players = Game.Get<IPlayerService>();
        var guest = await players.CreateGuestAsync(CancellationToken.None);
        var early = await Assert.ThrowsAsync<DomainException>(async () => await Game.Get<IShopService>().EarnSnowGemAsync(guest.Id, CancellationToken.None));
        SnowRecord record;
        do
        {
            record = await players.PlaySnowAsync(guest.Id, 3, false, CancellationToken.None);
        }
        while (record.Rank < SnowSuit.GemLevel);

        var (gemmed, earned) = await Game.Get<IShopService>().EarnSnowGemAsync(guest.Id, CancellationToken.None);
        var after = await players.SnowRecordAsync(guest.Id, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(early!.Message, Does.Contain("level 13"));
            Assert.That(record.GemDue, Is.True);
            Assert.That((earned, gemmed.Gems, gemmed.Owned.Contains(ShopCatalog.AmuletId)), Is.EqualTo((true, Player.SnowGem, true)));
            Assert.That((after.HasSnowGem, after.GemDue), Is.EqualTo((true, false)));
        });
    }

    [Test]
    public async Task PlayTusk_AddsTheFightsExperience_AndAWinWhenWon_AsTheDomainCounts()
    {
        var players = Game.Get<IPlayerService>();
        var guest = await players.CreateGuestAsync(CancellationToken.None);
        var domain = Player.CreateGuest("Same", FurColor.Grey, DateTimeOffset.UtcNow);

        var won = await players.PlayTuskAsync(guest.Id, 2100, true, CancellationToken.None);
        domain.FightTusk(2100, true);
        var wonDomain = (domain.SnowXp, domain.SnowRank, domain.SnowWins);
        var lost = await players.PlayTuskAsync(guest.Id, 340, false, CancellationToken.None);
        domain.FightTusk(340, false);

        Assert.Multiple(() =>
        {
            Assert.That((won.Xp, won.Rank, won.Wins), Is.EqualTo(wonDomain));
            Assert.That((lost.Xp, lost.Rank, lost.Wins), Is.EqualTo((domain.SnowXp, domain.SnowRank, domain.SnowWins)));
            Assert.That(lost.Coins, Is.EqualTo(guest.Coins), "the coins are paid apart");
        });
    }

    [Test]
    public async Task TusksCloak_IsGivenOnce_AndOnlyToACatHoldingTheSnowGem()
    {
        var players = Game.Get<IPlayerService>();
        var shop = Game.Get<IShopService>();
        var guest = await players.CreateGuestAsync(CancellationToken.None);
        var early = await Assert.ThrowsAsync<DomainException>(async () => await shop.EarnTuskCloakAsync(guest.Id, CancellationToken.None));
        SnowRecord record;
        do
        {
            record = await players.PlaySnowAsync(guest.Id, 3, false, CancellationToken.None);
        }
        while (record.Rank < SnowSuit.GemLevel);

        await shop.EarnSnowGemAsync(guest.Id, CancellationToken.None);
        var (cloaked, first) = await shop.EarnTuskCloakAsync(guest.Id, CancellationToken.None);
        var (_, again) = await shop.EarnTuskCloakAsync(guest.Id, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(early!.Message, Does.Contain("snow gem"));
            Assert.That((first, again), Is.EqualTo((true, false)));
            Assert.That(cloaked.Owned, Does.Contain(ShopCatalog.TuskCloakId));
        });
    }

    [Test]
    public void SnowRecord_OfACatThatIsNotThere_IsAnError() =>
        Assert.That(
            async () => await Game.Get<IPlayerService>().SnowRecordAsync(Guid.NewGuid(), CancellationToken.None),
            Throws.TypeOf<DomainException>());

    [Test]
    public void WaterRecord_OfACatThatIsNotThere_IsAnError() =>
        Assert.That(
            async () => await Game.Get<IPlayerService>().WaterRecordAsync(Guid.NewGuid(), CancellationToken.None),
            Throws.TypeOf<DomainException>());

    [Test]
    public void FireRecord_OfACatThatIsNotThere_IsAnError() =>
        Assert.That(
            async () => await Game.Get<IPlayerService>().FireRecordAsync(Guid.NewGuid(), CancellationToken.None),
            Throws.TypeOf<DomainException>());

    [Test]
    public async Task LinkLogin_AndAPaymentAtTheSameMoment_BothSucceed()
    {
        // A catch is paid while the guest saves their cat: the link mustn't fail, nor undo the coins.
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        var key = NewKey();
        await using var db = RacingContext(async ct =>
            await Game.Get<IPlayerService>().EarnCoinsAsync(guest.Id, 20, ct));

        var result = await new PlayerService(db, TimeProvider.System, Random.Shared, Game.Get<IAdmins>(), Game.Get<IChatFilterProvider>())
            .LinkLoginAsync(guest.Id, LoginProvider.Google, key, CancellationToken.None);
        var saved = await Game.Get<IPlayerService>().FindAsync(guest.Id, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(result, Is.EqualTo(LinkLoginOutcome.Linked));
            Assert.That(saved, Is.EqualTo(guest with { Coins = 20, IsGuest = false }));
        });
    }

    [Test]
    public async Task LinkLogin_WhenTheCoinsChangeAtEveryTry_GivesUp_AsAnOutcome_AndChangesNothing()
    {
        // A catch lands as every save of the link is about to write: the coins it read are never the coins there are.
        var guest = await Game.Get<IPlayerService>().CreateGuestAsync(CancellationToken.None);
        await using var db = RacingContext(
            async ct => await Game.Get<IPlayerService>().EarnCoinsAsync(guest.Id, 1, ct), times: int.MaxValue);

        var result = await new PlayerService(db, TimeProvider.System, Random.Shared, Game.Get<IAdmins>(), Game.Get<IChatFilterProvider>())
            .LinkLoginAsync(guest.Id, LoginProvider.Google, NewKey(), CancellationToken.None);
        var saved = await Game.Get<IPlayerService>().FindAsync(guest.Id, CancellationToken.None);

        Assert.That(result, Is.EqualTo(LinkLoginOutcome.Busy));
        Assert.That(saved?.IsGuest, Is.True);
    }

    /// <summary>A provider user ID no other test uses: the tests share one database.</summary>
    internal static string NewKey() => Guid.NewGuid().ToString("N");

    internal static async Task GiveCoinsAsync(Guid playerId, int coins)
    {
        var db = Game.Get<IApplicationDbContext>();
        var player = await db.Players.SingleAsync(p => p.Id == playerId);
        player.EarnCoins(coins);
        await db.SaveChangesAsync();
    }

    internal static async Task DeleteAsync(Guid playerId)
    {
        var db = Game.Get<IApplicationDbContext>();
        db.Players.Remove(await db.Players.SingleAsync(p => p.Id == playerId));
        await db.SaveChangesAsync();
    }

    /// <summary>
    /// A context of its own whose first write (a save, or an update statement such as ExecuteUpdate's) runs
    /// <paramref name="first"/> (in another context) just before; its first <paramref name="times"/> writes, if more.
    /// </summary>
    internal static PspspsDbContext RacingContext(Func<CancellationToken, Task> first, int times = 1)
    {
        var race = new JustBeforeTheFirstWrite(first, times);
        return new(new DbContextOptionsBuilder<PspspsDbContext>()
            .UseNpgsql(PostgresFixture.ConnectionString)
            .UseSnakeCaseNamingConvention()
            .AddInterceptors(race, race.Statements)
            .Options);
    }

    private sealed class JustBeforeTheFirstWrite(Func<CancellationToken, Task> first, int times) : SaveChangesInterceptor
    {
        private int _done;

        /// <summary>Catches writes that don't go through SaveChanges.</summary>
        public DbCommandInterceptor Statements => new UpdateStatements(this);

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            await RunFirst(cancellationToken);
            return result;
        }

        private async Task RunFirst(CancellationToken cancellationToken)
        {
            if (_done < times)
            {
                _done++;
                await first(cancellationToken);
            }
        }

        private sealed class UpdateStatements(JustBeforeTheFirstWrite race) : DbCommandInterceptor
        {
            public override async ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
                DbCommand command, CommandEventData eventData, InterceptionResult<int> result,
                CancellationToken cancellationToken = default)
            {
                if (command.CommandText.TrimStart().StartsWith("UPDATE", StringComparison.OrdinalIgnoreCase))
                {
                    await race.RunFirst(cancellationToken);
                }

                return result;
            }
        }
    }
}
