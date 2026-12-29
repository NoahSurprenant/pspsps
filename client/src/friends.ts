import type { Friend, FriendState } from "./types";

/** What a player card's buttons do (the hub's AddFriend, AcceptFriend, DeclineFriend, CancelFriendRequest, RemoveFriend). */
export type FriendAction = "add" | "accept" | "decline" | "cancel" | "remove";

export interface FriendButton {
  action: FriendAction;
  label: string;
  primary: boolean;
}

/** Where the player is now: the room showing (and whose home it is, when it is one). */
export interface Here {
  worldId: string;
  roomId: string;
  homeOwnerId?: string;
}

/** A line saying where the two stand, for the card; none when there's nothing between them. */
export function friendStatus(state: FriendState): string | undefined {
  switch (state) {
    case "RequestSent":
      return "Friend request sent.";
    case "RequestReceived":
      return "Wants to be friends!";
    case "Friends":
      return "You're friends.";
    case "None":
      return undefined;
  }
}

/** The card's buttons for where the two stand. */
export function friendButtons(state: FriendState): FriendButton[] {
  switch (state) {
    case "None":
      return [{ action: "add", label: "Add friend", primary: true }];
    case "RequestSent":
      return [{ action: "cancel", label: "Cancel request", primary: false }];
    case "RequestReceived":
      return [
        { action: "accept", label: "Accept", primary: true },
        { action: "decline", label: "Decline", primary: false },
      ];
    case "Friends":
      return [{ action: "remove", label: "Remove friend", primary: false }];
  }
}

/** Whether the friend is in the room the player is in: the same home, or the same room of the same world. */
export function isHere(friend: Friend, here: Here | undefined): boolean {
  if (!friend.place || !here) {
    return false;
  }
  if (friend.place.homeOwnerId || here.homeOwnerId) {
    return friend.place.homeOwnerId === here.homeOwnerId;
  }
  return friend.place.worldId === here.worldId && friend.place.roomId === here.roomId;
}

/** Where a friend is, as the friends list says it. */
export function whereIs(friend: Friend, here: Here | undefined): string {
  if (!friend.place) {
    return "Offline";
  }
  if (isHere(friend, here)) {
    return "Here with you";
  }
  // A home is in no world.
  return friend.place.homeOwnerId ? friend.place.roomName : `${friend.place.roomName}, ${friend.place.worldName}`;
}

/** Whether "Go to" can take the player to the friend: online, and somewhere else. */
export function canGoTo(friend: Friend, here: Here | undefined): boolean {
  return friend.friendState === "Friends" && !!friend.place && !isHere(friend, here);
}

/** The list in its three parts, in the server's order: friends, requests to the player, and the player's requests. */
export function sections(list: Friend[]): { friends: Friend[]; received: Friend[]; sent: Friend[] } {
  return {
    friends: list.filter((f) => f.friendState === "Friends"),
    received: list.filter((f) => f.friendState === "RequestReceived"),
    sent: list.filter((f) => f.friendState === "RequestSent"),
  };
}

/** Said when another cat asks to be friends: where to answer, which on the world list (not <inRoom>) is still to come. */
export function friendAsks(name: string, inRoom: boolean): string {
  return inRoom ? `${name} wants to be friends! Open Friends to answer.` : `${name} wants to be friends! Pick a world, then answer in Friends.`;
}
