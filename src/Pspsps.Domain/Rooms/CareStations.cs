using Pspsps.Domain.Pets;

namespace Pspsps.Domain.Rooms;

/// <summary>
/// Which props are care stations (<see cref="CareStation"/>), and for which need: the Pet Park's feeding trough (eat), its
/// slide and zip line (play), its hollow tree (rest) and its hydrant (clean).
/// </summary>
public static class CareStations
{
    private static readonly Dictionary<string, CareStation> Kinds = new(StringComparer.Ordinal)
    {
        [PropKinds.PetParkTrough] = CareStation.Eat,
        [PropKinds.PetParkSlide] = CareStation.Play,
        [PropKinds.PetParkZipTower] = CareStation.Play,
        [PropKinds.PetParkTreeHouse] = CareStation.Rest,
        [PropKinds.PetParkHydrant] = CareStation.Clean,
    };

    /// <summary>The station a prop of <paramref name="kind"/> is, or null when it is none.</summary>
    public static CareStation? Of(string kind) => Kinds.TryGetValue(kind, out var station) ? station : null;
}
