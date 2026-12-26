using Pspsps.Domain.Tours;
using Pspsps.Server.Game;

namespace Pspsps.Server.Hubs;

// Peakside Village's tour booth: the tour guide quiz, and the tours a cat in the tour guide hat gives.
public sealed partial class GameHub
{
    // The quiz this tab was dealt at the booth (a DealtTourQuiz): the only questions it may hand in, for a while.
    private const string TourQuizItem = "tour-quiz";

    /// <summary>What a cat that isn't at the tour booth is told when it asks for the quiz.</summary>
    public const string NoTourBooth = "The tour booth is in Peakside Village.";

    /// <summary>
    /// The tour booth of the room this tab's cat is in: whether the cat is a tour guide, how long it waits before it may take
    /// the quiz, and, for a cat that may, a quiz of its own (<see cref="TourQuiz.Deal"/>): its questions without their answers,
    /// kept with this tab, so only they are marked.
    /// </summary>
    public async Task<TourBoothView> OpenTourBooth()
    {
        await EnsureInRoomWith(room => room.HasTourBooth, NoTourBooth);
        var (isGuide, daysLeft) = await PlayersRule(() => shop.TourBoothAsync(PlayerId, Context.ConnectionAborted));
        IReadOnlyList<TourQuestion> dealt = isGuide || daysLeft > 0 ? [] : TourQuiz.Deal(Random.Shared);
        if (dealt.Count > 0)
        {
            Context.Items[TourQuizItem] = new DealtTourQuiz([.. dealt.Select(q => q.Id)], time.GetUtcNow());
        }

        return new TourBoothView(
            isGuide, daysLeft, (int)TourQuiz.MinimumAge.TotalDays, TourQuiz.PassMark, [.. dealt.Select(TourQuestionView.From)]);
    }

    /// <summary>
    /// Hands in the quiz at the tour booth of the room this tab's cat is in: the server marks it (<see cref="TourQuiz.Grade"/>)
    /// against the questions this tab was dealt (<see cref="OpenTourBooth"/>, within <see cref="TourQuiz.DealtFor"/>), and,
    /// when it passes, gives the tour guide hat, once, saved. A quiz is marked once: a cat that fails opens the booth for
    /// another, and may take it again at once.
    /// </summary>
    public async Task<TourResultView> AnswerTourQuiz(TourAnswerView?[]? answers)
    {
        await EnsureInRoomWith(room => room.HasTourBooth, NoTourBooth);
        var dealt = Context.Items.TryGetValue(TourQuizItem, out var value) ? value as DealtTourQuiz : null;
        // An answer sent as nothing stays nothing: the Domain refuses the quiz, rather than the hub failing on it.
        TourAnswer?[] marked = [.. (answers ?? []).Select(answer => answer is null ? null : new TourAnswer(answer.Question, answer.Choice))];
        // Not the connection's token: a hat given must be saved even if the tab closes meanwhile.
        var (_, result) = await PlayersRule(() => shop.TakeTourQuizAsync(PlayerId, dealt, marked, CancellationToken.None));
        Context.Items.Remove(TourQuizItem);
        return new TourResultView(result.Correct, TourQuiz.Length, result.Passed, result.HatGiven);
    }

    /// <summary>
    /// Gives a tour of the room this tab's cat is in: in the tour guide hat the room has it wearing, the cat says the room's
    /// tour line (<see cref="TourLines"/>) in the room's chat, which everyone who sees it hears, as any line it says (the same
    /// mute and rules), at most once every <see cref="TourLines.Cooldown"/>. A home has no tour.
    /// </summary>
    public async Task GiveTour()
    {
        await PlayersRule(async () =>
        {
            await standings.EnsureMayChatAsync(PlayerId, Context.ConnectionAborted);
            return true;
        });
        var place = await InRoom(room => room.GiveTour(PlayerId));
        metrics.Said(place.WorldId);
    }
}
