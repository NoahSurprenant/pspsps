namespace Pspsps.Domain.Shop;

/// <summary>
/// What an item is, which says where it goes: a cat wears one hat, one collar, one thing on its feet, one on its body, one on
/// its face, one thing for its front paws (<see cref="Hand"/>), and always exactly one fur; furniture goes in the player's home (<see cref="Homes.Home"/>).
/// </summary>
public enum ItemKind
{
    Hat,
    Collar,
    Fur,
    Furniture,

    /// <summary>On the paws: sandals.</summary>
    Feet,

    /// <summary>Round the body: a robe.</summary>
    Body,

    /// <summary>Over the lower face: a mask.</summary>
    Face,

    /// <summary>On or in the front paws, one at a time: cuffs or bracers worn on them, or a thing held.</summary>
    Hand,

    /// <summary>What a house on the lane is built as (<see cref="Homes.HouseCatalog"/>).</summary>
    HouseStyle,

    /// <summary>What a front yard is fenced with.</summary>
    Fence,

    /// <summary>What stands in a front yard.</summary>
    YardThing,
}
