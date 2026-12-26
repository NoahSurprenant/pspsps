namespace Pspsps.Domain.Tours;

/// <summary>A question of the tour guide quiz: its text, its four choices, and which of them is right (0 to 3).</summary>
public sealed record TourQuestion(int Id, string Text, IReadOnlyList<string> Choices, int Answer);

/// <summary>A player's answer to a question of the quiz: the question's ID, and the choice picked (0 to 3).</summary>
public sealed record TourAnswer(int Question, int Choice);

/// <summary>
/// A quiz dealt to a cat (<see cref="TourQuiz.Deal"/>): the IDs of its questions, and when it was dealt. Only these are
/// marked, and only within <see cref="TourQuiz.DealtFor"/> of it, so a cat can't choose its own questions.
/// </summary>
public sealed record DealtTourQuiz(IReadOnlyList<int> Questions, DateTimeOffset At)
{
    /// <summary>Whether it may still be handed in at <paramref name="now"/>.</summary>
    public bool IsFresh(DateTimeOffset now) => now >= At && now - At <= TourQuiz.DealtFor;
}

/// <summary>How a quiz went: how many answers were right, whether that passes, and whether it gave the hat just now.</summary>
public sealed record TourQuizResult(int Correct, bool Passed, bool HatGiven = false);

/// <summary>
/// The tour guide quiz at Peakside Village's tour booth: <see cref="Length"/> questions about the island, drawn from
/// <see cref="Questions"/> in a random order, and <see cref="PassMark"/> of them right to pass. Only a cat at least
/// <see cref="MinimumAge"/> old takes it; one that fails takes it again whenever it likes, until it passes. Passing makes
/// the cat a tour guide: it gets the tour guide hat (<see cref="Players.Player.TakeTourQuiz"/>).
/// </summary>
public static class TourQuiz
{
    /// <summary>How many questions a quiz asks.</summary>
    public const int Length = 8;

    /// <summary>How many must be right to pass.</summary>
    public const int PassMark = 7;

    /// <summary>How long a quiz dealt may take to hand in: well past the time eight questions take.</summary>
    public static TimeSpan DealtFor { get; } = TimeSpan.FromMinutes(30);

    /// <summary>What a cat handing in a quiz it wasn't dealt (or dealt too long ago) is told.</summary>
    public const string OpenTheBooth = "Open the tour booth for a quiz first.";

    /// <summary>How old a cat must be (from when it was made) to take the quiz.</summary>
    public static TimeSpan MinimumAge { get; } = TimeSpan.FromDays(45);

    /// <summary>The questions a quiz is drawn from, about the island's places and what there is to do in them.</summary>
    public static IReadOnlyList<TourQuestion> Questions { get; } =
    [
        new(1, "Where can you buy a new hat?", ["The Pizza Parlor", "The Cat Shop", "The Book Room", "The Boiler Room"], 1),
        new(2, "Which room has the DJ booth?", ["The Night Club", "The Hotel", "The Pet Shop", "The Forest"], 0),
        new(3, "Where do you ride the mine cart?", ["Sunny Cove", "The Plaza", "The Old Tunnels", "The Lodge Loft"], 2),
        new(4, "Which room has a garden that every cat shares?", ["The Cat Café", "The Dock", "The Fort", "The Mine Shack"], 3),
        new(5, "Where can you go surfing?", ["Sunny Cove", "The Underground Pool", "Town Square", "The Mall"], 0),
        new(6, "Where do cats duel with cards to earn their belts?", ["The Book Room", "The Dojo", "The Night Club", "The Beacon"], 1),
        new(7, "Where do you make pizzas for coins?", ["The Cat Café", "The Hotel", "The Pizza Parlor", "Peakside Lodge"], 2),
        new(8, "What can you adopt at the Pet Shop?", ["A puppy", "A goldfish", "A parrot", "A frog"], 3),
        new(9, "What is at the top of the lighthouse?", ["The Beacon", "The Lodge Loft", "The Dance Lounge", "The Ice Cave"], 0),
        new(10, "Which room hides the secret way down to the Agents' Command Room?", ["The Boiler Room", "Peakside Phones", "The Hotel", "The Pet Park"], 1),
        new(11, "How many runs does the alpine slide have?", ["Two", "Three", "Four", "Six"], 2),
        new(12, "What might you spot through the binoculars at Sunny Cove?", ["A train", "A dragon", "A hot air balloon", "A boat"], 3),
        new(13, "Which game is played at the Book Room's tables?", ["Paw Four", "Fire Stones", "Summit Siege", "Cascade Run"], 0),
        new(14, "Who may go into the fire dojo?", ["Any cat in a hat", "Only ninjas", "Cats with 100 coins", "Only guests"], 1),
    ];

    /// <summary>A quiz: <see cref="Length"/> different questions of the pool, in a random order.</summary>
    public static IReadOnlyList<TourQuestion> Deal(Random random)
    {
        ArgumentNullException.ThrowIfNull(random);
        var pool = Questions.ToArray();
        random.Shuffle(pool);
        return [.. pool.Take(Length)];
    }

    /// <summary>
    /// Marks the quiz <paramref name="dealt"/> (refused when there is none, or it was dealt more than <see cref="DealtFor"/>
    /// before <paramref name="now"/>): every one of its questions answered once, and no other, with a choice the question
    /// has (else refused), and how many are right.
    /// </summary>
    public static TourQuizResult Grade(DealtTourQuiz? dealt, IEnumerable<TourAnswer?>? answers, DateTimeOffset now)
    {
        if (dealt is null || !dealt.IsFresh(now))
        {
            throw new DomainException(OpenTheBooth);
        }

        TourAnswer?[] given = [.. answers ?? []];
        if (given.Length != dealt.Questions.Count || given.Any(a => a is null))
        {
            throw new DomainException($"Answer all {dealt.Questions.Count} questions, each once.");
        }

        var asked = given.Select(a => a!.Question).ToHashSet();
        if (asked.Count != given.Length || !asked.SetEquals(dealt.Questions))
        {
            throw new DomainException("Answer the questions you were given, each once.");
        }

        var correct = 0;
        foreach (var answer in given.OfType<TourAnswer>())
        {
            var question = Questions.FirstOrDefault(q => q.Id == answer.Question)
                ?? throw new DomainException("That question isn't in the quiz.");
            if (answer.Choice < 0 || answer.Choice >= question.Choices.Count)
            {
                throw new DomainException("That answer isn't one of the choices.");
            }

            correct += answer.Choice == question.Answer ? 1 : 0;
        }

        return new TourQuizResult(correct, correct >= PassMark);
    }

    /// <summary>
    /// How many more days a cat made <paramref name="createdAt"/> waits before it may take the quiz, as of
    /// <paramref name="now"/>: 0 once it is <see cref="MinimumAge"/> old; part of a day counts as a day.
    /// </summary>
    public static int DaysLeft(DateTimeOffset createdAt, DateTimeOffset now)
    {
        var left = createdAt + MinimumAge - now;
        return left <= TimeSpan.Zero ? 0 : (int)Math.Ceiling(left.TotalDays);
    }
}
