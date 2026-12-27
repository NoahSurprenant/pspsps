using System.Text.Json;
using Pspsps.Domain.Flight;

namespace Pspsps.Domain.Test;

/// <summary>
/// Island Flight as the server flies it: the flights in flight-cases.json, which the browser's copy
/// (client/src/flight.test.ts) flies too, must end the same here, down to the last unit of fuel.
/// </summary>
public sealed class IslandFlightTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public sealed record Ends(
        int Tick, string Phase, int Level, int X, int Y, int Vx, int Vy, int Fuel, int Spares, int Points, int Banked, int Flown, int BankedTicks, int Finished, bool Completed);

    public sealed record FlightCase(string Name, IReadOnlyList<int> Moves, int Ticks, Ends Ends)
    {
        public override string ToString() => Name;
    }

    private static List<FlightCase> Cases() =>
        JsonSerializer.Deserialize<List<FlightCase>>(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "flight-cases.json")), Json)
            ?? throw new InvalidOperationException("no flights in flight-cases.json");

    private static List<FlightMove> Unpacked(IReadOnlyList<int> packed) =>
        [.. packed.Chunk(2).Select(move => new FlightMove(move[0], move[1]))];

    [TestCaseSource(nameof(Cases))]
    public void AFlight_EndsAsTheBrowsersDoes(FlightCase flown)
    {
        var flight = IslandFlight.Fly(Unpacked(flown.Moves), flown.Ticks);

        Assert.That(
            new Ends(
                flight.Tick, flight.Phase.ToString().ToLowerInvariant(), flight.Level, flight.X, flight.Y, flight.Vx, flight.Vy, flight.Fuel, flight.Spares,
                flight.Points, flight.Banked, flight.Flown, flight.BankedTicks, flight.Finished, flight.Completed),
            Is.EqualTo(flown.Ends));
    }

    [Test]
    public void TheCases_FlyTheWholeWayRound_LeaveOnePartWay_AndEndOneByParachute()
    {
        var flights = Cases().ConvertAll(flown => IslandFlight.Fly(Unpacked(flown.Moves), flown.Ticks));

        Assert.Multiple(() =>
        {
            Assert.That(flights.Any(flight => flight.Completed && flight.Finished == FlightLevels.All.Count), Is.True, "home again");
            Assert.That(flights.Any(flight => !flight.Over && flight.Finished > 0 && flight.PaidPoints < flight.Points), Is.True, "left in the air");
            Assert.That(flights.Any(flight => flight.Over && !flight.Completed), Is.True, "down by parachute");
            Assert.That(flights.Any(flight => flight.Spares > IslandFlight.SpareAtStart), Is.True, "a spare jetpack picked up");
        });
    }

    [Test]
    public void AThingInTheWay_GoesOutAndBack_Across_OrUpAndOver_AndIsAwayBetween()
    {
        var thing = new FlightThing("ball", 10, 0, 5, 100, 50, FlightMotion.Sway, 100, 20, 0);

        Assert.Multiple(() =>
        {
            Assert.That(IslandFlight.ThingAt(thing, 50), Is.EqualTo(new FlightSpot(110000, 50000)));
            Assert.That(IslandFlight.ThingAt(thing with { Move = FlightMotion.Pass }, 50), Is.EqualTo(new FlightSpot(60000, 25000)));
            Assert.That(IslandFlight.ThingAt(thing with { Move = FlightMotion.Hop }, 50), Is.EqualTo(new FlightSpot(60000, 50000)));
            Assert.That(IslandFlight.ThingAt(thing, 110), Is.Null);
        });
    }

    [Test]
    public void ThereAreFiveLevels_EachWithAPad_CoinsAndFuel()
    {
        Assert.Multiple(() =>
        {
            Assert.That(FlightLevels.All, Has.Count.EqualTo(5));
            Assert.That(FlightLevels.All.Select(level => level.Pad.Count), Is.All.EqualTo(3));
            Assert.That(FlightLevels.All.Select(level => level.Cans.Count), Is.All.GreaterThanOrEqualTo(2));
            Assert.That(FlightLevels.All.Sum(level => level.Spares.Count), Is.GreaterThan(0));
        });
    }
}
