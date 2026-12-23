namespace Pspsps.Domain.Rooms;

/// <summary>What a door asks of a cat before it lets it through (<see cref="DoorLayout.Requires"/>).</summary>
public enum DoorRequirement
{
    /// <summary>Only a ninja passes: a cat that has beaten the Sensei (<see cref="Players.Player.IsNinja"/>).</summary>
    Ninja,

    /// <summary>Only a cat holding the snow gem passes (<see cref="Players.Player.HasSnowGem"/>): the way into Tusk's cave.</summary>
    SnowGem,
}
