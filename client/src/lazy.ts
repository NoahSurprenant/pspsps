/**
 * Waits for <work>, <limit> milliseconds at most; whether it was done in time. Work that takes longer goes on, and <late> is
 * told once it is done. Work that fails counts as done: what it was for goes on without it.
 */
export async function within(work: Promise<unknown>, limit: number, late: () => void): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const done = work.then(() => "done" as const, () => "failed" as const);
  const first = await Promise.race([done, new Promise<"late">((resolve) => {
    timer = setTimeout(() => resolve("late"), limit);
  })]);
  clearTimeout(timer);
  if (first !== "late") return true;
  void done.then((how) => {
    if (how === "done") late();
  });
  return false;
}

/** Makes the thing on first ask and then hands out the same one; a failed make is forgotten, so the next ask retries. */
export function lazily<T>(make: () => Promise<T>): () => Promise<T> {
  let made: Promise<T> | undefined;
  return () => {
    made ??= make().catch((error: unknown) => {
      made = undefined;
      throw error;
    });
    return made;
  };
}
