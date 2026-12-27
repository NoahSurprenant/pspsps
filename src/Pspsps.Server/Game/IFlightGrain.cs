using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>
/// A player's jetpack flight from the Beacon, keyed by player ID: its number and the moves the browser sent, timed on this
/// grain's clock (<see cref="Domain.Flight.FlightRun"/>). The score is worked out here by flying those moves, never taken from
/// the browser, and a flight is paid once. A connection that drops leaves the flight going: moves the browser kept still
/// count when it comes back, and a flight not heard of for <see cref="FlightGrain.Abandoned"/> is ended and paid by the grain.
/// </summary>
/// <remarks>Versioned: a change to it is add-only and bumps the version (docs/architecture.md).</remarks>
[Version(1)]
public interface IFlightGrain : IGrainWithGuidKey
{
    /// <summary>Starts a flight: its number. A flight still going is ended first and paid for the levels it finished.</summary>
    Task<int> Start();

    /// <summary>More of flight <paramref name="flight"/>'s moves, two numbers each (tick, buttons), or none, only to be heard: whether that flight is still going.</summary>
    Task<bool> Move(int flight, IReadOnlyList<int> moves);

    /// <summary>
    /// Ends flight <paramref name="flight"/>, flown through <paramref name="ticks"/> ticks, and pays it: its score and what it
    /// paid. One that ended already comes back as it was paid, however often it is asked for; one the grain doesn't have is null.
    /// </summary>
    Task<FlightPaid?> Finish(int flight, int ticks);
}
