# Rooms and looks: the content workflow

The database is the truth for rooms, looks, recipes, overlays and prop designs. Git holds the changes for review.

## Changing content

1. Edit `src/Pspsps.Application/Rooms/ContentDrafts.json` (the shape of the admin export) in a pull request. CI checks
   that its rooms form a valid book with the starting rooms, that every look can be drawn, and that prop designs are valid.
2. After the merge deploys, it is loaded as drafts for you: the Content import workflow (`content-import.yml`) runs after each merge to master that changed the file, waits until the game runs that file on every pod that answers (`GET /api/content/version` is its SHA-256: twenty answers in a row, over a minute, as each may come from another pod) and imports it. Load it by hand any time: the admin page's **Load the reviewed content as drafts**, or the workflow below.
   **An import publishes no room and no overlay.** Rooms become drafts. An overlay, new or changed, waits in its room's draft and goes live in the same publish as the room; a live room the file leaves alone
   gets a draft of itself as it is, for the overlay to wait in. (An overlay an admin saves by hand on a live room with no draft is live at once, as before; overlays show in their own time window.) The report lists the rooms that wait as
   drafts, and the editor marks the overlays that do. An overlay of a room that is neither published nor a draft is a problem. New looks, recipes and prop designs are saved, and seen once a published room or overlay names them. A look whose room is not published yet is replaced when the file's version differs, so a draft room can keep changing across loads. A look variant, a floor-and-wall painter recipe or a prop design that differs from the live one is replaced by the file's (the file is the source), **so to change what a live room is drawn with, give the new one a new name** and let the room's or the overlay's next version name it; anything else that differs from what is live is reported as a problem and left alone. A prop design edited on the admin page (**Prop designs**) is kept instead, until the file's own version of that design changes.
3. Review the drafts in the editor, then publish (now, or scheduled). Publishing is never automatic.

## Cat Homes Lane

- A plot (`layout.plots`: an `id` and the `spot` of the house's middle) needs the ground under its house among the room's `blocked`, ground before its door, and an ID that never changes: the players' houses are kept by it. A plot taken away sends its house to another one.
- Publish `cat-homes-lane` and `cat-homes-hollow` together with `plaza`, which opens on to them. The preview world shows them first, with a made-up house on every plot.

## Overlays, taking them away and going back

- An overlay swaps props, and the look it names swaps the colours and the floor. What of the room's **scenery** is other meanwhile is in the room's own look: `backdrop.seasons`, one per look (`look`, as the overlay names it), with the parts it `removes` (each by its `shape` and `at`) and those it `adds`. It waits in the room's draft and goes live, and back, with the room.
- An overlay that adds ice or snow (a prop of `PropKinds.Wintry`: the frozen rink's, anything of snow) never shows in the worlds where it is always summer (docs/architecture.md, Weather and seasons), whatever its dates; the editor's overlay list says which do. Any other shows there by its date like everywhere, a snowy look alone too, so put an ice or snow prop in an overlay that is winter's.
- **Take away when published** (the editor's button on a live overlay) changes only the room's draft, made of the live room if there is none: the overlay stays live until the draft is published. **Keep it** undoes that. An overlay the content file still has comes back as a draft with the next import: take it out of the file too.
- **Drop this change** (on an overlay that waits with the draft) forgets the change, and the live overlay stays as it is; **Drop it** is the same for one that was never live.
- A version records all the overlays that were live with it, as it goes live and again as it is replaced. **Roll back to this** makes that version's layout, look and overlays live again at once, and takes away any overlay that was not there then.
  A version replaced before this was recorded brings back its layout and look, and any overlay it brought itself, and leaves the others as they are. A room's version that was live when this came in is recorded in full the first time it is replaced, so the first publish after it can be taken back whole.
- What a version is drawn with (prop designs, recipes, seasonal looks) is not kept with it: one changed under its own name since is drawn as it is now.

## Without a browser: the Content workflow

`gh workflow run content.yml -f action=list|export|import|publish|retire` (Actions tab, "Content"). It calls `/api/content`:

| action | does | needs |
| --- | --- | --- |
| `list` | the rooms and which have a draft | |
| `export` | the live content as `export.json`, kept as an artifact for 30 days | |
| `import` | loads the deployed image's `ContentDrafts.json` as drafts (`?sha256=` refuses, 409, a server running another file); fails if it reports problems | the change merged and deployed |
| `publish` | publishes a room's draft | `room`; `with` (rooms that go live together, e.g. a new room and the doors to it); `retire` (live rooms taken out of the game in the same step); `at` (ISO time, to schedule) |
| `retire` | takes a live room out of the game (its version is archived, so it stays in the history) | `room`; `with` (more rooms to retire together); fails if a room that stays has a door to it |

### Setup (once)

- The game's Secret (`existingSecret`) gets `Content__ApiToken` (a random string of 32+ characters) and `Content__ActAs`
  (the player ID of an admin, on the admin list: the room audit trail shows that player). Without both, `/api/content`
  answers 404.
- The repository gets the secret `CONTENT_TOKEN` (the same token). The workflow runs on the in-cluster runner `pspsps-k8s` and calls the game's Service (`http://pspsps.pspsps.svc.cluster.local`), because Cloudflare's challenge answers GitHub-hosted runners with 403. No `GAME_URL` variable is needed.

The token reaches only `/api/content/{export,rooms,version,import,rooms/{id}/publish,rooms/{id}/retire}`: not moderation, bans or players.
It carries no cookie, so the same-site check the admin page's changes need does not apply to it.
