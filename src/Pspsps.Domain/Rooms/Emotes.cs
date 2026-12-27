namespace Pspsps.Domain.Rooms;

/// <summary>
/// The emotes a cat can do, by the names the browser sends, and which of them are poses held until it walks; and the
/// tricks a cat asks of the frog out on a walk with it (<see cref="FrogTricks"/>), sent and shown the same way.
/// </summary>
public static class Emotes
{
    public static IReadOnlyList<string> All { get; } = ["sit", "meow", "wave", "sleep", "dance"];

    private static readonly Dictionary<string, CatPose> Poses = new(StringComparer.Ordinal)
    {
        ["sit"] = CatPose.Sitting,
        ["sleep"] = CatPose.Sleeping,
        ["dance"] = CatPose.Dancing,
    };

    /// <summary>The tricks a walked frog does when its cat asks: a jump, a nuzzle, a headstand, a roll, a spin, a croak.</summary>
    public static IReadOnlyList<string> FrogTricks { get; } = ["frog-jump", "frog-nuzzle", "frog-headstand", "frog-roll", "frog-spin", "frog-speak"];

    /// <summary>What a frog trick asked by a cat with no frog out on a walk is told.</summary>
    public const string NoFrogOut = "Take a frog out on a walk to ask it for a trick.";

    public static bool IsKnown(string? emote) =>
        emote is not null && (All.Contains(emote, StringComparer.Ordinal) || IsFrogTrick(emote));

    public static bool IsFrogTrick(string emote) => FrogTricks.Contains(emote, StringComparer.Ordinal);

    /// <summary>Refuses <paramref name="emote"/> for <paramref name="cat"/>: one it can't do (a frog trick with no frog out).</summary>
    public static void Check(CatInRoom cat, string? emote)
    {
        if (emote is null || !IsKnown(emote))
        {
            throw new DomainException("That isn't an emote.");
        }

        if (IsFrogTrick(emote) && cat.Pet is null)
        {
            throw new DomainException(NoFrogOut);
        }
    }

    public static bool IsPose(string emote) => Poses.ContainsKey(emote);

    /// <summary>The pose <paramref name="emote"/> leaves the cat in, or null when it doesn't change the pose.</summary>
    public static CatPose? PoseOf(string emote) => Poses.TryGetValue(emote, out var pose) ? pose : null;

    /// <summary>The emote that holds <paramref name="pose"/>, or null for standing.</summary>
    public static string? NameOf(CatPose pose) => Poses.FirstOrDefault(p => p.Value == pose).Key;
}
