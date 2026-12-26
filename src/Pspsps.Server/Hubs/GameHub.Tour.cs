using Pspsps.Domain.Tours;
using Pspsps.Server.Game;

namespace Pspsps.Server.Hubs;

// Peakside Village's tour booth: the tour guide quiz, and the tours a cat in the tour guide hat gives.
public sealed partial class GameHub
{
    /// <summary>What a cat that isn't at the tour booth is told when it asks for the quiz.</summary>
    public const string NoTourBooth = "The tour booth is in Peakside Village.";

    /// <summary>
    /// The tour booth of the room this tab's cat is in: whether the cat is a tour guide, how long it waits before it may take
    /// the quiz, and, for a cat that may, a quiz of its own (<see cref="TourQuiz.Deal"/>): its questions without their answers.
    /// </summary>
    public async Task<TourBoothView> OpenTourBooth()
    {
        await EnsureInRoomWith(room => room.HasTourBooth, NoTourBooth);
        var (isGuide, daysLeft) = await PlayersRule(() => shop.TourBoothAsync(PlayerId, Context.ConnectionAborted));
        IReadOnlyList<TourQuestionView> questions = isGuide || daysLeft > 0 ? [] : [.. TourQuiz.Deal(Random.Shared).Select(TourQuestionView.From)];
        return new TourBoothView(isGuide, daysLeft, (int)TourQuiz.MinimumAge.TotalDays, TourQuiz.PassMark, questions);
    }

    /// <summary>
    /// Hands in the quiz at the tour booth of the room this tab's cat is in: the server marks it (<see cref="TourQuiz.Grade"/>)
    /// and, when it passes, gives the tour guide hat, once, saved. A cat that fails may open the booth and take it again at once.
    /// </summary>
    public async Task<TourResultView> AnswerTourQuiz(TourAnswerView[] answers)
    {
        await EnsureInRoomWith(room => room.HasTourBooth, NoTourBooth);
        TourAnswer[] marked = [.. (answers ?? []).Select(answer => new TourAnswer(answer.Question, answer.Choice))];
        // Not the connection's token: a hat given must be saved even if the tab closes meanwhile.
        var (_, result) = await PlayersRule(() => shop.TakeTourQuizAsync(PlayerId, marked, CancellationToken.None));
        return new TourResultView(result.Correct, TourQuiz.Length, result.Passed, result.HatGiven);
    }

    /// <summary>
    /// Gives a tour of the room this tab's cat is in: in the tour guide hat, the cat says the room's tour line
    /// (<see cref="TourLines"/>) in the room's chat, which everyone who sees it hears, as any line it says: the same mute and
    /// the same rules.
    /// </summary>
    public async Task GiveTour()
    {
        await PlayersRule(async () =>
        {
            await standings.EnsureMayChatAsync(PlayerId, Context.ConnectionAborted);
            return true;
        });
        var roomId = await RoomIdHereAsync();
        var line = await PlayersRule(() => shop.TourLineAsync(PlayerId, roomId, Context.ConnectionAborted));
        var place = await InRoom(room => room.Say(PlayerId, line));
        metrics.Said(place.WorldId);
    }
}
