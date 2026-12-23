namespace Pspsps.Domain.Rooms;

/// <summary>
/// Doors that ask something of a cat (<see cref="Door.Requires"/>), such as the Dojo's doors to its element dojos, which let
/// in only ninjas. The room behind a sealed door asks the same of a cat coming in by any other way (the map, a friend's
/// "Go to", a way out), so every door into it must ask the same, and it can be neither the room cats arrive in nor a room
/// of the open world, which cats walk into from its neighbours.
/// </summary>
public static class DoorGates
{
    /// <summary>What a cat that may not pass a ninja's door is told.</summary>
    public const string SealedMessage = "Sealed. Only those who have beaten the Sensei pass.";

    /// <summary>What a cat without the snow gem is told at a door that asks for it.</summary>
    public const string SnowGemSealedMessage = "Sealed. Only those who hold the snow gem pass.";

    /// <summary>What a cat that may not pass a door asking <paramref name="requirement"/> is told.</summary>
    public static string SealedMessageFor(DoorRequirement? requirement) =>
        requirement == DoorRequirement.SnowGem ? SnowGemSealedMessage : SealedMessage;

    /// <summary>What a cat must be to come into <paramref name="roomId"/>, as the doors into it say; null when anyone may.</summary>
    public static DoorRequirement? ToEnter(IEnumerable<RoomDefinition> rooms, string roomId)
    {
        ArgumentNullException.ThrowIfNull(rooms);
        return rooms.SelectMany(room => room.Doors).Where(door => door.ToRoom == roomId).Select(door => door.Requires)
            .FirstOrDefault(requirement => requirement is not null);
    }

    /// <summary>
    /// Whether a cat (a ninja or not, holding the snow gem or not) may pass a door, or come into a room, that asks
    /// <paramref name="requirement"/>.
    /// </summary>
    public static bool MayPass(DoorRequirement? requirement, bool ninja, bool snowGem = false) => requirement switch
    {
        null => true,
        DoorRequirement.Ninja => ninja,
        DoorRequirement.SnowGem => snowGem,
        _ => false,
    };

    /// <summary>What is wrong with the rooms' sealed doors, one line each; empty when there is nothing.</summary>
    public static IReadOnlyList<string> Problems(IReadOnlyCollection<RoomDefinition> rooms)
    {
        ArgumentNullException.ThrowIfNull(rooms);
        var problems = new List<string>();
        var byId = rooms.ToDictionary(room => room.Id);
        foreach (var into in rooms.SelectMany(room => room.Doors).GroupBy(door => door.ToRoom))
        {
            var asks = into.Select(door => door.Requires).Distinct().ToList();
            if (asks.All(requirement => requirement is null))
            {
                continue;
            }

            if (asks.Count > 1)
            {
                problems.Add($"{into.Key}: some doors into it are sealed and some are not; a sealed room is sealed at every door.");
            }

            if (into.Key == RoomBook.StartingRoom)
            {
                problems.Add($"{into.Key}: is the room every cat arrives in, so no door into it can be sealed.");
            }

            if (byId.TryGetValue(into.Key, out var room) && room.Place is not null)
            {
                problems.Add($"{into.Key}: is on the world map, where cats walk in from its neighbours, so no door into it can be sealed.");
            }
        }

        return problems;
    }
}
