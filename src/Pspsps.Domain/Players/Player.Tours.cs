using Pspsps.Domain.Shop;
using Pspsps.Domain.Tours;

namespace Pspsps.Domain.Players;

// The cat as a tour guide: the quiz at Peakside Village's tour booth, the hat it gives, and the tours a cat wearing it gives.
public sealed partial class Player
{
    /// <summary>Whether the cat passed the tour guide quiz: it has the tour guide hat (<see cref="ShopCatalog.TourGuideHatId"/>).</summary>
    public bool IsTourGuide => _items.Exists(owned => owned.ItemId == ShopCatalog.TourGuideHatId);

    /// <summary>Whether the cat wears the tour guide hat, which lets it give tours (<see cref="TourLineFor"/>).</summary>
    public bool WearsTourGuideHat => Hat == ShopCatalog.TourGuideHatId;

    /// <summary>How many more days the cat waits before it may take the tour guide quiz (<see cref="TourQuiz.DaysLeft"/>): 0 when it may.</summary>
    public int TourQuizDaysLeft(DateTimeOffset now) => TourQuiz.DaysLeft(CreatedAt, now);

    /// <summary>
    /// The cat takes the tour guide quiz with <paramref name="answers"/> (<see cref="TourQuiz.Grade"/>): only once it is
    /// <see cref="TourQuiz.MinimumAge"/> old, and not once it is a guide. A cat that fails may take it again at once; one
    /// that passes gets the tour guide hat (once: the hat is never given twice).
    /// </summary>
    public TourQuizResult TakeTourQuiz(IReadOnlyCollection<TourAnswer> answers, DateTimeOffset now)
    {
        if (IsTourGuide)
        {
            throw new DomainException("You're a tour guide already.");
        }

        var wait = TourQuizDaysLeft(now);
        if (wait > 0)
        {
            throw new DomainException(
                $"Cats take the tour guide quiz from {TourQuiz.MinimumAge.TotalDays:0} days old. Come back in {wait} {(wait == 1 ? "day" : "days")}.");
        }

        var result = TourQuiz.Grade(answers);
        if (!result.Passed)
        {
            return result;
        }

        _items.Add(new OwnedItem(ShopCatalog.TourGuideHatId, now));
        return result with { HatGiven = true };
    }

    /// <summary>
    /// What the cat says giving a tour of the room <paramref name="roomId"/> (<see cref="TourLines"/>): only in the tour guide
    /// hat, and only in a room with a tour (null: a home, or no room).
    /// </summary>
    public string TourLineFor(string? roomId)
    {
        if (!WearsTourGuideHat)
        {
            throw new DomainException("Put on your tour guide hat to give a tour.");
        }

        return TourLines.For(roomId) ?? throw new DomainException("There's no tour of this place.");
    }
}
