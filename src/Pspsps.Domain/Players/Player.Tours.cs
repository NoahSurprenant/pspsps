using Pspsps.Domain.Shop;
using Pspsps.Domain.Tours;

namespace Pspsps.Domain.Players;

// The cat as a tour guide: the quiz at Peakside Village's tour booth, and the hat it gives (a cat wearing it gives tours: TourLines).
public sealed partial class Player
{
    /// <summary>Whether the cat passed the tour guide quiz: it has the tour guide hat (<see cref="ShopCatalog.TourGuideHatId"/>).</summary>
    public bool IsTourGuide => _items.Exists(owned => owned.ItemId == ShopCatalog.TourGuideHatId);

    /// <summary>How many more days the cat waits before it may take the tour guide quiz (<see cref="TourQuiz.DaysLeft"/>): 0 when it may.</summary>
    public int TourQuizDaysLeft(DateTimeOffset now) => TourQuiz.DaysLeft(CreatedAt, now);

    /// <summary>
    /// The cat takes the tour guide quiz <paramref name="dealt"/> to it with <paramref name="answers"/> (<see cref="TourQuiz.Grade"/>): only once it is
    /// <see cref="TourQuiz.MinimumAge"/> old, and not once it is a guide. A cat that fails may take it again at once; one
    /// that passes gets the tour guide hat (once: the hat is never given twice).
    /// </summary>
    public TourQuizResult TakeTourQuiz(DealtTourQuiz? dealt, IEnumerable<TourAnswer?>? answers, DateTimeOffset now)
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

        var result = TourQuiz.Grade(dealt, answers, now);
        if (!result.Passed)
        {
            return result;
        }

        _items.Add(new OwnedItem(ShopCatalog.TourGuideHatId, now));
        return result with { HatGiven = true };
    }
}
