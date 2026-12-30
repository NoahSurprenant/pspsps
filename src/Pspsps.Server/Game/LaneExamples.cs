using Pspsps.Domain.Homes;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Game;

/// <summary>
/// Made-up neighbours for the admins' preview world, where the lane is looked at before it is published and has none: every
/// style and fence, lit and dark, over the plots the draft has.
/// </summary>
public static class LaneExamples
{
    private sealed record Example(string Name, string Style, string Paint, bool Lit, string Fence, IReadOnlyList<string?> Yard);

    private static readonly Example[] Neighbours =
    [
        new("Mochi", "house-lantern", "tomato", true, "fence-stones", ["yard-topiary", null, "yard-pond", "yard-lantern", null]),
        new("Biscuit", "house-cottage", "honey", true, "fence-picket", ["yard-cat-statue", "yard-bench", "yard-flower-bed", "yard-bird-bath", "yard-lantern"]),
        new("Olive", "house-town", "berry", false, "fence-hedge", ["yard-topiary", "yard-topiary", null, "yard-gnome", null]),
        new("Waffles", "house-cardboard", "kraft", true, "fence-bunting", ["yard-scratcher", "yard-windmill", "yard-yarn-ball", null, "yard-gnome"]),
        new("Clover", "house-mushroom", "tomato", true, "fence-logs", ["yard-topiary", null, "yard-gnome", "yard-flower-bed", "yard-lantern"]),
        new("Shadow", "house-tree", "sky", false, "fence-logs", ["yard-windmill", "yard-blossom-tree", null, "yard-bird-bath", null]),
        new("Noodle", "house-tree", "honey", true, "fence-stones", [null, "yard-windmill", "yard-yarn-ball", "yard-pond", "yard-lantern"]),
        new("Pepper", "house-mushroom", "plum", false, "fence-picket", ["yard-topiary", null, "yard-flower-bed", "yard-bird-bath", "yard-gnome"]),
        new("Pumpkin", "house-cottage", "mint", true, "fence-hedge", ["yard-cat-statue", "yard-scratcher", null, "yard-flower-bed", null]),
        new("Ziggy", "house-town", "sky", true, "fence-picket", ["yard-topiary", "yard-bench", "yard-flower-bed", null, "yard-lantern"]),
        new("Tofu", "house-lantern", "slate", false, "fence-stones", ["yard-blossom-tree", null, null, "yard-pond", "yard-lantern"]),
        new("Duchess", "house-cardboard", "cocoa", true, "fence-bunting", ["yard-scratcher", "yard-cat-statue", null, "yard-yarn-ball", "yard-gnome"]),
    ];

    /// <summary>A neighbour on every plot of <paramref name="rooms"/>.</summary>
    public static IReadOnlyList<PlotView> On(IEnumerable<RoomDefinition> rooms)
    {
        ArgumentNullException.ThrowIfNull(rooms);
        return [.. HomePlot.LaneOf(rooms).SelectMany(room => room.Plots).Select((plot, i) => Of(plot.Id, i))];
    }

    /// <summary>The looks made up here: the tests hold them to the home's own rule.</summary>
    public static IEnumerable<HouseLook> Looks => Neighbours.Select(LookOf);

    private static PlotView Of(string plot, int index)
    {
        var one = Neighbours[index % Neighbours.Length];
        // An owner nobody has: a card asked for says there is no such cat.
        return new PlotView(plot, new Guid(index + 1, 0, 0, new byte[8]), one.Name, HouseLookView.From(LookOf(one)), one.Lit, 1);
    }

    private static HouseLook LookOf(Example one)
    {
        var paint = HouseColours.Sets[one.Paint];
        return new HouseLook(one.Style, paint.Walls, paint.Roof, paint.Door, paint.Trim, one.Fence, one.Yard);
    }
}
