using Pspsps.Domain.Dojo;
using Pspsps.Server.Game;

namespace Pspsps.Server.Test.Game;

/// <summary>A duel's cards as the browser is told them: each element by its name (client/src/types.ts, CardView).</summary>
public sealed class DuelViewTests
{
    [TestCase(Element.Fire, "fire")]
    [TestCase(Element.Water, "water")]
    [TestCase(Element.Snow, "snow")]
    public void ACard_IsSentWithItsElementsName(Element element, string name)
    {
        var card = CardView.From(new DuelCard(7, element, 5, CardColour.Blue, CardPower.LowWins));

        Assert.That(card, Is.EqualTo(new CardView(7, name, 5, "blue", "lowWins")));
    }
}
