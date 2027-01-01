using Pspsps.Domain.Foraging;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

/// <summary>The DJ booth and the mushroom patches of a room (<see cref="RoomState"/>) and of the open world.</summary>
public sealed class DjBoothTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 16, 12, 0, 0, TimeSpan.Zero);
    private static readonly Guid Tom = Guid.NewGuid();
    private static readonly Guid Felix = Guid.NewGuid();

    // As the Night Club has it: cats walk round the stage (its block), not through the booth on it.
    private static readonly Prop Stage = new(PropKinds.ClubDjStage, new Position(-1, 2.75), 2.6, Block: 2.5);

    private static RoomDefinition Club() =>
        new("club", "Night Club", Width: 16, Depth: 11, Spawn: new Position(-6.2, 1.2), Capacity: 10) { Props = [Stage] };

    private static RoomState WithCats(RoomDefinition room)
    {
        var state = new RoomState(room);
        state.Join(Tom, "Tom", FurColor.Grey, "tom-tab", Now);
        state.Join(Felix, "Felix", FurColor.Black, "felix-tab", Now);
        return state;
    }

    [Test]
    public void TheTracks_AreAShortListOfNamedStyles_StartingWithTheRoomsOwnLights()
    {
        Assert.Multiple(() =>
        {
            Assert.That(DjTracks.All, Is.EqualTo(new[] { "disco", "techno", "lofi", "funk" }), "client/src/djTracks.ts has the same");
            Assert.That(DjTracks.Default, Is.EqualTo("disco"));
            Assert.That(DjTracks.All.Select(DjTracks.NameOf), Is.EqualTo(new[] { "Disco", "Techno", "Lo-fi", "Funk" }));
        });
    }

    [Test]
    public void ARoomWithADjBooth_PlaysItsOwnTrackFirst_AndARoomWithoutOneHasNoTrack()
    {
        Assert.Multiple(() =>
        {
            Assert.That(new RoomState(Club()).Track, Is.EqualTo(DjTracks.Default));
            Assert.That(new RoomState(Club() with { Props = [] }).Track, Is.Null);
        });
    }

    [Test]
    public void ACatAtTheBooth_PutsOnATrack_ForTheWholeRoom()
    {
        var state = WithCats(Club());
        state.Move(Tom, new Position(-1, -0.25));

        var played = state.PlayTrack(Tom, "techno", Now);

        Assert.Multiple(() =>
        {
            Assert.That(played, Is.EqualTo("techno"));
            Assert.That(state.Track, Is.EqualTo("techno"));
        });
    }

    /// <summary>
    /// Cats walk round the stage, so a cat sent to the booth stops beside it: where the browser walks it up to (besideProp,
    /// 0.4 m past the stage's circle, in front), and anywhere out to the edge of the booth's reach, it still plays a track.
    /// </summary>
    [TestCase(-1, 2.75 - 2.6 - 0.4, "the spot a cat is walked up to, in front")]
    [TestCase(-1, 2.75 - 2.6 - RoomState.BoothReach + 0.05, "at the edge of the booth's reach")]
    [TestCase(-1 + 2.6 + 0.4, 2.75, "walked up to its side, round the front of the stage")]
    public void ACatBesideTheStage_ItCannotWalkOnto_StillPlaysATrack(double x, double z, string where)
    {
        var state = WithCats(Club());
        // Round the front of the stage first, as the browser leads a cat (route.ts), then to the spot.
        state.Move(Tom, new Position(2, -0.5));
        var there = state.Move(Tom, new Position(x, z));

        Assert.Multiple(() =>
        {
            Assert.That(there, Is.EqualTo(new Position(x, z)), $"{where}: the cat gets there");
            Assert.That(RoomFloor.Walks(Club(), new Position(-1, 2.75 - 2.4)), Is.False, "the stage is not walked onto");
            Assert.That(state.PlayTrack(Tom, "techno", Now), Is.EqualTo("techno"), where);
        });
    }

    [Test]
    public void AwayFromTheBooth_InARoomWithout_OrAnUnknownTrack_IsRefusedWithWhy()
    {
        var state = WithCats(Club());
        var plain = WithCats(Club() with { Props = [] });

        var far = Assert.Throws<DomainException>(() => state.PlayTrack(Tom, "techno", Now));
        var none = Assert.Throws<DomainException>(() => plain.PlayTrack(Tom, "techno", Now));
        state.Move(Tom, new Position(-1, -0.25));
        var unknown = Assert.Throws<DomainException>(() => state.PlayTrack(Tom, "polka", Now));

        Assert.Multiple(() =>
        {
            Assert.That(far!.Message, Is.EqualTo("Step up to the DJ booth to pick a track."));
            Assert.That(none!.Message, Is.EqualTo("There's no DJ booth here."));
            Assert.That(unknown!.Message, Is.EqualTo("That isn't a track."));
            Assert.That(state.Track, Is.EqualTo(DjTracks.Default));
        });
    }

    [Test]
    public void TheTrack_CannotBeFlickered_ByOneCatOrSeveral()
    {
        var state = WithCats(Club());
        state.Move(Tom, new Position(-1, -0.25));
        state.Move(Felix, new Position(1, -0.25));
        state.PlayTrack(Tom, "techno", Now);

        var soon = Assert.Throws<DomainException>(() => state.PlayTrack(Felix, "funk", Now + RoomState.TrackCooldown - TimeSpan.FromSeconds(1)));
        var same = Assert.Throws<DomainException>(() => state.PlayTrack(Felix, "techno", Now + RoomState.TrackCooldown));
        var later = state.PlayTrack(Felix, "funk", Now + RoomState.TrackCooldown);

        Assert.Multiple(() =>
        {
            Assert.That(soon!.Message, Is.EqualTo("The record is still spinning: pick another track in a few seconds."));
            Assert.That(same!.Message, Is.EqualTo("Techno is playing already."));
            Assert.That(later, Is.EqualTo("funk"));
        });
    }

    [Test]
    public void LoopsMixedAtTheBooth_PlayInPlaceOfTheTrack_UntilEveryRowIsOff_OrATrackIsPutOn()
    {
        var state = WithCats(Club());
        state.Move(Tom, new Position(-1, -0.25));

        var on = state.PutLoop(Tom, "beat", "beat-skip", Now);
        var again = state.PutLoop(Tom, "beat", "beat-skip", Now);
        state.PutLoop(Tom, "bass", "bass-c", Now);

        Assert.Multiple(() =>
        {
            Assert.That((on, again), Is.EqualTo((true, false)));
            Assert.That((state.Beat, state.Bass, state.Melody), Is.EqualTo(("beat-skip", "bass-c", (string?)null)));
            Assert.That((state.TrackBy, state.BeatBy, state.BassBy, state.MelodyBy), Is.EqualTo(((Guid?)null, (Guid?)Tom, (Guid?)Tom, (Guid?)null)));
        });

        // The track it was on ends the mix.
        state.PlayTrack(Tom, DjTracks.Default, Now);

        Assert.That((state.Beat, state.Bass, state.Melody), Is.EqualTo(((string?)null, (string?)null, (string?)null)));
    }

    [Test]
    public void Mixing_NeedsTheBooth_AndALoopOfItsRow_AtAPaceThatCantBeHammered()
    {
        var state = WithCats(Club());
        var far = Assert.Throws<DomainException>(() => state.PutLoop(Tom, "beat", "beat-skip", Now));
        state.Move(Tom, new Position(-1, -0.25));
        var wrong = Assert.Throws<DomainException>(() => state.PutLoop(Tom, "beat", "bass-a", Now));
        var noRow = Assert.Throws<DomainException>(() => state.PutLoop(Tom, "drums", null, Now));
        for (var press = 0; press < RoomState.LoopsPerWindow; press++)
        {
            state.PutLoop(Tom, "beat", press % 2 == 0 ? "beat-skip" : "beat-busy", Now);
        }

        var fast = Assert.Throws<DomainException>(() => state.PutLoop(Tom, "beat", "beat-steady", Now));
        var later = state.PutLoop(Tom, "beat", "beat-steady", Now + RoomState.LoopWindow);

        Assert.Multiple(() =>
        {
            Assert.That(far!.Message, Is.EqualTo("Step up to the DJ booth to mix."));
            Assert.That(wrong!.Message, Is.EqualTo("That isn't a loop."));
            Assert.That(noRow!.Message, Is.EqualTo("That isn't a loop."));
            Assert.That(fast!.Message, Is.EqualTo("Easy on the pads: try again in a few seconds."));
            Assert.That(later, Is.True);
        });
    }

    [Test]
    public void WhatTheRoomPlayedBefore_IsPlayedAgain_LeavingOutWhatIsntKnown()
    {
        var state = new RoomState(Club());

        state.Restore(new ClubMusic("tabby/club", "funk", "beat-busy", "bass-gone", null).PutOnBy(Felix, Tom, null, null));

        Assert.Multiple(() =>
        {
            Assert.That((state.Track, state.Beat, state.Bass), Is.EqualTo(("funk", "beat-busy", (string?)null)));
            Assert.That((state.TrackBy, state.BeatBy), Is.EqualTo(((Guid?)Felix, (Guid?)Tom)));
            Assert.That(DjLoops.Rows, Is.EquivalentTo(new[] { "beat", "bass", "melody" }));
        });
    }

    [Test]
    public void WhatAMutedCatPutOn_IsTakenOff_WhateverAnotherChangedSince()
    {
        var state = WithCats(Club());
        state.Move(Tom, new Position(-1, -0.25));
        state.Move(Felix, new Position(1, -0.25));
        state.PlayTrack(Tom, "funk", Now);
        state.PutLoop(Tom, "beat", "beat-skip", Now);
        state.PutLoop(Felix, "bass", "bass-a", Now);

        var dropped = state.DropMusicOf(Tom);
        var again = state.DropMusicOf(Tom);

        Assert.Multiple(() =>
        {
            Assert.That((dropped, again), Is.EqualTo((true, false)));
            Assert.That((state.Track, state.Beat, state.Bass), Is.EqualTo((DjTracks.Default, (string?)null, "bass-a")));
            Assert.That((state.TrackBy, state.BassBy), Is.EqualTo(((Guid?)null, (Guid?)Felix)));
        });
    }

    [Test]
    public void ACatThatLeft_HasItsPaceForgotten()
    {
        var state = WithCats(Club());
        state.Move(Tom, new Position(-1, -0.25));
        for (var press = 0; press < RoomState.LoopsPerWindow; press++)
        {
            state.PutLoop(Tom, "beat", press % 2 == 0 ? "beat-skip" : "beat-busy", Now);
        }

        state.Leave(Tom, "tom-tab");
        state.Join(Tom, "Tom", FurColor.Grey, "tom-tab", Now);
        state.Move(Tom, new Position(-1, -0.25));

        Assert.That(state.PutLoop(Tom, "beat", "beat-steady", Now), Is.True);
    }

    [Test]
    public void InARoom_TheMushroomsInReach_AreTheRoomsPatchesBesideTheCat()
    {
        var patch = new Prop(PropKinds.FieldMushrooms, new Position(3, 1), 0.6);
        var state = WithCats(Club() with { Props = [patch] });

        var far = Assert.Throws<DomainException>(() => state.MushroomsInReach(Tom));
        state.Move(Tom, new Position(3, 0));

        Assert.Multiple(() =>
        {
            Assert.That(far!.Message, Does.Contain("Walk up"));
            Assert.That(state.MushroomsInReach(Tom), Is.EqualTo(new[] { new MushroomPatch("club", new Position(3, 1)) }));
        });
    }

    [Test]
    public void InTheOpenWorld_TheMushroomsInReach_AreNamedByTheirRoomAndTheirSpotInIt()
    {
        // "wood" is the open world's room 10 m east of the origin: its middle is at world (30, 10).
        var wood = new RoomDefinition("wood", "Wood", 20, 20, new Position(0, 0), 100)
        {
            Place = new WorldPlace(10, 0),
            Props = [new Prop(PropKinds.FieldMushrooms, new Position(2, 0), 0.6)],
        };
        var meadow = new RoomDefinition("meadow", "Meadow", 20, 20, new Position(0, 0), 100) { Place = new WorldPlace(0, 0) };
        var world = new OverworldState(new WorldSpace([meadow, wood]), 300);
        world.Join(Tom, "Tom", FurColor.Grey, "tom-tab", Now, "wood");

        world.Move(Tom, new Position(32, 9), Now.AddMinutes(1));

        Assert.That(world.MushroomsInReach(Tom), Is.EqualTo(new[] { new MushroomPatch("wood", new Position(2, 0)) }));
        world.Move(Tom, new Position(12, 9), Now.AddMinutes(3));
        Assert.That(() => world.MushroomsInReach(Tom), Throws.TypeOf<DomainException>().With.Message.Contains("Walk up"));
    }
}
