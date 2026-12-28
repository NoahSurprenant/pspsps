# Models

## cat.glb

The cat every player is: Kenney's "animal-cat" from the [Cube Pets](https://kenney.nl/assets/cube-pets) pack
(version 2.0), by Kenney (www.kenney.nl), released under
[Creative Commons Zero (CC0 1.0)](https://creativecommons.org/publicdomain/zero/1.0/): free to use, change and
share, no credit required (we credit Kenney anyway). The licence is stated on the pack's page and in the
`License.txt` that comes with it.

`client/scripts/cat-model.mjs` makes this file from the pack's `Models/GLB format/animal-cat.glb`:

```sh
cd client
node scripts/cat-model.mjs "<Cube Pets>/Models/GLB format/animal-cat.glb" src/models/cat.glb
```

It drops the texture (the game paints flat colours: each cat's fur, `src/fur.ts`), rounds the cube of the body off
into a soft block (the ears and the face carried with its surface), splits the model into one mesh per
colour, named `<part>.<colour>` (`coat`, `accent`, `eyes`, `pupils`, `dark`), keeps Kenney's `idle` and `walk`
clips, and adds `sit`, `sleep`, `wave`, `meow` and `dance`. About 100 KB; it loads on the way into the first
room, never on the sign-in screen or the world list.

## townSquareCoffee.json

The "town-square-coffee" mesh: the Town Square's coffee shop front, modelled for this game in Blender (our own work, no
outside assets). The scene is a Python script, `client/scripts/blender/townSquareCoffee.py`, built on
`client/scripts/blender/lib.py`, which also writes the mesh (a colour for every vertex, from each material). With
the `bpy` module in a container:

```sh
pip install bpy   # Python 3.11
python townSquareCoffee.py   # writes /work/out/coffee.json: copy it to src/models/townSquareCoffee.json
```

The front is -y in Blender (-z in the game, toward the camera); the shop is 6 m wide and 1.4 m deep, origin at the
middle of its base.

## townSquareClub.json, townSquareClothes.json

The "town-square-club" and "town-square-clothes" meshes: the other two shop fronts, made the same way as the coffee shop
from `townSquareClub.py` and `townSquareClothes.py` (they write `club.json` and `clothes.json`). The club is 6.4 m wide
and the clothes shop 6.3 m, both 1.4 m deep.

## waterDojoCavern.json, dojoChainLink.json, snowDojoCliff.json, snowDojoIce.json, snowDojoBrim.json

The rock, falling water and chains of the Cascade Hall, and the snowy cliff top of the Frost Pavilion with its ice (apart,
so winter's snow never whitens it). Made as the Ember Hall's below, by `water-dojo-cavern.mjs` and `snow-dojo-cliff.mjs`.

## tuskCaveRing.json

The "tusk-cave-ring" mesh: the ring of ice round the Ice Cave's oval floor, high at the back with icicles, open in front.
Our own work, made by `tusk-cave-ring.mjs` as the rock below is. Its oval is the floor's outline in the room's look (`tusk-cave`).

## fireDojoCrater.json, fireDojoFlame.json

The "fire-dojo-crater" and "fire-dojo-flame" meshes: the volcano's rim the Ember Hall's round floor stands in (rock walls,
the bronze rail and bars at its front, the slope below) and the fire of its great bowls. Our own work, no outside assets,
made by a script that needs only Node:

```sh
cd client
node scripts/fire-dojo-crater.mjs
```

The rock follows the floor's outline in the room's look (`fire-dojo`, `water-dojo`, `snow-dojo` in ContentDrafts.json): change one
with the other. What the scripts share is `dojo-rock.mjs`.

## skiLodge.json, skiPhones.json

The "ski-lodge" and "ski-phones" meshes: Peakside Village's timber lodge (8 m wide with a clock tower, porch and balcony)
and the phone facility beside it (6.4 m wide, a handset on its roof). Made in Blender the same way as the shop fronts,
from `skiLodge.py` and `skiPhones.py` (they write `skiLodge.json` and `skiPhones.json`).
