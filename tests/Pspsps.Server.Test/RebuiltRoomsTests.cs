using Pspsps.Application.Rooms;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>What the six rooms rebuilt to read at a glance are all held to, besides what each one's own tests say it is made of.</summary>
public sealed class RebuiltRoomsTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    private static RoomLayout Layout(string id) => Content.RoomList.Single(room => room.Id == id).Layout;

    private static RoomLook Look(string id) => Content.AllLooks.Single(look => look.Id == id).Look;

    /// <summary>
    /// How high each room goes: its walls, and on the Beacon, which has none, the cap of its lamp. What a room draws ends there: a taller
    /// thing would stand out over the wall into the dark on a phone held upright, which shows the wall's top.
    /// </summary>
    [TestCase("dance-lounge", 5.05)]
    [TestCase("lighthouse-inside", 6.5)]
    [TestCase("lighthouse-beacon", 6.4)]
    [TestCase("boiler-room", 5.0)]
    [TestCase("agents-command", 4.9)]
    [TestCase("peakside-phones", 4.9)]
    public void NothingRisesAboveTheRoom(string id, double top)
    {
        var layout = Layout(id);
        // Past the floor's back edge the Beacon has the sky.
        var scenery = Look(id).Backdrop.Parts.Where(part => Look(id).OpenLandscape != true || part.At[2] < layout.Depth / 2)
            .Select((part, i) => (What: $"backdrop part {i + 1} at {part.At[0]}, {part.At[1]}, {part.At[2]}", Top: BackdropClearance.Box(part).Y1));
        var props = layout.Props.Select(prop => (What: prop.Kind, Top: HighestOf(prop.Kind, prop.Radius) + GroundUnder(layout, prop.Spot)));
        var hatches = layout.ToDefinition(id).Doors.Where(door => door.Hatch is not null)
            .Select(door => (What: door.Hatch!.Kind, Top: HighestOf(door.Hatch.Kind) + GroundUnder(layout, door.Spot)));

        Assert.That(scenery.Concat(props).Concat(hatches).Where(drawn => drawn.Top > top + 1e-9).Select(drawn => $"{drawn.What} ends at {drawn.Top:0.00}"), Is.Empty);
    }

    /// <summary>How high a kind is drawn at a radius (its own size when none is given), its growth's parts (a hatch's lid) too.</summary>
    private static double HighestOf(string kind, double? radius = null)
    {
        var design = Content.PropDesignList.Single(d => d.Kind == kind);
        return design.Parts.Concat((design.Growth ?? []).SelectMany(step => step.Parts)).Max(part => BackdropClearance.Box(part).Y1) * (radius ?? design.Size) / design.Size;
    }

    /// <summary>How high the raised ground under a spot is; steps count as the top they lead to.</summary>
    private static double GroundUnder(RoomLayout layout, Position spot) =>
        layout.Terraces.Where(terrace => Math.Abs(spot.X - terrace.X) <= terrace.Width / 2 && Math.Abs(spot.Z - terrace.Z) <= terrace.Depth / 2)
            .Select(terrace => terrace.Height).DefaultIfEmpty(0).Max();
}
