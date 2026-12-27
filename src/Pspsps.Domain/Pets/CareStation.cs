namespace Pspsps.Domain.Pets;

/// <summary>
/// A spot in a pet's room that sees to one of a frog's needs, free, and lowers none (<see cref="PetCare.EffectOf(CareStation)"/>):
/// the frog out on a walk uses it. Which props are stations is <see cref="Rooms.CareStations"/>'s.
/// </summary>
public enum CareStation
{
    Eat,
    Play,
    Rest,
    Clean,
}
