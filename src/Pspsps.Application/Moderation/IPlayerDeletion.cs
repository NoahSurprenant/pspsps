namespace Pspsps.Application.Moderation;

/// <summary>Which players have the game open on any server, in a world or not: they aren't deleted.</summary>
public interface IOpenTabs
{
    /// <summary>Those of <paramref name="playerIds"/> with a tab connected; throws when it can't be told.</summary>
    Task<IReadOnlyCollection<Guid>> AmongAsync(IReadOnlyCollection<Guid> playerIds, CancellationToken cancellationToken);
}

/// <summary>
/// Deleting players for good, for the admins alone, in two steps: a plan says who would go and what with them, and only
/// that plan can then be carried out. When anything it says has changed meanwhile, nothing is deleted.
/// </summary>
public interface IPlayerDeletion
{
    /// <summary>Who <paramref name="selection"/> means, who of them stays and why, and what goes with the rest.</summary>
    Task<DeletionPlan> PlanAsync(Guid adminId, DeletionSelection selection, CancellationToken cancellationToken);

    /// <summary>
    /// Deletes the players of the plan <paramref name="token"/> names, if it still holds for <paramref name="selection"/>;
    /// <paramref name="careful"/> must say how many of them signed in, own things or have a history.
    /// </summary>
    Task<DeletionResult> DeleteAsync(
        Guid adminId, DeletionSelection selection, string token, int careful, CancellationToken cancellationToken);
}

/// <summary>
/// The players ticked (<see cref="Ids"/>), or, with none given, every player <see cref="Search"/> finds. Its
/// <see cref="PlayerSearch.Online"/> are the players in a world now, who are never deleted.
/// </summary>
public sealed record DeletionSelection(IReadOnlyList<Guid>? Ids, PlayerSearch Search)
{
    /// <summary>The most deleted at once: the oldest made, when a search finds more.</summary>
    public const int MostAtOnce = 500;
}

/// <summary>A player who would be deleted, with what they have; <see cref="Care"/> says why to think twice (empty: nothing).</summary>
public sealed record DoomedPlayer(
    Guid PlayerId, string DisplayName, DateTimeOffset CreatedAt, DateTimeOffset? LastSeen, IReadOnlyList<string> Logins, int Coins,
    int Items, int Furniture, int Pets, IReadOnlyList<DoomedFriend> Friends, bool HouseOnTheLane, int SavedGames, int MushroomPicks, int Mutes, int ReportsFiled,
    IReadOnlyList<string> Care);

/// <summary>
/// A friend of a player who would be deleted: whether it is only a request, and whether the friend goes too.
/// </summary>
public sealed record DoomedFriend(Guid PlayerId, string DisplayName, bool Pending, bool Going);

/// <summary>A player who was chosen but stays, and why.</summary>
public sealed record SparedPlayer(Guid PlayerId, string DisplayName, string Why);

/// <summary>
/// The database rows that go with the players. <see cref="ClubMusic"/> rows are kept, without saying who put the music on;
/// <see cref="ReportsByKept"/> are the reports they filed about players who stay, which are kept.
/// </summary>
public sealed record DeletionCounts(
    int Players, int Logins, int Items, int Pets, int PetSupplies, int Homes, int Furniture, int LanePlots, int Friendships,
    int Mutes, int Addresses, int Moderation, int ModerationLines, int MushroomPicks, int KeptGames, int Reports, int ReportLines,
    int ClubMusic, int ReportsByKept);

/// <summary>
/// Who would be deleted: <see cref="Matched"/> were chosen, of whom <see cref="Spared"/> stay. <see cref="Token"/> stands for
/// everything the plan says.
/// </summary>
public sealed record DeletionPlan(
    int Matched, IReadOnlyList<DoomedPlayer> Players, IReadOnlyList<SparedPlayer> Spared, DeletionCounts Counts, string Token)
{
    /// <summary>How many of them need the extra step.</summary>
    public int Careful => Players.Count(p => p.Care.Count > 0);
}

public enum DeletionOutcome
{
    Deleted,

    /// <summary>The plan no longer holds (the new one is given): nothing was deleted.</summary>
    Changed,

    /// <summary>The extra step for accounts that own things wasn't taken: nothing was deleted.</summary>
    NotConfirmed,
}

/// <summary>
/// What came of it. When deleted: <see cref="Friends"/> are the players who stay and lost a friend or a request,
/// <see cref="Musicians"/> the deleted ones whose club music was playing.
/// </summary>
public sealed record DeletionResult(
    DeletionOutcome Outcome, DeletionPlan Plan, IReadOnlyList<Guid> Friends, IReadOnlyList<Guid> Musicians);
