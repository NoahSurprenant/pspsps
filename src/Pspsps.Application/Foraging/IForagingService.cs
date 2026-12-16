using Pspsps.Domain.Foraging;

namespace Pspsps.Application.Foraging;

/// <summary>A pick of mushrooms: how it went, and the player's coins after one that paid (null for one that didn't).</summary>
public sealed record ForageOutcome(Forage Forage, int? TotalCoins);

/// <summary>
/// The mushroom patches a player picked, kept with the player (<see cref="MushroomPick"/>), so every world and room sees
/// the same: a patch picked in one world is picked in all of them until it grows back, whatever the rooms forget.
/// </summary>
public interface IForagingService
{
    /// <summary>
    /// The player picks the first of <paramref name="inReach"/> (nearest first) not growing back, and is paid for it in
    /// the same transaction; when all are growing back, nothing is paid. Two picks at once (two tabs or worlds) pay once.
    /// </summary>
    Task<ForageOutcome> PickAsync(Guid playerId, IReadOnlyList<MushroomPatch> inReach, CancellationToken cancellationToken);

    /// <summary>The patches the player picked that are still growing back, each with how long it has left.</summary>
    Task<IReadOnlyList<Forage>> GrowingAsync(Guid playerId, CancellationToken cancellationToken);
}
