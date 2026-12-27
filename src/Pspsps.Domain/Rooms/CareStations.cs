using Pspsps.Domain.Pets;

namespace Pspsps.Domain.Rooms;

/// <summary>
/// Which props are care stations (<see cref="CareStation"/>), and for which need: the Pet Park's feeding trough (eat), its
/// slide and zip line (play), its hollow tree (rest) and its hydrant (clean); and the Hotel's, floor by floor: the lobby's
/// snack table (eat) and pet beds (rest), the spa's step boards and treadmills (play) and grooming chairs (clean), and on the
/// roof its dining booths and long table (eat), sofa beds (rest), pool (clean) and DJ table (play).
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
        [PropKinds.HotelSnackTable] = CareStation.Eat,
        [PropKinds.HotelPetBed] = CareStation.Rest,
        [PropKinds.HotelStepBoard] = CareStation.Play,
        [PropKinds.HotelTreadmill] = CareStation.Play,
        [PropKinds.HotelGroomingChair] = CareStation.Clean,
        [PropKinds.HotelGroomingRecliner] = CareStation.Clean,
        [PropKinds.HotelRoofBooth] = CareStation.Eat,
        [PropKinds.HotelRoofBench] = CareStation.Eat,
        [PropKinds.HotelRoofDaybed] = CareStation.Rest,
        [PropKinds.HotelRoofPool] = CareStation.Clean,
        [PropKinds.HotelRoofDjTable] = CareStation.Play,
    };

    /// <summary>The station a prop of <paramref name="kind"/> is, or null when it is none.</summary>
    public static CareStation? Of(string kind) => Kinds.TryGetValue(kind, out var station) ? station : null;
}
