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
    [TestCase("agents-command", 5.35)]
    [TestCase("peakside-phones", 5.55)]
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

    /// <summary>Every spot of ground can be walked to: no crumb of it left over behind a prop or in a corner of an outline.</summary>
    [TestCase("dance-lounge")]
    [TestCase("lighthouse-inside")]
    [TestCase("lighthouse-beacon")]
    [TestCase("boiler-room")]
    [TestCase("agents-command")]
    [TestCase("peakside-phones")]
    public void EverySpotOfGround_IsWalkedTo(string id) =>
        Assert.That(ShapedFloor.CutOff(Layout(id).ToDefinition(id)), Is.Empty);

    /// <summary>
    /// The camera stands south of a room and looks down at it (view.ts: cameraPitch, cameraRadius). Behind the Beacon's lamp, wide and
    /// tall, a cat would be out of sight, so none can go there.
    /// </summary>
    [Test]
    public void NoCatOnTheBeacon_IsHiddenBehindItsLamp()
    {
        const double pitch = 0.95;
        const double glass = 2.6;
        const double head = 0.9;
        var layout = Layout("lighthouse-beacon");
        var lamp = layout.Props.Single(prop => prop.Kind == PropKinds.BeaconGreatLamp).Spot;
        var top = HighestOf(PropKinds.BeaconGreatLamp);
        var away = Math.Max(layout.Width, layout.Depth) * 1.15;
        var (eyeY, eyeZ) = (away * Math.Cos(pitch), -away * Math.Sin(pitch));

        bool Hidden(Position cat) => Enumerable.Range(1, 199).Select(step => step / 200.0).Any(t =>
            head + ((eyeY - head) * t) < top && lamp.DistanceTo(new Position(cat.X * (1 - t), cat.Z + ((eyeZ - cat.Z) * t))) < glass);

        Assert.That(ShapedFloor.Ground(layout.ToDefinition("lighthouse-beacon")).Where(Hidden), Is.Empty);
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
