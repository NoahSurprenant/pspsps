namespace Pspsps.Domain.Dojo;

/// <summary>Fire beats leaf, leaf beats water, water beats fire.</summary>
public enum Element
{
    Fire,
    Water,
    Leaf,
}

public enum CardColour
{
    Red,
    Orange,
    Yellow,
    Green,
    Blue,
    Purple,
}

/// <summary>What a power card does when it wins its round.</summary>
public enum CardPower
{
    None,

    /// <summary>The player's next card counts 2 higher.</summary>
    Raise,

    /// <summary>The opponent's next card counts 2 lower.</summary>
    Lower,

    /// <summary>In the next round, equal elements go to the lower number.</summary>
    LowWins,

    /// <summary>One of the opponent's won cards of the element this card beats is thrown away.</summary>
    Discard,

    /// <summary>The opponent's won cards of this card's colour are thrown away.</summary>
    Wipe,

    /// <summary>In the next round the elements change: fire becomes leaf, leaf becomes water, water becomes fire.</summary>
    Change,

    /// <summary>In the next round the opponent may not play the element this card beats.</summary>
    Block,
}

/// <summary>A card: an element, a number from 2 to 12, a colour, and perhaps a power.</summary>
public sealed record DuelCard(int Id, Element Element, int Value, CardColour Colour, CardPower Power = CardPower.None)
{
    /// <summary>The element <paramref name="element"/> beats.</summary>
    public static Element BeatenBy(Element element) => element switch
    {
        Element.Fire => Element.Leaf,
        Element.Leaf => Element.Water,
        _ => Element.Fire,
    };
}
