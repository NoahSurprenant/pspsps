using System.Text.Json;
using Microsoft.Extensions.Time.Testing;
using Pspsps.Application.Rooms;
using Pspsps.Domain.Fishing;
using Pspsps.Domain.Foraging;
using Pspsps.Domain.Mixing;
using Pspsps.Domain.Rooms;

namespace Pspsps.Server.Test;

/// <summary>The checks a pull request that changes ContentDrafts.json runs: whatever it holds must be publishable on top of the rooms and looks the game starts with.</summary>
public sealed class ContentDraftsTests
{
    private static readonly ContentFile Content = ContentFile.Embedded();

    [Test]
    public void TheRoomsInTheFile_TogetherWithTheStartingOnes_AreAValidBook()
    {
        Assert.That(RoomBook.Problems(LayoutsWithTheDrafts(), [.. Content.OverlayList]), Is.Empty);
    }

    [Test]
    public void EveryRoomInTheFile_HasALookToBePaintedWith_ThatTheBrowserCanDraw()
    {
        var starting = RoomLookSeeder.StartingLooks().ToDictionary(l => l.Id, l => l.Look);
        var looks = new Dictionary<string, RoomLook>(starting);
        foreach (var look in Content.AllLooks)
        {
            looks[look.Id] = look.Look;
        }

        var names = LookNames.BuiltIn.With(Content.PainterList.Select(p => (p.Surface, p.Id)), Content.WildlifeList.Select(w => w.Id));
        var problems = Content.RoomList.Where(room => !looks.ContainsKey(room.Layout.Look ?? room.Id)).Select(room => $"{room.Id}: has no look")
            .Concat(Content.AllLooks.SelectMany(look => look.Look.Problems(look.Id, names)))
            .Concat(Content.PainterList.SelectMany(p => LookRecipes.PainterProblems(p.Id, p.Surface, p.Steps)))
            .Concat(Content.WildlifeList.SelectMany(w => LookRecipes.WildlifeProblems(w.Id, w.Parts, w.Motion)));

        Assert.That(problems, Is.Empty);
    }

    [Test]
    public void EveryRoomInTheFile_FitsTheLookItIsDrawnWith()
    {
        var looks = Content.AllLooks.ToDictionary(look => look.Id, look => look.Look);

        Assert.That(Content.RoomList.Where(room => looks.ContainsKey(room.Id)).SelectMany(room => looks[room.Id].PlaceProblems(room.Id, room.Layout)), Is.Empty);
    }

    /// <summary>The ground each placed room is drawn with, as the first test resolves a look (the room's own, or the shared one its layout names); null when it has none.</summary>
    private static List<(string Id, LookGround? Ground)> PlacedGrounds()
    {
        var looks = Content.AllLooks.ToDictionary(l => l.Id, l => l.Look);
        return [.. Content.RoomList.Where(room => room.Layout.Place is not null).Select(room =>
            (room.Id, looks.TryGetValue(room.Layout.Look ?? room.Id, out var look) ? look.Ground : null))];
    }

    /// <summary>A ground is water when it is bluer than green; a new placed water room (a lake) is recognised by its ground, and must use the one water colour.</summary>
    private static bool IsWater(LookGround ground) =>
        Convert.ToInt32(ground.Colour[5..], 16) > Convert.ToInt32(ground.Colour[3..5], 16);

    [Test]
    public void PlacedLandRooms_ShareOneGround_SoNoStreetOrColourPatchRunsOnPastTheWorldsEdge()
    {
        var grounds = PlacedGrounds();
        var land = grounds.Where(g => g.Ground is not null && !IsWater(g.Ground)).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(grounds.Where(g => g.Ground is null).Select(g => g.Id), Is.Empty, "every placed room has a ground");
            Assert.That(land.Select(g => g.Ground).Distinct().Count(), Is.EqualTo(1), string.Join(", ", land.Select(g => $"{g.Id}={g.Ground!.Colour}/{g.Ground.Painter}")));
            Assert.That(land.Select(g => g.Ground!.Painter), Has.All.Null, "no cobbled street ground on the open world");
        });
    }

    [Test]
    public void PlacedWaterRooms_ShareOneWaterGround_SoNoSeamShowsAndLandDoesNotCutOffAgainstTheSea()
    {
        var grounds = PlacedGrounds();
        var water = grounds.Where(g => g.Ground is not null && IsWater(g.Ground)).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(water.Select(g => g.Id), Is.SupersetOf(new[] { "beach", "cove" }), "the sea rooms have a water ground");
            Assert.That(water.Select(g => g.Ground).Distinct().Count(), Is.EqualTo(1), string.Join(", ", water.Select(g => $"{g.Id}={g.Ground!.Colour}")));
            Assert.That(water.Select(g => g.Ground!.Painter), Has.All.Null);
        });
    }

    /// <summary>How many parts, per room, stood over the floor lower than 2 m before this rule was checked here; new scenery adds none (rooms not listed have none).</summary>
    private static readonly Dictionary<string, int> LowPartsAlreadyThere = new()
    {
        ["town-square"] = 22, ["dojo-courtyard"] = 27, ["dojo"] = 44, ["plaza"] = 20, ["pizza-parlor"] = 4, ["mine"] = 19,
        ["book-room"] = 2, ["pet-shop"] = 16, ["hotel"] = 2, ["dock"] = 1, ["peakside-village"] = 5, ["scratching-peaks"] = 3,
    };

    private static IEnumerable<(string Id, RoomLayout Layout, IReadOnlyList<PropPart> Parts)> BackdropsOfTheRooms() =>
        Content.AllLooks.Where(look => Content.RoomList.Any(room => room.Id == look.Id))
            .Select(look => (look.Id, Content.RoomList.Single(room => room.Id == look.Id).Layout, look.Look.Backdrop.Parts));

    [Test]
    public void NoOtherRoomsScenery_StandsOnTheSoccerPitchOrTallInFrontOfIt_WhereItWouldHideThePitch()
    {
        // The Fort's two back rows of pines stood along and just south of the pitch's south edge. South is in front, as
        // the camera looks: nothing of another room's stands on the pitch or within 2 m of it (far hills aside), and
        // nothing taller than 1.5 m within 5 m in front of it, across its width less the east corner where the Fort's
        // clock tower stands.
        const double margin = 2;
        const double inFront = 5;
        const double tall = 1.5;
        const double hill = 15;
        var pitch = Content.RoomList.Single(room => room.Id == "ice-rink").Layout;
        var (west, south) = (pitch.Place!.X * WorldPlace.Cell, pitch.Place.Z * WorldPlace.Cell);

        var inTheWay = BackdropsOfTheRooms().Where(room => room.Id != "ice-rink" && room.Layout.Place is not null).SelectMany(room =>
        {
            var (cx, cz) = ((room.Layout.Place!.X * WorldPlace.Cell) + (room.Layout.Width / 2), (room.Layout.Place.Z * WorldPlace.Cell) + (room.Layout.Depth / 2));
            return room.Parts.Where(part => (part.Diameter ?? 0) < hill).Where(part =>
            {
                var (x, z) = (cx + part.At[0], cz + part.At[2]);
                var top = part.At[1] + ((part.Height ?? part.Diameter ?? 0) / 2);
                var onIt = x > west - margin && x < west + pitch.Width + margin && z > south - margin && z < south + pitch.Depth + margin;
                var before = top > tall && x > west && x < west + pitch.Width - 1 && z > south - inFront && z <= south - margin;
                return onIt || before;
            }).Select(part => $"{room.Id}: a {part.Shape} at {part.At[0]}, {part.At[2]}");
        });

        Assert.That(inTheWay, Is.Empty);
    }

    // Indoors, what is solid stands in a cat's way (a counter, a shelf, a fountain, a rock); what a cat sits or lies on
    // is walked over. The Night Club's DJ stage, its booth in the middle, is walked round: a cat crosses the club to its
    // stairs up round the stage, not through the booth.
    [TestCase("cafe", "cafe2-service-bar", true)]
    [TestCase("cafe", "piano", true)]
    [TestCase("cafe", "cafe2-sofa", false)]
    [TestCase("shop", "shop-counter", true)]
    [TestCase("shop", "mirror", true)]
    [TestCase("shop", "boutique-pouf", false)]
    [TestCase("pizza-parlor", "pizza-counter", true)]
    [TestCase("pizza-parlor", "pizza-booth", false)]
    [TestCase("night-club", "club-speaker", true)]
    [TestCase("night-club", "club-dj-stage", true)]
    [TestCase("night-club", "club-sofa", false)]
    [TestCase("book-room", "books2-bookcase", true)]
    [TestCase("book-room", "books2-sofa", false)]
    [TestCase("pet-shop", "petshop-food-machine", true)]
    [TestCase("pet-shop", "petshop-big-bed", false)]
    [TestCase("hotel", "hotel-fountain", true)]
    [TestCase("hotel", "hotel-pet-bed", false)]
    [TestCase("mall", "mall2-column", true)]
    [TestCase("mall", "mall4-table-fish", false)]
    [TestCase("mall", "mall4-clothes-rack", true)]
    [TestCase("dojo", "dojo-new-statue", true)]
    [TestCase("dojo", "dojo-new-gate", false)]
    [TestCase("mine-tunnels", "tunnel2-boulder", true)]
    [TestCase("mine-tunnels", "tunnel-stool", false)]
    public void IndoorFurniture_StandsInACatsWayWhenItIsSolid_AndIsWalkedOverWhenACatSitsOnIt(string room, string kind, bool blocks)
    {
        var props = Content.RoomList.Single(r => r.Id == room).Layout.Props.Where(prop => prop.Kind == kind).ToList();

        Assert.That(props, Is.Not.Empty);
        Assert.That(props.Select(prop => prop.Block > 0), Is.All.EqualTo(blocks));
    }

    [Test]
    public void NoPropInTheFile_BlocksFurtherOutThanItIsDrawn()
    {
        var wider = Content.RoomList.SelectMany(room => room.Layout.Props.Where(prop => prop.Block > prop.Radius).Select(prop => $"{room.Id}: {prop.Kind}"));

        Assert.That(wider, Is.Empty);
    }

    private static void AssertNoMoreThanBefore(Func<string, RoomLayout, IReadOnlyList<PropPart>, IEnumerable<string>> check, Dictionary<string, int> before)
    {
        var worse = BackdropsOfTheRooms().Select(room => (room.Id, Found: check(room.Id, room.Layout, room.Parts).ToList()))
            .Where(room => room.Found.Count > before.GetValueOrDefault(room.Id)).ToList();

        Assert.That(worse.SelectMany(room => room.Found), Is.Empty);
    }

    /// <summary>The browser keeps every room's backdrop off the floor or above the cats' heads (looks.test.ts); the drafts older than that rule keep what they had, but no room adds to it.</summary>
    [Test]
    public void TheBackdropOfEveryRoom_AddsNothingLowerThan2MetresOverTheFloor() =>
        AssertNoMoreThanBefore(BackdropClearance.LowPartsOverTheFloor, LowPartsAlreadyThere);

    /// <summary>The back wall is a slab at the floor's far edge; a part inside it is hidden by it or flickers against it. No room with a wall (open country has none) has one.</summary>
    [Test]
    public void TheBackdropOfEveryRoom_HasNothingInsideTheBackWall() =>
        AssertNoMoreThanBefore((id, layout, parts) => IsOpenLandscape(id) ? [] : BackdropClearance.InsideTheBackWall(id, layout, parts), []);

    private static bool IsOpenLandscape(string id) => Content.AllLooks.Any(look => look.Id == id && look.Look.OpenLandscape == true);

    /// <summary>No room's floor decoration flickers: no two flat parts at one depth over the same ground, nothing proud of the floor covering under a rug or a bed.</summary>
    [Test]
    public void TheBackdropOfEveryRoom_HasNoFlatPartsThatFlicker() =>
        AssertNoMoreThanBefore(BackdropClearance.FlatPartsThatFlicker, []);

    [Test]
    public void TheBackdropOfEveryRoom_StandsInNoProp() =>
        AssertNoMoreThanBefore(BackdropClearance.InsideProps, []);

    /// <summary>Rooms made to look like open scenes stay richly decorated, and keep the scenery they were redrawn with: deleting it for filler fails.</summary>
    [TestCase("dojo", "box", "#7a3a1e", 1, "the fire door")]
    [TestCase("dojo", "box", "#8fa4b4", 1, "the ice door")]
    [TestCase("dojo", "box", "#2f5f6a", 1, "the water door")]
    [TestCase("dojo", "cylinder", "#a8322a", 2, "the red pillars")]
    [TestCase("dojo", "box", "#2f5fa8", 4, "the blue sparring mats")]
    [TestCase("dojo", "ball", "#3b7a46", 1, "the bonsai")]
    [TestCase("forest", "box", "#2f9bd6", 2, "the waterfall and its pool")]
    [TestCase("forest", "box", "#14141a", 1, "the cave mouth")]
    [TestCase("pet-shop", "cylinder", "#e8d48a", 1, "the outer ring of the rug")]
    [TestCase("pet-shop", "cylinder", "#c9e8a0", 1, "the middle ring of the rug")]
    [TestCase("pet-shop", "cylinder", "#a8d4f4", 1, "the inner ring of the rug")]
    [TestCase("book-room", "box", "#a8322a", 30, "the carpet diamonds")]
    [TestCase("book-room", "box", "#f4f1e6", 1, "the newspaper sign board")]
    [TestCase("book-room", "ball", "#f2c22e", 4, "the golden fish round the sign")]
    public void TheRedrawnRooms_KeepWhatTheyWereRedrawnWith(string id, string shape, string colour, int atLeast, string what)
    {
        var parts = Content.AllLooks.Single(look => look.Id == id).Look.Backdrop.Parts;

        Assert.That(parts.Count(part => part.Shape == shape && part.Colour == colour), Is.GreaterThanOrEqualTo(atLeast), what);
    }

    [Test]
    public void ThePlaza_HasNoGeneratedRowOfHouses_OnlyItsFourBuildings()
    {
        Assert.That(Content.AllLooks.Single(look => look.Id == "plaza").Look.Backdrop.Generator, Is.Null);
    }

    [Test]
    public void ThePlaza_PaintsNoHousesOnItsWall()
    {
        Assert.That(Content.AllLooks.Single(look => look.Id == "plaza").Look.Wall, Is.Null);
    }

    [Test]
    public void TownSquare_HasNoGeneratedRowOfHouses_OnlyItsThreeShops()
    {
        Assert.That(Content.AllLooks.Single(look => look.Id == "town-square").Look.Backdrop.Generator, Is.Null);
    }

    [Test]
    public void TheMine_KeepsItsDaisVolleyballNetAndPicnic()
    {
        var kinds = Content.RoomList.Single(room => room.Id == "mine").Layout.Props.Select(prop => prop.Kind).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(kinds, Is.SupersetOf(new[] { "field-brick-dais", "field-volleyball-net", "field-picnic", "mine2-hall-porch", "mine2-shack-porch" }));
            Assert.That(kinds.Count(kind => kind == "mine2-fish-statue"), Is.EqualTo(2), "a gold fish statue on each side of the gate");
        });
    }

    /// <summary>
    /// A cat arriving in the Dojo Courtyard is seen from the south, so the bottom of its frame reaches back over the Mine. The camera
    /// (client/src/view.ts: radius 32.2, pitch 0.95 from straight down, vertical field of view 0.7, frame 960 x 600) stands behind and above the
    /// courtyard's spawn; the courtyard's centre is north of the Mine's by half of each floor and the path between them. Every part of the Mine
    /// taller than the doorway lean-to must lie below that frame or beside it, and none of them may stand in the way north between the buildings.
    /// </summary>
    [Test]
    public void TheMinesBuildings_StayOutOfTheDojoCourtyardsArrivalFrame()
    {
        const double radius = 32.2, pitch = 0.95, fov = 0.7, aspect = 960.0 / 600;
        const double lowEnough = 2.35;
        var mine = Content.RoomList.Single(room => room.Id == "mine").Layout;
        var courtyard = Content.RoomList.Single(room => room.Id == "dojo-courtyard").Layout;
        var offset = (mine.Depth / 2) + mine.Paths.Single(path => path.Edge == RoomEdge.North).Length + (courtyard.Depth / 2);
        var height = radius * Math.Cos(pitch);
        var cameraZ = offset + courtyard.Spawn.Z - (radius * Math.Sin(pitch));
        var down = (Math.PI / 2) - pitch;
        var bottomEdge = 1 / Math.Tan(down + (fov / 2));
        var halfWidth = Math.Tan(fov / 2) * aspect;
        var parts = Content.AllLooks.Single(look => look.Id == "mine").Look.Backdrop.Parts;
        var problems = new List<string>();
        for (var i = 0; i < parts.Count; i++)
        {
            var part = parts[i];
            var across = Math.Max(part.Diameter.GetValueOrDefault(), part.Top.GetValueOrDefault());
            var halfX = (part.Shape == "box" ? part.Width.GetValueOrDefault() : across) / 2;
            var halfY = (part.Height ?? part.Diameter ?? 0) / 2;
            var halfZ = (part.Shape == "box" ? part.Depth.GetValueOrDefault() : across) / 2;

            // A turned part reaches no further than half its diagonal, whichever way it is turned.
            if (part.Turn is { Length: 3 } turn && turn.Any(angle => angle != 0))
            {
                halfX = halfY = halfZ = Math.Sqrt((halfX * halfX) + (halfY * halfY) + (halfZ * halfZ));
            }

            var top = part.At[1] + halfY;
            if (top <= lowEnough)
            {
                continue;
            }

            var label = $"backdrop part {i + 1} ({part.Shape} at {part.At[0]}, {part.At[1]}, {part.At[2]})";
            if (part.At[0] + halfX > -mine.Width / 2 && part.At[0] - halfX < mine.Width / 2 && part.At[2] + halfZ > 6.5)
            {
                problems.Add($"{label} stands in the way north to the dojo");
            }

            var inside = new[] { part.At[0] - halfX, part.At[0] + halfX }
                .SelectMany(x => new[] { part.At[2] - halfZ, part.At[2] + halfZ }.Select(z => (X: x, Z: z)))
                .Any(corner =>
                {
                    var belowTheFrame = corner.Z <= cameraZ + (bottomEdge * (height - top)) - 0.1;
                    var along = ((corner.Z - cameraZ) * Math.Cos(down)) + ((height - top) * Math.Sin(down));
                    return !belowTheFrame && Math.Abs(corner.X) < (halfWidth * along) + 0.2;
                });
            if (inside)
            {
                problems.Add($"{label} shows in the Dojo Courtyard's arrival frame");
            }
        }

        Assert.That(problems, Is.Empty);
    }

    /// <summary>The lean-to behind the shack's doorway shows as a sliver in the Courtyard's frame, so it and the shed joining it to the shack stay low north of the doorway. The timber posts, lintel and awning round the doorway are not part of this.</summary>
    [Test]
    public void TheMinesLeanTo_StaysUnder2MetresBehindTheDoorway()
    {
        var walls = new[] { "#a84a52", "#8d3a44", "#c06a74" };
        var leanTo = Content.AllLooks.Single(look => look.Id == "mine").Look.Backdrop.Parts
            .Where(part => part.Shape == "box" && walls.Contains(part.Colour) && part.At[0] is > 7 and < 13 && part.At[2] > 6 && part.At[2] + (part.Depth.GetValueOrDefault() / 2) > 7.4 + 1e-6)
            .ToList();

        Assert.Multiple(() =>
        {
            Assert.That(leanTo, Has.Count.GreaterThanOrEqualTo(2), "the lean-to's body and roof are there");
            Assert.That(leanTo.Where(part => part.At[1] + (part.Height.GetValueOrDefault() / 2) > 2 + 1e-6).Select(part => $"{part.Colour} at {part.At[0]}, {part.At[1]}, {part.At[2]}"), Is.Empty);
        });
    }

    /// <summary>One mushroom patch for the picking bound: the room it grows in, where, and how big it is.</summary>
    private sealed record PatchSpot(string RoomId, Position Spot, double Radius);

    /// <summary>What a cat spends on each door (or open room edge) between two rooms with patches: the walk to it and through.</summary>
    private static readonly TimeSpan TripPerDoor = TimeSpan.FromSeconds(20);

    /// <summary>The most patches the headroom search tries before it says the bound has no ceiling.</summary>
    private const int MostPatchesTried = 400;

    /// <summary>Fishing's coins a minute from the game's own timings; picking must stay under a quarter of it.</summary>
    private static double FishingPerMinute() =>
        FishCatalog.All.Sum(f => f.Coins * f.Weight) / (double)FishCatalog.All.Sum(f => f.Weight)
            * 60 / ((FishingLine.ShortestWait + FishingLine.LongestWait).TotalSeconds / 2);

    private static List<PatchSpot> PatchesInTheFile() =>
        [.. Content.RoomList.SelectMany(room => room.Layout.Props.Where(prop => prop.Kind == PropKinds.FieldMushrooms).Select(prop => new PatchSpot(room.Id, prop.Spot, prop.Radius)))];

    /// <summary>Which rooms a cat reaches from each room in one trip: through a door, or over an open edge or path of an outdoor room.</summary>
    private static Dictionary<string, HashSet<string>> RoomsNextToEachRoom()
    {
        var layouts = LayoutsWithTheDrafts();
        var next = layouts.Keys.ToDictionary(id => id, _ => new HashSet<string>());
        foreach (var (id, layout) in layouts)
        {
            var doorsTo = layout.Doors.Select(door => door.ToRoom).Where(layouts.ContainsKey);
            var edgesTo = layouts.Keys.Where(other => other != id && Enum.GetValues<RoomEdge>().Any(edge => Borders(layouts, id, edge, other)));
            foreach (var other in doorsTo.Concat(edgesTo))
            {
                next[id].Add(other);
                next[other].Add(id);
            }
        }

        return next;
    }

    /// <summary>How many doors lie between <paramref name="from"/> and every room it reaches.</summary>
    private static Dictionary<string, int> DoorsFrom(string from, Dictionary<string, HashSet<string>> next)
    {
        var doors = new Dictionary<string, int> { [from] = 0 };
        var queue = new Queue<string>([from]);
        while (queue.Count > 0)
        {
            var room = queue.Dequeue();
            foreach (var other in next[room].Where(other => !doors.ContainsKey(other)))
            {
                doors[other] = doors[room] + 1;
                queue.Enqueue(other);
            }
        }

        return doors;
    }

    /// <summary>
    /// The least time a loop through every room with patches spends between rooms: each such room is left by at least
    /// one trip, no shorter than the trip to the nearest other room with patches.
    /// </summary>
    private static TimeSpan LeastTimeBetweenRooms(IEnumerable<string> patchRooms, Dictionary<string, HashSet<string>> next)
    {
        var rooms = patchRooms.Distinct().ToList();
        var doors = rooms.Sum(room => DoorsFrom(room, next)
            .Where(reached => reached.Key != room && rooms.Contains(reached.Key))
            .Select(reached => reached.Value)
            .DefaultIfEmpty(0)
            .Min());
        return TripPerDoor * doors;
    }

    /// <summary>
    /// The least time a cat walks picking every patch of one room once: the patches joined by their shortest links (a
    /// walk through them is never shorter), each link less what the cat's reach covers, at the fastest pace the server allows.
    /// </summary>
    private static TimeSpan LeastTimeInARoom(IReadOnlyList<PatchSpot> patches)
    {
        var joined = new List<PatchSpot> { patches[0] };
        var left = patches.Skip(1).ToList();
        var metres = 0.0;
        while (left.Count > 0)
        {
            var link = left
                .SelectMany(patch => joined.Select(from => (Patch: patch, Gap: Math.Max(0, from.Spot.DistanceTo(patch.Spot) - from.Radius - patch.Radius - (2 * MushroomPatches.Reach)))))
                .MinBy(candidate => candidate.Gap);
            joined.Add(link.Patch);
            left.Remove(link.Patch);
            metres += link.Gap;
        }

        return TimeSpan.FromSeconds(metres / OverworldState.MaxWalkSpeed);
    }

    /// <summary>
    /// The most coins a minute a cat can pick from <paramref name="patches"/>, round and round on its best loop: every patch
    /// of a room on one visit, a trip per door between rooms with patches, and never faster than the patches grow back.
    /// </summary>
    private static double MostPickedPerMinute(IReadOnlyList<PatchSpot> patches, Dictionary<string, HashSet<string>> next)
    {
        var inRooms = patches.GroupBy(patch => patch.RoomId).Aggregate(TimeSpan.Zero, (total, room) => total + LeastTimeInARoom([.. room]));
        var loop = inRooms + LeastTimeBetweenRooms(patches.Select(patch => patch.RoomId), next);
        var cycle = loop > MushroomPatches.GrowBack ? loop : MushroomPatches.GrowBack;
        return patches.Count * MushroomPatches.Coins / cycle.TotalMinutes;
    }

    /// <summary>How many more patches, all in one room that has none yet, the bound takes before it reaches <paramref name="limit"/>; the least over every such room.</summary>
    private static (int More, string Room) PatchesThatStillFitInANewRoom(IReadOnlyList<PatchSpot> patches, Dictionary<string, HashSet<string>> next, double limit)
    {
        var withPatches = patches.Select(patch => patch.RoomId).ToHashSet();
        var tightest = (More: MostPatchesTried, Room: "");
        foreach (var (room, layout) in LayoutsWithTheDrafts().Where(r => !withPatches.Contains(r.Key)))
        {
            var more = 0;
            while (more < tightest.More && MostPickedPerMinute([.. patches, .. Enumerable.Repeat(new PatchSpot(room, layout.Spawn, 0.6), more + 1)], next) < limit)
            {
                more++;
            }

            if (more < tightest.More)
            {
                tightest = (more, room);
            }
        }

        return tightest;
    }

    [Test]
    public void PickingEveryMushroomPatchInAWorld_OnABestLoopOfDoorsAndWalking_PaysFarLessThanFishing()
    {
        // A world has every room of the file, and a cat's picks hold in every world (MushroomPick): the most picking can
        // pay is a loop through every room with patches, each room's patches all picked on one visit, no faster than they
        // grow back. Rooms cost a trip per door between them (TripPerDoor, the doors counted from the real door graph and
        // the open edges of outdoor rooms) and a room's own patches cost walking at the fastest pace the server allows.
        // Fishing pays some fifty coins a minute (FishCatalog), the mini games 40-60 for good play: picking must stay under
        // a quarter of fishing.
        var patches = PatchesInTheFile();
        var next = RoomsNextToEachRoom();
        var limit = FishingPerMinute() / 4;
        var best = MostPickedPerMinute(patches, next);
        var (more, room) = PatchesThatStillFitInANewRoom(patches, next, limit);
        var headroom = $"{best:0.0} of {limit:0.0} coins/min with {patches.Count} patches; room for about {more} more patches in a new room (tightest: {room})";
        TestContext.Out.WriteLine(headroom);

        Assert.Multiple(() =>
        {
            Assert.That(patches, Has.Count.GreaterThanOrEqualTo(4), "the Forest's patches, at least");
            Assert.That(best, Is.LessThan(limit), headroom);
            Assert.That(more, Is.GreaterThanOrEqualTo(2), $"a 9th and a 10th patch in a new room must still fit: {headroom}");
            Assert.That(more, Is.LessThan(MostPatchesTried), "the bound has a ceiling");
        });
    }

    [Test]
    public void ThePickingBound_WithNoWalking_IsThePatchesPerGrowBack_AndGrowsWithEachPatch()
    {
        var oneRoom = new Dictionary<string, HashSet<string>> { ["a"] = [] };
        var five = Enumerable.Repeat(new PatchSpot("a", new Position(0, 0), 0.6), 5).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(MostPickedPerMinute(five, oneRoom), Is.EqualTo(5 * MushroomPatches.Coins / MushroomPatches.GrowBack.TotalMinutes).Within(1e-9));
            Assert.That(MostPickedPerMinute([.. five, five[0]], oneRoom), Is.GreaterThan(MostPickedPerMinute(five, oneRoom)));
        });
    }

    [Test]
    public void MixingAtTheDjBooth_WithEveryRowPlaying_PaysWellUnderFishing()
    {
        // Mixing asks little of a cat: every row on, then nothing to do but wait for the song to end. The best a cat can
        // do, song after song with no time between, must stay under a third of fishing (and so under the mini games).
        // Fishing's cycle, from the game's own timings: cast, wait for the bite (ShortestWait to LongestWait, half way on
        // average), reel half way through the bite's window, and wait out the cast cooldown before casting again.
        var bestPerMinute = DjMix.MostCoins / DjMix.LongestSong.TotalMinutes;
        var cycle = ((FishingLine.ShortestWait + FishingLine.LongestWait) / 2) + (FishingLine.BiteWindow / 2) + RoomState.CastCooldown;
        var fishingPerMinute = FishCatalog.All.Sum(f => f.Coins * f.Weight) / (double)FishCatalog.All.Sum(f => f.Weight)
            * 60 / cycle.TotalSeconds;

        Assert.Multiple(() =>
        {
            Assert.That(Content.RoomList.Any(room => room.Layout.Props.Any(prop => prop.Kind == PropKinds.ClubDjStage)), Is.True, "a room has the booth");
            Assert.That(bestPerMinute, Is.LessThan(fishingPerMinute / 3), $"{bestPerMinute:0.#} coins a minute against fishing's {fishingPerMinute:0.#}");
        });
    }

    [Test]
    public void TheBeach_KeepsItsSandcastleAndBucket()
    {
        var kinds = Content.RoomList.Single(room => room.Id == "beach").Layout.Props.Select(prop => prop.Kind).ToList();

        Assert.That(kinds, Is.SupersetOf(new[] { "field-sandcastle-small", "field-bucket" }));
    }

    /// <summary>The mall is a calm open atrium: the floor stays open and the scenery spare. (What stands past the sides of its floor, columns and a shelf, is scenery and no prop.)</summary>
    [Test]
    public void TheMall_StaysUncluttered()
    {
        var mall = Content.RoomList.Single(room => room.Id == "mall");

        Assert.Multiple(() =>
        {
            Assert.That(mall.Layout.Props, Has.Count.LessThanOrEqualTo(14));
            Assert.That(mall.Look!.Backdrop.Parts, Has.Count.LessThanOrEqualTo(355));
        });
    }

    [Test]
    public void TheMallFountain_HasMovingWater()
    {
        var mall = Content.RoomList.Single(room => room.Id == "mall");
        var water = PropDesignSeeder.Starting().Where(d => d.Kind == "mall3-fountain").SelectMany(d => d.Parts).Where(part => part.Cycle?.Count == 3);

        Assert.Multiple(() =>
        {
            Assert.That(mall.Layout.Props.Count(prop => prop.Kind == "mall3-fountain"), Is.EqualTo(1));
            Assert.That(water.Count(), Is.GreaterThanOrEqualTo(12));
        });
    }

    [Test]
    public void TheMall_FloorIsFurnished()
    {
        var props = Content.RoomList.Single(room => room.Id == "mall").Layout.Props;
        var floor = Content.PainterList.Single(painter => painter.Id == "mall4-floor").Steps;

        Assert.Multiple(() =>
        {
            foreach (var kind in new[] { "mall4-clothes-rack", "mall3-food-counter" })
            {
                Assert.That(props.Count(prop => prop.Kind == kind), Is.EqualTo(1), kind);
            }

            Assert.That(Content.AllLooks.Single(look => look.Id == "mall").Look.Backdrop.Parts.Count(part => part.Colour == "#dff3f7"), Is.EqualTo(1), "the pastry case's glass, past the side of the floor");
            Assert.That(props.Count(prop => prop.Kind.StartsWith("mall4-table-", StringComparison.Ordinal) && prop.Radius >= 1.6), Is.EqualTo(3), "big tables");
            Assert.That(floor.Any(step => step.Op == "polygon" && step.Colour == "#23504b"), Is.True, "the entrance mat");
            Assert.That(floor.Any(step => step.Colour == "#7fcfc4"), Is.True, "the third tone of the checks");
        });
    }

    [TestCase("dojo", 100)]
    [TestCase("forest", 75)]
    [TestCase("mine", 120)]
    [TestCase("beach", 65)]
    [TestCase("pet-shop", 70)]
    [TestCase("book-room", 150)]
    public void TheRedrawnRooms_KeepARichBackdrop(string id, int atLeast)
    {
        var parts = Content.RoomList.Single(room => room.Id == id).Look!.Backdrop.Parts;

        Assert.That(parts, Has.Count.GreaterThanOrEqualTo(atLeast));
    }

    /// <summary>The starting rooms with the file's rooms laid over them: the book the game would have once the drafts are published.</summary>
    private static Dictionary<string, RoomLayout> LayoutsWithTheDrafts()
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        foreach (var room in Content.RoomList)
        {
            layouts[room.Id] = room.Layout;
        }

        return layouts;
    }

    /// <summary>Whether <paramref name="other"/> is placed against the <paramref name="edge"/> of <paramref name="room"/> on the world grid, sharing some of that edge: how two outdoor rooms meet, with no door between them.</summary>
    private static RoomEdge Opposite(RoomEdge edge) => edge switch
    {
        RoomEdge.North => RoomEdge.South,
        RoomEdge.South => RoomEdge.North,
        RoomEdge.East => RoomEdge.West,
        _ => RoomEdge.East,
    };

    /// <summary>Whether <paramref name="other"/> lies against the <paramref name="edge"/> of <paramref name="room"/>: touching it, or at the far end of a path out of that edge (from either room).</summary>
    private static bool Borders(Dictionary<string, RoomLayout> layouts, string room, RoomEdge edge, string other) =>
        Touches(layouts, room, edge, other) || JoinedByPath(layouts, room, edge, other) || JoinedByPath(layouts, other, Opposite(edge), room);

    private static bool JoinedByPath(Dictionary<string, RoomLayout> layouts, string room, RoomEdge edge, string other) =>
        layouts[room].Paths.Any(path => path.Edge == edge && RoomPaths.Reaches(layouts[room].ToDefinition(room), path, layouts[other].ToDefinition(other)));

    private static bool Touches(Dictionary<string, RoomLayout> layouts, string room, RoomEdge edge, string other)
    {
        var (a, b) = (layouts[room], layouts[other]);
        if (a.Place is not { } pa || b.Place is not { } pb)
        {
            return false;
        }

        var (ax, az, bx, bz) = (pa.X * WorldPlace.Cell, pa.Z * WorldPlace.Cell, pb.X * WorldPlace.Cell, pb.Z * WorldPlace.Cell);
        static bool Meets(double a, double b) => Math.Abs(a - b) < 1e-9;
        static bool Shares(double from, double length, double otherFrom, double otherLength) => from < otherFrom + otherLength && otherFrom < from + length;
        return edge switch
        {
            RoomEdge.North => Meets(bz, az + a.Depth) && Shares(ax, a.Width, bx, b.Width),
            RoomEdge.South => Meets(bz + b.Depth, az) && Shares(ax, a.Width, bx, b.Width),
            RoomEdge.East => Meets(bx, ax + a.Width) && Shares(az, a.Depth, bz, b.Depth),
            _ => Meets(bx + b.Width, ax) && Shares(az, a.Depth, bz, b.Depth),
        };
    }

    [Test]
    public void TheDojoCourtyard_IsReachedThroughTheMine_AndTheDojoThroughTheCourtyard_AndTheFrostPavilionFromEither_AndTheEmberHallFromTheDojo()
    {
        var layouts = LayoutsWithTheDrafts();

        Assert.Multiple(() =>
        {
            Assert.That(Borders(layouts, "mine", RoomEdge.North, "dojo-courtyard"), Is.True, "the courtyard is north of the mine, with no door between");
            Assert.That(layouts["ice-rink"].Doors, Is.Empty, "the rink has no door at all");
            Assert.That(Borders(layouts, "ice-rink", RoomEdge.North, "dojo-courtyard"), Is.False, "and does not border the courtyard");
            // The Dojo's ice door and the Courtyard's footbridge lead to the Frost Pavilion, the snow dojo (FrostPavilionTests); its
            // fire door to the Ember Hall, the fire dojo (EmberHallTests), and its water door to the Cascade Hall, the water dojo
            // (CascadeHallTests).
            Assert.That(layouts["dojo-courtyard"].Doors.Select(d => d.ToRoom), Is.EqualTo(new[] { "dojo", "snow-dojo" }));
            Assert.That(layouts["dojo"].Doors.Select(d => d.ToRoom), Is.EqualTo(new[] { "dojo-courtyard", "snow-dojo", "fire-dojo", "water-dojo" }));
            Assert.That(layouts["snow-dojo"].Doors.Select(d => d.ToRoom), Is.EquivalentTo(new[] { "dojo", "dojo-courtyard", "tusk-cave" }), "and Tusk's cave (TuskCaveTests)");
            foreach (var room in new[] { "dojo-courtyard", "dojo", "snow-dojo" })
            {
                foreach (var door in layouts[room].Doors.Where(d => d.ToRoom is "dojo-courtyard" or "dojo" or "snow-dojo"))
                {
                    Assert.That(layouts[door.ToRoom].Doors.Any(back => back.Id == door.ToDoor && back.ToRoom == room && back.ToDoor == door.Id),
                        Is.True, $"{room}/{door.Id} leads to {door.ToRoom}/{door.ToDoor}, which must lead back");
                }
            }
        });
    }

    [Test]
    public void TheDojo_IsIndoors_SoItHasNoOpenLandscapeAndIsNotOnTheIslandMap()
    {
        var dojo = Content.AllLooks.Single(look => look.Id == "dojo").Look;

        Assert.Multiple(() =>
        {
            Assert.That(dojo.OpenLandscape, Is.Not.True);
            Assert.That(IslandMap.Places.Select(place => place.Room), Does.Not.Contain("dojo"));
        });
    }

    [Test]
    public void TheDojoCourtyard_IsTheOnlyDojoPlaceOnTheIslandMap()
    {
        var places = IslandMap.Places.Where(place => place.Room is not null && place.Room.StartsWith("dojo", StringComparison.Ordinal)).ToList();

        Assert.That(places.Select(place => place.Room), Is.EqualTo(new[] { "dojo-courtyard" }));
    }

    [Test]
    public void EveryLookInTheFile_ThatNamesWildlife_HasWhatTheBrowserNeedsToDrawIt()
    {
        var layouts = LayoutsWithTheDrafts();
        var problems = new List<string>();
        foreach (var look in Content.AllLooks.Where(look => look.Look.Wildlife is not null && Content.RoomList.Any(room => room.Id == look.Id)))
        {
            var layout = layouts[look.Id];
            switch (look.Look.Wildlife)
            {
                case "fish" when layout.Pond is null:
                    problems.Add($"{look.Id}: fish swim in a pond and the room has none");
                    break;
                case "butterfly" when layout.Props.Count(prop => prop.Kind == PropKinds.FlowerBed) < 2:
                    problems.Add($"{look.Id}: butterflies fly between two flower beds and the room has fewer");
                    break;
            }
        }

        Assert.That(problems, Is.Empty);
    }

    /// <summary>Backdrop parts are not part of the prop-placement checks, so this keeps the dojo rooms' decoration off their walks, props and ponds (see <see cref="BackdropClearance"/>).</summary>
    [TestCase("dojo-courtyard")]
    [TestCase("dojo")]
    public void TheBackdropOfTheDojoRooms_KeepsClearOfTheWalksThePropsAndThePond(string id)
    {
        var layout = Content.RoomList.Single(room => room.Id == id).Layout;
        var parts = Content.AllLooks.Single(look => look.Id == id).Look.Backdrop.Parts;

        Assert.That(BackdropClearance.Problems(id, layout, parts), Is.Empty);
    }

    [Test]
    public void TheIceRink_IsReachedOnlyFromTheFort()
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        foreach (var room in Content.RoomList)
        {
            layouts[room.Id] = room.Layout;
        }

        Assert.Multiple(() =>
        {
            Assert.That(Borders(layouts, "fort", RoomEdge.North, "ice-rink"), Is.True, "the rink is placed against the fort's north edge");
            Assert.That(Borders(layouts, "ice-rink", RoomEdge.South, "fort"), Is.True, "and the fort against its south");
            foreach (var room in layouts.Keys.Where(room => room is not ("fort" or "ice-rink")))
            {
                foreach (var edge in new[] { RoomEdge.North, RoomEdge.South, RoomEdge.East, RoomEdge.West })
                {
                    Assert.That(Borders(layouts, "ice-rink", edge, room), Is.False, $"{room} borders the rink");
                }
            }
        });
    }

    [TestCase("2027-01-15", true)]
    [TestCase("2027-12-01", true)]
    [TestCase("2027-02-28", true)]
    [TestCase("2027-03-01", false)]
    [TestCase("2027-07-01", false)]
    [TestCase("2027-11-30", false)]
    public void TheIceRink_IsAFrozenRinkInWinter_AndAGrassPitchTheRestOfTheYear(string day, bool winter)
    {
        var layouts = RoomCatalog.All.ToDictionary(room => room.Id, RoomLayout.Of);
        foreach (var room in Content.RoomList)
        {
            layouts[room.Id] = room.Layout;
        }

        var book = RoomBook.Create(layouts, [.. Content.OverlayList]);
        var rink = book.Find("ice-rink", DateTimeOffset.Parse(day, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeUniversal))!;

        Assert.Multiple(() =>
        {
            Assert.That(rink.Props.Count(p => p.Kind == (winter ? PropKinds.Rink2Net : PropKinds.Goal)), Is.EqualTo(2), "a net at each end: soccer goals on the pitch, hockey nets on the rink");
            Assert.That(rink.Props.Any(p => p.Kind == (winter ? PropKinds.Goal : PropKinds.Rink2Net)), Is.False, "never both kinds of net");
            Assert.That(rink.Props.Any(p => p.Kind == PropKinds.IcePatch), Is.EqualTo(winter), "ice only in winter");
            Assert.That(rink.Props.Any(p => p.Kind == PropKinds.Puck), Is.EqualTo(winter), "a puck on the ice");
            Assert.That(rink.Props.Any(p => p.Kind == PropKinds.PitchBall), Is.EqualTo(!winter), "a ball on the grass");
            Assert.That(rink.Props.Any(p => p.Kind == PropKinds.Rink2BoardBack), Is.EqualTo(winter), "boards only in winter");
            Assert.That(rink.Props.Where(p => p.Kind is PropKinds.Bench or PropKinds.Lamp or PropKinds.Plant or PropKinds.FlowerBed or PropKinds.FieldStump or PropKinds.FieldBush or PropKinds.FieldPine).Select(p => p.Kind), Is.Empty, "no street furniture or plants on the playing surface, in either season");
            Assert.That(rink.Look, Is.EqualTo(winter ? "rounded-rink" : null));
        });
    }

    [TestCase("sunny")]
    [TestCase("rainy")]
    public void OnAWintersDay_TheRinkIsFrozenInOneWorld_AndTheSummerPitchWhereItIsAlwaysSummer(string world)
    {
        var book = RoomBook.Create(LayoutsWithTheDrafts(), [.. Content.OverlayList]);
        var summers = book.Find("ice-rink")!;
        var january = new FakeTimeProvider(new DateTimeOffset(2027, 1, 15, 12, 0, 0, TimeSpan.Zero));
        var library = new FixedRoomLibrary(book, january);

        var frozen = library.OfWorld("tabby").Find("ice-rink")!;
        var pitch = library.OfWorld(world).Find("ice-rink")!;

        Assert.Multiple(() =>
        {
            Assert.That((frozen.Name, frozen.Look, PitchBall.BallOf(frozen)!.Kind), Is.EqualTo(("Ice Rink", "rounded-rink", PropKinds.Puck)));
            Assert.That((pitch.Name, pitch.Look, PitchBall.BallOf(pitch)!.Kind), Is.EqualTo((summers.Name, summers.Look, PropKinds.PitchBall)));
            Assert.That(pitch.SameAs(summers), Is.True, "the pitch as it is in summer, prop for prop");
            Assert.That(library.OfWorld(world).All.Where(room => room.Id != "ice-rink").Select(room => room.Id),
                Is.EqualTo(library.OfWorld("tabby").All.Where(room => room.Id != "ice-rink").Select(room => room.Id)));
        });
    }

    [Test]
    public void EveryOverlayInTheFile_NamesALookVariantThatExists()
    {
        var variants = RoomLookSeeder.StartingVariants().Select(v => v.Name).Concat(Content.VariantList.Select(v => v.Id)).ToHashSet();

        Assert.That(Content.OverlayList.Where(o => o.Look is not null && !variants.Contains(o.Look)).Select(o => o.RoomId + "/" + o.Id), Is.Empty);
    }

    [Test]
    public void TheGoalsAndRinkBoards_FaceTheMiddleOfThePitch()
    {
        var rink = Content.RoomList.Single(room => room.Id == "ice-rink").Layout;
        var winter = Content.OverlayList.Single(o => o.RoomId == "ice-rink" && o.Id == "winter");
        var facing = rink.Props.Concat(winter.Adds).Where(p => p.Kind is PropKinds.Goal or PropKinds.Rink2Net or PropKinds.Rink2BoardBack or PropKinds.Rink2BoardSide or PropKinds.Rink2BoardFront).Where(p => p.Spot.DistanceTo(new Position(0, 0)) > 5).ToList();

        Assert.That(facing, Is.Not.Empty);
        foreach (var prop in facing)
        {
            // A prop's front is -z turned by its facing, (-sin, -cos); the front must point at the middle of the pitch (the origin).
            var dot = (-Math.Sin(prop.Facing) * -prop.Spot.X) + (-Math.Cos(prop.Facing) * -prop.Spot.Z);
            Assert.That(dot, Is.GreaterThan(0), $"{prop.Kind} at {prop.Spot.X},{prop.Spot.Z} faces away from the pitch");
        }
    }

    /// <summary>
    /// The rounded boards are drawn on the line the puck keeps to (PitchBall), a hand outside it, all the way round but for the nets
    /// and the way in from the Fort's path, where a sill stops the puck. Cats walk through all of it.
    /// </summary>
    [Test]
    public void TheRinksBoards_FollowTheLineThePuckKeepsTo_WithAWayInWhereTheFortsPathMeetsThem()
    {
        var rink = Content.RoomList.Single(room => room.Id == "ice-rink").Layout;
        var adds = Content.OverlayList.Single(o => o.RoomId == "ice-rink").Adds;
        var boards = adds.Where(p => p.Kind is PropKinds.Rink2BoardBack or PropKinds.Rink2BoardSide or PropKinds.Rink2BoardFront).ToList();
        var (straightX, straightZ) = ((rink.Width / 2) - PitchBall.Margin - PitchBall.RinkCorner, (rink.Depth / 2) - PitchBall.Margin - PitchBall.RinkCorner);
        double Past(Position spot)
        {
            var (x, z) = (Math.Abs(spot.X) - straightX, Math.Abs(spot.Z) - straightZ);
            return (x > 0 && z > 0 ? Math.Sqrt((x * x) + (z * z)) : Math.Max(x, z)) - PitchBall.RinkCorner;
        }

        // From the middle, every way but at the nets and the way in, a board stands within half its length.
        var open = Enumerable.Range(0, 360).Select(degrees => degrees * Math.PI / 180).Select(turn => (turn, X: Math.Cos(turn), Z: Math.Sin(turn)))
            .Where(way => Math.Abs(way.Z / way.X) > 0.15 && !(way.Z < 0 && Math.Abs(way.X / way.Z) < 0.32))
            .Where(way =>
            {
                var reach = 0.0;
                while (Past(new Position(way.X * reach, way.Z * reach)) < 0.3)
                {
                    reach += 0.02;
                }

                return !boards.Any(board => board.Spot.DistanceTo(new Position(way.X * reach, way.Z * reach)) < 1);
            }).Select(way => way.turn * 180 / Math.PI).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(boards.Select(board => Past(board.Spot)), Has.All.InRange(0.15, 0.31));
            Assert.That(open, Is.Empty, "the ring has no other gap");
            Assert.That(boards.Where(board => board.Spot.Z < 0 && Math.Abs(board.Spot.X) < 1.8), Is.Empty, "the way in from the Fort is open");
            Assert.That(adds.Where(p => p.Kind == PropKinds.Rink2Sill).Select(p => Past(p.Spot)), Has.Exactly(2).EqualTo(0.3).Within(1e-6), "with a sill for the puck");
            Assert.That(adds.Select(p => p.Block), Has.All.Zero, "cats go on and off anywhere");
        });
    }

    [Test]
    public void ThePitch_RunsLeftToRight_WithTheFortDoorOnItsNearTouchline()
    {
        var rink = Content.RoomList.Single(room => room.Id == "ice-rink").Layout;
        var goals = rink.Props.Where(p => p.Kind == PropKinds.Goal).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(rink.Width, Is.GreaterThan(rink.Depth), "landscape");
            Assert.That(rink.Doors, Is.Empty, "the fort is placed against its near touchline");
            Assert.That(goals.Select(g => Math.Sign(g.Spot.X)), Is.EquivalentTo(new[] { -1, 1 }), "a goal at each end");
            Assert.That(goals.All(g => Math.Abs(g.Spot.Z) < 1), Is.True, "in the middle of the end line");
        });
    }

    [Test]
    public void TheFortHasTwoSandcastlesWithFlags_TheForestALittleTreesAndRockCentrepiece_TheCoveAShackAndABonfire()
    {
        var props = Content.RoomList.ToDictionary(room => room.Id, room => room.Layout.Props.Select(p => p.Kind).ToList());
        var designs = Content.PropDesignList.ToDictionary(d => d.Kind);

        Assert.Multiple(() =>
        {
            Assert.That(props["fort"].Count(k => k.StartsWith("field-sandcastle", StringComparison.Ordinal)), Is.EqualTo(2));
            Assert.That(props["forest"], Does.Contain(PropKinds.FieldRock).Or.Contain(PropKinds.FieldBigRock));
            Assert.That(props["forest"].Count(k => k is PropKinds.FieldPine or PropKinds.FieldSapling), Is.GreaterThanOrEqualTo(4), "little trees round the rock");
            Assert.That(props["cove"], Does.Contain(PropKinds.FieldSurfShack).And.Contain(PropKinds.FieldBonfire));
            foreach (var castle in new[] { PropKinds.FieldSandcastle, PropKinds.FieldSandcastleSmall })
            {
                Assert.That(designs[castle].Parts.Any(part => part.Shape == "cylinder" && part.Diameter < 0.2 && part.Height > 0.3), Is.True, $"{castle} has a flag pole");
            }
        });
    }

    [Test]
    public void TheForest_IsAClearingInAWallOfTallPines_WithABigOutcropAndAWideWaterfall_AndNoStraightPathsAcrossIt()
    {
        var forest = Content.RoomList.Single(room => room.Id == "forest");
        var parts = Content.AllLooks.Single(look => look.Id == "forest").Look.Backdrop.Parts;
        var floor = Content.PainterList.Single(painter => painter.Id == "field-forest-floor").Steps;
        var tallPinesOnTheNorth = parts.Count(part => part.Shape == "cylinder" && part.Top is 0.05 && part.At[2] > 8.5 && part.At[1] + ((part.Height ?? 0) / 2) > 5.5);
        var rows = parts.Where(part => part.Shape == "cylinder" && part.Top is 0.05 && part.At[2] > 8.5).Select(part => Math.Round(part.At[2] / 0.7)).Distinct().Count();
        var props = forest.Layout.Props;
        var youngHedge = parts.Count(part => part.Shape == "cylinder" && part.Top is 0.05 && part.At[2] > 8.5 && part.At[0] is > -14 and < 6 && part.At[1] + ((part.Height ?? 0) / 2) <= 4.3);

        Assert.Multiple(() =>
        {
            Assert.That(tallPinesOnTheNorth, Is.GreaterThanOrEqualTo(40), "a wall of tall pines hides the town, east and west of the Mine Shack's view");
            Assert.That(youngHedge, Is.GreaterThanOrEqualTo(20), "clumps of young pines (at most 4.3 m) close the clearing in front of the Mine Shack, with lanes between them");
            Assert.That(rows, Is.GreaterThanOrEqualTo(3), "three rows deep");
            Assert.That(parts.Any(part => part.Shape == "box" && part.Colour == "#2f9bd6" && part.Width >= 3.5 && part.Height >= 4 && part.At[0] - (part.Width ?? 0) / 2 >= 6.5), Is.True, "the waterfall is wide and stands east of the Mine Shack's view");
            Assert.That(props.Single(prop => prop.Kind == PropKinds.R9ForestCaveMass).Radius, Is.GreaterThanOrEqualTo(3), "the dark outcrop with the cave");
            Assert.That(props.Any(prop => prop.Kind == PropKinds.R9ForestRockLedge), Is.True, "the waterfall's left ledge");
            Assert.That(props.Count(prop => prop.Kind == PropKinds.FieldPine && prop.Spot.Z < -3 && Math.Abs(prop.Spot.X) < 6), Is.GreaterThanOrEqualTo(4), "the island of pines at the bottom");
            Assert.That(parts.Count(part => part.Shape == "box" && part.Colour is "#86bb64" or "#76ab57"), Is.GreaterThanOrEqualTo(4), "grassy banks at the left and bottom");
            Assert.That(floor.Where(step => step.Colour is "#cdb27c" or "#dcc18a").All(step => step.X >= 9.2 && step.X < 11 && step.Width < 2 || step.X >= 19), Is.True, "only the exits' paths are painted, as straight tan strips");
        });
    }

    [Test]
    public void TheCove_HasWaterOnlyInItsBottomRight()
    {
        var cove = Content.RoomList.Single(room => room.Id == "cove").Layout;
        var painter = Content.PainterList.Single(p => p.Id == Content.AllLooks.Single(look => look.Id == "cove").Look.Floor!.Painter);
        var water = painter.Steps.Where(step => step.Colour == "#5fb3d9").ToList();

        Assert.Multiple(() =>
        {
            Assert.That(cove.Pond!.Center.X, Is.GreaterThan(0));
            Assert.That(cove.Pond.Center.Z, Is.LessThan(0));
            Assert.That(water, Is.Not.Empty);
            Assert.That(water.All(step => (step.Points ?? [[step.X ?? 0, step.Y ?? 0]]).All(point => point[0] > cove.Width / 4 && point[1] > cove.Depth / 6)), Is.True, "no water in the top or left of the floor");
        });
    }

    [Test]
    public void EveryFieldPropDesign_IsDrawnInsideItsSize_AndHasAKindOnTheList()
    {
        var fields = Content.PropDesignList.Where(d => d.Kind.StartsWith("field-", StringComparison.Ordinal)).ToList();
        var problems = new List<string>();
        foreach (var design in fields)
        {
            foreach (var part in design.Parts.Where(part => part.Turn is null || part.Turn.All(angle => angle == 0)))
            {
                var reach = part.Shape == "box"
                    ? new[] { -1, 1 }.SelectMany(sx => new[] { -1, 1 }.Select(sz => Math.Sqrt(Math.Pow(part.At[0] + (sx * (part.Width ?? 0) / 2), 2) + Math.Pow(part.At[2] + (sz * (part.Depth ?? 0) / 2), 2)))).Max()
                    : Math.Sqrt((part.At[0] * part.At[0]) + (part.At[2] * part.At[2])) + (Math.Max(part.Diameter ?? 0, part.Top ?? 0) / 2);
                if (reach > design.Size)
                {
                    problems.Add($"{design.Kind}: a {part.Shape} reaches {reach:0.00} (size {design.Size})");
                }
            }
        }

        Assert.Multiple(() =>
        {
            Assert.That(fields, Has.Count.GreaterThanOrEqualTo(19));
            Assert.That(fields.Select(d => d.Kind), Is.SubsetOf(PropKinds.All));
            Assert.That(problems, Is.Empty);
        });
    }

    [Test]
    public void EveryBookRoomPropDesign_IsDrawnInsideItsSize_AndHasAKindOnTheList()
    {
        var books = Content.PropDesignList.Where(d => d.Kind.StartsWith("books2-", StringComparison.Ordinal)).ToList();
        var problems = new List<string>();
        foreach (var design in books)
        {
            foreach (var part in design.Parts.Where(part => part.Turn is null || part.Turn.All(angle => angle == 0)))
            {
                var reach = part.Shape == "box"
                    ? new[] { -1, 1 }.SelectMany(sx => new[] { -1, 1 }.Select(sz => Math.Sqrt(Math.Pow(part.At[0] + (sx * (part.Width ?? 0) / 2), 2) + Math.Pow(part.At[2] + (sz * (part.Depth ?? 0) / 2), 2)))).Max()
                    : Math.Sqrt((part.At[0] * part.At[0]) + (part.At[2] * part.At[2])) + (Math.Max(part.Diameter ?? 0, part.Top ?? 0) / 2);
                if (reach > design.Size)
                {
                    problems.Add($"{design.Kind}: a {part.Shape} reaches {reach:0.00} (size {design.Size})");
                }
            }
        }

        Assert.Multiple(() =>
        {
            Assert.That(books, Has.Count.GreaterThanOrEqualTo(13));
            Assert.That(books.Select(d => d.Kind), Is.SubsetOf(PropKinds.All));
            Assert.That(problems, Is.Empty);
        });
    }

    [Test]
    public void ThePropDesignsInTheFile_AreTheSeededOnesWhereBothHaveAKind()
    {
        var starting = PropDesignSeeder.Starting().ToDictionary(d => d.Kind);
        var copies = Content.PropDesignList.Where(d => starting.ContainsKey(d.Kind)).ToList();

        Assert.That(copies.Select(d => d.Kind), Is.SupersetOf(new[] { PropKinds.Goal, PropKinds.HockeyNet, PropKinds.PitchBall, PropKinds.Puck, PropKinds.IcePatch, PropKinds.RinkBoard, PropKinds.YarnBall, PropKinds.SnowCat }), "the rink's kinds are in both");
        foreach (var design in copies)
        {
            var (_, size, parts, growth) = starting[design.Kind];
            Assert.Multiple(() =>
            {
                Assert.That(design.Size, Is.EqualTo(size), $"{design.Kind} size");
                Assert.That(Json(design.Parts), Is.EqualTo(Json(parts)), $"{design.Kind} parts");
                Assert.That(Json(design.Growth ?? []), Is.EqualTo(Json(growth)), $"{design.Kind} growth");
            });
        }
    }

    [Test]
    public void TheFileIsReadOnce()
    {
        var first = ContentFile.Embedded();
        var second = ContentFile.Embedded();

        Assert.That(second, Is.SameAs(first));
    }

    /// <summary>
    /// A cat walks through scenery: a backdrop part that stands on the floor and is taller than a cat's step must keep off the
    /// walkable floor (apart from a 0.4 m band against the wall, for trim) and off every prop, base and winter alike.
    /// </summary>
    [TestCase("ice-rink")]
    [TestCase("fort")]
    [TestCase("forest")]
    [TestCase("cove")]
    public void TheBackdropOf_StaysClearOfTheWalkableFloorAndTheProps(string id)
    {
        const double wallBand = 0.4;
        var layout = Content.RoomList.Single(room => room.Id == id).Layout;
        var backdrop = Content.AllLooks.Single(look => look.Id == id).Look.Backdrop;
        IReadOnlyList<PropPart> parts = [.. backdrop.Parts, .. (backdrop.Seasons ?? []).SelectMany(season => season.Adds)];
        var props = layout.Props.Concat(Content.OverlayList.Where(o => o.RoomId == id).SelectMany(o => o.Adds)).ToList();
        var problems = new List<string>();
        for (var i = 0; i < parts.Count; i++)
        {
            var part = parts[i];
            var height = part.Height ?? 1;
            if (part.At[1] - (height / 2) >= 0.3 || part.At[1] + (height / 2) <= 0.5)
            {
                continue;
            }

            var halfX = (part.Width ?? part.Diameter ?? 1) / 2;
            var halfZ = (part.Depth ?? part.Diameter ?? 1) / 2;
            if (part.Turn is { Length: 3 } turn && turn[1] != 0)
            {
                halfX = halfZ = Math.Sqrt((halfX * halfX) + (halfZ * halfZ));
            }

            var (x, z) = (part.At[0], part.At[2]);
            if (x + halfX > (-layout.Width / 2) + wallBand && x - halfX < (layout.Width / 2) - wallBand
                && z + halfZ > (-layout.Depth / 2) + wallBand && z - halfZ < (layout.Depth / 2) - wallBand)
            {
                problems.Add($"{id}: part {i} ({part.Shape} at {x:0.0},{z:0.0}) stands on the walkable floor");
            }

            foreach (var prop in props)
            {
                var nearestX = Math.Clamp(prop.Spot.X, x - halfX, x + halfX);
                var nearestZ = Math.Clamp(prop.Spot.Z, z - halfZ, z + halfZ);
                if (new Position(nearestX, nearestZ).DistanceTo(prop.Spot) < prop.Radius)
                {
                    problems.Add($"{id}: part {i} ({part.Shape} at {x:0.0},{z:0.0}) overlaps the {prop.Kind} at {prop.Spot.X:0.0},{prop.Spot.Z:0.0}");
                }
            }
        }

        Assert.That(problems, Is.Empty);
    }

    private static string Json<T>(T value) => System.Text.Json.JsonSerializer.Serialize(value, ContentFile.Json);

    [Test]
    public void EveryVariantFloorInTheFile_NamesAPainterTheBrowserCanDraw()
    {
        var floors = LookNames.BuiltIn.Floors.Concat(Content.PainterList.Where(p => p.Surface == PaintSurfaces.Floor).Select(p => p.Id)).ToHashSet();
        var names = LookNames.BuiltIn.With(Content.PainterList.Select(p => (p.Surface, p.Id)), []);
        var variants = Content.VariantList.Where(v => v.Floor is not null).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(variants, Is.Not.Empty, "the frozen rink has a floor of its own");
            Assert.That(variants.Where(v => !floors.Contains(v.Floor!.Painter)).Select(v => v.Id), Is.Empty);
            Assert.That(variants.SelectMany(v => new LookVariant(v.Sky, v.WallColour, v.Floor).Problems(v.Id, names)), Is.Empty);
        });
    }

    [Test]
    public void Plaza_IsOnTheMap_AndEveryDoorBetweenItsRoomsHasAMatchingOneBack()
    {
        var layouts = Content.RoomList.ToDictionary(room => room.Id, room => room.Layout);
        Assert.Multiple(() =>
        {
            Assert.That(IslandMap.Places.Single(place => place.Id == "plaza").Room, Is.EqualTo("plaza"));
            foreach (var (room, other) in new[] { ("plaza", "pizza-parlor"), ("plaza", "pet-shop"), ("plaza", "hotel"), ("plaza", "mall"), ("town-square", "night-club") })
            {
                var there = layouts[room].Doors.Single(door => door.ToRoom == other);
                var back = layouts[other].Doors.Single(door => door.ToRoom == room);
                Assert.That((there.ToDoor, back.ToDoor), Is.EqualTo((back.Id, there.Id)), $"{room} and {other} name each other's doors");
            }
        });
    }

    /// <summary>Every outdoor border: (room, edge, neighbour, neighbour's edge). The two are placed against each other on the world grid, on the stated edges.</summary>
    private static readonly (string Room, RoomEdge Edge, string Other, RoomEdge OtherEdge)[] OutdoorExits =
    [
        ("plaza", RoomEdge.West, "dock", RoomEdge.East),
        ("plaza", RoomEdge.East, "fort", RoomEdge.West),
        ("town-square", RoomEdge.West, "fort", RoomEdge.East),
        ("town-square", RoomEdge.East, "forest", RoomEdge.West),
        ("fort", RoomEdge.North, "ice-rink", RoomEdge.South),
        ("dock", RoomEdge.North, "peakside-village", RoomEdge.South),
        ("dock", RoomEdge.West, "beach", RoomEdge.East),
        ("beach", RoomEdge.North, "scratching-peaks", RoomEdge.South),
        ("peakside-village", RoomEdge.West, "scratching-peaks", RoomEdge.East),
        ("forest", RoomEdge.East, "cove", RoomEdge.West),
        ("forest", RoomEdge.North, "mine", RoomEdge.South),
        ("mine", RoomEdge.North, "dojo-courtyard", RoomEdge.South),
    ];

    [Test]
    public void EveryOutdoorBorder_IsPlacedAgainstTheNeighbour_OnTheRightEdges_AndNoDoorLeadsFromOneOutdoorRoomToAnother()
    {
        var layouts = LayoutsWithTheDrafts();
        var outdoor = OutdoorExits.SelectMany(e => new[] { e.Room, e.Other }).Distinct().ToList();
        Assert.Multiple(() =>
        {
            foreach (var (room, edge, other, otherEdge) in OutdoorExits)
            {
                Assert.That(Borders(layouts, room, edge, other), Is.True, $"{other} isn't against the {edge} edge of {room}");
                Assert.That(Borders(layouts, other, otherEdge, room), Is.True, $"{room} isn't against the {otherEdge} edge of {other}");
            }
            foreach (var room in outdoor)
            {
                Assert.That(layouts[room].Place, Is.Not.Null, $"{room} has no place on the world grid");
                // But for the chairlift, which is ridden over ground no cat walks straight across.
                Assert.That(layouts[room].Doors.Where(door => outdoor.Contains(door.ToRoom) && door.Hatch?.IsLift != true), Is.Empty, $"{room} has a door to another outdoor room: walk there instead");
            }
        });
    }

    [Test]
    public void TheOutdoorRoomsFormOneConnectedWorld_WithNoProblemsAndEveryRoomOnTheMap()
    {
        var layouts = LayoutsWithTheDrafts();
        var places = IslandMap.Places.Where(place => place.Room is not null).Select(place => place.Room!).ToList();
        Assert.Multiple(() =>
        {
            Assert.That(RoomBook.Problems(layouts, []), Is.Empty);
            foreach (var room in OutdoorExits.SelectMany(e => new[] { e.Room, e.Other }).Distinct())
            {
                Assert.That(places, Does.Contain(room), $"{room} is not on the island map");
            }
            Assert.That(layouts.Keys, Does.Not.Contain("garden").And.Not.Contain("pear-orchard").And.Not.Contain("riverside"));
        });
    }

    // In each traced room, a spot where no cat should stand (water, the lighthouse, the mountainside off its tracks, a
    // stream, a pond, behind a fence) and a spot where one should, in metres from the room's middle.
    [TestCase("cove", 6, -4, -3, 0)]
    [TestCase("cove", 10, 0, 5, 1)]
    [TestCase("dock", -2, -8, 1, 3)]
    [TestCase("dock", 6, -9, -12, -9)]
    [TestCase("beach", 0, -8, -3.5, 3.4)]
    [TestCase("beach", -16, 10, -17.9, 7.6)]
    [TestCase("beach", 0, 10, 4, 10)]
    [TestCase("scratching-peaks", 0, -9, -5.9, -9)]
    [TestCase("scratching-peaks", 16, 0, 0, 3.5)]
    [TestCase("dojo-courtyard", -7.5, -4, 0, 2)]
    [TestCase("forest", 2, 3.4, 0, 0)]
    [TestCase("peakside-village", -10, 0, 0, 3)]
    [TestCase("mine", 6, -6.5, 0, 0)]
    public void ARoom_LetsACatOnItsGround_AndNotOnWaterAMountainsideOrBehindItsTrees(
        string roomId, double wetX, double wetZ, double dryX, double dryZ)
    {
        var room = Content.RoomList.Single(entry => entry.Id == roomId).Layout.ToDefinition(roomId);

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Walks(room, new Position(wetX, wetZ)), Is.False, "where no cat should stand");
            Assert.That(RoomFloor.Walks(room, new Position(dryX, dryZ)), Is.True, "where one should");
        });
    }

    // In the Fort: inside a wall, a tower, the sand cat and a tree's trunk; and beside each, where a cat walks.
    [TestCase(-10, -0.9, -9.8, -4.5)]
    [TestCase(1.7, 4.4, 5.7, 4.4)]
    [TestCase(9.6, -4.2, 7.5, -4.2)]
    [TestCase(-11.6, 5.6, -10.6, 4.4)]
    public void TheFort_HasWallsTowersAndTreesInACatsWay_AndGatesItWalksThrough(double solidX, double solidZ, double openX, double openZ)
    {
        var fort = Content.RoomList.Single(entry => entry.Id == "fort").Layout.ToDefinition("fort");

        Assert.Multiple(() =>
        {
            Assert.That(RoomFloor.Walks(fort, new Position(solidX, solidZ)), Is.False, "where something stands");
            Assert.That(RoomFloor.Walks(fort, new Position(openX, openZ)), Is.True, "where a cat walks");
        });
    }

    [Test]
    public void NoCatWalksThroughASandcastleARockOrATreeTrunk_ButItDoesOverATowelAndPastASign()
    {
        string[] solid = [PropKinds.FieldSandcastle, PropKinds.FieldSandcastleSmall, PropKinds.FieldRock, PropKinds.FieldPine, PropKinds.Dock2Boulder];
        // A thin post is walked through as well: a walk has no way round, and stopping dead at a lamp post is worse.
        string[] open = [PropKinds.FieldTowel, PropKinds.FieldArrowSign, PropKinds.Bench, PropKinds.FieldLog, PropKinds.Lamp];
        var outdoors = Content.RoomList.Where(entry => entry.Layout.Place is not null).ToList();
        var props = outdoors.SelectMany(entry => entry.Layout.Props.Select(prop => (Room: entry.Layout.ToDefinition(entry.Id), Prop: prop))).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(props.Where(p => solid.Contains(p.Prop.Kind)).Select(p => p.Prop.Kind).Distinct(), Is.EquivalentTo(solid), "each kind stands somewhere");
            Assert.That(
                props.Where(p => solid.Contains(p.Prop.Kind) && RoomFloor.Walks(p.Room, p.Prop.Spot)).Select(p => $"{p.Room.Id}: {p.Prop.Kind}"),
                Is.Empty,
                "a cat can stand in the middle of these");
            Assert.That(props.Where(p => open.Contains(p.Prop.Kind) && p.Prop.Block > 0).Select(p => $"{p.Room.Id}: {p.Prop.Kind}"), Is.Empty, "these stand in a cat's way");
        });
    }

    [Test]
    public void ThePitchsScoreboard_ShowsTheScore_NotPaintedOnDigits()
    {
        var parts = BackdropsOfTheRooms().Single(room => room.Id == "ice-rink").Parts;
        var score = parts.Where(part => part.Show == "score").ToList();

        Assert.Multiple(() =>
        {
            Assert.That(score, Has.Count.EqualTo(1));
            Assert.That(score[0].Shape, Is.EqualTo("box"));
            // The digits that were painted on (small yellow squares, always "0 : 1") are gone.
            Assert.That(parts.Count(part => part.Colour == "#ffd23f" && part.Width is < 0.31 && part.At[2] > 11), Is.Zero);
        });
    }

    [Test]
    public void TheIceRinksScenery_HasNoSoccerLeftInWinter_AndIsThePitchsOwnTheRestOfTheYear()
    {
        var backdrop = Content.AllLooks.Single(look => look.Id == "ice-rink").Look.Backdrop;
        var season = backdrop.Seasons!.Single(s => s.Look == Content.OverlayList.Single(overlay => overlay.RoomId == "ice-rink").Look);
        List<PropPart> winter = [.. backdrop.Parts.Where(part => !season.Removes.Any(gone => gone.Names(part))), .. season.Adds];
        // The ball on the stand's sign, and those lying by the bench.
        static bool SoccerBall(PropPart part) =>
            (part is { Shape: "cylinder", Sides: 5 } && Math.Abs(part.At[0] + 7.4) < 0.6 && part.At[2] < 9.44) || (part is { Shape: "ball", Diameter: 0.45 } && part.At[1] < 0.5);

        Assert.Multiple(() =>
        {
            Assert.That(backdrop.Parts.Count(SoccerBall), Is.EqualTo(9), "six patches on the sign's ball, three balls by the bench");
            Assert.That(winter.Where(SoccerBall), Is.Empty);
            Assert.That(winter.Count(part => part.Show == "score"), Is.EqualTo(1), "the scoreboard stays");
            Assert.That(winter, Has.Count.GreaterThan(backdrop.Parts.Count - 30), "and so does the rest");
        });
    }

    [Test]
    public void EverySeasonOfABackdrop_IsForALookAnOverlayOfThatRoomPutsOn() =>
        Assert.That(
            Content.AllLooks.SelectMany(look => (look.Look.Backdrop.Seasons ?? []).Where(season => !Content.OverlayList.Any(o => o.RoomId == look.Id && o.Look == season.Look)).Select(season => $"{look.Id}: {season.Look}")),
            Is.Empty);

    [Test]
    public void TheSoccerPitch_IsCalledTheIceRink_WhileItIsFrozen()
    {
        var pitch = Content.RoomList.Single(room => room.Id == "ice-rink").Layout.ToDefinition("ice-rink");
        var frozen = Content.OverlayList.Single(overlay => overlay.RoomId == "ice-rink");
        var january = new DateTimeOffset(2027, 1, 15, 12, 0, 0, TimeSpan.Zero);
        var july = new DateTimeOffset(2027, 7, 15, 12, 0, 0, TimeSpan.Zero);

        Assert.Multiple(() =>
        {
            Assert.That(RoomOverlays.Apply(pitch, [frozen], january).Name, Is.EqualTo("Ice Rink"));
            Assert.That(RoomOverlays.Apply(pitch, [frozen], july).Name, Is.EqualTo("Soccer Pitch"));
        });
    }

    [Test]
    public void ScratchingPeaks_IsASummit_AndEveryOneOfItsNewKindsHasADesign()
    {
        var peaks = Content.RoomList.Single(room => room.Id == "scratching-peaks").Layout;
        var used = peaks.Props.Select(prop => prop.Kind).Where(kind => kind.StartsWith("peaks3-", StringComparison.Ordinal)).Distinct().ToList();

        Assert.Multiple(() =>
        {
            Assert.That(peaks.Terraces.Select(terrace => terrace.Surface), Is.EqualTo(new[] { "summit", "summit" }));
            Assert.That(used, Is.EquivalentTo(new[] { PropKinds.Peaks3Start1, PropKinds.Peaks3Start2, PropKinds.Peaks3Start3, PropKinds.Peaks3Start4, PropKinds.Peaks3TubePile, PropKinds.Peaks3Tube, PropKinds.Peaks3PlankBench, PropKinds.Peaks3PawPost, PropKinds.Peaks3LiftWheel, PropKinds.Peaks3Rail, PropKinds.Peaks3Tuft }));
            Assert.That(used, Is.SubsetOf(Content.PropDesignList.Select(design => design.Kind)));
            Assert.That(used, Is.SubsetOf(PropKinds.All));
        });
    }

    [Test]
    public void ADesignThatDriftedFromTheSeededOne_IsCaught()
    {
        // The drift check above must be able to fail: a copy with one part moved differs.
        static string Written(double size, IReadOnlyList<PropPart> parts) => JsonSerializer.Serialize(new { size, parts }, ContentFile.Json);
        var design = PropDesignSeeder.Starting()[0];
        var moved = design.Parts.Select((part, i) => i == 0 ? part with { At = [part.At[0] + 0.1, part.At[1], part.At[2]] } : part).ToList();

        Assert.That(Written(design.Size, moved), Is.Not.EqualTo(Written(design.Size, design.Parts)));
        Assert.That(Written(design.Size + 0.1, design.Parts), Is.Not.EqualTo(Written(design.Size, design.Parts)));
    }

    /// <summary>Backdrop parts are not part of the prop-placement checks, so this keeps the rooms' decoration off their walks, props and ponds (see <see cref="BackdropClearance"/>).</summary>
    [TestCase("plaza")]
    [TestCase("pizza-parlor")]
    [TestCase("night-club")]
    [TestCase("pet-shop")]
    [TestCase("cafe")]
    [TestCase("book-room")]
    public void TheBackdropOf_KeepsClearOfTheWalksThePropsAndThePond(string id)
    {
        var layout = Content.RoomList.Single(room => room.Id == id).Layout;
        var parts = Content.AllLooks.Single(look => look.Id == id).Look.Backdrop.Parts;

        Assert.That(BackdropClearance.Problems(id, layout, parts), Is.Empty);
    }

    /// <summary>The Town Square's look is the one a new game starts with (RoomLooks.json), so its shop fronts are checked from there.</summary>
    [Test]
    public void TheTownSquaresStartingBackdrop_HasTheShopFronts_AndKeepsClearOfTheWalksThePropsAndThePond()
    {
        var layout = RoomLayout.Of(RoomCatalog.All.Single(room => room.Id == "town-square"));
        var look = RoomLookSeeder.StartingLooks().Single(l => l.Id == "town-square").Look;

        Assert.Multiple(() =>
        {
            Assert.That(look.Backdrop.Parts.Count, Is.GreaterThanOrEqualTo(150), "the town square's fronts are thin");
            Assert.That(BackdropClearance.Problems("town-square", layout, look.Backdrop.Parts), Is.Empty);
        });
    }

    [TestCase("mine", "mine3-ground", 120)]
    [TestCase("dojo-courtyard", "town-forecourt", 110)]
    public void TheMineAndTheCourtyard_AreSummerFloorsFromTheirOwnPainters_AndRichlyDecorated(string id, string painter, int parts)
    {
        var look = Content.AllLooks.Single(l => l.Id == id).Look;

        Assert.Multiple(() =>
        {
            Assert.That(look.Floor?.Painter, Is.EqualTo(painter));
            Assert.That(Content.PainterList.Any(p => p.Id == painter && p.Surface == "floor"), Is.True, $"{painter} is not in the file");
            Assert.That(look.Backdrop.Parts.Count, Is.GreaterThanOrEqualTo(parts), $"{id}'s scenery is thin");
        });
    }

    [Test]
    public void EveryPropDesignInTheFile_CanBeDrawn() =>
        Assert.That(Content.PropDesignList.SelectMany(d => PropDesign.Problems(d.Kind, d.Size, d.Parts, d.Growth)), Is.Empty);

    [Test]
    public void TheCafeDraft_KeepsTheLiveCafesDoors_AndAddsTheStairsToTheBookRoom()
    {
        var live = RoomLayout.Of(RoomCatalog.All.Single(room => room.Id == "cafe"));
        var draft = Content.RoomList.Single(room => room.Id == "cafe").Layout;
        var book = Content.RoomList.Single(room => room.Id == "book-room").Layout;

        Assert.Multiple(() =>
        {
            Assert.That(draft.Doors.Where(d => d.Id != "book-room").Select(d => d with { Hatch = null }), Is.EquivalentTo(live.Doors.Where(d => d.Id != "book-room")));
            Assert.That(draft.Doors.Single(d => d.Id == "book-room").ToRoom, Is.EqualTo("book-room"));
            Assert.That(book.Doors.Single().ToRoom, Is.EqualTo("cafe"));
            Assert.That(IslandMap.Places.Select(p => p.Room), Does.Not.Contain("book-room"));
        });
    }

    // The e2e test "play the café piano and try the shop mirror" (e2e/tests/game.spec.ts) walks into the café and taps a
    // prop of this kind.
    [Test]
    public void TheCafeDraft_StillPlacesAPiano() =>
        Assert.That(Content.RoomList.Single(room => room.Id == "cafe").Layout.Props.Select(p => p.Kind), Does.Contain(PropKinds.Piano));

    // A bare ring on the water is easy to miss, and the Fish button only shows beside it: a rod rack near every pond marks
    // where to fish, and its keyboard button ("Take a fishing rod") walks the cat over and casts from anywhere in the room.
    [Test]
    public void EveryPondInTheFile_HasARodRackBesideIt()
    {
        var bare = Content.RoomList
            .Where(room => room.Layout.Pond is { } pond && !room.Layout.Props.Any(prop =>
                prop.Kind == PropKinds.RodRack && prop.Spot.DistanceTo(pond.Center) <= pond.Radius + Pond.Reach + 2.5))
            .Select(room => room.Id);

        Assert.That(bare, Is.Empty);
    }

    // A kind must be in PropKinds.All for a room to place it (PropPlacement), so a new kind goes there together with its
    // design: in PropDesigns.json (a new database) and in ContentDrafts.json's propDesigns (a database that exists).
    [Test]
    public void EveryKindOfPropTheServerPlaces_HasADesign_InTheStartingOnesOrInTheFile()
    {
        var designed = PropDesignSeeder.Starting().Select(d => d.Kind).Concat(Content.PropDesignList.Select(d => d.Kind)).ToHashSet();

        Assert.That(PropKinds.All.Where(kind => !designed.Contains(kind)), Is.Empty);
    }

    // A database that already exists gets a design only from the file: PropDesigns.json seeds a new one and nothing
    // after. A kind a room places that is in neither the file nor the first seeding draws as nothing in the live game.
    private static readonly string[] SeededFromTheStart =
    [
        "armchair", "bench", "cafe-table", "cat-tree", "catalogue-stand", "floor-lamp", "flower-bed", "hat-shelf", "lamp",
        "map-board", "mirror", "piano", "plant", "shop-counter", "tree",
    ];

    [Test]
    public void EveryPropTheFilesRoomsPlace_HasItsDesignInTheFile_OrWasSeededFromTheStart()
    {
        var inTheFile = Content.PropDesignList.Select(d => d.Kind).ToHashSet();
        var placed = Content.RoomList.SelectMany(room => room.Layout.Props.Select(prop => prop.Kind)).Distinct();

        Assert.That(placed.Where(kind => !inTheFile.Contains(kind) && !SeededFromTheStart.Contains(kind)), Is.Empty);
    }

    private static readonly string[] BookRoomKinds = ["book-stack", "globe", "yarn-nook", "window-seat"];

    [Test]
    public void TheBookRoomsNewDesigns_AreInTheFileAsTheyAreInTheStartingOnes_SoEitherWayOfLoadingGivesTheSameGame()
    {
        var starting = PropDesignSeeder.Starting().ToDictionary(d => d.Kind);
        var text = (object value) => System.Text.Json.JsonSerializer.Serialize(value, ContentFile.Json);

        Assert.Multiple(() =>
        {
            foreach (var kind in BookRoomKinds)
            {
                var drafted = Content.PropDesignList.SingleOrDefault(d => d.Kind == kind);
                Assert.That(drafted, Is.Not.Null, kind);
                Assert.That(drafted!.Size, Is.EqualTo(starting[kind].Size), kind);
                Assert.That(text(drafted.Parts), Is.EqualTo(text(starting[kind].Parts)), kind);
            }
        });
    }

    // The browser draws a design scaled to the prop's circle (its size), outline included; a part that reaches past the
    // size would spill out of the circle the placement rules keep clear. A bound that is never too small: a part
    // turned only about the vertical keeps its footprint's reach, a tilted one its whole diagonal.
    [Test]
    public void EveryDesignInTheFile_DrawsInsideItsSize()
    {
        Assert.Multiple(() =>
        {
            foreach (var design in Content.PropDesignList.Where(d => BookRoomKinds.Contains(d.Kind)))
            {
                var parts = design.Parts.Concat((design.Growth ?? []).SelectMany(step => step.Parts));
                foreach (var (part, index) in parts.Select((p, i) => (p, i)))
                {
                    Assert.That(ReachOf(part), Is.LessThanOrEqualTo(design.Size + 1e-6), $"{design.Kind}, part {index + 1}");
                }
            }
        });
    }

    private static double ReachOf(PropPart part)
    {
        var tilted = part.Turn is { Length: > 0 } turn && (turn[0] != 0 || (turn.Length > 2 && turn[2] != 0));
        var width = part.Width ?? 0;
        var height = part.Height ?? 0;
        var depth = part.Depth ?? 0;
        var diameter = part.Diameter ?? 0;
        var reach = part.Shape switch
        {
            "box" => tilted ? Math.Sqrt((width * width) + (height * height) + (depth * depth)) / 2 : Math.Sqrt((width * width) + (depth * depth)) / 2,
            "cylinder" => tilted ? Math.Sqrt((diameter * diameter) + (height * height)) / 2 : diameter / 2,
            _ => diameter / 2,
        };
        var outline = part.Outlined == false ? 0 : 0.05;
        var x = part.At.Length > 0 ? part.At[0] : 0;
        var z = part.At.Length > 2 ? part.At[2] : 0;
        return Math.Sqrt((x * x) + (z * z)) + reach + outline;
    }

    [Test]
    public void TheMineShack_IsReachedFromTheDojoCourtyard_AndTheOldTunnelsAreIndoorsBehindItsTunnelDoor_WithTheirCaveOpeningOnToThePool()
    {
        var rooms = Content.RoomList.ToDictionary(room => room.Id, room => room.Layout);
        Assert.Multiple(() =>
        {
            Assert.That(rooms.Keys, Does.Contain("mine").And.Contain("mine-tunnels"));
            Assert.That(Borders(rooms, "dojo-courtyard", RoomEdge.South, "mine"), Is.True, "the courtyard is placed against the mine");
            Assert.That(rooms["mine"].Doors.Select(d => (d.Id, d.ToRoom, d.ToDoor)), Is.EqualTo(new[] { ("tunnels", "mine-tunnels", "shack") }));
            Assert.That(rooms["mine-tunnels"].Doors.Select(d => (d.Id, d.ToRoom, d.ToDoor)), Is.EqualTo(new[] { ("shack", "mine", "tunnels"), ("underground-pool", "underground-pool", "mine-tunnels") }));
            Assert.That(IslandMap.Places.Select(p => p.Room), Does.Not.Contain("mine-tunnels"), "indoor rooms are not on the island map");
        });
    }

    [Test]
    public void TheMine_BordersTheYardToTheNorthAndTheForestToTheSouth_ItsTunnelDoorIsOnTheNorthEdgeAtTheShacksDoorway_NoPropStandsOnADoorMatOrTheSpawn_AndTheLooksAreRich()
    {
        var rooms = Content.RoomList.ToDictionary(room => room.Id, room => room.Layout);
        Assert.Multiple(() =>
        {
            Assert.That(Borders(rooms, "mine", RoomEdge.North, "dojo-courtyard"), Is.True);
            Assert.That(Borders(rooms, "mine", RoomEdge.South, "forest"), Is.True);
            Assert.That(rooms["mine"].Doors.Single().Edge, Is.EqualTo(RoomEdge.North));
            Assert.That(rooms["mine"].ToDefinition("mine").Doors.Single().Spot.X, Is.EqualTo(9), "the door is at the shack's doorway");
            foreach (var id in new[] { "mine", "mine-tunnels" })
            {
                var room = rooms[id].ToDefinition(id);
                foreach (var prop in room.Props)
                {
                    Assert.That(prop.Spot.DistanceTo(room.Spawn), Is.GreaterThan(prop.Radius), $"{id}: a {prop.Kind} stands on the spawn");
                    foreach (var door in room.Doors)
                    {
                        Assert.That(prop.Spot.DistanceTo(door.Spot), Is.GreaterThan(prop.Radius + door.Radius), $"{id}: a {prop.Kind} stands on the mat of {door.Id}");
                    }
                }
            }

            Assert.That(Content.AllLooks.Single(look => look.Id == "mine").Look.Backdrop.Parts.Count, Is.GreaterThanOrEqualTo(120), "the mine shack's scenery is thin");
            Assert.That(Content.AllLooks.Single(look => look.Id == "mine-tunnels").Look.Backdrop.Parts.Count, Is.GreaterThanOrEqualTo(120), "the old tunnels' scenery is thin");
        });
    }

    [TestCase("town2-forecourt", "ellipse")]
    [TestCase("plaza2-apron", "ellipse")]
    [TestCase("field-forest-floor", "ellipse")]
    [TestCase("pizza-wall", "ellipse")]
    [TestCase("shore-village", "polygon")]
    [TestCase("field-cove-floor", "polygon")]
    [TestCase("shore-dock", "polygon")]
    [TestCase("cafe2-wall", "polygon")]
    public void RoundAndSlantedEdges_AreDrawnSmooth_NotAsStairsOfRects(string painter, string shape)
    {
        var steps = Content.PainterList.Single(p => p.Id == painter).Steps;

        Assert.Multiple(() =>
        {
            Assert.That(StairRuns(steps).Concat(SteppedOvals(steps)), Is.Empty, $"{painter} draws an edge as a stair of rects");
            Assert.That(steps.Select(step => step.Op), Does.Contain(shape));
        });
    }

    private static bool PlainRect(PaintStep step) => step.Op == "rect" && step.Repeat is null && step.Outline is null && step.Line is null;

    private static bool SameColour(PaintStep a, PaintStep b) => a.Colour == b.Colour && a.Shade == b.Shade;

    private static (double Pos, double Size, double Along, double Length) AsRow(PaintStep s) => (s.Y ?? 0, s.Height ?? 0, s.X ?? 0, s.Width ?? 0);

    private static (double Pos, double Size, double Along, double Length) AsColumn(PaintStep s) => (s.X ?? 0, s.Width ?? 0, s.Y ?? 0, s.Height ?? 0);

    /// <summary>Rect b lies right against rect a (under it, as rows; beside it, as columns), across from it or as thick.</summary>
    private static bool Stacked(PaintStep first, PaintStep second, Func<PaintStep, (double Pos, double Size, double Along, double Length)> axes)
    {
        var (a, b) = (axes(first), axes(second));
        var touch = Math.Abs(b.Pos - (a.Pos + a.Size)) < 0.02 + 0.06 * a.Size || Math.Abs(a.Pos - (b.Pos + b.Size)) < 0.02 + 0.06 * b.Size;
        var across = Math.Min(a.Along + a.Length, b.Along + b.Length) > Math.Max(a.Along, b.Along);
        return touch && (across || Math.Abs(a.Size - b.Size) < 0.01);
    }

    /// <summary>Runs of three or more plain rects of one colour, stacked, whose ends move along: a curved or slanted edge drawn as steps.</summary>
    private static IEnumerable<string> StairRuns(IReadOnlyList<PaintStep> steps)
    {
        foreach (var axes in new Func<PaintStep, (double Pos, double Size, double Along, double Length)>[] { AsRow, AsColumn })
        {
            for (var i = 0; i < steps.Count;)
            {
                var j = i + 1;
                while (PlainRect(steps[i]) && j < steps.Count && PlainRect(steps[j]) && SameColour(steps[i], steps[j]) && Stacked(steps[j - 1], steps[j], axes))
                {
                    j++;
                }

                if (j - i >= 3 && steps.Skip(i).Take(j - i).Select(s => (axes(s).Along, axes(s).Length)).Distinct().Count() > 1)
                {
                    yield return $"steps {i + 1} to {j}";
                }

                i = j;
            }
        }
    }

    /// <summary>Two plain rects of one colour on one centre, one wider and the other taller: an oval in two steps.</summary>
    private static IEnumerable<string> SteppedOvals(IReadOnlyList<PaintStep> steps)
    {
        static (double X, double Y) Centre(PaintStep s) => ((s.X ?? 0) + (s.Width ?? 0) / 2, (s.Y ?? 0) + (s.Height ?? 0) / 2);

        for (var i = 0; i + 1 < steps.Count; i++)
        {
            var (a, b) = (steps[i], steps[i + 1]);
            var (ca, cb) = (Centre(a), Centre(b));
            if (PlainRect(a) && PlainRect(b) && SameColour(a, b) && ((a.Width ?? 0) - (b.Width ?? 0)) * ((a.Height ?? 0) - (b.Height ?? 0)) < 0
                && Math.Abs(ca.X - cb.X) < 0.05 && Math.Abs(ca.Y - cb.Y) < 0.05)
            {
                yield return $"steps {i + 1} and {i + 2}";
            }
        }
    }

    private static RoomLook OldTunnels => Content.AllLooks.Single(look => look.Id == "mine-tunnels").Look;

    [Test]
    public void TheOldTunnels_AreACave_WithASoftRoundedFloor()
    {
        var steps = Content.PainterList.SingleOrDefault(p => p.Id == "tunnel2-floor")?.Steps ?? [];

        Assert.Multiple(() =>
        {
            Assert.That(OldTunnels.Cave, Is.True);
            Assert.That(OldTunnels.OpenLandscape, Is.Not.True);
            Assert.That(OldTunnels.Floor?.Painter, Is.EqualTo("tunnel2-floor"));
            Assert.That(OldTunnels.Wall, Is.Null);
            Assert.That(steps.Count > 0 ? steps[0].Op : null, Is.EqualTo("fill"));
            Assert.That(steps.Count(step => step.Op == "ellipse"), Is.GreaterThanOrEqualTo(8));
            Assert.That(steps.Select(step => step.Op), Does.Not.Contain("checker"));
        });
    }

    [Test]
    public void TheOldTunnels_HaveNoStraightWall_OnlyRockRoundTheFrame()
    {
        var parts = OldTunnels.Backdrop.Parts;
        var long6 = parts.Where(part => part.Shape == "box" && Math.Max(part.Width ?? 0, part.Depth ?? 0) >= 6).ToList();
        var corners = Content.RoomList.Single(room => room.Id == "mine-tunnels").Layout.Props.Where(prop => prop.Kind == "tunnel2-rock-mass").ToList();

        Assert.Multiple(() =>
        {
            Assert.That(long6.Where(part => part.Height >= 0.3).Select(part => string.Join(", ", part.At)), Is.Empty, "no straight wall");
            foreach (var (x, z) in new[] { (-8, 6), (8, 6), (8, -6), (-8, -6) })
            {
                Assert.That(corners.Any(prop => prop.Spot.DistanceTo(new Position(x, z)) <= 2.5), Is.True, $"a rock mass in the corner ({x}, {z})");
            }
        });
    }

    [Test]
    public void TheOldTunnels_KeepTheirLayout_TimberDoorInTheMiddle_RailsRight_CaveOpeningLeft()
    {
        var parts = OldTunnels.Backdrop.Parts;

        Assert.Multiple(() =>
        {
            Assert.That(parts.Where(part => part.Shape == "box" && Math.Max(part.Width ?? 0, part.Depth ?? 0) >= 6).Select(part => part.At[0]),
                Is.Not.Empty.And.All.InRange(4d, 6.5d), "the rails are the only long boxes");
            Assert.That(parts.Any(part => part.Colour == "#141a33" && part.At[0] < -8.4 && part.At[2] is >= 1 and <= 3.5), Is.True, "the cave opening");
            foreach (var x in new[] { -1.25, 1.25 })
            {
                Assert.That(parts.Any(part => part.Colour == "#c79a3c" && Math.Abs(part.At[0] - x) <= 0.2 && part.At[2] > 6), Is.True, $"timber at x {x}");
            }
        });
    }

    /// <summary>A kind goes in both files, drawn the same, and inside the circle placement keeps clear.</summary>
    [Test]
    public void TheOldTunnelsNewDesigns_AreInBothFiles_AndDrawInsideTheirSize()
    {
        var starting = PropDesignSeeder.Starting().ToDictionary(d => d.Kind);
        static string Text<T>(T value) => JsonSerializer.Serialize(value, ContentFile.Json);

        Assert.Multiple(() =>
        {
            foreach (var kind in new[] { "tunnel2-rock-mass", "tunnel2-boulder", "tunnel2-ice-spur" })
            {
                var drafted = Content.PropDesignList.SingleOrDefault(d => d.Kind == kind);
                Assert.That(drafted, Is.Not.Null, kind);
                Assert.That(starting.ContainsKey(kind), Is.True, kind);
                if (drafted is null || !starting.ContainsKey(kind))
                {
                    continue;
                }

                Assert.That(drafted.Size, Is.EqualTo(starting[kind].Size), kind);
                Assert.That(Text(drafted.Parts), Is.EqualTo(Text(starting[kind].Parts)), kind);
                Assert.That(drafted.Parts.Select(ReachOf), Has.All.LessThanOrEqualTo(drafted.Size + 1e-6), kind);
            }
        });
    }

    [Test]
    public void TheOldTunnelsProps_KeepThePlacementRules() =>
        Assert.That(PropPlacement.Problems(Content.RoomList.Single(room => room.Id == "mine-tunnels").Layout.ToDefinition("mine-tunnels")), Is.Empty);

    /// <summary>Backdrop parts are not part of the prop-placement checks, so this keeps the mine rooms' decoration off their walks, props and floor flicker (see <see cref="BackdropClearance"/>).</summary>
    [TestCase("mine")]
    [TestCase("mine-tunnels")]
    public void TheBackdropOfTheMineRooms_KeepsClearOfTheWalksAndTheProps(string id)
    {
        var layout = Content.RoomList.Single(room => room.Id == id).Layout;
        var parts = Content.AllLooks.Single(look => look.Id == id).Look.Backdrop.Parts;

        Assert.That(BackdropClearance.Problems(id, layout, parts), Is.Empty);
    }

    /// <summary>The way in and out must be visible and open: nothing stands on a door's mat or where a cat arrives through it, and the old tunnels' north door, their cave opening and the shack's doorway on the north edge are there.</summary>
    [TestCase("mine", "tunnels")]
    [TestCase("mine-tunnels", "shack,underground-pool")]
    public void TheDoorsOfTheMineRooms_AndWhereCatsArriveThroughThem_AreClear(string id, string doorIds)
    {
        const double clearance = 0.4;
        var layout = Content.RoomList.Single(room => room.Id == id).Layout;
        var parts = Content.AllLooks.Single(look => look.Id == id).Look.Backdrop.Parts;
        var doors = layout.ToDefinition(id).Doors;
        Assert.That(doors.Select(door => door.Id), Is.EquivalentTo(doorIds.Split(',')));
        var problems = new List<string>();
        foreach (var door in doors)
        {
            foreach (var (what, spot) in new[] { ("the mat", door.Spot), ("the arrival spot", door.Arrival) })
            {
                problems.AddRange(layout.Props.Where(prop => prop.Spot.DistanceTo(spot) < prop.Radius + clearance)
                    .Select(prop => $"{id}: the {prop.Kind} at {prop.Spot.X}, {prop.Spot.Z} is on {what} of {door.Id}"));
                for (var i = 0; i < parts.Count; i++)
                {
                    var part = parts[i];
                    var height = part.Height ?? part.Diameter ?? 0;
                    if (part.At[1] - (height / 2) >= 1 || part.At[1] + (height / 2) <= 0.3)
                    {
                        continue;
                    }

                    // A part turned about the vertical reaches as far as its turned footprint; one tilted, as far as its diagonal.
                    var halfX = (part.Shape == "box" ? part.Width : part.Diameter).GetValueOrDefault() / 2;
                    var halfZ = (part.Shape == "box" ? part.Depth : part.Diameter).GetValueOrDefault() / 2;
                    if (part.Turn is { Length: 3 } turn && (turn[0] != 0 || turn[2] != 0))
                    {
                        halfX = halfZ = Math.Sqrt((halfX * halfX) + (halfZ * halfZ));
                    }
                    else if (part.Turn is { Length: 3 } yaw && yaw[1] != 0)
                    {
                        var (cos, sin) = (Math.Abs(Math.Cos(yaw[1])), Math.Abs(Math.Sin(yaw[1])));
                        (halfX, halfZ) = ((cos * halfX) + (sin * halfZ), (sin * halfX) + (cos * halfZ));
                    }

                    var nearest = new Position(Math.Clamp(spot.X, part.At[0] - halfX, part.At[0] + halfX), Math.Clamp(spot.Z, part.At[2] - halfZ, part.At[2] + halfZ));
                    if (nearest.DistanceTo(spot) < clearance)
                    {
                        problems.Add($"{id}: backdrop part {i + 1} ({part.Shape} at {part.At[0]}, {part.At[2]}) is on {what} of {door.Id}");
                    }
                }
            }
        }

        Assert.That(problems, Is.Empty);
    }
}
