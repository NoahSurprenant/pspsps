/** Resolves once the page is looked at: at once when it is, else when its tab is shown (a phone out of a pocket). */
export function whenSeen(page: Pick<Document, "hidden" | "addEventListener" | "removeEventListener"> = document): Promise<void> {
  if (!page.hidden) return Promise.resolve();
  return new Promise((resolve) => {
    const look = (): void => {
      if (page.hidden) return;
      page.removeEventListener("visibilitychange", look);
      resolve();
    };
    page.addEventListener("visibilitychange", look);
  });
}
