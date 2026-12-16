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

    private static readonly Prop Stage = new(PropKinds.ClubDjStage, new Position(-1, 2.75), 2.6);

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
    public void InARoom_ACatPicksMushroomsBesideAPatch()
    {
        var patch = new Prop(PropKinds.FieldMushrooms, new Position(3, 1), 0.6);
        var state = WithCats(Club() with { Props = [patch] });

        var far = Assert.Throws<DomainException>(() => state.PickMushrooms(Tom, Now));
        state.Move(Tom, new Position(3, 0));

        Assert.Multiple(() =>
        {
            Assert.That(far!.Message, Does.Contain("Walk up"));
            Assert.That(state.PickMushrooms(Tom, Now).Coins, Is.EqualTo(MushroomPatches.Coins));
            Assert.That(() => state.PickMushrooms(Tom, Now), Throws.TypeOf<DomainException>().With.Message.Contains("grow back"));
        });
    }

    [Test]
    public void InTheOpenWorld_ACatPicksMushroomsInWhicheverRoomThePatchIs()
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

        Assert.Multiple(() =>
        {
            Assert.That(world.PickMushrooms(Tom, Now.AddMinutes(1)).Coins, Is.EqualTo(MushroomPatches.Coins));
            Assert.That(() => world.PickMushrooms(Tom, Now.AddMinutes(2)), Throws.TypeOf<DomainException>().With.Message.Contains("grow back"));
        });
        world.Move(Tom, new Position(12, 9), Now.AddMinutes(3));
        Assert.That(() => world.PickMushrooms(Tom, Now.AddMinutes(9)), Throws.TypeOf<DomainException>().With.Message.Contains("Walk up"));
    }
}
