namespace Pspsps.Domain.Homes;

/// <summary>
/// How a player's house looks from outside: its style, its colours by name, its fence, and what stands on each spot of its
/// front yard (null: nothing). The yard's spots are the same in every yard, so nothing ever stands on the path, before the
/// door or on a neighbour's plot.
/// </summary>
public sealed record HouseLook(
    string Style, string Walls, string Roof, string Door, string Trim, string Fence, IReadOnlyList<string?> Yard)
{
    /// <summary>The yard's spots: by the house left and right of the path, by the fence left and right, and the little one at the gate.</summary>
    public const int YardSpots = 5;

    private const int FirstByTheFence = 2;
    private const int Gate = 4;

    /// <summary>
    /// The house of a player who never changed theirs: one of the free styles and ready paints, picked by their ID, so a lane of
    /// new houses is not a row of the same one, and a house stays what it was.
    /// </summary>
    public static HouseLook DefaultFor(Guid ownerId)
    {
        var bytes = ownerId.ToByteArray();
        var free = HouseCatalog.Styles.Where(style => style.Price == 0).ToList();
        var paint = HouseColours.Sets.Values.ElementAt(bytes[15] % HouseColours.Sets.Count);
        return new HouseLook(
            free[bytes[14] % free.Count].Id, paint.Walls, paint.Roof, paint.Door, paint.Trim, HouseCatalog.PicketFence,
            [null, null, "yard-flower-bed", null, null]);
    }

    /// <summary>Whether this is how the house of <paramref name="ownerId"/> looks without ever being changed.</summary>
    public bool IsDefaultFor(Guid ownerId)
    {
        var plain = DefaultFor(ownerId);
        return (Style, Walls, Roof, Door, Trim, Fence) == (plain.Style, plain.Walls, plain.Roof, plain.Door, plain.Trim, plain.Fence)
            && Yard.SequenceEqual(plain.Yard);
    }

    /// <summary>
    /// Refuses a look that can't be: a style, fence or yard thing there isn't or the player doesn't have (<paramref name="owns"/>),
    /// a colour there isn't, or a thing on a spot it doesn't fit.
    /// </summary>
    public void Check(Func<string, bool> owns)
    {
        ArgumentNullException.ThrowIfNull(owns);
        CheckItem(Style, Shop.ItemKind.HouseStyle, owns);
        CheckItem(Fence, Shop.ItemKind.Fence, owns);
        CheckColour(HouseColours.Walls, Walls);
        CheckColour(HouseColours.Roofs, Roof);
        CheckColour(HouseColours.Doors, Door);
        CheckColour(HouseColours.Trims, Trim);
        if (Yard is not { Count: YardSpots })
        {
            throw new DomainException("That isn't how a front yard is laid out.");
        }

        for (var spot = 0; spot < Yard.Count; spot++)
        {
            if (Yard[spot] is not { } thing)
            {
                continue;
            }

            CheckItem(thing, Shop.ItemKind.YardThing, owns);
            if (!Fits(thing, spot))
            {
                throw new DomainException($"The {HouseCatalog.Find(thing)!.Name} doesn't fit there.");
            }
        }
    }

    /// <summary>Whether the yard thing <paramref name="thing"/> may stand on the yard's spot <paramref name="spot"/>.</summary>
    public static bool Fits(string thing, int spot) => spot is >= 0 and < YardSpots && HouseCatalog.FitOf(thing) switch
    {
        YardFit.Tall => spot < FirstByTheFence,
        YardFit.Low => spot < Gate,
        YardFit.Small => true,
        _ => false,
    };

    private static void CheckItem(string id, Shop.ItemKind kind, Func<string, bool> owns)
    {
        if (HouseCatalog.Find(id) is not { } item || item.Kind != kind)
        {
            throw new DomainException("There is no such thing for a house.");
        }

        if (!owns(item.Id))
        {
            throw new DomainException($"Buy the {item.Name} first.");
        }
    }

    private static void CheckColour(IReadOnlyList<string> colours, string colour)
    {
        if (!colours.Contains(colour))
        {
            throw new DomainException("There is no such color for a house.");
        }
    }
}
