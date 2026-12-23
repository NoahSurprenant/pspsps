using Pspsps.Domain.Dojo;
using Pspsps.Server.Game;

namespace Pspsps.Server.Test.Game;

/// <summary>A table of Fire Stones as the browser is told it (client/src/types.ts, FireView).</summary>
public sealed class FireViewTests
{
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Bo = Guid.NewGuid();
    private static readonly Guid Cy = Guid.NewGuid();
    private static readonly DateTimeOffset Then = new(2026, 1, 1, 12, 0, 0, TimeSpan.Zero);

    private static FireStones Game(int seats, params int[][] shuffles)
    {
        var queue = new Queue<int[]>(shuffles);
        var game = new FireStones(seats, new Random(3).Next, () => queue.Count > 0 ? queue.Dequeue() : new[] { 1, 2, 3, 4, 5, 6 });
        foreach (var cat in new[] { Ann, Bo, Cy }.Take(seats))
        {
            game.Join(cat, "cat", Then);
        }

        return game;
    }

    [Test]
    public void TheOuterRing_IsSentALetterAStone()
    {
        Assert.That(FireView.Ring, Is.EqualTo("dwfsafwsdfswafws"));
    }

    /// <summary>The numbers under the inner stones are the server's until the cat picks: no cat, not even the one whose turn it is, is told them before.</summary>
    [Test]
    public void BeforeTheStoneIsPicked_NoNumberIsSent_AndAfterAllSixAre_ToEveryCat()
    {
        var game = Game(2, new[] { 4, 2, 6, 1, 3, 5 });
        var before = FireView.From(0, game, Ann, Then);

        game.PickStone(Ann, 2, Then);
        var mine = FireView.From(0, game, Ann, Then);
        var theirs = FireView.From(0, game, Bo, Then);

        Assert.Multiple(() =>
        {
            Assert.That((before.Phase, before.Spin, before.Drawn), Is.EqualTo(("stone", 0, (FireDrawView?)null)));
            Assert.That(before.Choices, Is.Empty);
            Assert.That(mine.Phase, Is.EqualTo("move"));
            Assert.That(mine.Spin, Is.EqualTo(6));
            Assert.That((mine.Drawn!.Number, mine.Drawn.Seat, mine.Drawn.Stone), Is.EqualTo((1, 0, 2)));
            Assert.That(mine.Drawn.Numbers, Is.EqualTo(new[] { 4, 2, 6, 1, 3, 5 }));
            Assert.That(theirs.Drawn!.Numbers, Is.EqualTo(mine.Drawn.Numbers), "the others see the same");
        });
    }

    /// <summary>Each card of the last battle is sent with whether it won: an element's battle's winner gains nothing, so its change alone can't say.</summary>
    [Test]
    public void TheLastBattlesCards_AreSentWithTheirChange_AndWhetherTheyWon()
    {
        var game = Game(2, new[] { 2, 1, 3, 4, 5, 6 });
        game.PickStone(Ann, 0, Then);
        game.Move(Ann, 2, Then);
        foreach (var cat in game.Cats)
        {
            var element = cat.Hand.FirstOrDefault(c => c.Element == Element.Fire) ?? cat.Hand[0];
            game.Pick(cat.Id, element.Id, Then);
        }

        var view = FireView.From(0, game, Ann, Then);

        Assert.That(
            view.Last!.Plays.Select(p => (p.Seat, p.Card.Id, p.Late, p.Change, p.Won)),
            Is.EqualTo(game.LastBattle!.Plays.Select(p => (p.Seat, p.Card.Id, p.Late, p.Change, p.Won))));
    }

    [Test]
    public void OnACardDuelStone_TheCatsToChooseFrom_AreSent()
    {
        // Ann to 2 (fire: a battle of all three, played out); Bo from 5 on 3 to the card-duel stone 8.
        var game = Game(3, new[] { 2, 1, 3, 4, 5, 6 }, new[] { 3, 1, 2, 4, 5, 6 });
        game.PickStone(Ann, 0, Then);
        game.Move(Ann, 2, Then);
        foreach (var cat in game.Cats)
        {
            var element = cat.Hand.FirstOrDefault(c => c.Element == Element.Fire) ?? cat.Hand[0];
            game.Pick(cat.Id, element.Id, Then);
        }

        game.PickStone(Bo, 0, Then);
        game.Move(Bo, 8, Then);
        var view = FireView.From(0, game, Bo, Then);

        Assert.Multiple(() =>
        {
            Assert.That(view.Phase, Is.EqualTo("opponent"));
            Assert.That(view.Opponents, Is.EqualTo(new[] { 0, 2 }));
        });
    }
}
