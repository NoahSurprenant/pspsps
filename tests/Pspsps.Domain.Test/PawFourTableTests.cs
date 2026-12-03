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
}
