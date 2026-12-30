using Pspsps.Application.Homes;
using Pspsps.Domain.Homes;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;

namespace Pspsps.Server.Game;

/// <summary>Where a plot is in its room (<see cref="HomePlot"/>): the middle of the house on it, in metres from the room's middle.</summary>
[GenerateSerializer, Immutable]
public sealed record PlotSpotView([property: Id(0)] string Id, [property: Id(1)] double X, [property: Id(2)] double Z)
{
    /// <summary>The plots as the browser gets them; null for none, which is not sent.</summary>
    public static IReadOnlyList<PlotSpotView>? From(IReadOnlyList<HomePlot> plots)
    {
        ArgumentNullException.ThrowIfNull(plots);
        return plots.Count == 0 ? null : [.. plots.Select(plot => new PlotSpotView(plot.Id, plot.Spot.X, plot.Spot.Z))];
    }
}

/// <summary>
/// A house's look for the browser, colours by name (<see cref="HouseLook"/>). A look the browser sends back is checked by the
/// home's own rule.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record HouseLookView(
    [property: Id(0)] string Style,
    [property: Id(1)] string Walls,
    [property: Id(2)] string Roof,
    [property: Id(3)] string Door,
    [property: Id(4)] string Trim,
    [property: Id(5)] string Fence,
    [property: Id(6)] IReadOnlyList<string?> Yard)
{
    public static HouseLookView From(HouseLook look)
    {
        ArgumentNullException.ThrowIfNull(look);
        return new(look.Style, look.Walls, look.Roof, look.Door, look.Trim, look.Fence, look.Yard);
    }

    public HouseLook ToLook() => new(Style ?? "", Walls ?? "", Roof ?? "", Door ?? "", Trim ?? "", Fence ?? "", Yard ?? []);

    /// <summary>Whether it is the same look, spot by spot.</summary>
    public bool SameAs(HouseLookView? other) =>
        other is not null && this with { Yard = other.Yard } == other && Yard.SequenceEqual(other.Yard);
}

/// <summary>
/// A plot of the lane as it is now: whose house stands there and how it looks, or nobody's (no owner). <see cref="Lit"/> says
/// the owner is online and does not keep the lights off: nobody is told which of the two it is when it is dark. Of two views of
/// one plot the higher <see cref="Version"/> is the newer.
/// </summary>
[GenerateSerializer, Immutable]
public sealed record PlotView(
    [property: Id(0)] string Plot,
    [property: Id(1)] Guid? OwnerId,
    [property: Id(2)] string? OwnerName,
    [property: Id(3)] HouseLookView? Look,
    [property: Id(4)] bool Lit,
    [property: Id(5)] long Version)
{
    public static PlotView Empty(string plot, long version) => new(plot, null, null, null, false, version);

    public static PlotView From(LaneHouse house, bool online, long version)
    {
        ArgumentNullException.ThrowIfNull(house);
        return new(house.PlotId, house.OwnerId, house.OwnerName, HouseLookView.From(house.Look), online && !house.LightsOff, version);
    }

    /// <summary>Whether it shows the same as <paramref name="other"/>, whichever is newer.</summary>
    public bool ShowsAs(PlotView? other) =>
        other is not null && Plot == other.Plot && OwnerId == other.OwnerId && OwnerName == other.OwnerName && Lit == other.Lit
        && (Look is null ? other.Look is null : Look.SameAs(other.Look));
}

/// <summary>
/// One thing for the outside of a house: what it is, its price, whether the player has it, and, for a yard thing, the spots of
/// the yard it fits on.
/// </summary>
public sealed record OutsideItemView(string Id, string Name, string Kind, int Price, bool Owned, IReadOnlyList<int>? Spots);

/// <summary>What the player can make of the outside of their house: everything there is, their coins, and how it looks now.</summary>
public sealed record OutsideView(IReadOnlyList<OutsideItemView> Items, int Coins, HouseLookView Look)
{
    public static OutsideView From(HouseLook look, int coins, IReadOnlyCollection<string> owned)
    {
        ArgumentNullException.ThrowIfNull(owned);
        return new([.. HouseCatalog.All.Select(item => ItemOf(item, owned))], coins, HouseLookView.From(look));
    }

    private static OutsideItemView ItemOf(ShopItem item, IReadOnlyCollection<string> owned) => new(
        item.Id, item.Name, item.Kind.ToString(), item.Price, HouseCatalog.IsFree(item.Id) || owned.Contains(item.Id),
        item.Kind == ItemKind.YardThing ? [.. Enumerable.Range(0, HouseLook.YardSpots).Where(spot => HouseLook.Fits(item.Id, spot))] : null);
}
