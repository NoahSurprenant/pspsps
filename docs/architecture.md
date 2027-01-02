# Architecture

## The pieces

```
browser (Babylon.js client)
   │  one SignalR connection (/hubs/game) + a few HTTP calls (/auth, /api)
   ▼
server pods ── every pod is the same: ASP.NET Core + SignalR hub + an Orleans silo
   │   ├─ Redis: Orleans' membership table (which pods are alive), the SignalR backplane, the moderation signal
   │   └─ PostgreSQL: players and everything else that lasts (EF Core), and the shared key ring
```

To handle more players, add replicas: the chart's cluster mode ([cluster.md](cluster.md)). With one replica and no Redis
configured, the server runs a single local silo, which is what development and the tests use (`Cluster:Mode`,
`OrleansSetup`). The browser's hub connection is a WebSocket opened straight away, with no negotiate request, so it stays
on the pod it opened on and the pods need no sticky sessions; a browser that can't open one falls back to SignalR's
negotiation (`client/src/net.ts`, `hubTransports`).

## Worlds, rooms and actors

A **world** is a separate copy of every room, with its own population cap: players pick one when they arrive. A
**room** is one place in one world ("tabby/town-square").

Both are Orleans grains, the actors of this design:

- `WorldGrain` (key: world ID) holds the world's `WorldPopulation`: who is in it, against its cap.
- `RoomGrain` (key: `world/room`) holds the room's `RoomState`: who is in it, where they stand, what they said lately.
- `PlayerSessionGrain` (key: player ID) knows the player's current tab, and the room its cat is in (Friends, below). A
  player is one cat, played from their newest tab: entering a world from a second tab takes the cat over where it
  stands, the first tab is told ("You've joined from another tab") and stops, and its moves are refused. A room only
  lets the tab that controls a cat take it out.

Each grain exists exactly once in the whole cluster, on whichever pod Orleans placed it, and handles one call at a
time, so its state needs no locks. Room state lives only in memory: an empty room deactivates and forgets everything.

A tab's session (its connection) holds a lease on its world and room. The pod holding the connection keeps where each
of its connections is (`SessionHeartbeat`, the hub's one record of it) and renews their leases every 30 seconds, idle
tabs included, with one call per world and per room. The world and room grains check every 30 seconds for leases
strictly older than 100 seconds (`SessionLease`, used by `WorldPopulation` and `RoomState`), so a lease survives two
missed renewals. A tab that closes leaves at once; a pod that dies without closing its connections stops renewing
them, so within about two minutes their cats leave their rooms (the others see them go) and their tabs stop counting in
their worlds. The browsers reconnect to another pod and enter again, as new sessions (`ReturnToPlace`).

The other way round, when a world or room grain's pod dies, the grain comes back empty on another pod. A world counts
the live tabs back in as their renewals arrive (but not tabs that left it lately: a renewal sent just before a tab left
can arrive after it); a tab it can't take back because it filled up meanwhile is told (`WorldLost`) and goes back to
the world picker. A room answers a renewal with the tabs whose cats it no longer has (`RoomState.Renew`: renewed, taken
over by a newer tab, or gone); those tabs leave its SignalR group, are told (`RoomLost`), and go back to the room. A
room on a pod that is stopping (a rolling update) doesn't wait for that: it tells its tabs `RoomLost` as it
deactivates.

A move goes like this:

1. The browser calls `Move(x, z)` on the hub, on whichever pod its connection is on.
2. The hub calls the room's grain, wherever it lives.
3. The grain checks the move against the room's rules (`RoomState`), then broadcasts it to the room's SignalR group.
4. The Redis backplane carries the broadcast to every pod with a connection in that group.

Rooms are content, not code. A room is what its published `RoomVersion` says (a `RoomLayout` kept as jsonb); the
compiled-in `RoomCatalog` is only the seed a new database starts with (`RoomSeeder`). Admins change rooms on the admin
page without a deploy (`IRoomEditor`, `/api/admin/rooms`): a draft is saved, checked with every other room as a whole
(`RoomBook.Problems`: doors meet, rooms fit on the map, props keep clear), then published, which archives the version it
replaces; going back publishes a copy of an old version. Seasonal and event changes are `RoomOverlay` rows (props added or
removed, a named look variant) with a window, yearly or one-off, applied while on. `IRoomLibrary` holds the current
`RoomBook` in memory on each pod and reloads it every 10 seconds; a room's grain deactivates, and its tabs rejoin, when
its definition has changed. Prop designs (including growth stages) are data too (`prop_designs`, served at `/api/props`), and so are room looks
(`room_looks`, `look_variants`, served at `/api/looks`): a look names the client's painters, generators and wildlife,
and the lists of names are mirrored in `RoomLook.cs` and the client registries, held equal by a test. A room needs a look
to be published, and an overlay may only name a look variant that exists. A brand-new room cannot be published alone,
since doors must meet both ways: the publish call takes the other rooms to publish with it (`?with=a,b`), all in one
transaction. The admin page edits a layout as JSON or on a top-down canvas (drag props, doors and the spawn; click to add).
The browser reads the looks and prop designs once, as the page loads. A room's snapshot names the version of the looks its rooms go
with (`RoomSnapshot.Looks`, `LooksVersion`, from the same read as the rooms), so a tab left open while rooms were published reads
them again on its way back in, and draws the new layout in its new look (`keepLooksFresh`, `client/src/looks.ts`; the room waits
a second at most, and keeps the old look if they can't be read). What comes late is drawn in when it does, its meshes with it, the
page round the picture left alone (`client/src/roomDrawing.ts`). Both answers are compressed and have an ETag, so a tab that has them
as they are gets a 304 (`ContentAnswers`).

Rooms are joined by doors, in the room catalogue (`RoomCatalog`): a door (`Door`) is a stretch of a room's floor
that leads to a door of another room. The browser walks the cat onto it, then calls `GoThroughDoor`; the room's grain
lets the cat out only if it stands on that door (`RoomState.LeaveThrough`), and the next room puts it just inside
the matching door (`Door.Arrival`), off it, so it doesn't walk straight back out. The stretch is a rectangle as wide as the
door (`DoorLayout.Width`; 1.6 m unless it says), from just before its spot back to the door that is drawn: as far as the ground
goes behind that (`RoomFloor.BehindDoor`, worked out from the room's outlines, never written down), so no cat overshoots it
and stands before the door outside it. The server sends the depth with the door (`DoorView.Back`), and the browser goes by
the same rectangle (`doorBox`, `client/src/doors.ts`), which debug mode draws. Three hatches are secrets
(`DoorHatch.IsSecret`: the Plaza's manhole, the Night Club's speaker, the Peakside Phones' booth): walking onto one only
walks, and a cat goes down it when it is clicked, or by its keyboard button. Nothing on screen says where a door leads: the
names over the doors show in debug mode alone, and what is drawn there has to say that there is one, in that place's own way (`client/src/doorways.ts`,
`doorwayScene.ts`): a doorway has a door of its own, shut until someone means to use it, on what is behind it, a lit room, or from indoors the outdoors as it is at the
world's hour, in its weather and season; a gate, a tunnel, a bridge or stairs are the way itself, lit by the lanterns beside it. Light falls out of
every doorway, more of it at night. A door opens wide as the hatches' lids do while it is pointed at, tapped, or the player's cat is near (at once, with
reduced motion), before the cat gets to it, and shuts again after; its glass is lit at night, and what is behind it is drawn only while it is open. So do the front doors on Cat Homes Lane (`LaneHouses.answer`); a secret way opens under the pointer, but never for a cat that only passes by, and a sealed one stands shut and dark. A room's plain doorway in its back wall is the same everywhere; a door with a front of its own (a shop's,
the Hotel lift's cars) has a hatch whose kind starts `doorway-` (`DoorHatch.IsFront`) or `hotel-lift-to-`: the first part of its design is
the opening, coloured as the light in it, then comes what is seen through it, then, from the first part with an outline, what lies before it, and
each growth step is a leaf, which swings, or slides aside where the kind starts `doorway-sliding-` (the Dojo's three great doors, the Phones' glass ones). A carpet that leaves its room by a path goes on as high as the terrace it lies on, up to the building's sill
(`raisedPaths`, `client/src/overworld.ts`). A door that refuses the cat (sealed, or the room past it full) is not taken again by a step or a tap
on the floor, only by one on the drawn door, until the cat has walked off it (`DoorWalks.doorTaken`). `EveryDoorTests` holds every room to that. The café and shop open onto Town Square. The outdoor rooms are joined by exits on the edges they face: the plaza
runs west to the dock and east to the fort; Town Square runs west to the fort and east to the forest; the fort leads
north to the ice rink; the dock leads north to Peakside Village and west to the beach; the beach and the village
both lead north to Scratching Peaks; the forest leads east to the cove and north to the mine, and the mine leads north
to the dojo courtyard. Every exit exists both ways.
Each entrance has a keyboard button that shows on
focus, as do the player's own cat and the shop catalogue. The world map uses the public destinations from the current
room's snapshot and calls `GoToRoom` to travel to a destination's spawn point.
The map takes each footprint's centre, width and depth from the room catalogue. Exits are placed one metre inside a
specified floor edge and the map draws routes between those edges. Public footprints may not overlap, and each exit
must face the footprint it leads to. A door may stand out past its room's floor on one of its paths, which then need not
end at a room: the Plaza's park gate, and Peakside Village's Phones building. The café and shop are turned on the map so their back doors face Town Square.

A room's props (`Prop`: benches, trees, café tables) are in the catalogue too, and go to the browser with the room;
they are decoration, which cats walk through. `PropPlacement` keeps them out of the way: on the floor, off the doors,
the pond and where cats fish from, the spawn point, and the straight walks between all of these (a walk that something
cats can't walk into stands across, such as the Night Club's DJ stage, is walked round, so it is not kept clear). A
door can be a hatch drawn as a prop of its own, or a flight of stairs (`Door.Stairs`) the room draws itself (the Night
Club's painted staircase up to the Dance Lounge), or stairs that are a hatch's prop (the Mall's two
escalators up to its upper level, each a door at its foot in the hall; their tops are the upper level's own scenery, and the
Lighthouse's spiral stairs up to the Beacon, and the Peakside Lodge's stairs up to the Lodge Loft); a staircase's keyboard button says "Take the stairs to". A door further in from its
edge than a doorway, neither hatch nor stairs, is the door of a building the room draws as one of its props (the Beach's
lighthouse; Peakside Village's Lodge, whose porch steps are the prop): that prop may stand over it (`PropPlacement.BuildingOf`), and its keyboard button says
"Through the door to". The Peakside Phones' phone booth is a hatch too, the secret way down to the Agents' Command
Room ("Step into the booth to"; its glass door swings open when pointed at), whose tube leads back up ("Ride the tube
to"). The Hotel's three floors, the lobby, the Hotel Spa and the Hotel Roof, are joined only by its elevator: in the
gold frame drawn in each floor's left wall are two pairs of gold doors, each a hatch ("Ride the elevator to"), one to each other floor, with a picture of where it goes over them and in the car behind: a bell for the
lobby, a drop of water for the Spa, a sun for the Roof (`hotel-lift-to-lobby`, `-spa`, `-roof`). The lobby also has a door in its right wall to the Pet Shop, which comes out of the
stone arch there (`petshop-stone-arch`, a building's door as the lighthouse's is). The Pet Shop's side door, drawn in its right wall, leads out to the Pet Park, an open-air room off the map like
the Frost Pavilion, whose gate leads back to the Plaza by the park gate at its back left, up a path of its own. The
chairlift joins Peakside Village and the summit of Scratching Peaks, which no walk joins directly (the long way is by the
Dock and the Beach): at each station a chair waits, swaying, a door drawn as a hatch (`chairlift-chair`), ridden by
walking onto it, by a tap on it or on its station, or by its keyboard button ("Ride the chairlift to"). The server takes
the cat through it like any door, so it is at the other station at once, and a tab that reconnects lands there; the ride
is drawn after, for the rider alone (`client/src/chairlift.ts`), and not with reduced motion. Others see the cat leave
and arrive. A station's prop stands over its chair as a building does its door (`PropPlacement.BuildingOf`). The wooden
arch at the back of Peakside Village leads out to the Wildpaw Glade, an open-air clearing off the map, by the
path through it. A terrace can have the edges of its steps lit in a colour (`RoomTerrace.Edge`). A room off the map sends its terraces in its own snapshot (`RoomSnapshot.Terraces`),
as a room of the open world does in its chunk: the glade's feast table stands up on a round plateau. A room's floor is drawn
as its whole rectangle unless its look gives the outlines to draw it in (`RoomLook.FloorShape`, `client/src/floorShape.ts`):
the element dojos are a round grate over lava, a round platform in a cavern of falls and a snowy cliff top, and the rock
falls away round them, and the Dance Lounge's stairs go down through a well cut out of its floor. The look's outlines only draw; where a cat walks is the layout's `Walkable`, kept inside them (EmberHallTests). A door may ask something of a cat before it lets it through (`Door.Requires`): the Dojo's
ice door and the Dojo Courtyard's footbridge over its pond (a hatch drawn as the bridge, "Cross the bridge to") lead to the
Frost Pavilion, the snow dojo; the Dojo's fire door leads to the Ember Hall, the fire dojo, and its water door to the Cascade
Hall, the water dojo, each its only way in; all of them
let only ninjas through (`DoorGates`). The hub refuses anyone else at the door, before
the room lets the cat out, and the room behind a sealed door asks the same of a cat coming in by any other way (the map, a
friend's "Go to", a stale call, a way out: `JoinRoom`), so every door into it must be sealed alike, and it can be neither
the starting room nor on the world map. The browser draws such a door sealed to a player who is no ninja (a red rope across
it, "(sealed)" in its name; a sealed hatch stays shut), from `/api/me`'s `isNinja` and the Dojo's answers once
the Sensei is beaten. The Dojo's water door is shut, a rope before it that says its dojo opens soon. The browser draws
each kind in the room's flat, outlined style, all of a room's props in one mesh, and paints the floors and back walls
in code on the way into a room (`client/src/looks.ts`): no image files. One prop is more than decoration: the shop's
catalogue stand (Shop, below).

Some props are things to do, each with a keyboard button saying what (`client/src/roomActivities.ts`). Most are the
browser's alone (the pear trees and the crate, the café piano); two go through the room's grain. A mushroom patch
(`field-mushrooms`) is picked for a few coins (`MushroomPatches`): the room says which patches are in the cat's reach
(`MushroomsInReach`), and the hub picks one through `IForagingService`, which keeps what each player picked in the
database (`MushroomPick`, by room and spot, the same in every world) and pays it in the same transaction, so two tabs or
worlds picking at once are paid once and no world or room forgetting makes a patch pickable again. Each cat picks each
patch for itself, and it grows back for that cat after two minutes, so a walk round the patches pays far below fishing or
the mini games; the browser draws the player's picks as the server lists them (`MushroomPicks`). The Night Club's DJ booth (`club-dj-stage`) opens a small sheet of tracks (`DjTracks`) and the mixer
(below). What it plays is the room's: its track (`PlayTrack`, at most once every ten seconds for the whole room), or the
loops cats mixed live over it (`ClubLoop`, a row at a time, at most eight changes in eight seconds for each cat), both only
from the booth and neither by a cat an admin muted. Everyone there is told (`ClubMusicChanged`, and `TrackPlayed` for who
put a track on), cats coming in find it in the snapshot (`RoomSnapshot.Music`), and the room's grain keeps it in the database
(`ClubMusic`), so it stays when the room empties or the server starts again. With every mixed row taken off, the track plays
again.

Everyone hears it (`client/src/clubSound.ts`): each track is a piece of eight bars made from the mixer's loops, with its own
low-pass filter (`clubMusic.ts`), so nothing more is downloaded than the loops (under 400 KB, fetched in the club only). The
server says where the music is within 64 seconds, so every browser plays the same part of the same bar, and changes come
in on the next bar. Audio starts at the player's first tap or key (browsers allow none before). The horn in the room bar
(and on the booth's sheet and mixer) turns it off, and it stays off in that browser; the game's "Sound off" silences it
too; it stops out of the club and in a hidden tab. A player who muted the cat that last changed it hears the club's own
track instead. Each track also lights the dance floor, the look's changing floor tiles, in its own colours and pattern
(`client/src/djTracks.ts`), and a mix lights it brighter and faster the more rows play.

Any cat can throw, in any room: T (or the Throw button beside the emotes, on a touch screen) starts aiming, and the next
tap on the room throws there; Escape or the key again calls it off. The hub's `Throw(x, z)` goes to the room's grain,
whose rule (`Throwing`, in `RoomState` and `OverworldState`) takes the spot no further than ten metres from where it
has the cat (the end of a walk under way) and lands it where the straight line there leaves the floor, as a walk stops (a
shaped room's water or wall, a gap between rooms of the open world), at most one throw per cat every half second. It tells
the room (`CatThrew`: who, from where, to where); out in the open world, only the cats that see the thrower, as with an
emote. Nothing is kept and nothing is paid. While aiming, a faint ring round the spot the server measures from shows the
reach. The browser draws the rest (`client/src/throwing.ts`,
`throwScene.ts`): the cat raises a paw, a water balloon flies in an arc and bursts in a puddle that dries up after a few
seconds, at most ten throws in a room at once, the oldest going first. A cat it lands on is splashed, nothing more:
which cat, each browser decides from where it draws the cats, so two browsers can differ (a walking cat is drawn a
step apart on each). The
Fort's balloon targets (`fort-balloon-target`) rock on their springs when hit. Which target a throw hits is worked out in
each browser from the spot the room told everyone, against the room's props, so every browser sees the same target rock
without the server knowing about targets. What is thrown is the season's (`projectileKindFor`, Weather and seasons below): a
water balloon, or a snowball in winter; but from the washing side of the Hotel Spa (`soapyAt`, by where the room says the
throw came from) a soap bubble all year, which covers the cat it lands on in bubbles until that cat moves. The covering is each browser's own drawing, like any
splash: a room drawn again keeps it on a cat that hasn't moved, but a cat that comes in later doesn't see one from before.

The Mine Shack has a community garden every cat there shares: a bed of crops (`garden-bed`), a water tank on a stand
beside it (`garden-tank`) and a shed for the harvests (`garden-shed`). The room's grain keeps it (`Garden`, one per
room with a tank and a bed, `Gardens` for the rooms a grain holds), in memory like the rest of the room, so it starts
over sown and empty with the grain. A throw that lands in the tank brings its water up a step: the server sees that in
`ThrowAt`, from the throw it already tells the room, so the room grain needs no new call. Five steps make the tank
overflow, and the water reaches the sprinklers along the bed's back about four seconds later. The tank drains a step every
two and a half seconds, counted from the first throw into an empty tank and again from the overflow (so the same throws
always do the same: five quick ones keep it overflowing for five seconds), and while it overflows each throw keeps it going
five seconds more, so one cat throwing every four seconds keeps the water running. While the sprinklers spray, the crop
grows a stage every ten seconds or so, from seeds to seedlings, half grown and grown, and the next stretch of spray
harvests it to the shed, which fills a stage for each harvest up to three; the bed is sown again ten seconds later. A
sprouted crop left dry wilts after ten seconds and dies after twenty. Nothing is paid. A change (`GardenChanged`,
`GardenView`) goes to the cats that see the garden: everyone in a room alone, and out in the open world the cats in its
room or within view distance of it, as the pitch's ball does; a cat that walks into sight of it is told how it looks, and
the snapshot carries the gardens for a cat coming in. The grain's garden timer runs only while a garden changes by itself. The browser draws each
garden prop at its stage (its design's growth: `client/src/garden.ts`, `gardenScene.ts`), apart from the room's still
props, with the sprinklers' spray while they run and a little burst when the crop grows or a harvest goes in; a throw on
its way into the tank holds the tank's new look back until it lands, and with reduced motion nothing sways or bursts.

Peakside Village's tour booth (`village2-tour-booth`, `RoomDefinition.HasTourBooth`) holds the tour guide quiz
(`TourQuiz`): the hub's `OpenTourBooth` deals a cat eight questions from the pool, in a random order and without their
answers, and keeps their IDs with the tab (`DealtTourQuiz`, for half an hour); `AnswerTourQuiz` marks those questions and
no others: seven right passes. Only a cat 45 days old or more (from its `CreatedAt`) takes it, and one that fails opens the
booth for another and takes it at once, as often as it likes. Passing gives the tour guide hat, an earned hat
(`ShopCatalog.TourGuideHatId`), once: it is a `player_items` row like anything else a cat has, so being a guide needs no
column of its own. A cat wearing it has Give a tour under Emotes (not in a home): the room's grain (`IRoomGrain.GiveTour`,
`RoomState.GiveTour` and `OverworldState.GiveTour`) reads the hat from the cat it has, as it was dressed, and says the line
`TourLines` has for the room the cat is in through the room's chat, as any line (the same mute, filter and length), at most
once every ten seconds, so everyone who sees the cat hears it; a home, or a room without a line, has no tour. A chat bubble
breaks a long line between words, a word too wide for a line (a link, writing without spaces) inside it, and hangs by its
bottom over the cat's name; a long line shows longer (`client/src/look.ts`).

The room bar, a cat's collar, shows the coins, and Friends, the map (wherever the room's snapshot carries one, homes included: there Cat Homes Lane is "you are here"; its pin opens the list of homes to visit, below) and
Worlds as pictures, their words kept as their names and tooltips. The room's name is the page's title ("Cat Café · pspsps"),
which the tab and screen readers say. A tap on the room goes to the first of these along its
ray, not the nearest: another cat (its card), a door, the pond, the player's own cat (their own card), the catalogue
stand, a prop (the cat walks beside it), the floor. So a door just behind the player's own cat still takes the tap.
A tap past the playable floor walks towards it as far as the room's edge. A ring briefly marks the destination.
Holding WASD or the arrow keys walks in screen directions, including diagonally, through the same server movement as a tap.
The camera starts closer on a portrait touch screen. Wheel and pinch zoom stay within the room's zoom limits.
Holding the middle mouse button and dragging turns the camera round the player's cat (all the way) and tips it between
almost overhead and fifteen degrees off the floor; a middle click without dragging puts the usual view back
(`cameraTurn.ts`, `roomGestures.ts`). The angle stays from room to room; a reload starts on the usual view; phones have no
such gesture. On a turned view the keys walk the way they look, a room on its own loses the walls on the camera's side
(`unseenFaces.ts`, `drawnFaces.ts`), and whatever stands between the camera and the cat, or so near the camera that it
would be inside it, is drawn see-through and takes no tap (`seeThrough.ts`: a hole cut pixel by pixel in the scenery's
materials). None of that touches the usual view.
At closer zoom the aim follows the player's cat within the bounds of the floor: across, up to the side walls; along,
between the front edge just over the bars and the back wall's top at the screen's top.

What is over the room is drawn by two style sheets that load with the first room (`main.ts`, `makeStage`) with their
pictures (`client/src/art/ui`): `client/src/roomUi.css`, the bars and the sheets, whose head has the rules that keep it all
one family (one ink outline to a thing and none inside it, one main button to a view), and `client/src/gameUi.css`, the
games: the same signs, board and keys in every one, and at its end a skin for each, in the material of its place, picked by
the class its dialog has (`ui.ts`). Larger lettering, set by the player, grows a sheet in full, which scrolls; what lies over a
game's picture grows as far as it all still fits (`textFit.ts`, one rule for every game). `client/src/style.css` has what the first screens need: the colours, sizes, lettering
(`client/src/fonts`, with its licence) and buttons they all share. A sign in our words with a picture of its own (a coin, an
element, an arrow) is drawn by `drawnWords` (`dom.ts`), the words themselves unchanged; a cat's face, for a fur or a world, by
`catFace.ts`. A letter from the admins can come before any room, so the plain sheet is styled there too. What goes wrong is
said as an error (`Overlay.problem`), the rest as news (`Overlay.toast`). A game that can't be reached is asked again, later
each time (`keepTrying.ts`), and only its own answer that nobody is signed in shows the ways to sign in. A connection that
dropped is tried again for as long as the page is open (`reconnect.ts`). Each wait is spread by chance, so that a game that
went away doesn't get every tab back at once. A tab that comes back walks in again only once it is looked at (`seen.ts`),
and by `ReturnToPlace`, naming the connection it had (`RoomSnapshot.Tab`): the server lets it take up its own place, never
one the player holds from another tab or device meanwhile. Then it says so, as a tab replaced while connected does, and only
the player's tap takes the game over (`EnterWorld`). It goes straight to the room it was in and the spot its cat stood on (`rejoin.ts`):
the room puts the cat there only if a cat could have walked there from its spawn (`RoomFloor.CanWalkTo`), else at the spawn, and a
room that no longer takes it lands it in the next place on its way out, with why. A game of the player's own open over the room
stays open. A page back after an update still runs the old code: it loads anew by
itself in a tab nobody sees, and else says that a new version is ready (`newVersion.ts`). A page loaded anew, by itself or by
the player, goes back the same way: the page before it left a note in the tab's `sessionStorage` of where it was, read once and
good for a minute. The Worlds button leaves none, and a tab that can't go back shows the list of worlds, with why. A connection that stays down is said under the title of whatever is
open, with a way to try again (`connectionNote.ts`).

Chat goes the same way, through the room's chat filter (`ChatFilter`, a rule of `RoomState.Say`): word lists that
either star a word out or refuse the whole line, seeing through accents, look-alike letters, digits for letters,
punctuation inside a word, letters stretched three or more times and spaced-out single letters, but never spelling a
word across real words or reading a plain number as one. The lists are configuration, in
`chat-filter/chat-filter.json` next to the server (empty in the image; a deployment mounts its own with the chart's
`chatFilter` values, or sets them through environment variables), and the filter is rebuilt on every change. A file
that goes missing or can't be read, or an unknown action, is logged as a warning and the filter it had stays in force.

## Mini games

Mine Cart Run is the first: tapping the mine cart in the Old Tunnels (or "Ride the mine cart" for the keyboard) opens it over
the whole screen (a modal dialog), and space or a tap on the result goes back to the mine. The cart rides through the mine on its own, seen from behind; the player leans into each of eight
bends, does tricks between them for points (key pairs, listed in the panel; the same trick twice before a bend pays
half), and has three carts. Holding up leans the cart forward and down leans it back, ready for the second key; any lean or
held trick tips further the longer it is held and in the end goes right over, throwing the cat out, as missing a bend does. The ride is played in the browser: a run is a seed and the keys pressed along it
(`client/src/cartRun.ts`), so the rules are tested without a screen. `cartRunSession.ts` holds one sitting,
`cartRunPose.ts` says how the track bends, how cart and cat stand and what is written over them,
`cartRunScene.ts` draws it in 3D (a Babylon engine of its own on the panel's canvas, with the player's cat), `cartRunCues.ts` and `cartRunSound.ts` give it sound, made in the browser with Web Audio (muting is
remembered there), `cartRunControls.ts` maps keys, and `cartRunDialog.ts`
ties them to the page.

Twenty-five points make a coin, but the browser's score is only a claim. The hub's `StartGame("cart")` (only from a room with a mine
cart) and `FinishGame` go through the player's `ICartRunGrain`, which remembers when the ride began, so one start
is paid once on whichever pod, and `CartRunPay` pays no more than the time ridden allows (60 points a second, 2,500 a
ride). The grain pays, and says the same when an end is asked for again (`SoloGameGrain`, which the haul, the pizza, the tube,
the herding and the DJ's song share). As its pod stops it keeps the game, or what it paid, in the database (`KeptGame`), and the
grain on the next pod takes it out and goes on: a ride played through an update is still paid, by the server's own times. A
pod that dies without stopping keeps nothing. Each run has a number of the page's (`soloGames.ts`), sent with its start and its
end, so a call sent again or late is never taken for another run's. The best score is kept in the browser's local storage.

Catnip Haul is the second: the sack trolley in the Cat Café ("Unload the catnip truck") opens it over the whole
screen. The cat runs under sacks thrown from a truck, carries five at most, and stacks them on a platform one click at a
time; anvils, fish and flower pots join in from the second truck on, and there are five trucks and three lives
(`catnip.ts`, `catnipSession.ts`, `catnipScene.ts`, `catnipDialog.ts`). Five points make a coin; the hub's
`StartGame("haul")` (only from a room with the sacks) and `FinishGame` go through `ICatnipHaulGrain` and `CatnipPay`,
as the cart ride's do.

Frog herding is played at the Pet Park's pen ("Herd frogs into the pen"), over the whole screen: ten frogs sit about a
meadow, and the player's cat goes where the pointer is (or where the arrow keys run it) to herd them into the pen in the
middle, inside its ring of hedge, open at the far side (`herding.ts`, `herdingSession.ts`, `herdingScene.ts`,
`herdingDialog.ts`). The field is 600 by 400 of its own units and the frogs move 24 times a second: a frog the cat comes
within reach of hops its pace straight away from it (each colour its own reach and pace, `habits`); one that would hop
into the hedge hops back towards the cat half as far again; landing in the pen catches it (pushed back out, it is
caught no more), and past the field's edge it gets away. A round's ten frogs are one of five mixes, sat at one of eight
layouts. A round ends when every frog is caught or gone, or its clock of 120 half-seconds runs out, and scores the
half-seconds left times the frogs caught, so a round out of time scores nothing; then another round, as many as the player
likes. Each round is paid as it ends, a coin for ten points, and a round left unfinished (the panel closed) pays nothing: the hub's `StartGame("herding")` and `FinishGame` (only from
a room with the pen) go through the player's `IHerdingGrain`, and `HerdPay` pays no more time left than the round
could have had since it started (a second's slack), and no round pays more than 120 coins a minute played (two a second, the other games' level). On a screen taller
than it is wide, the camera looks along the field from its side, so the field runs up the screen (the arrow keys turn
with it).

The DJ mixer is played at the Night Club's DJ booth ("Mix a song" on the booth's sheet, beside the room's tracks). It
docks under the room (on a phone held upright the room is framed in the screen above it), so the player's cat stays in sight: a row of pads each for a beat, a bass line and a melody, one loop
at a time in each row, every loop in A minor at 120 beats a minute (`client/src/audio/mix`, CC0, listed in its
`LICENSES.md`), played round with Web Audio and switched on the next bar so they stay in time (`djMix.ts`,
`djMixAudio.ts`, `djMixSession.ts`, `djMixDialog.ts`). Everyone in the room hears it (above), and what a cat leaves
mixed plays on after it. Record starts a song and Record (Stop)
again finishes it; a song ends by itself after three minutes. The more rows play, the faster the player's cat dances
the room sees the cat dance at the booth (the dance emote). The browser claims no score: the hub's `StartGame("mix")`, `MixLoops` (how many rows play, whenever that
changes, and again when the connection comes back and just before the end) and `FinishGame`, each only from a room
with the booth, go through the player's `IDjMixGrain`, which times the rows on its own clock (`DjMix`): a point a
second for each row playing over the song's first three minutes, a coin for every ten points, so at most 54 coins a song
(18 a minute). A cat leaving the booth's room by any way (a door, the map, a closed tab) stops its song there
(`Play(0)`), so nothing it claims to play elsewhere counts. With several pods, a song whose grain moves to another while the tab's own
connection stays up goes on there with no row counted, until the player next switches one. Fishing's whole cycle (the bite's average wait, reeling half
way through its window, the cast cooldown) pays about 56 coins a minute: mixing stays under a third of it.

Paw Four is the first played by two: each of the Book Room's game tables ("Play Paw Four"), and the Agents' Command Room's
briefing table and the Wildpaw Glade's feast table, counted with them (`RoomDefinition.GameTables`, numbered in the room's order), hosts a game of four in a
line on a board seven by six. The rules and seats are the server's (`PawFourTable`, held per table by `IPawFourGrain`);
the hub shows every change to the room (`PawFourChanged`), so others there can watch. Leaving a game loses it, an
opponent idle a minute can be claimed against, and a table untouched for three minutes is free again. A winner gets 10
coins and a draw pays 5 each, only for games of at least seven pieces and twenty seconds.

Pizza Rush is at the Pizza Parlor's conveyor ("Make pizzas"): each pizza riding the belt must be made as the order
sign says, sauce poured on (too much spills), cheese and toppings dragged onto it, before it leaves; forty wins, five
mistakes ends the shift, and the belt quickens as pizzas sell (`pizza.ts`, `pizzaSession.ts`, `pizzaScene.ts`,
`pizzaDialog.ts`). A pizza scores 5, with tips after five in a row; four points make a coin, paid through
`IPizzaShiftGrain` and `PizzaPay` as the other games are.

Dojo Duel is at the Dojo's gate ("Duel with cards"): both players hold five cards (an element, a number, a colour,
sometimes a power) and choose in secret; fire beats snow, snow beats water, water beats fire, and the first with three
won cards of three colours (one element, or one of each) wins. The rules and hands are the server's (`Duel`, held per
mat or per player by `IDojoDuelGrain`; each player is told only their own cards, and the other is told to look again,
`DojoMatChanged`). Duels are fought at the room's mat, against a practice student, or against the Sensei; the
computer's choices are `DuelBrain`'s (the student slips one round in three, the Sensei sees the card coming in about one
in three). A card chosen for a player out of time loses the round (a card sent within 1.5 s of the clock still counts), and a duel
at the mat left before round 3, or won in under 25 s, counts for nobody; one left against the computer is its win.
Wins are saved on the player and earn the belts from white to brown (`Belt`); the Sensei duels brown belts only, and
beating him makes a ninja, which is the black belt. No coins.

Fire Stones is at the Ember Hall's three tables, for two, three and four cats ("Play Fire Stones for two"), and only
ninjas sit at them (the hub asks, as the doors do): an outer ring of sixteen stones (clockwise from the back: card duel,
water, fire, snow, all elements, fire, water, snow, card duel, fire, snow, water, all elements, fire, water, snow) round an
inner ring of six. Each cat starts on its own stone with 6 energy and five cards (an element and a number, the duel's without
powers). On its turn the numbers 1 to 6 lie shuffled face down under the six inner stones (the server's, sent to nobody);
the cat picks one, all six are turned up for every cat, and it moves its stone's number on round the ring or back. Landing on
another cat, the two duel by the duel's rules; on a card-duel stone it chooses which cat still in to duel (the only one, if
one); on an element's stone every cat still in plays a card, one of that element if it holds one, and the highest of that
element wins, while a cat holding none plays any card and loses a point whatever it plays; on an all-elements stone the cat
first chooses the element. A duel's winner gains a point of energy (never above 6) and its loser loses one; an element's
battle's winner keeps its energy and every other cat loses one; a cat with none is out, and the last one in wins, or after
eight turns each the one with the most (a tie wins nobody). The rules and hands are the server's (`FireStones`, held per
table by `IFireStonesGrain`; each cat is told only its own cards, and the room's other cats to look again,
`FireTableChanged`). A choice or card out of time (15 s each choice of the turn, 20 s a card, and the duel's grace) is made
for the cat: an inner stone, an element or a cat to duel at random, the move on round the ring, any card, which loses; a cat
that leaves a game is out of it. A game won in
under a minute counts for nobody; wins are kept on the player apart from the duels' (`FireWins`), and nothing pays coins.
Each counted game also earns the fire suit, four pieces never sold (fire sandals, robe, mask and helmet, in that order:
`FireSuit`). Progress is experience (`FireSuitXp`, one number on the player): a piece is the cat's once it reaches the
piece's threshold, 25, 75, 175 and 325 in all, and the bar shows the way from one threshold to the next. A game adds by
the cats it started with and the place: two cats 9 and 3, three 12, 6 and 3, four 15, 9, 6 and 3 (`FireSuit.PointsFor`).
Places are `FireStones.PlacesOf`: the winner first, then the cats still in at the end (a game ended after its turns) by
energy, then the cats knocked out, the later battle first; of equals (one battle, or the same energy) the later seat is
placed ahead, so every place is one cat's; a cat that leaves the game still in it takes the place it left at (below any cat out after it) but earns nothing.
Nothing is added past the whole suit. Experience is kept in `fire_suit_xp` and `water_suit_xp` (`SuitExperience`); the
older `fire_suit_points` and `water_suit_points`, on the old scale, were dropped by `DropOldSuitPoints`. Games against the Sensei add nothing.
A cat wears a piece in its own slot, beside the hat and collar: the feet (on each paw), the body and the face.

The Sensei sits on the green cushion of his dais under the Ember Hall's torii (`fire-sensei-dais`; the browser draws him there,
a grey cat in a straw hat, `client/src/fireSensei.ts`); a tap on him or the dais ("Talk to the Sensei") opens his menu
(`OpenFireSensei`): how to play, the tables for games against other cats, and Challenge the Sensei. The first time a cat
comes to him (or to the water dojo's Sensei) it gets its amulet (`ShopCatalog.AmuletId`, a collar never sold, `Player.ReceiveAmulet`), with a socket
for each element's gem. A challenge (`ChallengeFireSensei`) is a game of Fire Stones for the cat alone against him, on the
same board and rules, played with the tables' calls (`IFireStonesGrain.SitWithSensei`, keyed `fire-sensei:{player}/{tab}`, each tab its
own, so another tab never ends it; the room is told nothing). The Sensei is the computer (`FireCat.Computer`): he waits a moment before each choice so the browser
shows the last (`FireStones.ComputerPicksAfter` and after), picks an inner stone at random, and otherwise plays by fixed rules
(`FireSenseiBrain`): his snow cards low, his fire and water cards high, moves where the card he would play counts most,
chooses that element, and in a duel plays an element he holds, chosen at random. Until the cat owns the whole fire suit he
is rigged (`FireStones.Rigged`): he plays after the cat's card is in, a card that beats it (the cat's cards stop at 11, his
go to 12), so he wins every battle. Beating him with the suit earns the fire gem, once (`Player.EarnFireGem`, `has_fire_gem`):
it shows in the amulet (`Player.Gems`, carried with what the cat wears) and as "Fire Ninja" on its card. Nothing else: no
coins, no win at Fire Stones, nothing toward the suit, and losing costs nothing. A gem that couldn't be saved is said beside
the finished game (`FireScreen.Notice`), and saved when the cat next opens his menu.

Cascade Run is at the Cascade Hall's three tables, for two, three and four cats ("Race Cascade Run for two"), only ninjas
again: a race across a river of stepping stones, seven across, to the gong on the far bank. Only seven rows are in sight:
10 s after the start and every 7 s after, the back row falls down the waterfall, a cat still on it is swept off and out, and
the next row of the course comes into sight in front, until the far bank does (row 15). Every stone of the river carries an
obstacle of fire, water or snow, small, medium or large. Each cat has its own stream of cards floating past, a new one every
1.5 s, each there 7.5 s (an element and a number from 2 to 12, or now and then a power card). A card thrown at one of the up
to eight stones round the cat clears it if its element beats the obstacle's and its number is at least 2, 6 or 10 for its
size; the same element makes the obstacle a size bigger (to block a rival); anything else does nothing, and the card is
gone either way. A power card clears every stone round the cat. A cat steps one stone at a time onto any clear stone round
it that no other cat stands on. The first onto the far bank rings the gong and wins; a cat whose rivals are all out first
wins too, and if the last are swept off together nobody does. The rules, the river and the streams are the server's
(`CascadeRun`, held per table by `ICascadeRunGrain`; each cat is told only its own stream, a few cards ahead so it can float
them in; the waterfall takes the rows whose time came, and its 0.75 s grace, on any call, so the browser asks when one is due).
A race won in under a minute counts for nobody; wins are kept on the player apart (`WaterWins`), and nothing pays coins.
Each counted race also earns the water suit, four pieces never sold (water sandals, coat, mask and helmet, in that order:
`WaterSuit`), as the fire suit is earned, with thresholds of 128, 512, 1536 and 3584 (`WaterSuitXp`). A race adds by
the cats it started with and the place: two cats 48 and 16, three 56, 40 and 16, four 64, 48, 40 and nothing; a cat the
waterfall swept off gets five eighths of its place's, rounded down (`WaterSuit.PointsFor`, `CascadeRun.SweptPlaces`). Places come from `CascadeRun.PlacesOf`: after the winner,
the cats by the row they stood on when the race ended, a cat swept off by the row it was swept from, two on one row the
further left first; never a cat that left the race still in it. A cat wearing anything on its feet has its paws hidden:
the slippers enclose them.

The Sensei of the water dojo, the same grey cat in a straw hat as the fire dojo's, sits on the green cushion of the Cascade
Hall's dais under its red torii (`water-cave-dais`, `RoomDefinition.HasWaterSensei`; `client/src/waterSensei.ts`, what both
Senseis share in `client/src/sensei.ts`). A tap on him or the dais ("Talk to the Sensei") opens his menu (`OpenWaterSensei`):
how to race, the tables for races against other cats, and Challenge the Sensei. A cat without the amulet gets it from
whichever Sensei it comes to first (`Player.ReceiveAmulet`). A challenge (`ChallengeWaterSensei`) is a race of Cascade Run for
the cat alone against him, on the same river and rules, played with the tables' calls (`ICascadeRunGrain.SitWithSensei`,
keyed `water-sensei:{player}/{tab}`, table -1; the room is told nothing). The Sensei is the computer (`CascadeCat.Computer`):
he takes a step at a time on his own clock (the first 1.5 s after the start, then every 0.8 to 1.6 s, taken in turn with
the falls by `CascadeRun.Flow` on any call; the browser looks every second in his race so each step is seen; his race's How to play is its own, without the suit bar), by fixed rules
(`CascadeSenseiBrain`): onto a clear stone ahead (straight ahead, then nearer the middle), else the card soonest gone that
clears a stone ahead, else a power card, else a step sideways to a way on; he never throws a card that only grows a stone.
Until the cat owns the whole water suit he is rigged
(`CascadeRun.Rigged`): he steps every 1.2 s and 0.6 to 1.4 s after each row comes into sight, only ever ahead; when no
card of his clears a stone ahead, the soonest gone becomes one that does (his stream is never shown), and he steps onto a
stone the moment he clears it, so no cat takes it first. The cat's cards stop at 9, with no power cards, and the river's
last row is all large obstacles: the cat never stands on it, so it can't reach the far bank, while he waits there for it to
come into sight. The browser asks again right after each row's fall, so the far bank is seen before he steps onto it.
Beating him with the suit earns the water gem, once (`Player.EarnWaterGem`, `has_water_gem`): it shows in the amulet beside
the fire gem (`Player.Gems`: "fire", "water" or "fire,water") and as "Water Ninja" on its card. Nothing else: no coins, no
win at Cascade Run, nothing toward the suit (`CascadeRun.PlacesToCount` is empty against him), and losing costs nothing. A
gem that couldn't be saved is said beside the finished race (`WaterScreen.Notice`), and saved when the cat next opens his menu.

Summit Siege is at the Frost Pavilion's two tables ("Play Summit Siege at table 1"), only ninjas again, a team of three
against the snowmen: each cat takes a role, the fire, water or snow ninja, and the game starts when all three are taken
(no computer players). The mountain top is 9 tiles by 5; the ninjas start on its left edge, and each round's 1 to 3
snowmen (a slinger, a lobber or a brute) come up on its two right-hand columns. Every ninja plans its turn at once
(`PlanOnSnow`, changed freely until it is ready, 10 s after the last turn's 4 s on screen; each plan names the turn it is for, and one for a turn already played is refused): a move to an empty tile within
its reach (across plus up or down), and from there a strike at a snowman in range, the snow ninja's heal of a teammate,
help for a stuck teammate on a tile next to it, or a power card on a tile in range, which covers the tiles round it.
Then the turn plays out: the ninjas move, strike and heal, the power cards go off (two in a turn are a combo: snow
shields everyone, water gives rage, fire burns), revive cards are played; each snowman moves and strikes where it does
most harm (equals drawn by lot), or walks towards the nearest ninja, round whoever is in the way; then the teammates helped get up with 1 health. A
ninja with no health is stuck in the snow until revived (a teammate's help, or its own revive card, once a game, to full
health). Moves, strikes, heals and hits fill a ninja's power meter: full at 10, it gives a card of its element (4 held at
most). Three rounds beaten win the game, for every cat still at the table; every ninja stuck loses it (checked first, so a turn that both melts the last snowman and sticks the last ninja is lost, revive cards unplayed or not), and so do five turns in a row that run out with nothing planned by anyone while stuck teammates block every snowman's way to the ninjas standing (`SummitSiege.BlockedTurns`): a turn counts only if their browsers see it end, a ninja coming back starts the count anew, and the table warns of the last. A cat that leaves a game going (a closed tab, a dropped connection) may take its own role back until the game ends; one still gone at the end gets no win. The rules are
the server's (`SummitSiege`, held per table by `ISummitSiegeGrain`; each cat is told only its own plan, the others only
whether it is ready, and `SnowTableChanged` tells the room's cats to look again); the time-up plays the turn out on any
call, so the browser asks when it is due. A game that ends in under a minute counts for nobody; wins are kept on the
player apart (`SnowWins`). Every other game pays each cat still at the table for the rounds its team cleared, won or
lost (`SummitSiege.Paid`, `RoundsCleared`): 100, 200 and 300 experience on the snow track and 60, 120 and 120 coins
(`SnowSuit`; there is no bonus round yet). The track has 24 levels, each needing a set amount more (600 up to 3000,
`SnowSuit.NeededFor`), what a game adds past a level going on to the next; the experience in all is kept with the level
it reaches (`SnowXp`, `SnowRank`, added in one statement so two games ending at once both count). Level 2 brings the
snow sandals, 5 the coat, 8 the mask and 11 the helmet (never sold); 13 the snow gem, set in the amulet on the cat's
next look at a table (`HasSnowGem`); 14 a snowflake headband, 15 the glacier guard, 16 floe cuffs, 17 frost training
plates, 18 squall hair, 19 frostbite sandals, 20 a blizzard gi, 21 thundercloud bracers, 22 ice shuriken, 23 flame nunchaku
and 24 a tide hammer; the levels between bring nothing. The cuffs, bracers and what is held go in the cat's hand slot
(`ItemKind.Hand`, `Player.Hand`): one thing at a time, on or in the front paws, beside everything else it wears. What the levels bring is one table
(`SnowSuit.Rewards`): a thing to wear is the player's once the experience kept reaches its level, nothing else saved, so a
cat already past a level when its reward is added has it on its next load. Wins counted before the track count as games
with every round cleared. Under the table, the player's level, the bar to the next and the next reward; a level reached
is said over the table for a few seconds.

Tusk waits in the Ice Cave (`tusk-cave`), through a cave mouth at the Frost Pavilion's left that asks for the snow gem
(`DoorRequirement.SnowGem`; the way back asks what every way into the Pavilion asks). At its ice dais ("Fight Tusk",
`SitAtTusk`) up to three ninjas fight him on Summit Siege's field with its planning, cards and revives
(`SummitSiege.AgainstTusk`, in `SummitSiege.Tusk.cs`; the same grain class on a "#tusk{n}" key, called through `ITuskGrain`
so that no new call reaches a Summit Siege table on a pod from before it). The fight waits for three; a
cat seated may start it with fewer (`StartTusk`), and his health is 300, 500 or 800 for one, two or three ninjas. He
never moves and fills the tiles round him; each turn he pushes every ninja left with a wave of rock, drops icicles on
tiles drawn by lot, or drops them along two rows, in a set order with a push likelier the nearer the ninja he aims at.
The Sensei stands with the ninjas; every third turn his beam lands on three tiles of the middle row, snow, then fire,
then water, counting in a combo. A fight that lasts a minute pays every ninja still in it by the share of Tusk's health
taken (`SummitSiege.TuskPayFor`: 2100 experience and 660 coins for beating him, down to 90 and 60; the share left is
rounded to a whole percent, a half to the even one, so a fight lost with him at 0.5% or less pays the full 2100 and 660,
though without the win or the cloak), a win counts as a
snow dojo win and gives Tusk's Cloak (`tusk-cloak`, worn round the neck, owned once). A cat strikes him from within its
reach of any tile of his bulk (his tile and those round it), and may aim at any of them. Once the cave is published, an
image from before it can't read the cave door's `SnowGem` requirement: rolling back past it breaks loading the rooms.

Tube Tow is at the Dock's speedboat ("Ride a tube behind the boat"): the cat swings on a rope behind the boat and
jumps what floats by, 10 points for a jump and 1 for a dodge; buoys cannot be jumped; three lives, rings for more from
the second level, and each level faster (`tube.ts`, `tubeSession.ts`, `tubeScene.ts`, `tubeDialog.ts`). Ten points
make a coin, paid through `ITubeRideGrain` and `TubePay`.

Surfing starts at Sunny Cove's surf spot ("Go surfing", the `cove-surf-spot` prop at the water's edge), over the whole
screen: a breaking wave side on (`surfWave.ts` fits its face to the run so the cat's board always lies on it; `surfWaveArt.ts` draws it), the lip curling over and the white water at its foot chasing the cat from the left. Its start card offers four ways to
surf: a lesson (the free ride with tips, one at a time), freestyle (one wave), a competition (three waves, each before
three of fourteen judges who each like something else, a place for the nine scores' average) and survival (the longest
wave, ice in it, a shark at the end). The pointer (or a finger) steers: below the cat down the face, above it up and off
the lip; circles of it in the air flip; holding its button (space, a second finger, or the Hold pad) balances, steadies a
flip and grinds the lip; W, S, A and D (or the arrows, or the pads) do a trick each, and a second key as the first ends a
combo. Three boards; a wipeout costs one (`surf.ts`, `surfSession.ts`, `surfScene.ts`, `surfDialog.ts`,
`surfControls.ts`, `surfTips.ts`). A wide screen shows the whole stage; a phone held upright shows at least 360 pixels
of it, following the cat with the sky cropped, and the pointer goes through the same framing. The browser claims no score: the run is whole
numbers ridden a frame at a time (24 a second), the same in the browser and on the server (`SurfRide`, held alike by
`surf-ride-cases.json`). The hub's `StartSurfing` (only from a room with the spot) gives the run's number, the seed of its
dice; `SurfMoves` sends each change of the pointer and buttons with its tick, a few times a second; `FinishSurfing` ends
it. The player's `ISurfRideGrain` keeps the moves on its own clock (`SurfRun`: dated at most ten seconds back, never
ahead, each after the one before) and rides them no further than that clock allows, so a score is only what those moves
scored in that time. A dropped connection leaves the run standing still until it is back, on both sides, for two minutes
a run at most (past that it is over, and paid for what was heard): the browser keeps what it could not send and sends it then (`RunPost`, `RunClock`). A run unheard of for 45 seconds is ended and paid by the grain, and the tab that comes back
is told what it was paid; a new run (from another tab, say) ends the one before it the same way, so neither tab's run is
lost. `SurfPay` pays a coin a ten style points with a place's or survival's prizes, but never more than 40 coins a minute
ridden, under fishing's 56: for any good run the cap, not the prizes, decides the pay.

Island Flight starts at the jetpack on the Beacon ("Fly the jetpack", the `beacon-jetpack` prop on the Lighthouse's roof),
over the whole screen: a cat with a jetpack seen from the side flies once round the island in five levels, pad to pad:
the Beach to the Dock, over the Plaza to the Fort, over Town Square and the Forest to Sunny Cove, over the Mine Shack to
the Dojo, and over the Soccer Pitch, Peakside Village and Scratching Peaks home to the Beacon, from morning to night. The
arrows (or W, A, S and D, or a phone's three pads) thrust up and to the sides, and down dives; thrust burns fuel, up the
most. A full tank is 3000: a can adds 1500, a bump or a splash spills 200, a hard landing 100. A dry tank means falling for
a second and a half: a can caught saves the flight, else the spare jetpack is put on (one to start with, more to be found in the
last two levels, the longest), and with none left a parachute opens and the flight is over where it comes down. Each
level starts with a full tank. A coin is a point, a big one five, and a landing adds up to ten for the fuel left. The
flight waits while the player is in another tab or window. The rules are whole numbers, thirty ticks a second, the same
in the browser (`flight.ts`, `flightLevels.ts`) and on the server (`IslandFlight`, `FlightLevels.json`), held alike by
`flight-cases.json`; `flightPilot.ts`, a pilot only the tests use, proves every level can be landed with fuel to spare,
that past the first a full tank alone is not enough, and that keys pressed half a second late still land most times, with
any one can missed. What stands behind a flight is the rooms' own backdrops and props
(`flightScenery.ts`; `flightScene.ts` draws it). `StartFlight` (only from a room with the jetpack), `FlightMoves` and
`FinishFlight` go to the player's `IFlightGrain`, which flies the moves it was sent on its own clock (`FlightRun`), so no
score is ever claimed. An outage costs nothing: the browser's post (`runPost.ts`) sends each batch until it is answered,
the server passes over moves it has heard and keeps its clock near what the browser says of its own (`RunClock`), and with no answer for five seconds the flight stands still on both
sides, for five minutes a flight at most: past that it is over, paid as one left part-way. `FlightPay` pays a coin for two points, at most 40 a minute flown; a
flight left part-way (closed, unheard of for two minutes, or its pod stopping for an update, which the player is told) is
paid for the levels it finished. `CountedRunGrain` ends a flight and pays it, once, and says the same again when asked again.

The pitch's ball (`PitchBall`; a puck while the `Frozen rink` overlay is on) is the world grain's: it rolls it and says where
it is. A cat kicks it when it is seen to get there, seconds after it was sent (`PitchWalks` walks it as the browser draws it).
What it keeps to comes from the room's own props as they are that day (`PitchBall.Of`): square boards, or a rink's
rounded ones where `rink2-board-back` stands, so the boards drawn and the rule change together, with the overlay. A change
of season or of the overlay starts the world's grain afresh, the ball in the middle. The browser draws the ball ahead of the
server's word, held to the same line (`client/src/iceWalk.ts`, `insideBoards`; `pitch-boards-cases.json` keeps the two alike).

The Alpine Slide starts on the summit of Scratching Peaks: four runs, each a gate with its sleds ("Ride the alpine slide,
run 1 (for two)"), for two, two, three and four cats (`RoomDefinition.SlideRuns`, the `peaks3-start-1` to `-4`
props, sleds between two low bars at the lip; the `peaks-slide-start-` gates before them still work). The summit is two
terraces of the surface `summit` (`client/src/summit.ts`): one height for both, drawn and stood on alike, flat on top, with
cliffs at the sides, a bank round the back, and the runs and two walking tracks down the front. It ends level with the
Beach's slope in front and the village's on the right; a browser from before it draws even slopes there.
A cat sits on the first free sled; the race starts as soon as the last is taken (no starting with fewer), three seconds
later, and the start's sleds are free again at once for the next race. Every run has its own course, the same every race
(`SlideTrack.For`): 90 segments of 25 kinds, the start and the finish among them; rocks and logs lie across parts of the
track's width, bumps and drops (the cliffs) are jumps, and slick speed strips (the ice patches) speed a sled up. A sled
rides down by itself; the cat steers left and right, one key or two (twice as fast), and on a phone by holding a half of
the picture. A sled that touches a rock or a log stops, its cat sits a second and a half, and it rides on from standing; a
jump slows it; a strip speeds it up a moment. The ride is ticks of 50 ms in whole units (`SlideRide`, and the browser's
copy, `client/src/slide.ts`, which `slide-ride-cases.json` keeps alike): the browser sends only which keys it holds from
which tick (`SteerOnSlide`, dated at most half a second back and never ahead), and `ISlideRaceGrain` rides every sled from
that alone, so where each sled is and who crossed the line first are the server's. A place is final once no steering could
change it, and paid once, 20, 10, 5 and 5 coins (`SlideRace.Pay`), by the run's grain itself: its timer settles the run
every half second while a race goes, so a place that becomes final after every cat stopped calling is paid all the same.
A cat that leaves a race going (the panel closed, the connection lost) is out of it and paid nothing, and the others are
placed among themselves; a seat is the tab's that took it (another tab's late leave leaves it be), and a cat not heard
from for 12 s at the start, or 15 s in a race, is got up. The race's clock never goes back, so a place once final stays so. Each look brings every cat's
steering, and the browser rides their sleds between looks (four a second while racing). The course's colours are one
look (`slideScene.ts`): `summer`, or in winter the snowy `winter` (`slideLookFor`).

The binoculars stand at the water's edge of Sunny Cove ("Look through the binoculars") and run in the browser alone: no
coins, nothing on the server. Over the whole screen, two round lenses show the sea; every 9 seconds one sight begins, a
boat sailing left to right (1 in 2), a boat the other way (1 in 4) or a fish jumping (1 in 4). With reduced motion each
sight is held as a still (`binoculars.ts` has the odds and timing, `binocularsScene.ts` the drawing,
`binocularsDialog.ts` the panel).

## Weather and seasons

Winter is December 1 to the end of February by the calendar in New York (`Seasons`, `America/New_York`; both edges fall
in standard time, so the rule takes UTC-5 and needs no time zone data), the same for every world that goes by the calendar (below). An admin may hold it at
winter or not winter from the admin app's Weather page (`SeasonSetting`, one row of `season_settings`, through
`ISeasonService`; `PUT /api/admin/weather/season`, from the admin app only). Each pod reads that word at most every 10
seconds (`SeasonClock`; a change made on the pod counts at once, and every world looks again straight away).

A world has a **climate** (`WorldClimate`, one word on its line of `WorldCatalog`, and all there is to change). Tabby, Calico,
Siamese and the preview go by the calendar, as below. In Sunny it is always summer, full day at any hour and clear for good; in
Rainy it is always summer too (rain in winter would be snow) and always raining, without thunder, by day and by night. That holds
whatever the date and the admins say, while the other worlds go on as they do. `IRoomLibrary.OfWorld` gives such a world the
rooms without the overlays that bring ice or snow (`RoomOverlay.BringsWinter`, by `PropKinds.Wintry`), whatever their dates, so its
grain has the pitch and its ball while another's has the frozen rink; every other overlay (a holiday's few weeks, a party) comes
by its date there too. Its weather is a constant (`WeatherView.For`), from the hub without asking the grain; the grain says the
same, tells it once as it comes up, and refuses an admin's weather (`WeatherSchedule.NeverChangesHere`). The browser goes by that
view's `climate` alone, before anything the page asks for (`weatherFor`), and lights Sunny's outdoors for noon (`litHour`,
`scene.ts`). Weather never comes along from one world into another. The world list has a sun or a rain cloud on the row in place of
a cat's face, and says what the world is (`WorldSummary.Climate`). The town clock and the arcade games' own skies stay as they are.
Rain only falls and dims the light: it fills nothing and counts nothing, so it may last for good.

Each world has its own weather, the same for every cat in it: an `IWeatherGrain` keyed by the world, kept alive, holds the
spell now (`WeatherSpell`: what, from when until when, and a seed) and moves it on by `WeatherSchedule`, looking every 5
seconds. A clear spell lasts 10 to 25 minutes, then a wet one: outside winter a shower (3 to 6 minutes) or, one time in
four, a thunderstorm (4 to 7); in winter snowfall (4 to 8); each length drawn evenly to the second, so a world is clear
about four fifths of the time. Weather of the other season clears at once when the season turns. A change goes to every tab
(`WeatherChanged`, with the world: a few an hour per world, cheaper than a group per world), and a tab in that world draws
it; a cat coming into any room gets it in the snapshot (`RoomSnapshot.Weather`, filled in by the hub, never by a room's
grain, within 2 seconds or drawn clear). A world whose grain is lost starts over clear. An admin may start weather of the
season in a world now, to see it (`POST /api/admin/weather/worlds/{world}/begin`).

The browser draws it outdoors only (the open world, or a room alone with ground round it; `client/src/weather.ts`,
`weatherScene.ts`; the ground may lie far below the floor, `LookGround.Drop`, as it does under the Hotel Roof): rain or snow falling in a box round the camera, one mesh of instances each (rain in more of its own light colour the darker the hour, `rainColour`, or its streaks are lost in the night), at most 900, fewer on a
phone; the light and sky dimmed under it, laid over the hour's (`withWeather`); a storm's lightning flashing at moments
worked out from its seed alike in every browser, and its thunder a moment later, made with Web Audio and muted by the games'
sound setting (`weatherSound.ts`). With reduced motion nothing flashes and the drops hang still. In winter snow lies on the
ground, the paths and on every face of every prop and backdrop that points up enough to hold it (`holdsSnow`, in
`mergeParts`), cats throw snowballs, and the Alpine Slide is snowy; a turn of the season draws the room again. Indoors
nothing falls. Under automation the page draws clear skies and no winter unless it asks (`?weather=rain`, `storm`,
`snow` or `clear`, `&winter=1`; `?weather=live` for the server's).

## How sharp a picture is drawn

Every 3D picture (the rooms, each game, the world map, the admin app's previews) gets its engine from one place, `sharpEngine`
(`client/src/sharpEngine.ts`), which also says how many pixels it draws for each CSS pixel it takes on the page: its scale. The rooms, the
map and the previews are drawn at one and stretched by the browser, and each game at the screen's own density, however slow the device (`plain`).

**Sharper pictures are on trial, for a tab that asks.** `?scale=auto` in the address turns on what the rest of this section says; `?scale=2`
(any number from 0.5 to 3) draws everything at that, whatever the frame rate. The tab keeps it until it closes, over a reload and a trip to sign in;
`?scale=off`, or anything not understood, ends it. For everyone, the line to change is `unasked` in `client/src/scaleAsked.ts`: `"auto"` instead of `"off"`. Under automation it
stays off either way, unless the address asks.

A thin outline drawn at one comes and goes as the camera moves; at more it does so less. The top is the screen's own density, and one
and a half on an ordinary screen, where the browser mixes the pixels down; for a room, two at most, and less for a window so
big that it would pass a 4K screen's pixels (`topScale`, `drawingScale.ts`). It follows the browser's zoom, a turned phone and a window
moved to another monitor.

A device that can't hold the frame rate at that scale draws at less (`DrawingPace`, `drawingPace.ts`): a quarter down after about
three seconds of late frames, never under one, and a quarter up again after twenty seconds that keep up. A step up that fails is taken back and tried
once more after a longer wait, then never again while the picture is open, so it doesn't go back and forth. When even one is no faster than the top
was, something else is slow: the picture goes back to the top, and is judged again a minute later, then ever less often, and in the next room. The
rate to hold is what the limiter gives of the one the player chose on this screen (`fpsToHold`: 60 a second is 45 on a screen of 90). On a device with 4 GB of memory or less, or no graphics card, a room begins low and goes up after five
seconds a step. A hidden tab, a hitch and a room's first two seconds don't count. The room under an open game is drawn at one, as none of it shows; a
graphics context lost with the tab in sight comes back at one, is tried sharper once more a minute later, and stays at one after another. The map
draws only as something in it changes, so it isn't judged.

A canvas is empty from its change of size to its next frame, so it changes size only as a frame is about to be drawn
(`Picture.frame`). Names and bubbles are laid out in CSS pixels at any scale (`keepWordsTheirSize`, `scene.ts`).

`?fps` writes in the corner, for as long as the address has it, the screen's pixel ratio, the frame rate the player chose, and each picture's size in
pixels, scale and frame rate reached; nothing does without it. They go together: `/?scale=auto&fps`.

## Friends

A **friendship** (`Friendship`, an aggregate of its own) is a request from one player to another, pending until the
one asked accepts it. A pair of players has at most one: its key is the pair in a fixed order, so the database refuses a
second even when both ask at once (and asking someone who has asked you accepts). Only the one asked accepts or
declines; the one who asked can take it back; either friend can end it. A declined, taken back or ended friendship is
deleted, so either can ask again. A player has at most 100 friends, 20 requests of their own waiting and 50 requests
waiting for them, counted apart so that cats asking one never stop it asking or accepting others. `Status` is a
concurrency token: an answer decided on a status that changed meanwhile (a request taken back as it's accepted) is
refused, never applied. Only friends can go to each other. Guests have friends like everyone: a guest is a real
player (its friendships go with it, and stay when it saves its cat).

Where a friend is comes from the grains, not the database: the hub tells the player's `PlayerSessionGrain` which room
its current tab's cat joined, and the friends list asks each friend's session, which asks that room whether the cat is
still there, played from that tab (the room's lease is the truth). That question interleaves with the session's other
calls, so the player's own moves never wait behind friends asking, and a session asked after a player who isn't playing
goes again at once. A session that points at a room checks it every lease
(which keeps it from being collected while its player sits idle) and forgets it once the room no longer has the cat. A
friend between rooms, in the world picker or offline has no place. If the pod holding a session grain dies, the grain
comes back empty and its player shows offline until they next enter a room. "Go to" a friend takes a place in their
world first (within its cap), then joins their room (within its cap), and only then leaves the room and world the
player was in, so a full world or room leaves the player where they were. A change to a friendship is sent to the other
player's tabs (`FriendsChanged`, through SignalR's user = player ID).

## Shop

The shop is a place: the Cat Shop, a room of the catalogue (`RoomCatalog.ShopId`) whose door is one of the shopfronts in
Town Square's back wall. It sells (`ShopCatalog`) hats, collars, patterned furs and furniture for coins (every cat has the plain furs: `ShopCatalog.IsPlainFur`), which come from
fishing. Buying and wearing are rules of the `Player` aggregate: a player buys, from the room their cat is in, what they
can afford and don't have yet (`Buy`), and has it from then on (`player_items`); every cat also owns the coat it was born
with. Only a room with the catalogue in it sells (`RoomDefinition.HasCatalogue`: a `PropKinds.CatalogueStand` among its
props, which only the shop has); a purchase from anywhere else (another room, a home, no room) is refused with a message
saying where to go. The hub hands the use case (`ShopService.BuyAsync`) the room of the tab that asked, from its own
record of where each connection is. A cat wears at most one hat and one collar, and always one fur (`Wear`, `TakeOff`),
anywhere. Guests shop like everyone.

In the browser, a tap on the catalogue stand walks the cat up to it and opens the catalogue once it is there (at once
for a cat near it already; `client/src/catalogue.ts`); "Open the catalogue" does the same for the keyboard. What a
player has is put on and taken off from their own card, which a tap on their own cat opens (or "Your cat"). Every
player card shows a picture of the cat as it looks now, its fur, hat and collar (`client/src/portrait.ts`): the room's
cat model, dressed, drawn once into an image off screen, in a scene of its own on the room's engine that is disposed
as soon as the picture is taken; pictures are kept per outfit. Nothing more is downloaded, and nothing keeps drawing.

Coins never go below zero, however many purchases and catches land at once. A catch adds its coins in one statement
(`coins = coins + n`); a purchase reads the player, applies the rule and saves, with `Coins` as a concurrency token: a
purchase whose coins changed meanwhile (a catch, a purchase in another tab) is refused by the database and decided
again on the coins there are now (`ShopService`). A check constraint keeps `coins >= 0` whatever the code does, and
the key of `player_items` (player, item) keeps a thing from being bought twice (furniture, which can be had more than
once, is counted on its one row).

What a cat wears is saved on the player, comes with it into every room (`CatView`, so later arrivals see it in the
snapshot), and a change is shown live: the hub saves it, then tells the room the player's cat is in
(`IRoomGrain.Dress`), which updates its `RoomState` and broadcasts `CatDressed`. The browser draws the hats and
collars in code (`client/src/wearables.ts`), on the cat model's head-top and neck anchors.

## Homes

Every player has a **home** (`Home`, an aggregate of its own, keyed by its owner): a room of their own, in no world's
catalogue. Every home has the same floor plan (`Home.Layout`), with a door out by the back wall that leads to its
own front yard (Cat Homes Lane, below; the lane's start while its house isn't there), in whichever world the cat came from; a cat in a home is still in that world (its place there
counts against the world's cap). A home's room grain is the same `RoomGrain`, keyed `homes/<owner>` (`RoomKey.ForHome`):
on activation it reads the home from the database instead of the catalogue. The snapshot carries the home
(`HomeView`), and the hub fills in the world the cat is in.

Furniture is a kind of shop item (`ItemKind.Furniture`), bought like the rest, and a player can have up to five of each
(`OwnedItem.Count`); every cat is born with its bed. Each piece of furniture's ID is the prop it is drawn as, so the
browser draws furniture with the rooms' own props (`client/src/props.ts`). The home's rules are on the aggregate: only
furniture the owner has goes out, each piece at most as many times as they have it, at most 40 pieces, turned a quarter
at a time, and where the rooms' props may stand (`PropPlacement`: on the floor, off the door, the spawn point and the
walks between them, and off each other). `Version` is a concurrency token, so two tabs putting pieces out at once are
decided one after the other (`HomeService`), and a home is saved only once its owner first changes it. A change is
saved, then shown to whoever is in the home (`IRoomGrain.Furnish`, `HomeChanged`).

The owner chooses who may come in (`HomeVisitors`): anyone (every new cat's home starts so, `Home.OfNewCat`), their friends, or nobody; a cat from
before homes started open, who never changed anything in theirs, has no home kept, which means friends; the owner
always may (`Home.MayVisit`). Visiting checks it (`HomeService.VisitAsync`), and "Go to" a friend who is in a home visits
that home on the same terms. When the owner makes it stricter, the hub asks the home who is in it, the home's rule says
who may no longer stay (`HomeService.MustLeaveAsync`), and the room sends them out (`IRoomGrain.SendOut`): each tab
is told (`SentOut`) and goes to Town Square in its own world (or on along its way out, below). Ending a friendship asks both homes the same way.

A cat is never left in no room. When the room it was going to doesn't take it (full, a home closed to it, or a room
that couldn't be opened), the Domain's way out (`WayOut`) says where it goes instead, in order: back into the room it
left (by the door it went out of, if it took one), unless that is another player's home, which may no longer let it in;
then the world's rooms, Town Square first, then the café and the shop; then its own home, which always has room for its
owner (`RoomState` lets a home's owner into it however full it is). So a cat sent out of a home into a full Town Square
lands in the café, and a world whose Town Square is full is entered by its next room. The hub tries each in turn, and a
cat that lands somewhere it wasn't going gets that room with why (`RoomSnapshot.Notice`, "Town Square is full. You went
to Cat Café instead."), which the browser says. Only when nothing at all answers (the grains can't be reached) does the
connection keep the room it left as its place, whose next renewal finds the cat gone and sends `RoomLost`, and the
browser asks again.

In the browser, the way home is at the top of the friends list (the room bar has no room for another button on a folded
phone). In their own home, the owner has Decorate and who can visit in the dock; decorating (`client/src/home.ts`) picks
a piece to put out with a tap on the floor (or "Find a spot", for the keyboard), and selects a piece with a tap (or its
button) to turn it or put it away.

### Cat Homes Lane

The houses stand outdoors on **Cat Homes Lane**, two rooms of the open world south of the Plaza (`cat-homes-lane` and
`cat-homes-hollow`), each with twelve plots (`HomePlot`, `RoomLayout.Plots`): the middle of a house, whose walls are among the
room's blocked outlines, taken or not. Which player's house is on a plot, and how it looks, is no part of the room, so a change of
it never restarts the open world. Until a room with plots is published there is no lane: a home's door leads to Town Square and the
map's pin goes home.

There is one lane for the whole game, the same in every world. The database is the truth (`lane_plots`: a plot has one owner, a player
one plot; the look and the lights are on the `Home`), and one grain, `ILaneGrain`, gives plots, keeps them in memory and looks again
every 30 seconds: at the database, at the plots the content has, and at who is online, which the worlds say, one call each.

**Who has a house there:** a cat whose home is open to anyone, whatever they do or don't do for it. A look gives everyone online with
such a home and no plot one (`LaneRoom.Find`: the free one nearest a friend's, else the first free), the first to come first. A house
stays when its owner leaves the game, until every plot is taken and somebody online has none: then the guest away longest makes room, and
with no guest to go the player away longest; never one who is online or was in the last two minutes (a page loading again, an update; for an owner who keeps the lights off, a time by
chance between half an hour and three hours),
and nobody in the lane's first minute on a pod, while the worlds count their cats in again. With more cats online than plots they wait
their turn and are told nothing. A home that is closed, or open to friends only, has no house: it is off the lane with the owner's
choice (`VisitorsChanged`), so a door there never leads to a home that doesn't let any cat in, and its look comes back with it. A banned
player's plot is freed, with the ban or at the next look. A cat who keeps the lights off gets a plot between five minutes and an hour after
coming online without one, still there or not, so that a dark house coming up tells nothing of when they came. Being in the admins' preview world gets nobody a plot. What happens between looks (a cat comes, a home opens, a
plot goes free) only brings the next look forward, by a second: everybody coming back after an update is one look and one message.
A plot nobody has is a little garden, with nothing to tap.

A tab gets every plot with the open world's snapshot (`RoomSnapshot.Lane`), and each change as `LaneChanged`, to every tab outdoors in
the worlds everyone plays; of two views of a plot the one with the higher version counts. A lane that doesn't answer within two seconds
holds nobody up: the tab is told all of it once it does. A lane that comes up anew (an update) answers with its houses at once, finds out
who is online after that, and then tells every tab all of it. An owner who goes is noted as seen until then. The
windows are lit while the owner is online, and for a minute after, unless they keep their lights off (`KeepLightsOff`, beside who
may visit): a dark house doesn't say which, and only the owner is told that they do (`HomeView.LightsOff`). In the admins' preview world every plot has a made-up neighbour (`LaneExamples`).

How a house looks (`HouseLook`) is a style, four colors by name, a fence and what stands on the yard's five spots, all of a fixed list
(`HouseCatalog`, `HouseColours`): a tall thing stands by the house, a small one anywhere, and nothing can stand on the path. The styles,
fences and yard things are shop items, sold on the lane alone (`BuyForMyHouse`); a house never changed gets a free look worked out from
its owner's ID. In their own front yard the player's collar has a paintbrush (`houseKeeper.ts`), which opens the panel to try things on
(`housePanel.ts`, `houseEdit.ts`): only they see it until they keep it, and leaving with changes not kept is asked about once.

The browser draws each house as a mesh of its own (`laneHouses.ts`; what it is made of in `houseStyles.ts`, `yardThings.ts` and
`lanePlot.ts`), its lit panes as a second one that keeps out of the evening's grade: a change builds that one house again, one house a
frame, the nearest first. Faces the usual view never sees are left undrawn until the camera is turned (`unseenFaces.ts`), and a test
holds what the usual view draws of a house with a full yard to 6,500 triangles. Each style has a doormat of its own, in its door's color (`doormats.ts`). It is a door like any other to walk into (`houseDoor`), but goes by `VisitHome`, so the owner's choice of who may
come in holds; its mailbox opens the owner's card. A cat that comes out of a home stands in that home's front yard, or at the
lane's start.

### Homes to visit

The map's pin for Cat Homes Lane opens, in the map's sheet, the homes the player may go into now, with a plot on the lane or not
(`homesList.ts`): "Your home" and "Walk down the lane" (their front yard, or the lane's start) first, then a press on any other goes
straight in, by `VisitHome`. The hub's `HomesToVisit` finds them (`HomeService.Visits.cs`): homes open to anyone, and friends' homes open
to friends; friends first, then owners online, then by when their owners were last about, 500 at most, the rest by name. Without those of
banned cats, and of cats the player muted or who muted them. "Online" is said only of an owner whose windows on the lane could say it: not for friends
alone, and not with the lights kept off, whose homes come last of their group in an order that has nothing to do with when they were about.
It is a handful of queries however many homes there are, the long one read in the order of the index on when players were last about.
What was found is kept with the connection, and the pages of 25 are read from that, so the list stays as it was when it was opened; a home
closed since is left out of a page not read yet, and one pressed says so, as a full one does, with the list still there.

## Pets

A cat may keep pet frogs, in ten colours (`FrogColour`). They are part of the `Player` aggregate (`Player.Pets.cs`):
each `Pet` has a name and four needs, food, play, rest and clean, from 0 to 100 (`PetNeeds`), and the player has
food and toys for them (`PetSupply`, up to 100 of a food). The rules and numbers are `PetCare`'s.

- **Adopting**, at the Pet Shop's adoption stand only (`RoomDefinition.HasAdoptionStand`), costs 400 coins: a colour and a
  name of 1 to 12 letters, which the chat filter must let through, kept title-cased. The frog comes with five fly crisps,
  an apple and its colour's own toy, every need met. The adoption's own ID (the frog's, made by the browser once per
  sheet) makes a second tap or a retry adopt nothing more. A cat keeps up to 75 frogs: ten at home, the rest in its
  backyard (`Pet.InBackyard`), which is no place to go but the list of frogs on the player's own card. A frog adopted
  with ten living at home lives in the backyard. A frog's sheet moves it to the backyard or home (`Player.MovePet`,
  refused when ten live at home, the walked frog counted where it lives); a walked frog goes back where it lives. A frog's needs don't change in the backyard, only out on a walk.
- **Needs fall** only while the owner is online and away from their own home, a tick every half hour of that time: at
  home 4 from each need; on a walk 8 from food, rest and clean (play doesn't fall), never below 10. Frogs never run
  away. Nothing runs on a timer: the player keeps when the time started counting (`PetsCountedFrom`, null while it
  doesn't) and what was short of a tick (`PetsCarried`), and every change counts the time up to now first
  (`SettlePets`), and when the player was last seen (`PetsSeenAt`). The hub moves the clock as the cat arrives
  anywhere (`IPetService.OnlineAsync`: counting out in the world, stopped at home) and as a tab that still plays the cat
  closes (`OfflineAsync`, after its cat has left its room; the session asked with `IPlayerSessionGrain.IsCurrent`, and
  neither that nor the save waited on for more than a few seconds). A tab that takes the cat over from one still playing
  (a phone's reconnect: the session names a tab, and a room still has the cat, `Locate`) counts on without a break. A
  tab coming when none was playing (or whose session names a tab of a pod that died: no room has its cat once its lease
  runs out) finds a clock still running only after a session that ended without saying, and counts that one up to when
  the player was last seen, no further. Each frog's `Version` is a
  concurrency token: care in two tabs, or care and the clock, are made one after the other, never one over the other.
- **Care** is free: a brush, a bath, a nap, a game with its own toy. **Food** comes from the Pet Shop's food machine
  (`RoomDefinition.HasPetFoodMachine`), by one or ten, and each food does what `PetCare.Foods` says. Care that leaves
  every need met is a celebration (`PetBook.Celebrating`): the frog leaps with hearts over it. Every act of care and food
  above costs some need, so the celebration comes from care that costs none:
- **Care stations** (`CareStation`, `Player.UseCareStation`): the Pet Park's feeding trough (food +15), its slide and zip
  line (play +20), its hollow tree (rest +50) and its hydrant (clean +50) each raise one need of the frog out on a walk,
  free, and lower none. The Hotel has them on every floor: in the lobby a snack table (food) and pet beds (rest), in the spa
  step boards and treadmills (play) and grooming chairs (clean), and on the roof all four: tables (food), sofa beds (rest),
  the DJ table (play) and the pool (clean) (`CareStations` says which props they are; `RoomDefinition.CareStations` which a room has). The
  hub's `UseCareStation` asks from the room the cat is in, as the Pet Shop's machine does; the cat walks up to the prop
  first, as to any thing to do there.
- **Favourite foods**: each colour has one (`PetCare.FavouriteFoodOf`), among the foods only dug up and never sold
  (`PetCare.FoundFoods`, ten favourites and two that are no colour's). Eating its favourite meets every need; any other
  found food does what its row says. The frog's sheet lists its favourite first, marked.
- **Digging** (`Player.DigWithPet`, the hub's `DigWithPet`, the frog sheet's Dig): the frog out on a walk digs when
  asked, once every 119 seconds (`PetDugAt`), and always finds something. Its luck (`PetCare.DigLuck`: a third its age
  in years, two thirds its needs met) decides whether anything may be found (coins, a found food, furniture, clothes or
  nothing, one in five each) or only coins; there is no furniture or clothes to find yet and nothing is coins on
  command, so a dig finds 10 to 249 coins, paid at once, or a found food the cat keeps fewer than a hundred of. The
  browser draws a mound of earth beside the frog with coins or a little chest.
- **Super toys** (`PetCare.SuperToys`, `Player.BuySuperToy`, the hub's `BuySuperToy`): each colour has one, sold at the
  Pet Shop's machine for 200 coins and kept for good (one of each). A game with it (`CareAction.SuperPlay`) raises play
  by 40 and costs 5 food, 5 rest and 10 clean; only a frog of its colour plays with it.
- **Tricks** (`Emotes.FrogTricks`): the frog out on a walk jumps, nuzzles, stands on its nose, rolls over, spins or
  croaks when its cat asks, from the frog's sheet. A trick is an emote (the hub's `Emote`, one a second), refused for a
  cat with no frog out, so everyone who sees the cat sees its frog do it (`client/src/frogTricks.ts`); it changes no need.
  The sheet keeps the tricks, and the hats, behind a button each, so it stays low enough for the frog to show above it;
  upright, it never takes more than the lower half of the screen (the rest scrolls).
- **Hats** (`PetCare.Hats`, `Player.BuyPetHat`, `Player.PutHatOnPet`): eight hats, each bought once at the Pet Shop's
  machine for 200 coins. A frog wears one at a time (`Pet.Hat`); wearing uses nothing up, so any of the cat's frogs may
  wear the same hat. The walked frog's hat is part of what the room knows of the cat (`PetTag.Hat`, `PetView.Hat`), so a
  change of it is a change of outfit and every cat there sees it; a pod from before hats sends none.
- **Frog furniture** (`ShopItem.ForPets`, `Player.BuyPetFurniture`, the hub's `BuyPetFurniture`): sixteen pieces for a
  home, sold at the Pet Shop's machine and by no catalogue (`ShopCatalog.SoldIn`), each counted and put out as any
  furniture is (up to five of a piece): beds and houses (a lily pad bed, a frog house, a dome house, a tent) to sleep in,
  climbing posts, a tower, a running wheel, a ball, a tree and a condo to play on, a water dish, a water bottle and a
  double dish to eat and drink from, and a washer and a grooming chair to be cleaned in. In the browser
  (`client/src/frogFurniture.ts`, `PetFrogs.useFurniture`) a frog at home uses a piece now and then on its own, which
  changes nothing, and care given to it at home sends it to the nearest piece for that care (a nap to a bed, a game to a
  toy, a meal to a dish, a brush or a bath to the washer or chair), where it sleeps, bounces, eats or wriggles a few
  seconds; the care does what it does anywhere.
- **Letting a frog go** (`Player.LetPetGo`, the hub's `LetPetGo`, the frog sheet's Let go, then a sheet that asks again):
  the frog is gone for good, nothing is paid back, and its hats, toys and food stay the cat's. A frog let go while out
  on a walk leaves its cat's side, shown to the room as a change of outfit.
- **Walking**: one frog at a time (`Player.WalkingPetId`; walking another sends the first home). It is part of what a
  room knows of the cat (`Clothes.Pet`, `CatView.Pet`), and a change of it is a change of outfit, shown like one
  (`IRoomGrain.Dress`, `CatDressed`), so every cat there sees the frog hop beside its cat, and cats arriving later too.
  During a rolling update a pod on the code from before pets knows nothing of `Pet`: a cat it brings into a room, or an
  outfit change it shows, has none, so for a moment the walked frog disappears from that cat (the room keeps the newer
  outfit, so it comes back with the cat's next arrival or change of outfit on a new pod). Nothing is lost: the walk is
  saved on the player. A "sent" marker as the gems have isn't worth it while no pod before pets is left after one update.
  The Pet Shop's rug (the pale blue frog's face in the middle of its floor, `client/src/frogRug.ts`) takes a pale shade of
  the colour of the frog the player walks in with, for that player alone, and is its own blue for one with none.

Adopting is paid once however many tabs ask at once (`Coins` is a concurrency token), and the last apple is eaten once
(each food's count is one too). In the browser (`client/src/petFrogs.ts`, `frogMoves.ts`) a walked frog hops beside
its cat, aiming where the cat is going, and round props, never over them; the frogs of a home (`HomePets`, for a tab in
it) wander about it. A tap on one of the player's own frogs opens its sheet (`petKeeper.ts`): its needs, Walk, and the
care to give it; the Pet Shop's stand and machine open theirs. The player's own card lists every frog they have
(`cardFrogs`; those at home, then those in the backyard, under a heading each), each opening its sheet, so any of them can be walked or cared for from anywhere.

## Mutes and reports

A player protects themself from another from that cat's card (a tap on it): **Mute** and **Report**, under the friend
buttons. Nothing more on screen: the room bar and the dock stay as they are.

A **mute** (`Mute`, an aggregate of its own, keyed by the pair: muter, muted) is the player's own choice, with no
review: their browser stops showing the muted player's chat lines and bubbles (the room's history included, when they
come into a room), while the muted cat itself still shows, and nobody else is affected.
A muted cat can't come into the muter's home, and is sent out of it (`Home.MayVisit`), told only that the home isn't open to visitors. Not yourself, not twice, and at
most 500 (`Mute.MaxMutes`). Mutes are saved, so they last across reloads, tabs and devices: the browser asks for them
(`GetMutes`) when it connects, before any room, and every change is sent to all the player's tabs (`MutesChanged`).
A muted cat's card says so and has Unmute; the friends list has a Muted section, to see and undo them all.

A **report** (`Report`, an aggregate of its own) gives a reason from a short list (`ReportReason`: mean or hurtful chat,
an inappropriate name, spam, something else) and an optional note (at most 300 characters), and by default mutes the
cat too ("Also mute them", in the same save). The server keeps who reported whom (and the reported cat's name then),
the world and room the reporter was in, when, and the room's last chat lines (`ReportedLine`, at most 20, each with its
speaker's ID and name and when it was said), read from the room's grain (`IRoomGrain.RecentChat`): never what the
browser says was said. The lines are kept only when the reported cat is in that room or said one of them: a cat
reported from a card opened elsewhere (the friends list) is reported without strangers' chat. The Domain refuses reporting
yourself, more than 10 reports in an hour, and a second open report of the same cat within the hour; a player with every
mute used still reports, unmuted. Every report starts `Open`, for the admins to decide on `/admin` (Moderation, below);
nothing in the game shows reports. Reports have no foreign keys to the players, so deleting either player leaves the
report for review.
Guests mute and report like everyone.

## Moderation

Admins are listed by player ID in the server's settings (`Moderation:AdminPlayerIds`; the chart's
`moderation.adminPlayerIds`), the only way to become one; a guest can be an admin. A player finds their own ID on their
card (Details), and `/admin` shows it to anyone signed in who isn't an admin (403). The list is read again whenever the
configuration changes.

What an admin did to a player is a `PlayerModeration`, an aggregate of its own keyed by the player and made the first
time an admin acts on them: a ban (until a time, or for good), a mute in every room (until a time), up to when the
player has seen their warnings, and the audit trail (`ModerationEntry`: who, what, when, why, until when; a warning is
one of its lines). Only an admin acts (a `Moderator` is made only from the admin list), never on themselves nor on
another admin (the list changes admins; a ban or mute from before a player was listed can still be lifted), and always
says why: the player is shown it. A ban or mute ends at its time by itself (`ModerationClock`, a `TimeProvider` tests
move), or when an admin lifts it; a new one takes the place of the last. `Version` is a concurrency token, so two
admins at once are decided one after the other.

An admin moderates from another cat's card (Moderate, folded away: Warn, Mute for an hour, a day or a week, Ban for a
day, a week or for good, Lift), which only admins are sent the cat's standing for, and from `/admin` (`admin.html`, a
plain page of the client's with no 3D scene, served to admins only, reading `/api/admin/*`): the open reports, oldest
first, each with its chat; who is banned or muted now, with Lift; and what admins did lately. The game's own bars get
nothing new.

`/admin` also has every player (`PlayerDirectory`, `/api/admin/players`): the newest seen first, 25 to a page read by the
server, found by name, an earlier name (an admin's rename and the name a report kept; a player's own renames keep only their
time), a login's name or email, player ID, or address (a whole one finds everyone on its network, the start of one its
players), and narrowed to who is online, guests, logins, the banned and muted, guests with nothing of their own, or those
of them who never came back. It is in the order of when they were last seen, made, named or their coins, either way, each
from its index; last seen is `players.last_known`, a column PostgreSQL works out (`COALESCE(last_seen, created_at)`). Each
page takes one
query for its players and one each for their logins, addresses, sanctions and warnings. Who is online is asked of the worlds
(`IWorldGrain.GetPlayers`, one call a world), and only the players shown are asked for their room (`OnlinePlayers`); a world
that doesn't answer in 2 seconds shows nobody. A player's page (`/admin#player=<id>`) shows all the game knows of them: their
logins, when they were seen, their addresses and the other players on each, what they own and won, the reports by and about
them and their audit trail, with the same Act and Lift as above. Every one of these endpoints is for admins only, and
answers with `no-store`; what was searched goes in the request's body, so it is in no URL, and so in no request log.

When a player was last in the game (`Player.LastSeen`) is saved as a tab of theirs connects and closes, and every 10 minutes
for everyone with a tab open on the pod, in one statement (`PlayerSightings`), at most once a minute each and never on a
move. Each login (`PlayerLogin`) keeps the name its provider gives the account, the email only when the provider gives one
with the scopes asked for anyway (Google does, Discord doesn't), when it was linked, and when it was last used. Rows from before
any of this was kept have nulls, which the page shows as "not known yet".

Admins delete players there too, one from their page or many from the list (`PlayerDeletion`,
`/api/admin/players/deletion`), in two steps: a preview says exactly who would go, what they have and how many rows go with
them, and the delete is given the preview's token. It works the plan out again by the same method, in a transaction, and
deletes nothing unless it comes out the same; accounts that signed in, own things or have a history need their number typed.
Yourself, admins, anyone in a world or with a tab connected (`IPlayerTabsGrain`, which each pod renews for its own
connections every 30 seconds, so a tab on a pod that died is counted for 100 seconds at most), and the banned or muted are
never deleted, at most 500 go at once, and the delete is refused while the game can't say who is playing. Everything keyed by the player goes (most by cascading foreign keys,
reports about them by the delete), and the club music forgets who put it on. Reports they filed about players who stay are
kept, and network bans outlive the cat. Every pod then closes the deleted cat's tabs; the hub refuses its cookie, and
`/api/me` signs it out, so its browser starts afresh.

A report is decided on `/admin`: dismissed, or the reported player warned, muted or banned (with a reason, which they
are shown), which closes the report with that decision, who took it and when (`Report.Dismiss`, `Report.CloseWith`), in
the same save as the player's moderation (`ModerationService.DecideReportAsync`). A report is decided once (its
`Status` is a concurrency token, so two admins at once can't both close it), and never by the admin it is about. A
report about a cat that no longer exists can only be dismissed.

The hub refuses a banned player: their connection at the door (the hub's `not-banned` policy, a 403), and every call on
a connection already open (`ModerationHubFilter`), with why and until when. Whether a player is banned is read from the
database at most once every 5 seconds per player on each pod (`StandingCache`; a change made on the pod is read at
once), since every move is a call. Every moderation is signalled to every pod (`IModerationSignal`: Redis pub/sub with
several pods), and each drops what it knew of the player's standing, so it is read again at their next call; should a
pod miss the signal, its read is at most 5 seconds old. A ban is put into effect at once (`ModerationEffects`): the
player's tabs are told (`Banned`), show why and until when, and stop; every pod closes the player's connections it holds
two seconds later (`ModerationOnThisPod`), so a tab that ignores the ban is closed too; their cat is taken out of its
room, wherever it is; and `/api/me` tells a page that loads why it can't play. Chat is refused while muted
(`PlayerModeration.EnsureMayChat`, asked by `GameHub.Say` with the same per-pod read), and the player's tabs are told at
once (`Muted`), which turns their chat box into why and until when. A warning is shown (at once when the tabs are told
`Warned`, or on the player's next visit) until the player closes it, which tells the server they saw it (`SawWarning`):
two warnings meanwhile both show, one after the other. When the database can't answer, the last read holds and a player
never read plays.

### Network bans

A banned guest who clears their cookies would get a new guest cat. So the server remembers the networks each player
plays from (`PlayerAddress`: player, network, address, first and last seen), on guest sign-up, Discord or Google sign-in and every hub
connection, for 7 days after it last saw them (`PlayerAddress.KeepFor`; saved at most once an hour per address, and
every hour while a tab is open, so a tab open for days keeps its own), and
forgets older ones every hour on every pod (`AddressPruning`, which runs with network bans off too), the address with
its row. The address itself is there for the admins to see on the player's page of `/admin`, and for nothing else: a ban, the
audit trail and the messages between pods have the network only as a keyed hash, HMAC-SHA256 with the server's secret `Moderation:AddressKey` (the chart's Secret,
`Moderation__AddressKey`, at least 32 characters) of an IPv4 address, or of an IPv6 address's /64 (a household or phone
gets a whole /64 and picks new addresses in it at will) (`ClientAddresses`). The address is the one ASP.NET Core
resolved, `HttpContext.Connection.RemoteIpAddress` after `UseForwardedHeaders`, which applies a forwarded header only
from the proxies configured as trusted (`forwardedHeaders` in the chart): a header a browser sets itself is ignored.
An address that isn't on the internet (loopback, private, link-local, unique-local, carrier-shared) is never a network to
ban: it is the server's side of a proxy whose header isn't trusted, where every player would look the same, or a local
network; the server warns as it starts when network bans are on and no proxy is trusted. It is kept all the same, marked as
local (`PlayerAddress.IsLocal`), so the admins see it; no card offers it to ban, and the Domain refuses to. An admin's own
address is kept too, but an admin is never held to a network's ban. A pod saves a
player's address at most once an hour, and at once when it changes within its network. No one connecting waits for it.
Network bans are on exactly when the key is set, unless `Moderation:AddressBans:Enabled` (the chart's
`moderation.addressBans.enabled`) says otherwise; asked for with no key, the server refuses to start. What is kept, and
for how long: [privacy.md](privacy.md). Turned off, the next pruning forgets every network and network ban kept.

An admin banning a cat sees, under Moderate on its card, the networks it played from this week by label (the first 8 hex
digits of the hash), each with how many players were on it this week (more than one: a school, a phone network, a
household), and checks the ones to ban with it, for a day or a week. A network's ban (`AddressBan`, an aggregate of its
own, keyed by the hash) is the Domain's rules: only an admin, never their own nor another admin's network, only a
network the cat was on in the last 7 days, only while the cat is banned, with that ban's reason, for a day or a week and
never past the cat's ban (never for good: a network can be shared); a new one takes the place of the last, and it ends
at its time or when an admin lifts it. A cat banned again for less takes its networks' bans down to its new end
(`AddressBan.FollowCat`, in the same save); a cat banned already can have its networks banned alone ("Ban the checked
networks"), its own ban left as it is. Each ban and lift is a line of the cat's audit trail, with the network's label.
Lifting the cat's ban, from its card or from `/admin`, offers to lift the bans on the networks banned with it too
(checked by default); a card also shows a network banned with another cat, which is that cat's to lift. `/admin` lists
the networks banned now (label, the cat, how many players, until when, why) with Lift. Ended and lifted bans are
forgotten with the old networks.

From a banned network, a new guest is refused (403, with the same "banned until ... Why: ..." as a banned cat, and the
browser shows the banned screen), a Discord or Google sign-in makes no cat and is sent back to `/?signin=banned` (the
page asks `/auth/ban` why, and shows it), `/api/me` says the player is banned, and the hub refuses the connection at the
door (the `not-banned` policy) and every call on one opened before (`ModerationHubFilter`, with the network the
connection opened from). Tabs already open there are told at once (`Banned`, to the SignalR group of the network, which
every connection but an admin's joins as it opens, carried to every pod's tabs by the SignalR backplane), and every pod
closes the connections it holds on that network two seconds later and takes their cats out of their rooms
(`ModerationOnThisPod`, through the same cross-pod signal as a player's ban: a network-ban message carrying the network's
hash, never the address); a pod that misses the signal still refuses and closes a tab at its next call. Whether a
network is banned is read at most once every 5 seconds per network on each pod (`AddressBanCache`, as `StandingCache`
for players; a ban made on another pod is read again at once, a lift within that time). Admins (the configured list)
are never refused by a network's ban, so the owner can't lock themself out.

The end-to-end tests' server sees one address for every browser, so a network ban there would lock the whole run out:
the refusals are tested through the hosted server in the integration tests, each request from an address of its own.

## Changing what pods say to each other

During a rolling update old and new pods run side by side ([cluster.md](cluster.md)): a grain call made by a pod on the
old code can run on an activation on the new code, and a Redis message one pod publishes, the other reads. Grain
interfaces are versioned (`[Version]` on `IRoomGrain`, `IWorldGrain`, `IPlayerSessionGrain`, and the games' grains such as
`ISummitSiegeGrain` and `ITuskGrain`) with Orleans' rolling
upgrade settings (`OrleansSetup.ConfigureVersioning`: `BackwardCompatible`, `LatestVersion`; see Orleans'
[grain interface versioning](https://learn.microsoft.com/dotnet/orleans/grains/grain-versioning/grain-versioning) and
[backward compatibility guidelines](https://learn.microsoft.com/dotnet/orleans/grains/grain-versioning/backward-compatibility-guidelines)).
Orleans can't check that a new version really is compatible; these rules make it so:

- **A grain interface changes only by adding.** A new method, or a new overload, never a changed signature: not a
  parameter added, removed, retyped, reordered or renamed (Orleans matches arguments by position, so swapping two names
  swaps the values), not a return type. Every change raises the interface's `[Version]` by one.
- **A method stays for a release after it's replaced.** Mark it `[Obsolete]` in the version that replaces it, keep it
  working (old pods still call it), and remove it in a later version, once no pod on the old code can be running.
- **A method's meaning doesn't change** under the same signature, except to fix a bug: a new behaviour is a new method.
  One exception so far: Fire Stones' rules changed under `IFireStonesGrain` version 2 (a stone is picked before
  `Move`, `Play` refuses a card of another element to a cat holding the battle's), because its games are in memory
  only and nothing of a game is kept: a tab on the old code during the update is moved for and refused cards until it
  reloads, and a game going may end with the pod it was on.
- **A `[GenerateSerializer]` type changes only by adding members**, each with a new `[Id]`. An Id is never reused, even
  after its member is removed. A pod on the old code sending the type leaves a new member at its default (null, 0,
  false), not the C# default parameter value: the code reading it must treat that as "not sent". A member's type never
  changes; a new type is a new member.
- **Messages between pods outside Orleans** (the moderation signal, `ModerationMessage` and `NetworkModerationMessage`)
  carry a version and are read by their known fields only: a new field goes at the end, and an older pod ignores it.

`WireContractTests` (in `Pspsps.Server.Test`) holds the record of every grain interface version and every serialized
member's Id, `tests/Pspsps.Server.Test/Game/wire-contracts.txt`, and fails when an interface changes without a new
version, when a new version drops a method of the last that wasn't `[Obsolete]`, or when an Id changes its member. The
failure prints the record as today's code would make it: after a deliberate, compatible change, add the new lines,
keeping the old ones.

## Layers (Clean Architecture)

Dependencies point inwards only: **Domain ← Application ← Infrastructure ← Server**. `Pspsps.Architecture.Test`
enforces this.

- **Domain** (`src/Pspsps.Domain`): the game's rules, no frameworks. Aggregates in the DDD sense: `Player` owns its
  logins, coins, fur and what it has from the shop. A private constructor for EF Core, named static factories
  (`CreateGuest`, `CreateWithLogin`), private setters, collections exposed read-only, and methods that refuse invalid
  changes with a `DomainException`. `Friendship`, `Home`, `Mute`, `Report`, `PlayerModeration` and `AddressBan` are
  other aggregates (above). Also the in-memory world and room rules (`WorldPopulation`, `RoomState`, `SessionLease`)
  and the world and room catalogues.
- **Application** (`src/Pspsps.Application`): use cases (`PlayerService`, `FriendService`, `ShopService`, `MuteService`,
  `ReportService`, `HomeService`, `ModerationService`, `AddressBanService`) and the ports they need
  (`IApplicationDbContext`, `IAdmins`).
- **Infrastructure** (`src/Pspsps.Infrastructure`): EF Core on PostgreSQL (snake_case names), the migrations, and the
  Data Protection key ring in the database.
- **Server** (`src/Pspsps.Server`): the host. Sign-in endpoints, the SignalR hub, and the Orleans grains. The hub and
  the grains stay thin: rules belong in the Domain.

## Sign-in

Discord and Google sign in through OAuth into a short external cookie; `/auth/callback` finds or creates the player
for that login and swaps it for the game's own cookie, which holds only the player ID. Guests get a player with a
generated name and the same cookie. Asking for a guest while signed in (a sign-in page left open in another tab) gives
that player back, or why they are banned: never a new cat, whose cookie would take the place of theirs. A provider is
offered only when its client ID is configured.

A guest keeps their cat with "Save your cat": a POST to `/auth/link/{provider}` from the game's own page (other sites
are refused by `Sec-Fetch-Site` or `Origin`) starts the same OAuth sign-in, marked (in the
protected `AuthenticationProperties`) with the player who asked, and `/auth/callback` then adds the login to that
player (`Player.LinkLogin`) instead of finding or creating one, if the game cookie is still that player's. The cat,
its ID and coins stay; it stops being a guest. A login that already has another cat is refused (`?link=taken`), never
merged, and the guest stays signed in as themselves (also when two requests race for the login). A second login from
a provider the cat already has is `?link=refused` (a unique index on `player_logins (player_id, provider)` holds that
rule when two links race). A provider sign-in that fails on the way back (Cancel on the consent screen, lost state)
returns to `?link=failed` or `?signin=failed` instead of an error page, and logs a warning.

The cookie is encrypted with ASP.NET Core Data Protection, whose keys are kept in PostgreSQL so every pod can read
every cookie.

## Telemetry

The server exports its logs, metrics and traces over OTLP. The players' browsers can send theirs too, when the server
turns it on: their errors, the hub connection's life, a span for each HTTP and hub call, Web Vitals and the frame rate
in a room. They post batches to the server (`/api/client-telemetry`), which forwards them to the collector; nothing in
the browser talks to the collector. A hub call's trace context goes in its SignalR invocation headers, so the server's
hub span (and the grain calls under it) continues the browser's trace. The browser learns whether to send from a
`Server-Timing` mark on the page, without a request, and never sends under automation. Details in
[telemetry.md](telemetry.md).

## Database changes

Change the model in the Domain and its mapping in `Infrastructure/Persistence/Configurations`, then add a migration
with the EF tool, from the repository root:

```sh
dotnet tool install --global dotnet-ef
dotnet ef migrations add <Name> --project src/Pspsps.Infrastructure
```

Commit all three files it writes: `Migrations/<id>_<Name>.cs`, `Migrations/<id>_<Name>.Designer.cs` and the updated
`Migrations/PspspsDbContextModelSnapshot.cs`. You may edit the generated `Up` and `Down` bodies (data fixes with
`migrationBuilder.Sql`, say), but never write a migration file, its Designer file or its id by hand. The id is the
UTC time the tool ran; EF applies migrations in id order and remembers each applied id in `"__EFMigrationsHistory"`, so a
made-up id can run before migrations that were written earlier, and can never be changed once a database has applied
it. The Designer file holds the migration's target model, which EF needs to generate some SQL and to undo the migration
with `dotnet ef migrations remove`.

To redo a migration that isn't on master yet (a mistake, or master got a newer one first), undo it with
`dotnet ef migrations remove --project src/Pspsps.Infrastructure` (it restores the snapshot from the previous
migration's target model) and add it again.

Never edit a migration that is already on master; add a new one. The server applies migrations on startup.
`MigrationTargetModelTests` checks that each migration's target model is the schema the migrations up to it make, and
that the last one is the snapshot and the model.

### Renamed migration ids

Eight migrations from December 2026 were written by hand with ids dated after their commits (`20261218120000_FireWins`
to `20261225120000_SnowTrack`), so a migration made by the tool sorted before them. They now carry the UTC time their
files were first committed, with the same names and in the same order, and Designer files made by the tool. Databases
that applied them still have the old ids in `"__EFMigrationsHistory"`, which would make EF run them again, so
`MigrationIdRenames` (Infrastructure/Persistence) renames those rows at startup, before migrating: one `UPDATE`, only
when the history table exists, renaming nothing once the rows carry the new ids (or when another server renamed them at
the same moment). The server logs a warning with the number of rows it renamed.

A server from before the rename sees the old ids as pending, tries to run FireWins again, fails on its first
`ADD COLUMN` (the migration's transaction rolls back, so no data changes) and doesn't start. During the rollout that
brings the rename, an old pod that restarts can crash-loop like that until the rollout completes. To roll a database back
to an image from before the rename, stop the servers and run this first (`MigrationIdRenames.RollbackSql`, which a test
checks against this text):

```sql
UPDATE "__EFMigrationsHistory" AS h
SET migration_id = r.old_id
FROM (VALUES
    ('20261218060216_FireWins', '20261218120000_FireWins'),
    ('20261218093558_WaterWins', '20261219120000_WaterWins'),
    ('20261218180003_SnowWins', '20261220120000_SnowWins'),
    ('20261219042624_ClothesAndFireSuit', '20261221120000_ClothesAndFireSuit'),
    ('20261219201513_FireGem', '20261222120000_FireGem'),
    ('20261220011331_WaterSuit', '20261223120000_WaterSuit'),
    ('20261220023002_WaterGem', '20261224120000_WaterGem'),
    ('20261220053429_SnowTrack', '20261225120000_SnowTrack')
) AS r(new_id, old_id)
WHERE h.migration_id = r.new_id;
```

Remove `MigrationIdRenames` in a later change, once no database and no backup that may be restored has the old ids: a
database restored from a backup taken before the rename, started on a server without it, would run the eight migrations
again and fail. That change removes the class and its call in `Program.cs`, and empties the check's `--renames` file.

### The migrations check

CI (the "Migrations made by the EF tool" job) runs `scripts/check-migrations.mjs` on every migration added since the
merge base with master, and fails the pull request when one:

- has no `.Designer.cs`, or one without its `[Migration("<id>")]` attribute or a `BuildTargetModel` that builds the model
  (in code, not in comments);
- has an id that isn't a `yyyyMMddHHmmss` time, or is dated more than an hour (clock skew) after the commit that added it;
- sorts before a migration that was there already, or before a new one committed earlier.

It also fails when a migration that was there is gone, unless `MigrationIdRenames` renames it to one that is there
(`--renames`): renaming an applied migration needs the history rewrite.

Migrations that were on master before the check are not checked: they are applied, and their ids can't change. A renamed
one counts as new, and its old id no longer counts. The same
check runs before each commit if you turn on the repository's hooks, once per clone:

```sh
git config core.hooksPath .githooks
```

The hook checks the migrations being added against the current time and leaves merge commits to CI. Its tests run with
`node --test scripts/check-migrations.test.mjs`. The script needs only node and git and takes the migrations folder
(`--dir`), so other repositories can copy it with its tests.
