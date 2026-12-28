// When the next room is drawn: once the looks it goes with and the big meshes those name are here, or as it can be when they
// are slow, and drawn again as they come in. Only the order of things: main.ts does them.

export interface RoomDrawing<R> {
  /** Settles once the looks are as new as the room, or after a moment without them: <late> is then told when they come. */
  looks(late: () => void): Promise<unknown>;
  /** Settles once the meshes of the room's look as it is now are here, or after a while without them: <late> is then told when they come. */
  models(late: () => void): Promise<unknown>;
  /** Draws the room and shows it. */
  draw(): R;
  /** Draws the room showing again behind whatever is open over it, which stays open. */
  redraw(room: R): void;
  /** The room showing now, if any. */
  showing(): R | undefined;
}

/** Draws the next room, as soon as waiting longer isn't worth it; whatever was late then is drawn in when it comes, unless the cat has gone on. */
export async function drawRoom<R>(steps: RoomDrawing<R>): Promise<R> {
  const drawn: { room?: R } = {};
  let lateLooks = 0;
  const again = (): void => {
    if (drawn.room !== undefined && steps.showing() === drawn.room) steps.redraw(drawn.room);
  };
  await steps.looks(() => {
    lateLooks++;
    // The new look's own meshes first, or its rock would be missing.
    void steps.models(again).then(again);
  });
  let looksThen: number;
  do {
    looksThen = lateLooks;
    await steps.models(again);
    // Looks that came in while the old one's meshes did: the new one's are waited for too.
  } while (looksThen !== lateLooks);
  const room = steps.draw();
  drawn.room = room;
  return room;
}
