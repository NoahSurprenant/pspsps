using Pspsps.Domain.PawFour;

namespace Pspsps.Domain.Test;

public sealed class PawFourTableTests
{
    private static readonly Guid Ann = Guid.NewGuid();
    private static readonly Guid Bo = Guid.NewGuid();
    private static readonly Guid Cat = Guid.NewGuid();
    private static readonly DateTimeOffset Then = new(2026, 1, 1, 12, 0, 0, TimeSpan.Zero);

    private static PawFourTable Seated()
    {
        var table = new PawFourTable();
        table.Sit(Ann, "Ann", Then);
        table.Sit(Bo, "Bo", Then);
        return table;
    }

    /// <summary>Red and yellow dropping in turn into <paramref name="columns"/>; what the last drop pays.</summary>
    private static IReadOnlyList<PawFourPay> Play(PawFourTable table, DateTimeOffset at, params int[] columns)
    {
        IReadOnlyList<PawFourPay> pays = [];
        foreach (var column in columns)
        {
            pays = table.Drop(table.Turn == PawFourTable.Red ? table.RedSeat!.Value.Id : table.YellowSeat!.Value.Id, column, at);
        }

        return pays;
    }

    [Test]
    public void OneCat_Waits_AndTwoStartAGame_RedFirst_WhileAThirdOnlyWatches()
    {
        var table = new PawFourTable();
        table.Sit(Ann, "Ann", Then);
        Assert.That(table.State, Is.EqualTo(PawFourState.Waiting));

        table.Sit(Bo, "Bo", Then);
        table.Sit(Cat, "Cat", Then);

        Assert.Multiple(() =>
        {
            Assert.That(table.State, Is.EqualTo(PawFourState.Playing));
            Assert.That(table.Turn, Is.EqualTo(PawFourTable.Red));
            Assert.That(table.Has(Cat), Is.False);
        });
    }

    [Test]
    public void APiece_FallsToTheLowestEmptySpace_AndTheTurnPasses()
    {
        var table = Seated();

        Play(table, Then, 3, 3);

        Assert.Multiple(() =>
        {
            Assert.That(table.Cells[3], Is.EqualTo(PawFourTable.Red));
            Assert.That(table.Cells[10], Is.EqualTo(PawFourTable.Yellow));
            Assert.That(table.Turn, Is.EqualTo(PawFourTable.Red));
        });
    }

    [Test]
    public void OutOfTurn_AWatcher_AFullColumn_OrNoSuchColumn_IsRefused()
    {
        var table = Seated();
        Assert.Throws<DomainException>(() => table.Drop(Bo, 0, Then));
        Assert.Throws<DomainException>(() => table.Drop(Cat, 0, Then));
        Assert.Throws<DomainException>(() => table.Drop(Ann, 7, Then));
        Play(table, Then, 0, 0, 0, 0, 0, 0);
        Assert.Throws<DomainException>(() => table.Drop(Ann, 0, Then));
    }

    [TestCase(new[] { 0, 0, 1, 1, 2, 2, 3 }, TestName = "across")]
    [TestCase(new[] { 0, 1, 0, 1, 0, 1, 0 }, TestName = "up")]
    [TestCase(new[] { 0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3 }, TestName = "slanting up")]
    [TestCase(new[] { 6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3 }, TestName = "slanting down")]
    public void FourInALine_Wins(int[] columns)
    {
        var table = Seated();

        var pays = Play(table, Then.AddMinutes(1), columns);

        Assert.Multiple(() =>
        {
            Assert.That(table.State, Is.EqualTo(PawFourState.Won));
            Assert.That(table.Winner, Is.EqualTo(Ann));
            Assert.That(table.Line, Has.Count.EqualTo(4));
            Assert.That(pays, Is.EqualTo(new[] { new PawFourPay(Ann, PawFourTable.WinCoins) }));
        });
    }

    [Test]
    public void AGameOverInSeconds_PaysNothing()
    {
        var table = Seated();

        Assert.That(Play(table, Then.AddSeconds(5), 0, 1, 0, 1, 0, 1, 0), Is.Empty);
    }

    [Test]
    public void AFullBoardWithNoLine_IsADraw_PayingBoth()
    {
        var table = Seated();

        // Columns filled in an order that never makes four.
        var pays = Play(table, Then.AddMinutes(2),
            6, 0, 5, 4, 1, 0, 0, 6, 4, 4, 2, 2, 3, 5, 5, 4, 6, 1, 5, 4, 0, 0, 2, 2, 3, 5, 0, 1, 1, 6, 4, 1, 3, 6, 1, 6, 2, 2, 5, 3, 3, 3);

        Assert.Multiple(() =>
        {
            Assert.That(table.State, Is.EqualTo(PawFourState.Drawn));
            Assert.That(pays.Select(p => p.Coins), Is.EqualTo(new[] { PawFourTable.DrawCoins, PawFourTable.DrawCoins }));
        });
    }

    [Test]
    public void ARematch_StartsAnEmptyBoard_WithTheOtherColourFirst()
    {
        var table = Seated();
        Play(table, Then, 0, 1, 0, 1, 0, 1, 0);

        table.Sit(Bo, "Bo", Then);

        Assert.Multiple(() =>
        {
            Assert.That(table.State, Is.EqualTo(PawFourState.Playing));
            Assert.That(table.Turn, Is.EqualTo(PawFourTable.Yellow));
            Assert.That(table.Cells, Is.EqualTo(new string(PawFourTable.Empty, 42)));
        });
    }

    [Test]
    public void LeavingAGame_LosesIt_AndTheSeatIsFree()
    {
        var table = Seated();
        Play(table, Then, 0, 1, 0, 1, 0, 1, 2);

        var pays = table.Stand(Bo, Then.AddMinutes(1));

        Assert.Multiple(() =>
        {
            Assert.That(table.Winner, Is.EqualTo(Ann));
            Assert.That(table.YellowSeat, Is.Null);
            Assert.That(pays, Has.Count.EqualTo(1));
        });

        table.Sit(Cat, "Cat", Then.AddMinutes(2));
        Assert.That(table.State, Is.EqualTo(PawFourState.Playing));
    }

    [Test]
    public void AnIdleOpponent_CanBeClaimedAgainst_OnlyAfterAWhile_AndOnlyByTheOneWaiting()
    {
        var table = Seated();
        Play(table, Then, 0);

        table.Sit(Ann, "Ann", Then.AddSeconds(30));
        table.Sit(Bo, "Bo", Then.AddMinutes(2));
        Assert.That(table.State, Is.EqualTo(PawFourState.Playing));

        table.Sit(Ann, "Ann", Then.AddMinutes(2));
        Assert.That(table.Winner, Is.EqualTo(Ann));
    }

    [Test]
    public void ATableAbandoned_IsFreeForANewcomer()
    {
        var table = Seated();

        table.Sit(Cat, "Cat", Then.AddMinutes(4));

        Assert.Multiple(() =>
        {
            Assert.That(table.RedSeat!.Value.Id, Is.EqualTo(Cat));
            Assert.That(table.YellowSeat, Is.Null);
            Assert.That(table.State, Is.EqualTo(PawFourState.Waiting));
        });
    }

    // The table cat, playing a lone cat that asks. Its choices are the first it likes when the die says 0: the middle
    // column while there is room, unless it can win or must block.
    private static PawFourTable WithTheTableCat()
    {
        var table = new PawFourTable(_ => 0);
        table.Sit(Ann, "Ann", Then);
        table.Invite(Ann, Then);
        return table;
    }

    private static char At(PawFourTable table, int column, int row) => table.Cells[(row * PawFourTable.Columns) + column];

    [Test]
    public void ALoneCat_AsksTheTableCatToPlay_AndAGameStartsWithTheCatToMove()
    {
        var table = WithTheTableCat();

        Assert.Multiple(() =>
        {
            Assert.That(table.YellowSeat, Is.EqualTo((PawFourTable.House, PawFourTable.HouseName)));
            Assert.That(table.State, Is.EqualTo(PawFourState.Playing));
            Assert.That(table.Turn, Is.EqualTo(PawFourTable.Red));
            Assert.That(table.Has(PawFourTable.House), Is.True);
        });
    }

    [Test]
    public void TheTableCat_AnswersEachPieceAtOnce_SoItIsTheCatsTurnAgain()
    {
        var table = WithTheTableCat();

        table.Drop(Ann, 0, Then);

        Assert.Multiple(() =>
        {
            Assert.That(At(table, 0, 0), Is.EqualTo(PawFourTable.Red));
            Assert.That(At(table, 3, 0), Is.EqualTo(PawFourTable.Yellow), "the middle column");
            Assert.That(table.Turn, Is.EqualTo(PawFourTable.Red));
        });
    }

    [Test]
    public void TheTableCat_BlocksThreeInAColumn()
    {
        var table = WithTheTableCat();

        table.Drop(Ann, 0, Then);
        table.Drop(Ann, 0, Then);
        table.Drop(Ann, 0, Then);

        Assert.That(At(table, 0, 3), Is.EqualTo(PawFourTable.Yellow), "on top of the three");
    }

    [Test]
    public void TheTableCat_TakesAWinWhenItHasOne_AndNobodyIsPaid()
    {
        var table = WithTheTableCat();
        var later = Then.AddMinutes(1);

        // Two columns of two beside each other threaten nothing: the table cat stacks the middle to four.
        table.Drop(Ann, 0, later);
        table.Drop(Ann, 1, later);
        table.Drop(Ann, 0, later);
        var pays = table.Drop(Ann, 1, later);

        Assert.Multiple(() =>
        {
            Assert.That(table.State, Is.EqualTo(PawFourState.Won));
            Assert.That(table.Winner, Is.EqualTo(PawFourTable.House));
            Assert.That(pays, Is.Empty);
        });
    }

    [Test]
    public void ACatThatBeatsTheTableCat_IsPaidLessThanForBeatingACat_AndTheTableCatIsPaidNothing()
    {
        var table = WithTheTableCat();
        var later = Then.AddMinutes(1);

        // A slant from the bottom left, finished through the piece that had to block the middle column.
        foreach (var column in new[] { 0, 1, 1, 3, 2, 0 })
        {
            table.Drop(Ann, column, later);
        }

        var pays = table.Drop(Ann, 2, later);

        Assert.Multiple(() =>
        {
            Assert.That(table.Winner, Is.EqualTo(Ann));
            Assert.That(pays, Is.EqualTo(new[] { new PawFourPay(Ann, PawFourTable.HouseWinCoins) }));
            Assert.That(PawFourTable.HouseWinCoins, Is.LessThan(PawFourTable.WinCoins));
        });
    }

    [Test]
    public void TheTableCat_OnlyPlaysACatSittingAlone()
    {
        var empty = new PawFourTable();
        var full = Seated();

        Assert.Multiple(() =>
        {
            Assert.That(() => empty.Invite(Ann, Then), Throws.TypeOf<DomainException>());
            Assert.That(() => full.Invite(Ann, Then), Throws.TypeOf<DomainException>());
        });
    }

    [Test]
    public void WhenTheCatGetsUp_TheTableCatGoesToo_AndTheTableIsFree()
    {
        var table = WithTheTableCat();
        table.Drop(Ann, 0, Then);

        var pays = table.Stand(Ann, Then);

        Assert.Multiple(() =>
        {
            Assert.That(pays, Is.Empty);
            Assert.That(table.RedSeat, Is.Null);
            Assert.That(table.YellowSeat, Is.Null);
            Assert.That(table.State, Is.EqualTo(PawFourState.Waiting));
        });
    }

    [Test]
    public void AfterAGameWithTheTableCat_AskingAgainStartsAnother_AndTheTableCatMovesFirstThisTime()
    {
        var table = WithTheTableCat();
        foreach (var column in new[] { 0, 1, 0, 1 })
        {
            table.Drop(Ann, column, Then);
        }

        table.Sit(Ann, "Ann", Then);

        Assert.Multiple(() =>
        {
            Assert.That(table.State, Is.EqualTo(PawFourState.Playing));
            Assert.That(At(table, 3, 0), Is.EqualTo(PawFourTable.Yellow), "yellow started, in the middle");
            Assert.That(table.Turn, Is.EqualTo(PawFourTable.Red));
        });
    }

    [Test]
    public void ACatLeftAloneInTheYellowSeat_AsksTheTableCat_WhoTakesRedAndMovesFirst()
    {
        var table = new PawFourTable(_ => 0);
        table.Sit(Ann, "Ann", Then);
        table.Sit(Bo, "Bo", Then);
        table.Stand(Ann, Then);

        table.Invite(Bo, Then);

        Assert.Multiple(() =>
        {
            Assert.That(table.RedSeat, Is.EqualTo((PawFourTable.House, PawFourTable.HouseName)));
            Assert.That(At(table, 3, 0), Is.EqualTo(PawFourTable.Red), "red starts: the table cat, in the middle");
            Assert.That(table.Turn, Is.EqualTo(PawFourTable.Yellow));
        });
    }

    [Test]
    public void ACatWhoseOpponentGotUpAfterAGame_AsksTheTableCat_AndANewGameStarts()
    {
        var table = Seated();
        Play(table, Then, 0, 1, 0, 1, 0, 1, 0);
        Assert.That(table.State, Is.EqualTo(PawFourState.Won));
        table.Stand(Bo, Then);

        table.Invite(Ann, Then);

        Assert.Multiple(() =>
        {
            Assert.That(table.State, Is.EqualTo(PawFourState.Playing));
            Assert.That(table.YellowSeat?.Id, Is.EqualTo(PawFourTable.House));
            Assert.That(table.Cells.Count(c => c != PawFourTable.Empty), Is.LessThanOrEqualTo(1), "a fresh board");
        });
    }

    [Test]
    public void BeatingTheTableCatInUnderTwentySeconds_PaysNothing()
    {
        var table = WithTheTableCat();
        foreach (var column in new[] { 0, 1, 1, 3, 2, 0 })
        {
            table.Drop(Ann, column, Then);
        }

        var pays = table.Drop(Ann, 2, Then.AddSeconds(5));

        Assert.Multiple(() =>
        {
            Assert.That(table.Winner, Is.EqualTo(Ann));
            Assert.That(pays, Is.Empty);
        });
    }

    [Test]
    public void TheTableCat_BlocksThreeInARow()
    {
        // The die says 1: it starts in the column left of the middle, so the right of the bottom row is open.
        var table = new PawFourTable(_ => 1);
        table.Sit(Ann, "Ann", Then);
        table.Invite(Ann, Then);

        table.Drop(Ann, 4, Then);
        table.Drop(Ann, 5, Then);
        table.Drop(Ann, 6, Then);

        Assert.That(At(table, 3, 0), Is.EqualTo(PawFourTable.Yellow), "beside the three");
    }

    // The browser draws the table's own cat in its own look, and knows it by this ID (client/src/pawFourScene.ts).
    [Test]
    public void TheTablesOwnCat_HasTheIdTheBrowserKnowsItBy()
    {
        Assert.That(PawFourTable.House, Is.EqualTo(new Guid("7ab1eca7-0000-4000-8000-000000000004")));
    }
}
