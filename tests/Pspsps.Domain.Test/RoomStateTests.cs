using Pspsps.Domain.Pets;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

public sealed class RoomStateTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 16, 12, 0, 0, TimeSpan.Zero);
    private static readonly RoomDefinition Room = new("test", "Test Room", Width: 10, Depth: 6, Spawn: new(1, 2), Capacity: 2);

    private static readonly Guid Tom = Guid.NewGuid();
    private static readonly Guid Felix = Guid.NewGuid();
    private const string TabA = "tom-tab-a";
    private const string TabB = "tom-tab-b";

    // Leases run out once strictly older than their duration.
    private static readonly TimeSpan PastALease = SessionLease.Duration + TimeSpan.FromTicks(1);

    [Test]
    public void Sessions_AreTheTabsControllingTheCatsHere_TheNewestForACatTakenOver()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Join(Felix, "Felix", FurColor.Grey, "felix-tab", Now);
        state.Join(Tom, "Tom", FurColor.Grey, TabB, Now);

        Assert.That(state.Sessions, Is.EquivalentTo(new[] { TabB, "felix-tab" }));
    }

    [Test]
    public void Join_PutsTheCatAtTheSpawnPoint()
    {
        var state = new RoomState(Room);

        var cat = state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);

        Assert.That(cat.Position, Is.EqualTo(new Position(1, 2)));
        Assert.That(state.Cats, Has.Count.EqualTo(1));
    }

    [Test]
    public void Join_AFullRoom_IsRefused_WithItsName()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Join(Felix, "Felix", FurColor.Black, "felix-tab", Now);

        var full = Assert.Throws<DomainException>(() => state.Join(Guid.NewGuid(), "Garfield", FurColor.Orange, "g-tab", Now));

        Assert.That(full!.Message, Is.EqualTo("Test Room is full."));
    }

    [Test]
    public void Join_AFullHome_StillLetsItsOwnerIn()
    {
        // The last place a cat with nowhere else to go is sent (WayOut): its own home never refuses it.
        var state = new RoomState(Room, owner: Tom);
        state.Join(Felix, "Felix", FurColor.Black, "felix-tab", Now);
        state.Join(Guid.NewGuid(), "Garfield", FurColor.Orange, "g-tab", Now);

        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);

        Assert.That(state.Cats.Select(c => c.PlayerId), Does.Contain(Tom));
        // Only the owner: anyone else is still refused.
        Assert.Throws<DomainException>(() => state.Join(Guid.NewGuid(), "Nermal", FurColor.Grey, "n-tab", Now));
    }

    [Test]
    public void Join_FromAnotherTab_TakesTheCatOverWhereItStands()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Move(Tom, new Position(3, 0));

        var again = state.Join(Tom, "Tom", FurColor.Grey, TabB, Now);

        Assert.That(again.Position, Is.EqualTo(new Position(3, 0)));
        Assert.That(state.Cats, Has.Count.EqualTo(1));
    }

    [Test]
    public void Join_WearsWhatThePlayerWears_AndAnotherTabJoiningDressesTheCatAsThePlayerIsNow()
    {
        var state = new RoomState(Room);

        var cat = state.Join(Tom, "Tom", FurColor.Grey, TabA, Now, hat: "party-hat");
        Assert.That((cat.FurColor, cat.Hat, cat.Collar), Is.EqualTo((FurColor.Grey, "party-hat", (string?)null)));

        var again = state.Join(Tom, "Tom", FurColor.Black, TabB, Now, hat: null, collar: "red-collar");
        Assert.That((again.FurColor, again.Hat, again.Collar), Is.EqualTo((FurColor.Black, (string?)null, "red-collar")));
        Assert.That(state.Cats.Single(), Is.EqualTo(again));
    }

    [Test]
    public void Dress_ChangesWhatTheCatWears_WhereItStands_AndArrivalsSeeIt()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Move(Tom, new Position(3, 0));

        var dressed = state.Dress(Tom, FurColor.Tuxedo, "crown", "bell-collar", version: 1);
        // Walking and emoting keep it on.
        state.Move(Tom, new Position(2, 0));
        state.Emote(Tom, "sit", Now);

        Assert.That(dressed, Is.EqualTo(new CatInRoom(
            Tom, "Tom", FurColor.Tuxedo, new Position(3, 0), Hat: "crown", Collar: "bell-collar", OutfitVersion: 1)));
        var cat = state.Cats.Single();
        Assert.That((cat.FurColor, cat.Hat, cat.Collar, cat.Pose), Is.EqualTo((FurColor.Tuxedo, "crown", "bell-collar", CatPose.Sitting)));
    }

    [Test]
    public void TheFeetBodyAndFace_AreWornLikeTheHat_OnJoiningAndDressing()
    {
        var state = new RoomState(Room);
        var cat = state.Join(Tom, "Tom", FurColor.Grey, TabA, Now, clothes: new Clothes("fire-sandals", "fire-robe"));

        var dressed = state.Dress(Tom, FurColor.Grey, "fire-helmet", null, version: 1, new Clothes(Body: "fire-robe", Face: "fire-mask"));
        var undressed = state.Dress(Tom, FurColor.Grey, null, null, version: 2);

        Assert.Multiple(() =>
        {
            Assert.That((cat.Feet, cat.Body, cat.Face), Is.EqualTo(("fire-sandals", "fire-robe", (string?)null)));
            Assert.That((dressed!.Feet, dressed.Body, dressed.Face, dressed.Hat), Is.EqualTo(((string?)null, "fire-robe", "fire-mask", "fire-helmet")));
            Assert.That((undressed!.Feet, undressed.Body, undressed.Face), Is.EqualTo(((string?)null, (string?)null, (string?)null)));
        });
    }

    [Test]
    public void APetOutOnAWalk_ComesWithItsCat_AndGoesHomeAsAChangeOfOutfit()
    {
        var state = new RoomState(Room);
        var pip = new PetTag(Guid.NewGuid(), FrogColour.Green, "Pip");
        var pop = new PetTag(Guid.NewGuid(), FrogColour.Red, "Pop");
        var cat = state.Join(Tom, "Tom", FurColor.Grey, TabA, Now, clothes: new Clothes(Pet: pip));

        var swapped = state.Dress(Tom, FurColor.Grey, null, null, version: 1, new Clothes(Pet: pop));
        var home = state.Dress(Tom, FurColor.Grey, null, null, version: 2, new Clothes());

        Assert.Multiple(() =>
        {
            Assert.That(cat.Pet, Is.EqualTo(pip));
            Assert.That(swapped!.Pet, Is.EqualTo(pop));
            Assert.That(home!.Pet, Is.Null);
            Assert.That(state.Cats.Single().Pet, Is.Null);
        });
    }

    [Test]
    public void WhatIsInTheFrontPaws_IsWornLikeTheRest_OnJoiningAndDressing()
    {
        var state = new RoomState(Room);
        var cat = state.Join(Tom, "Tom", FurColor.Grey, TabA, Now, clothes: new Clothes(Hand: "tide-hammer"));

        var dressed = state.Dress(Tom, FurColor.Grey, null, null, version: 1, new Clothes(Body: "blizzard-gi", Hand: "floe-cuffs"));
        var undressed = state.Dress(Tom, FurColor.Grey, null, null, version: 2, new Clothes(Body: "blizzard-gi"));

        Assert.Multiple(() =>
        {
            Assert.That(cat.Hand, Is.EqualTo("tide-hammer"));
            Assert.That((dressed!.Body, dressed.Hand), Is.EqualTo(("blizzard-gi", "floe-cuffs")));
            Assert.That(undressed!.Hand, Is.Null);
        });
    }

    [Test]
    public void TheAmuletsGems_ShowOnTheCat_AndAnOutfitWithoutThem_FromAnOlderPod_KeepsThem()
    {
        var state = new RoomState(Room);
        var cat = state.Join(Tom, "Tom", FurColor.Grey, TabA, Now, collar: "amulet", clothes: new Clothes(Gems: "fire"));

        var older = state.Dress(Tom, FurColor.Grey, null, "amulet", version: 1, new Clothes(Body: "fire-robe"));

        Assert.Multiple(() =>
        {
            Assert.That((cat.Collar, cat.Gems), Is.EqualTo(("amulet", "fire")));
            Assert.That((older!.Body, older.Gems), Is.EqualTo(("fire-robe", "fire")), "gems are never lost");
        });
    }

    [Test]
    public void Join_FromAnotherTab_WithAnOlderOutfit_KeepsTheNewerOne()
    {
        // The other tab read the player before the crown went on; the room has had the crown since.
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now, outfitVersion: 1);
        state.Dress(Tom, FurColor.Grey, "crown", null, version: 2);

        var again = state.Join(Tom, "Tom", FurColor.Grey, TabB, Now, hat: null, outfitVersion: 1);

        Assert.That((again.Hat, again.OutfitVersion), Is.EqualTo(("crown", 2)));
        Assert.That(state.Cats.Single().Hat, Is.EqualTo("crown"));
    }

    [Test]
    public void Dress_AnOlderOutfitThanTheCatsArrivingLate_IsIgnored()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Dress(Tom, FurColor.Grey, "top-hat", null, version: 3);

        var late = state.Dress(Tom, FurColor.Grey, "crown", null, version: 2);

        Assert.That(late, Is.Null);
        Assert.That(state.Cats.Single().Hat, Is.EqualTo("top-hat"));
    }

    [Test]
    public void Dress_ACatThatIsntHere_IsNothing()
    {
        var state = new RoomState(Room);

        Assert.That(state.Dress(Tom, FurColor.Grey, "bow", null, version: 1), Is.Null);
        Assert.That(state.Cats, Is.Empty);
    }

    [Test]
    public void Rename_ChangesTheCatsLabel_WhereItStands()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Move(Tom, new Position(3, 0));

        var renamed = state.Rename(Tom, "Sir Fluff");

        Assert.That(renamed, Is.EqualTo(new CatInRoom(Tom, "Sir Fluff", FurColor.Grey, new Position(3, 0))));
        Assert.That(state.Cats.Single().DisplayName, Is.EqualTo("Sir Fluff"));
    }

    [Test]
    public void Rename_ACatThatIsntHere_IsNothing()
    {
        var state = new RoomState(Room);

        Assert.That(state.Rename(Tom, "Sir Fluff"), Is.Null);
        Assert.That(state.Cats, Is.Empty);
    }

    [Test]
    public void Join_RefusesAFullRoom()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Join(Felix, "Felix", FurColor.Tuxedo, "felix-tab", Now);

        Assert.Throws<DomainException>(() => state.Join(Guid.NewGuid(), "Garfield", FurColor.Orange, "garfield-tab", Now));
    }

    [Test]
    public void Move_StopsAtTheWalls()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);

        var position = state.Move(Tom, new Position(100, -100));

        Assert.That(position, Is.EqualTo(new Position(5, -3)));
        Assert.That(state.Cats.Single().Position, Is.EqualTo(position));
    }

    [TestCase(double.NaN, 0)]
    [TestCase(0, double.PositiveInfinity)]
    public void Move_RefusesNonsense(double x, double z)
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);

        Assert.Throws<DomainException>(() => state.Move(Tom, new Position(x, z)));
    }

    [Test]
    public void Move_And_Say_RefuseACatThatIsNotHere()
    {
        var state = new RoomState(Room);

        Assert.Throws<DomainException>(() => state.Move(Tom, new Position(0, 0)));
        Assert.Throws<DomainException>(() => state.Say(Tom, "hi", ChatFilter.None, Now));
    }

    [Test]
    public void Say_TrimsAndKeepsOnlyTheLatestLines()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);

        Assert.That(state.Say(Tom, "  meow  ", ChatFilter.None, Now).Text, Is.EqualTo("meow"));
        for (var i = 0; i < RoomState.ChatHistory + 5; i++)
        {
            state.Say(Tom, $"line {i}", ChatFilter.None, Now);
        }

        Assert.That(state.RecentChat, Has.Count.EqualTo(RoomState.ChatHistory));
        Assert.That(state.RecentChat.Last().Text, Is.EqualTo($"line {RoomState.ChatHistory + 4}"));
    }

    [TestCase("")]
    [TestCase("   ")]
    public void Say_RefusesEmptyLines(string text)
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);

        Assert.Throws<DomainException>(() => state.Say(Tom, text, ChatFilter.None, Now));
    }

    [Test]
    public void Say_RefusesLongLines()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);

        Assert.Throws<DomainException>(() => state.Say(Tom, new string('a', RoomState.MaxChatLength + 1), ChatFilter.None, Now));
    }

    [Test]
    public void Say_MasksFilteredWordsInWhatTheRoomKeeps()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        var filter = ChatFilter.Create([new ChatWordList(ChatFilterAction.Mask, ["darn"])]);

        var line = state.Say(Tom, "  oh darn  ", filter, Now);

        Assert.That(line.Text, Is.EqualTo("oh ****"));
        Assert.That(state.RecentChat.Single().Text, Is.EqualTo("oh ****"));
    }

    [Test]
    public void Say_RefusesALineWithARefusedWord_AndKeepsNothing()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        var filter = ChatFilter.Create([new ChatWordList(ChatFilterAction.Refuse, ["woof"])]);

        var refused = Assert.Throws<DomainException>(() => state.Say(Tom, "W 0 0 F", filter, Now));

        Assert.That(refused!.Message, Is.EqualTo(ChatFilter.RefusedMessage));
        Assert.That(state.RecentChat, Is.Empty);
    }

    [TestCase("sit")]
    [TestCase("meow")]
    [TestCase("wave")]
    [TestCase("sleep")]
    [TestCase("dance")]
    public void Emote_DoesAKnownEmote(string emote)
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);

        Assert.That(state.Emote(Tom, emote, Now), Is.EqualTo(new CatEmote(Tom, emote, Now)));
    }

    [Test]
    public void AFrogTrick_IsDoneByACatWithAFrogOutOnAWalk_AndRefusedWithout()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now, clothes: new Clothes(Pet: new PetTag(Guid.NewGuid(), FrogColour.Green, "Pip")));
        state.Join(Felix, "Felix", FurColor.Black, "felix-tab", Now);

        var done = state.Emote(Tom, "frog-spin", Now);
        var refused = Assert.Throws<DomainException>(() => state.Emote(Felix, "frog-spin", Now));

        Assert.Multiple(() =>
        {
            Assert.That(done, Is.EqualTo(new CatEmote(Tom, "frog-spin", Now)));
            Assert.That(refused?.Message, Is.EqualTo(Emotes.NoFrogOut));
            Assert.That(state.Cats.Single(c => c.PlayerId == Tom).Pose, Is.EqualTo(CatPose.Standing), "the cat keeps its pose");
        });
    }

    [Test]
    public void OutInTheOpen_AFrogTrick_IsDoneByACatWithAFrogOutOnAWalk_AndRefusedWithout()
    {
        var west = new RoomDefinition("west", "West", 20, 20, new Position(0, 0), 100) { Place = new WorldPlace(0, 0) };
        var world = new OverworldState(new WorldSpace([west]), 100);
        world.Join(Tom, "Tom", FurColor.Grey, TabA, Now, "west", clothes: new Clothes(Pet: new PetTag(Guid.NewGuid(), FrogColour.Green, "Pip")));
        world.Join(Felix, "Felix", FurColor.Black, "felix-tab", Now, "west");

        var done = world.Emote(Tom, "frog-roll", Now);
        var refused = Assert.Throws<DomainException>(() => world.Emote(Felix, "frog-roll", Now));

        Assert.Multiple(() =>
        {
            Assert.That(done, Is.EqualTo(new CatEmote(Tom, "frog-roll", Now)));
            Assert.That(refused?.Message, Is.EqualTo(Emotes.NoFrogOut));
        });
    }

    [TestCase("jump")]
    [TestCase("Sit")]
    [TestCase("")]
    [TestCase(null)]
    public void Emote_RefusesUnknownEmotes(string? emote)
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);

        var refused = Assert.Throws<DomainException>(() => state.Emote(Tom, emote!, Now));
        Assert.That(refused!.Message, Is.EqualTo("That isn't an emote."));
    }

    [Test]
    public void Emote_RefusesACatThatIsNotHere()
    {
        var state = new RoomState(Room);
        state.Join(Felix, "Felix", FurColor.Tuxedo, "felix-tab", Now);

        var refused = Assert.Throws<DomainException>(() => state.Emote(Tom, "meow", Now));
        Assert.That(refused!.Message, Is.EqualTo("You aren't in this room."));
    }

    [Test]
    public void Emote_AllowsOnePerCatPerSecond()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Join(Felix, "Felix", FurColor.Tuxedo, "felix-tab", Now);
        state.Emote(Tom, "wave", Now);

        var tooFast = Assert.Throws<DomainException>(() => state.Emote(Tom, "meow", Now.AddMilliseconds(999)));
        Assert.That(tooFast!.Message, Does.Contain("one emote a second"));
        Assert.That(state.Emote(Felix, "meow", Now.AddMilliseconds(500)).PlayerId, Is.EqualTo(Felix), "each cat has its own limit");
        Assert.That(state.Emote(Tom, "meow", Now.Add(RoomState.EmoteCooldown)).Emote, Is.EqualTo("meow"));
    }

    [Test]
    public void Emote_ARefusedEmoteDoesNotRestartTheWait()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Emote(Tom, "sit", Now);
        Assert.Throws<DomainException>(() => state.Emote(Tom, "sit", Now.AddMilliseconds(600)));

        Assert.That(state.Emote(Tom, "sleep", Now.AddSeconds(1)).Emote, Is.EqualTo("sleep"));
    }

    [TestCase("sit", CatPose.Sitting)]
    [TestCase("sleep", CatPose.Sleeping)]
    [TestCase("dance", CatPose.Dancing)]
    public void Emote_SitSleepAndDance_AreHeldPoses(string emote, CatPose pose)
    {
        var state = new RoomState(Room);
        Assert.That(state.Join(Tom, "Tom", FurColor.Grey, TabA, Now).Pose, Is.EqualTo(CatPose.Standing));

        state.Emote(Tom, emote, Now);

        Assert.That(state.Cats.Single().Pose, Is.EqualTo(pose));
    }

    [TestCase("meow")]
    [TestCase("wave")]
    public void Emote_MeowAndWave_KeepThePose(string emote)
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Emote(Tom, "sleep", Now);

        state.Emote(Tom, emote, Now.AddSeconds(1));

        Assert.That(state.Cats.Single().Pose, Is.EqualTo(CatPose.Sleeping));
    }

    [Test]
    public void Move_StandsTheCatUp()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Emote(Tom, "sit", Now);

        state.Move(Tom, new Position(2, 0));

        Assert.That(state.Cats.Single().Pose, Is.EqualTo(CatPose.Standing));
    }

    [Test]
    public void Join_FromAnotherTab_KeepsThePose()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Emote(Tom, "sleep", Now);

        Assert.That(state.Join(Tom, "Tom", FurColor.Grey, TabB, Now).Pose, Is.EqualTo(CatPose.Sleeping));
    }

    [Test]
    public void Leave_FromAReplacedTab_LeavesTheNewTabsCat()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Join(Tom, "Tom", FurColor.Grey, TabB, Now);

        Assert.That(state.Leave(Tom, TabA), Is.False);
        Assert.That(state.Cats, Has.Count.EqualTo(1));
        Assert.That(state.Leave(Tom, TabB), Is.True);
        Assert.That(state.Cats, Is.Empty);
    }

    [Test]
    public void SendOut_TakesTheCatOut_FromWhicheverTabPlaysIt_AndSaysWhichToTell()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Join(Tom, "Tom", FurColor.Grey, TabB, Now);
        state.Join(Felix, "Felix", FurColor.Tuxedo, "felix-tab", Now);

        Assert.That(state.SendOut(Tom), Is.EqualTo(TabB));
        Assert.That(state.SendOut(Tom), Is.Null, "gone already");
        Assert.That(state.Cats.Select(c => c.PlayerId), Is.EqualTo(new[] { Felix }));
        Assert.That(state.Renew(Tom, TabB, Now), Is.EqualTo(CatRenewal.Gone), "its tab hears it's gone");
    }

    [Test]
    public void Leave_RemovesTheCat()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);

        Assert.That(state.Leave(Tom, TabA), Is.True);
        Assert.That(state.Leave(Tom, TabA), Is.False);
        Assert.That(state.Cats, Is.Empty);
    }

    [Test]
    public void RemoveExpired_TakesOutCatsWhoseLeaseRanOut()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Join(Felix, "Felix", FurColor.Tuxedo, "felix-tab", Now + TimeSpan.FromSeconds(30));

        Assert.That(state.RemoveExpired(Now + SessionLease.Duration), Is.Empty);
        Assert.That(state.RemoveExpired(Now + PastALease), Is.EqualTo(new[] { Tom }));
        Assert.That(state.Cats.Select(c => c.PlayerId), Is.EqualTo(new[] { Felix }));

        // Gone for good: its session can't renew it or take it out again.
        Assert.That(state.Renew(Tom, TabA, Now + PastALease), Is.EqualTo(CatRenewal.Gone));
        Assert.That(state.Leave(Tom, TabA), Is.False);
    }

    [Test]
    public void Renew_KeepsTheCatIn()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);

        Assert.That(state.Renew(Tom, TabA, Now + SessionLease.RenewEvery), Is.EqualTo(CatRenewal.Renewed));

        Assert.That(state.RemoveExpired(Now + SessionLease.Duration), Is.Empty);
        Assert.That(state.Cats, Has.Count.EqualTo(1));
        Assert.That(state.RemoveExpired(Now + SessionLease.RenewEvery + PastALease), Is.EqualTo(new[] { Tom }));
    }

    [Test]
    public void Renew_FromAReplacedTab_DoesNotKeepTheCatIn()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);
        state.Join(Tom, "Tom", FurColor.Grey, TabB, Now + TimeSpan.FromSeconds(10));

        Assert.That(state.Renew(Tom, TabA, Now + TimeSpan.FromSeconds(60)), Is.EqualTo(CatRenewal.TakenOver), "the cat is still here, in the new tab's hands");

        // The new tab's lease started when it took over, and only it counts.
        Assert.That(state.RemoveExpired(Now + SessionLease.Duration), Is.Empty);
        Assert.That(state.RemoveExpired(Now + TimeSpan.FromSeconds(10) + PastALease), Is.EqualTo(new[] { Tom }));
    }

    [Test]
    public void Renew_RefusesACatThatIsNotHere()
    {
        var state = new RoomState(Room);

        Assert.That(state.Renew(Tom, TabA, Now), Is.EqualTo(CatRenewal.Gone));
        Assert.That(state.Cats, Is.Empty);
    }

    [Test]
    public void Has_IsTheCatPlayedFromThatSession_NotATakenOverOrGoneOne()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);

        Assert.That(state.Has(Tom, TabA), Is.True);
        Assert.That(state.Has(Felix, TabA), Is.False);

        state.Join(Tom, "Tom", FurColor.Grey, TabB, Now);
        Assert.That(state.Has(Tom, TabA), Is.False);
        Assert.That(state.Has(Tom, TabB), Is.True);

        state.Leave(Tom, TabB);
        Assert.That(state.Has(Tom, TabB), Is.False);
    }

    [Test]
    public void Join_ComingBack_PutsTheCatWhereItStood_OrAtTheSpawnWhenNoCatStandsThere()
    {
        var state = new RoomState(Room);

        var back = state.Join(Tom, "Tom", FurColor.Grey, TabA, Now, at: new Position(-4, -2.5));
        var nowhere = state.Join(Felix, "Felix", FurColor.Grey, "felix-tab", Now, at: new Position(40, 0));

        Assert.That(back.Position, Is.EqualTo(new Position(-4, -2.5)));
        Assert.That(nowhere.Position, Is.EqualTo(Room.Spawn));
    }

    [Test]
    public void Join_ComingBackWhileTheCatIsStillThere_LeavesItWhereItIs()
    {
        var state = new RoomState(Room);
        state.Join(Tom, "Tom", FurColor.Grey, TabA, Now);

        var back = state.Join(Tom, "Tom", FurColor.Grey, TabB, Now, at: new Position(-4, -2.5));

        Assert.That(back.Position, Is.EqualTo(Room.Spawn), "no way to jump about a room");
    }
}
