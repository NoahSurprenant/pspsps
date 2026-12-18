namespace Pspsps.Domain.Dojo;

/// <summary>
/// Fire beats snow, snow beats water, water beats fire. Numbered as they are dealt (Duel's Draw): snow keeps the 2 that
/// leaf had, so a seed deals the same cards.
/// </summary>
public enum Element
{
    Fire,
    Water,
    Snow,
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

    /// <summary>In the next round, equal elements go to the lower number, and the player's card counts 2 lower.</summary>
    LowWins,

    /// <summary>The opponent's won card that brings them closest to a set is thrown away (<see cref="Duel.Discarding"/>).</summary>
    Discard,

    /// <summary>The opponent's won cards of this card's colour are thrown away.</summary>
    Wipe,

    /// <summary>
    /// In the next round the circle runs backwards (fire beats water, water beats snow, snow beats fire), and the player's
    /// card counts 2 higher.
    /// </summary>
    Change,

    /// <summary>In the next round the opponent may not play the element that beats this card.</summary>
    Block,
}

/// <summary>A card: an element, a number from 2 to 12, a colour, and perhaps a power.</summary>
public sealed record DuelCard(int Id, Element Element, int Value, CardColour Colour, CardPower Power = CardPower.None)
{
    /// <summary>The element <paramref name="element"/> beats.</summary>
    public static Element BeatenBy(Element element) => element switch
    {
        Element.Fire => Element.Snow,
        Element.Snow => Element.Water,
        _ => Element.Fire,
    };

    /// <summary>The element that beats <paramref name="element"/>.</summary>
    public static Element Beating(Element element) => BeatenBy(BeatenBy(element));
}
