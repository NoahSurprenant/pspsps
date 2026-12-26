using Pspsps.Domain.Tours;

namespace Pspsps.Server.Game;

// What the hub sends the browser at the tour booth (only between the hub and the browser: never between pods).

/// <summary>A question of the tour guide quiz as the browser shows it: its text and four choices, never which is right.</summary>
public sealed record TourQuestionView(int Id, string Text, IReadOnlyList<string> Choices)
{
    public static TourQuestionView From(TourQuestion question)
    {
        ArgumentNullException.ThrowIfNull(question);
        return new(question.Id, question.Text, question.Choices);
    }
}

/// <summary>
/// The tour booth, for one player: whether their cat is a tour guide already, how many more days it waits before it may
/// take the quiz (0 when it may), the age it must be and how many of the questions must be right, and the quiz (its
/// questions, in their order: none for a guide or a cat too young).
/// </summary>
public sealed record TourBoothView(bool IsGuide, int DaysLeft, int MinimumAgeDays, int PassMark, IReadOnlyList<TourQuestionView> Questions);

/// <summary>An answer the browser sends: the question's ID and the choice picked (0 to 3).</summary>
public sealed record TourAnswerView(int Question, int Choice);

/// <summary>How the quiz went: how many of how many were right, whether it passed, and whether that gave the hat just now.</summary>
public sealed record TourResultView(int Correct, int Total, bool Passed, bool HatGiven);
