using System.Text.Json;
using System.Text.Json.Serialization;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

/// <summary>
/// The cases in prop-placement-cases.json, which the room editor's copy of the rule (client/src/roomClearance.test.ts)
/// reads too: the server and the editor must say the same about where each prop stands.
/// </summary>
public sealed class SharedPlacementCasesTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };

    public sealed record PlacementCase(string Name, RoomLayout Layout, int Prop, IReadOnlyList<string> Problems);

    private sealed record PlacementCases(IReadOnlyList<PlacementCase> Cases);

    private static IEnumerable<TestCaseData> Cases()
    {
        var text = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "prop-placement-cases.json"));
        var cases = JsonSerializer.Deserialize<PlacementCases>(text, Json) ?? throw new InvalidOperationException("No cases.");
        return cases.Cases.Select(c => new TestCaseData(c).SetArgDisplayNames(c.Name));
    }

    [Test]
    public void TheFile_HasCases() => Assert.That(Cases().Count(), Is.GreaterThanOrEqualTo(6));

    [TestCaseSource(nameof(Cases))]
    public void TheServer_SaysWhatTheCaseSays(PlacementCase placement)
    {
        ArgumentNullException.ThrowIfNull(placement);
        var room = placement.Layout.ToDefinition("case");
        var prop = room.Props[placement.Prop];
        var others = room.Props.Where((_, i) => i != placement.Prop);

        Assert.That(PropPlacement.ProblemsOf(room, prop, others).Select(problem => problem.Says), Is.EqualTo(placement.Problems));
    }
}
