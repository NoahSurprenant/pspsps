namespace Pspsps.Domain.Rooms;

/// <summary>
/// A plot in a room where a player's house may stand (<see cref="Homes.LanePlot"/>): its ID, the same as long as the plot is
/// there, and the middle of the house, in metres from the room's middle. The house faces the front of the room, its yard
/// before it. The ground under the house is among the room's <see cref="RoomDefinition.Blocked"/>, taken or not.
/// </summary>
public sealed record HomePlot(string Id, Position Spot)
{
    /// <summary>How far the front of a house stands before its middle.</summary>
    public const double HouseFront = 1.75;

    /// <summary>How deep the front yard is, from the house to its fence.</summary>
    public const double YardDepth = 3.4;

    /// <summary>How wide a plot is.</summary>
    public const double Width = 5.4;

    /// <summary>How long a plot's ID may be, as the database keeps it.</summary>
    public const int IdLength = 32;

    /// <summary>
    /// Where a cat coming out of the house stands: on the path before the door, clear of it, a little to one side or the other
    /// by <paramref name="turn"/>, so that several coming out don't stand on one another.
    /// </summary>
    public Position Step(int turn)
    {
        var side = Math.Abs(turn % 4);
        return new Position(Spot.X + (side - 1.5) * 0.4, Spot.Z - HouseFront - 2.1 - (side % 2) * 0.6);
    }

    /// <summary>
    /// The rooms among <paramref name="rooms"/> houses stand in, as the lane runs: from its start by the town, the furthest north,
    /// on south. Plots are given in this order, so its near end fills first.
    /// </summary>
    public static IEnumerable<RoomDefinition> LaneOf(IEnumerable<RoomDefinition> rooms)
    {
        ArgumentNullException.ThrowIfNull(rooms);
        return rooms.Where(room => room.HasPlots).OrderByDescending(room => room.Place?.Z).ThenBy(room => room.Id, StringComparer.Ordinal);
    }

    /// <summary>What is wrong with the plots of <paramref name="rooms"/>, one line each; empty when they are fine.</summary>
    public static IEnumerable<string> Problems(IReadOnlyCollection<RoomDefinition> rooms)
    {
        ArgumentNullException.ThrowIfNull(rooms);
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var room in rooms.Where(room => room.Plots.Count > 0))
        {
            if (room.Place is null)
            {
                yield return $"{room.Id}: has plots for houses, but is not outdoors on the world map.";
            }

            foreach (var plot in room.Plots)
            {
                if (string.IsNullOrWhiteSpace(plot.Id) || plot.Id.Length > IdLength || !seen.Add(plot.Id))
                {
                    yield return $"{room.Id}: the plot '{plot.Id}' has no ID of its own.";
                }

                foreach (var turn in Enumerable.Range(0, 4).Where(turn => !RoomFloor.Walks(room, plot.Step(turn))))
                {
                    yield return $"{room.Id}: a cat coming out of the house on {plot.Id} has no ground to stand on (spot {turn}).";
                }

                if (RoomFloor.Walks(room, plot.Spot))
                {
                    yield return $"{room.Id}: a cat could walk through the house on {plot.Id}.";
                }
            }

            foreach (var (one, other) in room.Plots.SelectMany((one, i) => room.Plots.Skip(i + 1).Select(other => (one, other))))
            {
                if (Math.Abs(one.Spot.X - other.Spot.X) < Width && Math.Abs(one.Spot.Z - other.Spot.Z) < 2 * HouseFront + YardDepth)
                {
                    yield return $"{room.Id}: the plots {one.Id} and {other.Id} overlap.";
                }
            }
        }
    }
}
