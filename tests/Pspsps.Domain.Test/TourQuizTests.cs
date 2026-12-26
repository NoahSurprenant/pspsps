using Pspsps.Domain.Players;
using Pspsps.Domain.Rooms;
using Pspsps.Domain.Shop;
using Pspsps.Domain.Tours;

namespace Pspsps.Domain.Test;

/// <summary>
/// The tour booth's quiz: eight questions drawn from the pool in a random order, seven right to pass, as often as a cat
/// likes until it passes, for cats 45 days old or more; passing gives the tour guide hat, once.
/// </summary>
public sealed class TourQuizTests
{
    private static readonly DateTimeOffset Born = new(2026, 10, 1, 12, 0, 0, TimeSpan.Zero);

    private static readonly DateTimeOffset OldEnough = Born + TourQuiz.MinimumAge;

    private static Player Cat() => Player.CreateGuest("Guide", FurColor.Grey, Born);

    // The quiz dealt: the first eight questions of the pool, dealt at <at>.
    private static DealtTourQuiz Dealt(DateTimeOffset at) => new([.. TourQuiz.Questions.Take(TourQuiz.Length).Select(q => q.Id)], at);

    // The dealt questions, each answered right but the first <wrong>.
    private static List<TourAnswer?> Answers(int wrong) =>
        [.. TourQuiz.Questions.Take(TourQuiz.Length).Select((q, i) => (TourAnswer?)new TourAnswer(q.Id, i < wrong ? (q.Answer + 1) % q.Choices.Count : q.Answer))];

    [Test]
    public void ThePool_HasMoreQuestionsThanAQuiz_EachWithFourChoicesAndOneAnswer_NoneRepeated()
    {
        Assert.Multiple(() =>
        {
            Assert.That(TourQuiz.Length, Is.EqualTo(8));
            Assert.That(TourQuiz.PassMark, Is.EqualTo(7));
            Assert.That(TourQuiz.MinimumAge, Is.EqualTo(TimeSpan.FromDays(45)));
            Assert.That(TourQuiz.Questions, Has.Count.GreaterThan(TourQuiz.Length));
            Assert.That(TourQuiz.Questions.Select(q => q.Id), Is.Unique);
            Assert.That(TourQuiz.Questions.Select(q => q.Text), Is.Unique);
            Assert.That(TourQuiz.Questions.Select(q => q.Choices.Count), Has.All.EqualTo(4));
            Assert.That(TourQuiz.Questions.Select(q => q.Choices.Distinct().Count()), Has.All.EqualTo(4), "four different choices");
            Assert.That(TourQuiz.Questions.Select(q => q.Answer), Has.All.InRange(0, 3));
        });
    }

    [Test]
    public void AQuiz_IsEightDifferentQuestions_FromThePool_InARandomOrder()
    {
        var first = TourQuiz.Deal(new Random(1));
        var second = TourQuiz.Deal(new Random(2));

        Assert.Multiple(() =>
        {
            Assert.That(first, Has.Count.EqualTo(TourQuiz.Length));
            Assert.That(first.Select(q => q.Id), Is.Unique);
            Assert.That(first, Is.SubsetOf(TourQuiz.Questions));
            Assert.That(second.Select(q => q.Id), Is.Not.EqualTo(first.Select(q => q.Id)), "another draw, another quiz");
        });
    }

    [TestCase(0, 8, true)]
    [TestCase(1, 7, true)]
    [TestCase(2, 6, false)]
    [TestCase(8, 0, false)]
    public void SevenRightOfEight_Passes(int wrong, int right, bool passed)
    {
        var result = TourQuiz.Grade(Dealt(OldEnough), Answers(wrong), OldEnough);

        Assert.That((result.Correct, result.Passed), Is.EqualTo((right, passed)));
    }

    [Test]
    public void AQuiz_IsGradedOnlyWithEveryDealtQuestionAnsweredOnce()
    {
        var dealt = Dealt(OldEnough);
        var all = Answers(0);
        var twice = all.Take(7).Append(all[0]).ToList();
        var unknown = all.Take(7).Append(new TourAnswer(-1, 0)).ToList();
        var offTheCard = all.Take(7).Append(all[7]! with { Choice = 4 }).ToList();
        var missing = all.Take(7).Append(null).ToList();

        Assert.Multiple(() =>
        {
            Assert.Throws<DomainException>(() => TourQuiz.Grade(dealt, [.. all.Take(7)], OldEnough), "seven answers");
            Assert.Throws<DomainException>(() => TourQuiz.Grade(dealt, twice, OldEnough), "a question answered twice");
            Assert.Throws<DomainException>(() => TourQuiz.Grade(dealt, unknown, OldEnough), "a question that isn't in the pool");
            Assert.Throws<DomainException>(() => TourQuiz.Grade(dealt, offTheCard, OldEnough), "a choice that isn't there");
            Assert.Throws<DomainException>(() => TourQuiz.Grade(dealt, missing, OldEnough), "an answer that is nothing");
        });
    }

    [Test]
    public void OnlyTheQuestionsDealt_AreGraded_NotOnesTheCatPicks_AndOnlyWhileTheDealIsFresh()
    {
        // Eight questions of the pool the cat picked for itself, all right: none of them was dealt but the first.
        var picked = TourQuiz.Questions.Skip(TourQuiz.Length - 2).Take(TourQuiz.Length)
            .Select(q => (TourAnswer?)new TourAnswer(q.Id, q.Answer)).ToList();
        var dealt = Dealt(OldEnough);

        Assert.Multiple(() =>
        {
            Assert.That(Assert.Throws<DomainException>(() => TourQuiz.Grade(dealt, picked, OldEnough))!.Message, Does.Contain("questions you were given"));
            Assert.That(Assert.Throws<DomainException>(() => TourQuiz.Grade(null, Answers(0), OldEnough))!.Message, Does.Contain("tour booth"), "no quiz dealt");
            Assert.That(Assert.Throws<DomainException>(() => TourQuiz.Grade(dealt, Answers(0), OldEnough + TourQuiz.DealtFor + TimeSpan.FromSeconds(1)))!.Message, Does.Contain("tour booth"), "a quiz dealt too long ago");
            Assert.That(TourQuiz.Grade(dealt, Answers(0), OldEnough + TourQuiz.DealtFor).Passed, Is.True, "just in time");
        });
    }

    [Test]
    public void ACatYoungerThan45Days_IsToldHowLongToWait_AndMayNotTakeTheQuiz()
    {
        var cat = Cat();
        var dayBefore = OldEnough - TimeSpan.FromHours(1);

        Assert.Multiple(() =>
        {
            Assert.That(TourQuiz.DaysLeft(Born, Born), Is.EqualTo(45));
            Assert.That(TourQuiz.DaysLeft(Born, dayBefore), Is.EqualTo(1), "an hour short is a day to wait");
            Assert.That(TourQuiz.DaysLeft(Born, OldEnough), Is.Zero);
            Assert.That(cat.TourQuizDaysLeft(dayBefore), Is.EqualTo(1));
            var refused = Assert.Throws<DomainException>(() => cat.TakeTourQuiz(Dealt(OldEnough), Answers(0), dayBefore));
            Assert.That(refused!.Message, Does.Contain("45 days"));
            Assert.That(cat.IsTourGuide, Is.False);
        });
    }

    [Test]
    public void AFailedQuiz_CanBeTakenAgainAtOnce_AndPassingGivesTheHat()
    {
        var cat = Cat();

        var failed = cat.TakeTourQuiz(Dealt(OldEnough), Answers(2), OldEnough);
        var guideAfterFailing = cat.IsTourGuide;
        var passed = cat.TakeTourQuiz(Dealt(OldEnough), Answers(1), OldEnough);

        Assert.Multiple(() =>
        {
            Assert.That((failed.Correct, failed.Passed, failed.HatGiven), Is.EqualTo((6, false, false)));
            Assert.That(guideAfterFailing, Is.False);
            Assert.That((passed.Correct, passed.Passed, passed.HatGiven), Is.EqualTo((7, true, true)));
            Assert.That(cat.IsTourGuide, Is.True);
            Assert.That(cat.Owns(ShopCatalog.TourGuideHatId), Is.True);
        });
    }

    [Test]
    public void TheHat_IsGivenOnce_AGuideDoesNotTakeTheQuizAgain()
    {
        var cat = Cat();
        cat.TakeTourQuiz(Dealt(OldEnough), Answers(0), OldEnough);

        var again = Assert.Throws<DomainException>(() => cat.TakeTourQuiz(Dealt(OldEnough), Answers(0), OldEnough));

        Assert.Multiple(() =>
        {
            Assert.That(again!.Message, Does.Contain("tour guide already"));
            Assert.That(cat.CountOf(ShopCatalog.TourGuideHatId), Is.EqualTo(1));
        });
    }

    [Test]
    public void TheHat_IsAnEarnedHat_NeverSold_WornAfterPassing()
    {
        var cat = Cat();
        var shop = RoomCatalog.Find(RoomCatalog.ShopId)!;
        var hat = ShopCatalog.Find(ShopCatalog.TourGuideHatId);
        var notYet = Assert.Throws<DomainException>(() => cat.Wear(ShopCatalog.TourGuideHatId));
        var notSold = Assert.Throws<DomainException>(() => cat.Buy(ShopCatalog.TourGuideHatId, shop, OldEnough));
        cat.TakeTourQuiz(Dealt(OldEnough), Answers(0), OldEnough);
        cat.Wear(ShopCatalog.TourGuideHatId);

        Assert.Multiple(() =>
        {
            Assert.That(hat, Is.Not.Null);
            Assert.That((hat!.Kind, hat.Price, hat.Earned), Is.EqualTo((ItemKind.Hat, 0, true)));
            Assert.That(notYet!.Message, Does.Contain("tour booth"));
            Assert.That(notSold!.Message, Does.Contain("tour booth"));
            Assert.That(cat.Hat, Is.EqualTo(ShopCatalog.TourGuideHatId));
        });
    }

    [Test]
    public void EveryTourLine_FitsInAChatLine()
    {
        Assert.That(TourLines.All.Values.Select(line => line.Length), Has.All.InRange(1, RoomState.MaxChatLength));
    }
}
