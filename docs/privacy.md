# Privacy: what is kept about players

What the server keeps about who plays and where from, and who sees it: the game's admins, on `/admin` (architecture.md,
"Moderation" and "Network bans"), and nobody else, but for what a line below says every player sees.

- **Addresses.** For each player, the networks they played from in the last 7 days: the IP address they last used on each,
  a keyed hash of the network (HMAC-SHA256 with the server's secret `Moderation:AddressKey`), and when they were first and
  last seen on it. An IPv4 address is a network by itself; an IPv6 network is the address's first 64 bits (its /64), a
  household or a phone. An address that isn't on the internet (loopback, private and local ranges) is kept too, marked as
  local. So are admins' own.
  - **When:** as a player makes a guest, signs in with Discord or Google, or connects to the game; and every
    hour while they have it open.
  - **How long:** 7 days after the player was last seen on that network; older ones are deleted every hour, the address and
    the hash together. Turning network bans off deletes them all within the hour, and none are kept while they are off.
  - **What for:** so the admins can see where a player comes from and who else plays from there, and ban a banned player's
    networks.
- **Logins.** For each Discord or Google login: the provider's ID for the account, the name it gives the account, the email
  only when the provider gives one unasked (Google does; Discord doesn't, and the game never asks it to), when it was linked, and
  when it was last used. Kept as long as the player's cat. No password, token or secret of a login is kept.
- **Club music.** For a room with a DJ booth: the track and loops it plays, and which cat changed them last (so a player
  who muted that cat isn't played them). One line a room, overwritten at each change.
- **Visits.** When the player was last in the game, to within about 10 minutes, and when their cat was made. Only the last
  time, not each visit. Kept as long as the player's cat.
- **Homes.** Who may visit a player's home: any cat, from when their cat is made until they choose their friends or nobody. A home open to
  anyone is seen by every player, on Cat Homes Lane and in the map's list of homes, with its owner's name and fur, and whether they are
  online, unless they keep their lights off; then their house also comes up and goes at times of its own, minutes to hours after they
  came or left (what they do themselves, painting it or closing the home, shows at once). When they were last in the game is not
  told, though homes are listed by it, except those with the lights off. Kept as long as the player's cat.
- **Bans.** A banned network keeps its hash, the banned player it was banned with, why, by whom and until when (a day or
  a week at most), until it ends or is lifted; then it is deleted too. The admins' audit trail keeps a label for it, the
  first 8 hex digits of the hash, never the address.
- **Deleting a cat.** An admin can delete players for good. With the cat go its logins, addresses, home and furniture, place
  on the lane, frogs, friendships and requests, mutes by and of it, moderation history, reports about it, picked mushrooms,
  saved games and everything on the cat itself; club music forgets that it put it on. Kept, for the admins to review: reports
  it filed about other cats, and the chat kept with any report about another cat, which still has the deleted cat's lines,
  its player ID and the name it had then. A ban on a network made with it keeps its player ID until the ban ends or is
  lifted. Also kept: what the server's logs recorded (the deletion itself is logged by player ID), and any backups of the
  database until they expire. A banned or muted cat, and one with the game open, can't be deleted.
- **Who sees it:** admins only. A player's page on `/admin` shows their addresses, their logins and the other players who
  came from the same networks. A player's card, which players see, has none of it; an admin's view of it has the networks'
  labels. Nothing of it is sent to any other player.
- **Logs and telemetry:** none of this is written to the logs by the admin page or by network bans (a network's label at
  most), and what an admin searches for is sent where request logs don't record it. Separately, the server's request logs
  carry the client address (the `ClientIp` property on each request's log events) for as long as the deployment keeps its
  logs.
