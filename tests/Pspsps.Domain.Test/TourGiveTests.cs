using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;
using Pspsps.Domain.Tours;

namespace Pspsps.Domain.Test;

/// <summary>
/// A cat in the tour guide hat gives a tour of the room it is in: the room's line, said in its chat, at most once every
/// <see cref="TourLines.Cooldown"/>. The room reads the hat from the cat it has, as it was dressed; a home has no tour.
/// </summary>
public sealed class TourGiveTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 26, 12, 0, 0, TimeSpan.Zero);
    private static readonly ChatFilter Open = ChatFilter.Create([]);
    private static readonly Guid Tom = Guid.NewGuid();

    private static RoomState Room(string id, string? hat, Guid? owner = null)
    {
        var state = new RoomState(new RoomDefinition(id, "Room", 10, 6, new Position(1, 2), 5), owner);
        state.Join(Tom, "Tom", FurColor.Grey, "tom-tab", Now, hat: hat);
        return state;
    }

    [Test]
    public void ACatInTheHat_SaysItsRoomsLine_ThroughTheRoomsChat()
    {
        var state = Room("town-square", ShopCatalog.TourGuideHatId);

        var line = state.GiveTour(Tom, Open, Now);

        Assert.Multiple(() =>
        {
            Assert.That((line.PlayerId, line.Text), Is.EqualTo((Tom, TourLines.For("town-square"))));
            Assert.That(state.RecentChat.Select(c => c.Text), Is.EqualTo(new[] { TourLines.For("town-square") }), "kept with the room's chat");
        });
    }

    [Test]
    public void ATour_IsGivenAtMostOnceEveryTenSeconds()
    {
        var state = Room("town-square", ShopCatalog.TourGuideHatId);
        state.GiveTour(Tom, Open, Now);

        var tooSoon = Assert.Throws<DomainException>(() => state.GiveTour(Tom, Open, Now + TourLines.Cooldown - TimeSpan.FromMilliseconds(1)));
        var later = state.GiveTour(Tom, Open, Now + TourLines.Cooldown);

        Assert.Multiple(() =>
        {
            Assert.That(TourLines.Cooldown, Is.EqualTo(TimeSpan.FromSeconds(10)));
            Assert.That(tooSoon!.Message, Does.Contain("Not so fast"));
            Assert.That(later.Text, Is.EqualTo(TourLines.For("town-square")));
            Assert.That(state.RecentChat, Has.Count.EqualTo(2), "the refused tour said nothing");
        });
    }

    [Test]
    public void WithoutTheHat_OrInAHome_ThereIsNoTour_AndNothingIsSaid()
    {
        var bareHeaded = Room("town-square", "party-hat");
        var home = Room("home", ShopCatalog.TourGuideHatId, owner: Tom);

        Assert.Multiple(() =>
        {
            Assert.That(Assert.Throws<DomainException>(() => bareHeaded.GiveTour(Tom, Open, Now))!.Message, Does.Contain("tour guide hat"));
            Assert.That(Assert.Throws<DomainException>(() => home.GiveTour(Tom, Open, Now))!.Message, Does.Contain("no tour"));
            Assert.That(bareHeaded.RecentChat, Is.Empty);
            Assert.That(home.RecentChat, Is.Empty);
        });
    }

    [Test]
    public void TheHat_IsReadAsTheRoomHasTheCatDressed()
    {
        var state = Room("town-square", null);
        var before = Assert.Throws<DomainException>(() => state.GiveTour(Tom, Open, Now));
        state.Dress(Tom, FurColor.Grey, ShopCatalog.TourGuideHatId, null, version: 1);

        Assert.Multiple(() =>
        {
            Assert.That(before!.Message, Does.Contain("tour guide hat"));
            Assert.That(state.GiveTour(Tom, Open, Now).Text, Is.EqualTo(TourLines.For("town-square")));
        });
    }

    [Test]
    public void OutInTheOpenWorld_TheTourIsOfTheRoomTheCatStandsIn_HeardByWhoSeesIt_AndAtMostOnceEveryTenSeconds()
    {
        var square = new RoomDefinition("town-square", "Town Square", 20, 20, new Position(0, 0), 100) { Place = new WorldPlace(0, 0) };
        var world = new OverworldState(new WorldSpace([square]), 300);
        world.Join(Tom, "Tom", FurColor.Grey, "tom-tab", Now, "town-square", hat: ShopCatalog.TourGuideHatId);

        var (line, heard) = world.GiveTour(Tom, Open, Now);
        var tooSoon = Assert.Throws<DomainException>(() => world.GiveTour(Tom, Open, Now + TimeSpan.FromSeconds(9)));

        Assert.Multiple(() =>
        {
            Assert.That(line.Text, Is.EqualTo(TourLines.For("town-square")));
            Assert.That(heard, Does.Contain(Tom));
            Assert.That(tooSoon!.Message, Does.Contain("Not so fast"));
        });
    }
}
