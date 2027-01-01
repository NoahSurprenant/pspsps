using Orleans.CodeGeneration;

namespace Pspsps.Server.Game;

/// <summary>One room of one world, keyed by <see cref="RoomKey"/>. One activation in the whole cluster.</summary>
/// <remarks>
/// Versioned: a change to it is add-only and bumps the version (docs/architecture.md, "Changing what pods say to each
/// other"), which Pspsps.Server.Test's WireContractTests check against wire-contracts.txt.
/// </remarks>
[Version(11)] // PutClubLoop: a cat at the DJ booth mixes for the room.
public interface IRoomGrain : IGrainWithStringKey
{
    /// <summary>
    /// Puts the player's cat in the room, controlled by <paramref name="session"/> (the tab's connection): at the
    /// spawn point, or just inside the door <paramref name="throughDoor"/> when it came in through one.
    /// </summary>
    Task<RoomSnapshot> Join(PlayerCard player, string session, string? throughDoor);

    /// <summary>
    /// As <see cref="Join"/>, for a tab that comes back: the cat stands at (<paramref name="x"/>, <paramref name="z"/>), where it
    /// stood before, if it could have walked there; where Join puts it otherwise.
    /// </summary>
    Task<RoomSnapshot> JoinAt(PlayerCard player, string session, string? throughDoor, double x, double z);

    /// <summary>Takes the cat out, unless another session (a newer tab) controls it now.</summary>
    Task Leave(Guid playerId, string session);

    /// <summary>
    /// Takes the cat out through the door <paramref name="doorId"/>, if <paramref name="session"/> controls it and it
    /// stands on that door; returns where the door leads. Refused (a <see cref="GameRuleException"/>, the cat stays)
    /// when it isn't on the door.
    /// </summary>
    Task<DoorTarget> LeaveThrough(Guid playerId, string session, string doorId);

    /// <summary>
    /// Renews the leases of the cats these sessions control. The room takes out cats whose lease runs out
    /// (<see cref="Pspsps.Domain.SessionLease"/>), as when the pod holding their connections died. Returns the sessions
    /// whose cat isn't here any more (its lease ran out, or this room came back empty after its pod died); a cat another
    /// session took over isn't lost.
    /// </summary>
    Task<IReadOnlyList<string>> Renew(IReadOnlyList<PlayerSession> sessions);

    /// <summary>Whether the player's cat is here, played from <paramref name="session"/>: where friends find it.</summary>
    Task<bool> Has(Guid playerId, string session);

    /// <summary>The ID of the room the player's cat stands in when <paramref name="session"/> controls it (out in the open world, the room whose floor it is on); null when it isn't here.</summary>
    Task<string?> WhereIs(Guid playerId, string session);

    /// <summary>
    /// What the player's cat heard lately in the open world, oldest first: what a report against someone who spoke to it
    /// keeps (there is no one chat in the open, as in a room). Empty in a room.
    /// </summary>
    Task<IReadOnlyList<ChatView>> RecentChatHeardBy(Guid playerId);

    /// <summary>
    /// In the open world: puts the player's cat beside the cat of <paramref name="friendId"/>, wherever in the world it is,
    /// and returns the world as the cat sees it from there; null when it is already near.
    /// </summary>
    Task<RoomSnapshot?> GoToCat(PlayerCard player, string session, Guid friendId);

    Task Move(Guid playerId, double x, double z);

    Task Say(Guid playerId, string text);

    Task Emote(Guid playerId, string emote);

    /// <summary>
    /// The cat gives a tour of the room it is in (Domain.Rooms.RoomState.GiveTour): in the tour guide hat the room has it
    /// wearing, it says the room's tour line, as a chat line (ChatSaid) to everyone who sees it; at most once every ten seconds.
    /// </summary>
    Task GiveTour(Guid playerId);

    /// <summary>Casts the cat's line; at the bite the room tells the tab controlling the cat then (FishBit), and only it.</summary>
    Task Cast(Guid playerId);

    /// <summary>
    /// The player changed what their cat wears: if the cat is here, it wears that from now on, and the room is shown it
    /// (CatDressed). Nothing when it isn't, or already wears a newer outfit (OutfitView.Version).
    /// </summary>
    Task Dress(OutfitView outfit);

    /// <summary>Reels the line in. Nothing is shown to the room here: the hub pays a catch first, then shows it.</summary>
    Task<ReelView> Reel(Guid playerId);

    /// <summary>
    /// A home's owner changed it (saved by then): the room draws its furniture as <paramref name="home"/> has it from now
    /// on, and is shown it (HomeChanged). Nothing for a world's room.
    /// </summary>
    Task Furnish(HomeView home);

    /// <summary>The players whose cats are in the room now.</summary>
    Task<IReadOnlyList<Guid>> CatsHere();

    /// <summary>
    /// The room's recent chat, oldest first (<see cref="Pspsps.Domain.Rooms.RoomState.ChatHistory"/> lines at most), as the room has
    /// it: what a report keeps of what was said.
    /// </summary>
    Task<IReadOnlyList<ChatView>> RecentChat();

    /// <summary>
    /// Takes these players' cats out of the room (a home they may no longer stay in), whichever tab plays them; each
    /// tab is told <paramref name="message"/> (SentOut), and the rest of the room sees them go.
    /// </summary>
    Task SendOut(IReadOnlyList<Guid> playerIds, string message);

    /// <summary>
    /// The player renamed their cat (their own card, or an admin fixing a rude name from theirs): if it's here, it's
    /// shown it from now on (CatRenamed). When this room is the player's own home, its name (shown to whoever visits)
    /// changes too (HomeRenamed), whether or not their cat is in it right now.
    /// </summary>
    Task Rename(Guid playerId, string displayName);

    /// <summary>
    /// The mushroom patches within the cat's reach, nearest first (Domain.Foraging.MushroomPatches): the hub picks one
    /// through the player's own record of what they picked, which no room or world keeps.
    /// </summary>
    Task<IReadOnlyList<PatchView>> MushroomsInReach(Guid playerId);

    /// <summary>
    /// The cat, at the room's DJ booth, puts on <paramref name="track"/> for everyone here (TrackPlayed), and the room
    /// plays it for cats coming in later (RoomSnapshot.Track). Refused away from the booth, or too soon after the last.
    /// </summary>
    Task PlayTrack(Guid playerId, string track);

    /// <summary>
    /// The cat, at the room's DJ booth, puts <paramref name="loopId"/> into the mix's <paramref name="row"/> (null: the row
    /// off) for everyone here (ClubMusicChanged). Refused away from the booth, or when the cat changes them too fast.
    /// </summary>
    Task PutClubLoop(Guid playerId, string row, string? loopId);

    /// <summary>
    /// What the cat put on at the room's DJ booth stops, for everyone and for later: an admin muted or banned it.
    /// </summary>
    Task DropClubMusic(Guid playerId);

    /// <summary>
    /// The cat throws at the spot (<paramref name="x"/>, <paramref name="z"/>): everyone who sees it is shown where from and
    /// where to (CatThrew). Refused too soon after its last throw; a spot too far off is thrown at as far as a cat throws.
    /// </summary>
    Task ThrowAt(Guid playerId, double x, double z);
}
