using Pspsps.Domain.Homes;
using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;

namespace Pspsps.Domain.Test;

/// <summary>The outside of a player's house: what it may be made of, and buying that in the front yard.</summary>
public sealed class HouseLookTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 30, 12, 0, 0, TimeSpan.Zero);

    private static readonly HouseLook Free = new(
        HouseCatalog.Cottage, "honey", "brick", "teal", "cream", HouseCatalog.PicketFence, [null, null, "yard-flower-bed", "yard-yarn-ball", null]);

    private static readonly RoomDefinition Lane =
        RoomCatalog.Default with { Id = "lane", Plots = [new HomePlot("lane-1", new Position(0, 0))] };

    [Test]
    public void AHouseNeverChanged_IsAFreeOne_TheSameEveryTime_AndNotEveryoneTheSame()
    {
        var owners = Enumerable.Range(0, 200).Select(_ => Guid.CreateVersion7()).ToList();
        var looks = owners.Select(HouseLook.DefaultFor).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(looks.TrueForAll(look => HouseCatalog.IsFree(look.Style) && HouseCatalog.IsFree(look.Fence)), Is.True);
            Assert.That(looks.Select(look => look.Style).Distinct().Count(), Is.EqualTo(2), "both free styles");
            Assert.That(looks.Select(look => look.Walls).Distinct().Count(), Is.EqualTo(HouseColours.Sets.Count));
            Assert.That(HouseLook.DefaultFor(owners[0]) with { Yard = looks[0].Yard }, Is.EqualTo(looks[0]));
            Assert.DoesNotThrow(() => looks.ForEach(look => look.Check(HouseCatalog.IsFree)));
        });
    }

    [Test]
    public void Dressing_KeepsTheLook_AndCountsAsAChange()
    {
        var home = Home.Create(Guid.CreateVersion7());

        home.Dress(Free, HouseCatalog.IsFree);

        Assert.That((home.Look, home.Version), Is.EqualTo((Free, 1)));
    }

    [Test]
    public void WhatThePlayerDoesNotHave_IsRefused_AndTheHouseStaysAsItWas()
    {
        var home = Home.Create(Guid.CreateVersion7());
        var before = home.Look.Style;

        var style = Assert.Throws<DomainException>(() => home.Dress(Free with { Style = "house-tree" }, HouseCatalog.IsFree));
        var yard = Assert.Throws<DomainException>(() => home.Dress(Free with { Yard = ["yard-bench", null, null, null, null] }, HouseCatalog.IsFree));

        Assert.Multiple(() =>
        {
            Assert.That(style!.Message, Is.EqualTo("Buy the Treehouse first."));
            Assert.That(yard!.Message, Is.EqualTo("Buy the Garden bench first."));
            Assert.That((home.Look.Style, home.Version), Is.EqualTo((before, 0)));
        });
    }

    [Test]
    public void ALookThatCannotBe_IsRefused()
    {
        var home = Home.Create(Guid.CreateVersion7());
        HouseLook[] wrong =
        [
            Free with { Style = "house-castle" },
            Free with { Style = HouseCatalog.PicketFence },
            Free with { Fence = "" },
            Free with { Walls = "#ff0000" },
            Free with { Roof = "honey" },
            Free with { Door = "" },
            Free with { Trim = "teal" },
            Free with { Yard = [null, null] },
            Free with { Yard = ["house-cottage", null, null, null, null] },
        ];

        Assert.Multiple(() =>
        {
            foreach (var look in wrong)
            {
                Assert.Throws<DomainException>(() => home.Dress(look, _ => true), look.ToString());
            }
        });
    }

    [Test]
    public void WhatIsTall_StandsByTheHouse_AndOnlySmallThingsByTheGate()
    {
        static IEnumerable<int> Spots(string thing) => Enumerable.Range(-1, 7).Where(spot => HouseLook.Fits(thing, spot));

        Assert.Multiple(() =>
        {
            Assert.That(Spots("yard-cat-statue"), Is.EqualTo(new[] { 0, 1 }));
            Assert.That(Spots("yard-pond"), Is.EqualTo(new[] { 0, 1, 2, 3 }));
            Assert.That(Spots("yard-lantern"), Is.EqualTo(new[] { 0, 1, 2, 3, 4 }));
            Assert.That(Spots("house-cottage"), Is.Empty);
            Assert.That(HouseCatalog.YardThings.Where(thing => HouseCatalog.FitOf(thing.Id) is null), Is.Empty);
        });
    }

    [Test]
    public void Prices_AreAsAgreed_AndEveryPaintOfTheReadySets_IsOneThereIs()
    {
        Assert.Multiple(() =>
        {
            Assert.That(HouseCatalog.Styles.Where(style => style.Price == 0).Select(style => style.Name), Is.EqualTo(new[] { "Cottage", "Cardboard castle" }));
            Assert.That(HouseCatalog.Styles.Where(style => style.Price > 0).Select(style => style.Price), Is.All.InRange(500, 1200));
            Assert.That(HouseCatalog.YardThings.Select(thing => thing.Price), Is.All.InRange(0, 300));
            Assert.That(HouseCatalog.All.Select(item => item.Id), Is.Unique);
            Assert.That(HouseCatalog.All.Select(item => item.Id.Length), Is.All.LessThanOrEqualTo(32), "the longest the database keeps");
            foreach (var (name, paint) in HouseColours.Sets)
            {
                Assert.DoesNotThrow(() => (Free with { Walls = paint.Walls, Roof = paint.Roof, Door = paint.Door, Trim = paint.Trim }).Check(_ => true), name);
            }
        });
    }

    [Test]
    public void BoughtOnTheLane_OnceAndForGood_AndNowhereElse()
    {
        var player = Player.CreateGuest("Tom", FurColor.Grey, Now);
        player.EarnCoins(1000);

        var elsewhere = Assert.Throws<DomainException>(() => player.BuyForTheYard("house-town", RoomCatalog.Find("shop"), Now));
        var fromTheCatalogue = Assert.Throws<DomainException>(() => player.Buy("house-town", RoomCatalog.Find("shop"), Now));
        var aHat = Assert.Throws<DomainException>(() => player.BuyForTheYard("crown", Lane, Now));
        player.BuyForTheYard("house-town", Lane, Now);
        var again = Assert.Throws<DomainException>(() => player.BuyForTheYard("house-town", Lane, Now));
        var tooDear = Assert.Throws<DomainException>(() => player.BuyForTheYard("house-lantern", Lane, Now));
        var worn = Assert.Throws<DomainException>(() => player.Wear("house-town"));

        Assert.Multiple(() =>
        {
            Assert.That(elsewhere!.Message, Is.EqualTo(Player.BuyInTheYard));
            Assert.That(fromTheCatalogue!.Message, Is.EqualTo(Player.BuyInTheYard));
            Assert.That(aHat!.Message, Is.EqualTo("There is no such thing for a house."));
            Assert.That(again!.Message, Is.EqualTo("You already have the Town house."));
            Assert.That(tooDear!.Message, Is.EqualTo("The Lantern house costs 1200 coins. You have 500."));
            Assert.That(worn!.Message, Does.Contain("not on your cat"));
            Assert.That((player.Coins, player.Owns("house-town"), player.Owns("house-tree"), player.Owns(HouseCatalog.Cottage)), Is.EqualTo((500, true, false, true)));
            Assert.That(HouseCatalog.All.Where(item => ShopCatalog.SoldIn(item, RoomCatalog.ShopId, mallOpen: false)), Is.Empty);
        });
    }
}
